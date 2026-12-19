# Dragon Eclipse Tracker

Inoffizieller Schadens-Tracker für das Brettspiel Dragon Eclipse. Ersetzt die
Plättchen für Schaden, Power, Burn, Slow, Weak und Silence. Zwei Handys bleiben
direkt miteinander synchron, ohne eigenen Server.

App: https://soemii.github.io/dragoneclipse/

## Spielen

1. In „Sammlung“ Mystlings und Gegner anlegen, bis zu zwei Mystlings wählen.
2. In „Verbinden“ auf einem Handy „Spiel starten“, mit dem anderen den QR-Code scannen.
3. In „Spiel“ „Neuer Kampf“ tippen.

Alle Daten liegen im Browser des jeweiligen Handys. Wer dort Websitedaten
löscht, löscht auch die Sammlung.

## Entwickeln

```bash
npm start   # http://localhost:8080
npm test
npm run stamp   # nach jeder Änderung an CSS oder JS
```

Bibliotheken in `vendor/`: PeerJS 1.5.5 und qrcode-generator 2.0.4, beide MIT.

Schrift: Josefin Sans, SIL Open Font License.

Werte in `js/catalog.js` sind von Karten abgelesen, die in den offiziellen
Anleitungen abgebildet sind. Grafiken aus dem Spiel sind nicht enthalten.

Kein Produkt von Awaken Realms.
