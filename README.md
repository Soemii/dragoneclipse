# Dragon Eclipse Tracker

Inoffizieller Schadens-Tracker für das Brettspiel Dragon Eclipse. Ersetzt die
Plättchen für Schaden, Power, Burn, Slow, Weak und Silence. Zwei Handys bleiben
direkt miteinander synchron, ohne eigenen Server.

App: https://soemii.github.io/dragoneclipse/

## Spielen

1. In „Sammlung“ Wesen anlegen. Jedes Wesen kann Mystling oder Gegner sein. Zu zweit wählt jeder einen Mystling, allein zwei.
2. In „Verbinden“ auf einem Handy „Spiel starten“, mit dem anderen den QR-Code scannen.
3. In „Spiel“ „Neuer Kampf“ tippen.

Silver und Essence stehen oben in „Spiel“ und bleiben zwischen Szenarien erhalten.
Nach „Szenario beenden“ bietet die App eine Sicherung an, sonst jederzeit in „Sammlung“ unter „Spielstand“.

Die Sammlung gleicht sich zwischen verbundenen Handys ab. Alle Daten liegen im
Browser der Handys, nicht auf einem Server.

## Wesen-Liste

`data/wesen.json` enthält alle Wesen (`creatures`, als Mystling oder Gegner nutzbar)
und Verderbnis-Karten (`corruptions`, Werte sind Aufschläge), die die App mitbringt. Pro
Zeile ein Wesen, `element` und `subtype` dürfen fehlen. Wesen
können unter `exalted` die fünf Werte nach erfüllter Quest tragen. Änderungen brauchen
keinen weiteren Schritt, die App lädt die Datei bei jedem Start.

Werte aus der App übernehmen: „Sammlung“, „Exportieren“, Inhalt der Datei im
Repo ersetzen.

## Entwickeln

```bash
npm start   # http://localhost:8080
npm test
npm run stamp   # nach jeder Änderung an CSS oder JS
```

Bibliotheken in `vendor/`: PeerJS 1.5.5 und qrcode-generator 2.0.4, beide MIT.

Schrift: Josefin Sans, SIL Open Font License.

Die mitgelieferten Werte in `data/wesen.json` sind von Karten abgelesen, die in den offiziellen
Anleitungen abgebildet sind. Grafiken aus dem Spiel sind nicht enthalten.

Kein Produkt von Awaken Realms.
