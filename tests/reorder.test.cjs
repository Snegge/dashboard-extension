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

test('requires a hold, highlights the target, and commits on release', async () => {
  const { context, run } = setup();
  const handlers = {};
  const timers = [];
  const classes = new Set();
  const targetClasses = new Set();
  const target = {
    dataset: { tileId: 'c' },
    classList: { add: c => targetClasses.add(c), remove: c => targetClasses.delete(c) },
  };
  context.window = {
    setTimeout: callback => { timers.push(callback); return timers.length; },
    clearTimeout: id => { timers[id - 1] = null; },
  };
  context.document.elementFromPoint = () => ({ closest: () => target });
  context.article = { classList: { add: c => classes.add(c), remove: c => classes.delete(c) } };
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
  assert.equal(targetClasses.has('drop-target'), true);
  handlers.pointerup();
  await Promise.resolve();
  assert.equal(run('saved.join()'), 'b,c,a');
  assert.equal(classes.size, 0);
  assert.equal(targetClasses.size, 0);
  let prevented = false;
  handlers.click({ preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
});
