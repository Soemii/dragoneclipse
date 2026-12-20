# Dragon Eclipse Schadens-Tracker: Design

Status: freigegeben am 2026-12-19, mit Power/Conditions und GitHub Pages

## Warum

Die Schadensplättchen des Brettspiels sind nervig. Die App ersetzt sie.
Gespielt wird mit zwei Handys, die ohne eigenen Server synchron bleiben.

## Ziele

- Schaden mit einem Tipp ändern, Restleben sofort sehen.
- Power und Conditions (Burn, Slow, Weak, Silence) ebenfalls in der App ändern.
- Attribute einmal eingeben, danach dauerhaft gespeichert.
- Beide Handys zeigen denselben Stand.
- Verbindungsabbruch oder Neuladen verliert keine Daten.

## Nicht-Ziele

- Keine Verwaltung von Items, Equipment, Secrets, Decks und Status-Bogen.
- Keine vollständige Kartendatenbank. Mitgeliefert werden nur offiziell belegte
  Werte, für weitere Wesen nur die Namen.
- Mehr als zwei Geräte, Login, Cloud-Speicher.

**Gescheitert wäre die App**, wenn Tippen länger dauert als Plättchen legen
oder die Verbindung am Tisch ständig Handarbeit braucht.

## Ansätze

| Ansatz | Abwägung |
|---|---|
| **A: WebRTC mit öffentlichem PeerJS-Vermittler (vom Nutzer gewählt)** | Ein QR-Scan, automatisches Neuverbinden. Aufbau braucht Internet und den Fremddienst. |
| B: WebRTC, nur QR-Codes | Kein Fremddienst, aber zwei Scans nach jedem Abbruch. |
| Ein gemeinsames Gerät | Am einfachsten, vom Nutzer zugunsten zweier Geräte verworfen. |

## Bildschirme

**Spiel** (Hauptansicht)

```text
 ● verbunden                    Menü
 GEGNER   Golomo
          18 / 30 Leben
  [ -5 ] [ -1 ]  Schaden 12  [ +1 ] [ +5 ]
 MEINE MYSTLINGS
  Bolb    (Earth/Water)  7 / 10
  [ -5 ] [ -1 ]  Schaden 3   [ +1 ] [ +5 ]
  W 2   D 1   S 3   Sw 2
  Power [-] 4 [+]   Burn [-] 2 [+]
  [ Slow ] [ Weak ] [ Silence ]
 MITSPIELER (nur lesen)
  ...
 [ Neuer Kampf ]   [ Szenario beenden ]
```

Zahlen und Elemente sind Beispiele, keine geprüften Kartenwerte.

**Sammlung:** Mystlings und Gegner anlegen, bearbeiten, löschen. Felder: Name,
Hauptelement, optionales Zweitelement, Willpower, Defense, Health, Strength,
Swiftness. Zu zweit wählt jeder einen Mystling, allein zwei.

**Verbinden:** Spieler 1 tippt „Spiel starten“ und zeigt QR-Code und Raumcode.
Spieler 2 scannt mit der normalen Kamera-App oder tippt den Code ein.

## Verhalten

- Schaden ist nie kleiner als 0. Restleben ist `max(0, Health - Schaden)`.
- Schaden >= Health wird als „Besiegt“ markiert, Eingaben bleiben möglich.
- Power 0 bis 10, Burn 0 bis 5, Slow, Weak und Silence an oder aus. Gilt für
  Mystlings und Gegner. Grenzen stammen aus Drittquellen zum Regelwerk.
- „Neuer Kampf“ wählt einen Gegner und startet ihn mit Schaden 0.
  Schaden der Mystlings bleibt erhalten, Power und Conditions werden auf beiden
  Geräten auf 0 gesetzt (Power laut Regel, Conditions als eigene Annahme).
- „Szenario beenden“ fragt nach, setzt dann die eigenen Mystlings auf 0 und
  beendet den Kampf. Der Mitspieler tippt es für seine Mystlings selbst.
- Der Bildschirm bleibt wach, wenn der Browser Wake Lock unterstützt.

## Synchronisation

Jedes Gerät schreibt nur eigene Daten und sendet bei jeder Änderung und nach
jedem Verbinden seinen vollständigen eigenen Stand. Der Empfänger ersetzt damit
seine Kopie des Mitspielerstands. Konflikte entstehen so nur beim Gegner:

- Gegnerschaden, Power und Conditions des Gegners sind je die Summe aus dem
  Beitrag beider Geräte, begrenzt auf den erlaubten Bereich.
  Offline getippter Schaden geht beim Abgleich nicht verloren.
- Ein Kampf hat eine laufende Nummer und eine eindeutige ID. Die höhere Nummer
  gewinnt, bei Gleichstand die größere ID. Beiträge gelten nur für ihre ID.
- Ein beendeter Kampf ist ein neuer Stand ohne Gegner mit höherer Nummer.

Der Raumcode ist zufällig und bleibt gespeichert, damit beide Geräte nach
Sperrbildschirm oder Neuladen automatisch zueinanderfinden. Ein dritter
Teilnehmer wird abgewiesen, solange beide Plätze belegt sind, und versucht es
weiter. Ist der Platz frei, darf auch ein Gerät mit neuer Kennung hinein, etwa
nach einem Browserwechsel. Es erhält die Mystlings des bisherigen Mitspielers,
falls es selbst keine im Spiel hat. Der Gegnerschaden bleibt erhalten.

## Angriff und Verteidigung

- Attack: Strength + Bonus, mit Weak höchstens 1, minus Defense.
- Deal X: X minus Willpower.
- Pierce senkt den Schutzwert, Drain heilt höchstens das Restleben des Ziels.
- Reichweite, Kartentexte und Elementvorteile entscheiden die Spieler selbst.
- Jeder rechnet nur für die eigenen Mystlings, der Gegner ist gemeinsam.

## Quests

- Ein Mystling kann zusätzlich die Werte nach erfüllter Quest tragen (`exalted`).
- Der Fortschritt bleibt über Szenarien erhalten und wird zwischen den Geräten
  abgeglichen. Er wird nicht exportiert, weil er zur Kampagne gehört.

## Vorrat und Sicherung

- Silver (max. 10) und Essence (max. 6) gehören beiden Spielern gemeinsam und
  bleiben über Szenarien erhalten. Die Marken werden nicht mehr gebraucht.
- Jedes Gerät führt nur seinen Anteil, angezeigt wird die Summe. Beide Geräte
  speichern alle Anteile.
- „Szenario beenden“ bietet die Sicherung direkt an, wenn möglich über das
  Teilen-Menü des Handys.
- Die Sicherungsdatei enthält die geteilten Daten. Laden gleicht ab wie ein
  Mitspieler: Neuere Werte bleiben, doppeltes Laden ändert nichts.

## Verderbnis

- Corruption- und Major-Corruption-Karten liegen am Kampf, nicht am Wesen. Ihre
  Aufschläge gelten bis zum nächsten Kampf, mehrere Karten addieren sich.
- Beide Geräte ändern denselben Stapel, die höhere Revision gewinnt.

## Gemeinsame Sammlung

- `data/wesen.json` im Repo ist die Grundlage, eigene Einträge liegen darüber.
- Eigene Einträge gleichen sich zwischen den Geräten ab. Die höhere Revision
  gewinnt, Gelöschtes bleibt als Markierung erhalten.
- Der Export hat dasselbe Format wie die Repo-Datei. Steht ein eigener Eintrag
  wortgleich im Repo, gilt ab dann die Repo-Liste samt späteren Korrekturen.

## Technik

- Statisches HTML, CSS und JavaScript-Module, ohne Framework und Build-Schritt.
- Speicherung in `localStorage`, auf jedem Gerät getrennt.
- Zwei fest versionierte, mitgelieferte Bibliotheken: PeerJS und ein kleiner
  QR-Code-Generator.
- Nur STUN, kein TURN: Spieldaten laufen nicht über ein fremdes Relay.
  Vermittler und STUN-Dienst sehen aber die IP-Adressen.
- Empfangene Daten werden geprüft und nur als Text angezeigt.
- Hosting statisch über HTTPS, über GitHub Pages (vom Nutzer gewählt).

## Fehlerfälle

- Vermittler nicht erreichbar oder Direktverbindung blockiert: sichtbarer Status,
  App läuft lokal weiter und versucht es erneut.
- Ungültige Daten vom Mitspieler: verwerfen, letzten gültigen Stand behalten.
- Speichern schlägt fehl: sichtbare Warnung.
- Ohne Internet lässt sich die Seite eventuell nicht neu laden. Offline-Start
  kommt erst hinzu, wenn er gebraucht wird.

## Prüfung

- Automatische Tests mit dem in Node eingebauten Test-Runner für Schaden,
  Kampfwechsel, Abgleich nach Offline-Phase und Datenprüfung.
- Verbindung, Abbruch und Neuverbinden mit zwei Browserfenstern.
- Abschließend Test mit den zwei echten Handys durch den Nutzer.

## Offen für den Umsetzer

Farben, Abstände und Dateiaufteilung. Vorgabe: dunkel, große Tippflächen,
im Hochformat einhändig bedienbar.
