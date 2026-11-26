# Quick Tiles Dashboard

Chrome-Extension für einen neuen Tab mit Links, Google-Suche, Uhr und hellem/dunklem Design. Keine Build-Schritte oder Abhängigkeiten erforderlich.

## Installation auf jedem Gerät

1. Dieses Repository klonen oder als ZIP herunterladen und entpacken.
2. In Chrome `chrome://extensions` öffnen und den Entwicklermodus aktivieren.
3. „Entpackte Erweiterung laden“ wählen und diesen Ordner auswählen.
4. Einen neuen Tab öffnen.

Für Updates `git pull` ausführen und die Extension unter `chrome://extensions` neu laden. Den Installationsordner beibehalten, damit die lokale Extension-ID und gespeicherte Daten erhalten bleiben.

## Kacheln anordnen

Eine Kachel etwa 350 ms gedrückt halten, über die gewünschte Zielkachel ziehen und loslassen. Die Kachel folgt dem Mauszeiger; die übrigen Kacheln machen während des Ziehens animiert Platz. Das Raster passt sich weiterhin automatisch der Fensterbreite an. Escape oder Loslassen außerhalb der Kacheln bricht das Verschieben ab.

Mit der Tastatur: Den Link per Tab fokussieren und mit Alt + Links/Rechts um eine Position verschieben.

Kacheln lassen sich außerdem hinzufügen, bearbeiten und löschen. Die Reihenfolge wird lokal gespeichert. Bei einem Speicherfehler wird sie zurückgesetzt und eine Statusmeldung für Screenreader ausgegeben.

## Mehrere Geräte und Daten

GitHub versioniert den Quellcode. Kacheln, Reihenfolge und Design werden ausschließlich in `chrome.storage.local` im jeweiligen Browserprofil gespeichert und **nicht zwischen Geräten synchronisiert**. Auch eine entpackte Extension muss auf jedem Gerät separat installiert werden. Das Löschen der Extension kann lokale Daten entfernen.

## Prüfen

Mit installiertem Node.js:

```sh
node --check app.js
node --test tests/*.test.cjs
```

Manuell in Chrome: normale Linkklicks, langes Gedrückthalten, Verschieben in beide Richtungen und über Zeilengrenzen, Escape, Loslassen außerhalb des Rasters, Tastaturbedienung und Erhalt der Reihenfolge nach einem neuen Tab prüfen.
