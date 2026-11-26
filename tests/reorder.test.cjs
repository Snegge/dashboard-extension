const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
  const status = {};
  const grid = { children: [], replaceChildren() {}, append() {} };
  const context = vm.createContext({
    document: { querySelector: (selector) => selector === '#reorderStatus' ? status : grid },
    crypto: { randomUUID: () => 'default' },
    console: { error() {} }, URL,
  });
  const source = fs.readFileSync('app.js', 'utf8').replace(/init\(\)\.catch\([\s\S]*?\n\}\);/, '');
  vm.runInContext(source, context);
  vm.runInContext(`
    tiles = ['a', 'b', 'c'].map(id => ({ id, title: id }));
    renderTiles = () => {};
    let saved;
    saveTiles = async () => { saved = tiles.map(tile => tile.id); };
  `, context);
  return { context, status, run: (code) => vm.runInContext(code, context) };
}

test('moves forward and backward, saving the resulting order', async () => {
  const { run } = setup();
  await run("moveTile('a', 'c')");
  assert.equal(run('saved.join()'), 'b,c,a');
  await run("moveTile('a', 'b')");
  assert.equal(run('saved.join()'), 'a,b,c');
});

test('ignores missing targets and drops on the same tile', async () => {
  const { run } = setup();
  await run("moveTile('a', 'missing')");
  await run("moveTile('missing', 'a')");
  await run("moveTile('a', 'a')");
  assert.equal(run('tiles.map(tile => tile.id).join()'), 'a,b,c');
  assert.equal(run('saved'), undefined);
});

test('restores the original order when storage fails', async () => {
  const { run, status } = setup();
  run('saveTiles = async () => { throw new Error("quota"); }');
  await run("moveTile('a', 'c')");
  assert.equal(run('tiles.map(tile => tile.id).join()'), 'a,b,c');
  assert.match(status.textContent, /Could not save/);
  assert.equal(run('savingOrder'), false);
});

test('prevents overlapping reorder writes', async () => {
  const { run } = setup();
  run('let finishSave; saveTiles = () => new Promise(resolve => { finishSave = resolve; })');
  const first = run("moveTile('a', 'c')");
  await run("moveTile('b', 'a')");
  assert.equal(run('tiles.map(tile => tile.id).join()'), 'b,c,a');
  run('finishSave()');
  await first;
});

for (const cancel of [false, true]) {
  test(`live drag previews order and ${cancel ? 'cancels without saving' : 'commits on release'}`, async () => {
    const { context, run } = setup();
    const handlers = {};
    const timers = [];
    const classes = new Set();
    const grid = run('elements.tilesGrid');
    const node = id => ({
      dataset: { tileId: id }, parentElement: grid,
      querySelector: () => ({ focus() {} }),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 160 }),
      getAnimations: () => [], animate() {},
    });
    const article = node('a');
    const target = node('c');
    grid.children = [article, node('b'), target];
    grid.append = child => {
      grid.children.splice(grid.children.indexOf(child), 1);
      grid.children.push(child);
    };
    grid.insertBefore = (child, before) => {
      grid.children.splice(grid.children.indexOf(child), 1);
      grid.children.splice(before ? grid.children.indexOf(before) : grid.children.length, 0, child);
    };
    let removed = false;
    const preview = {
      style: {}, classList: { add() {} }, setAttribute() {},
      remove() { removed = true; },
    };
    article.cloneNode = () => preview;
    article.classList = { add: c => classes.add(c), remove: c => classes.delete(c) };
    context.window = {
      setTimeout: callback => { timers.push(callback); return timers.length; },
      clearTimeout: id => { timers[id - 1] = null; },
      matchMedia: () => ({ matches: false }),
    };
    context.document.body = { append() {} };
    context.document.elementFromPoint = () => ({ closest: () => target });
    context.article = article;
    context.link = {
      addEventListener: (name, callback) => { handlers[name] = callback; },
      setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {},
    };
    run("registerTileDrag(article, link, 'a')");
    const pointer = { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 10 };
    handlers.pointerdown(pointer);
    assert.equal(classes.has('dragging'), false);
    timers[0]();
    assert.equal(classes.has('dragging'), true);
    handlers.pointermove({ ...pointer, clientX: 200 });
    assert.equal(preview.style.left, '190px');
    assert.equal(grid.children.map(child => child.dataset.tileId).join(), 'b,c,a');
    assert.equal(run('tiles.map(tile => tile.id).join()'), 'a,b,c');
    if (cancel) handlers.keydown({ key: 'Escape' });
    else handlers.pointerup();
    await Promise.resolve();
    assert.equal(run('saved?.join()'), cancel ? undefined : 'b,c,a');
    assert.equal(grid.children.map(child => child.dataset.tileId).join(), 'a,b,c');
    assert.equal(classes.size, 0);
    assert.equal(removed, true);
    let prevented = false;
    handlers.click({ preventDefault() { prevented = true; }, stopPropagation() {} });
    assert.equal(prevented, true);
  });
}
