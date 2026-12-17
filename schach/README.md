# Funkenschach – Schach mit Wumms

Schach für den Browser, bei dem jeder Zug ein kleines Spektakel ist: Figuren
zersplittern beim Schlagen, Schach wird mit Blitzbögen angezeigt, eine Dame zu
verlieren läuft in Zeitlupe ab, und beim Matt kippt der König unter Konfetti und
Feuerwerk um. Darunter steckt eine vollständige Schach-Engine mit Zugbewertung
wie bei den großen Schachseiten.

Reines HTML, CSS und JavaScript – ohne Framework, ohne Build-Schritt, ohne
Abhängigkeiten. Grafik (Canvas), Klänge und Musik (Web Audio) werden komplett
im Code erzeugt; es gibt keine Bild- oder Tondateien.

## Starten

`index.html` im Browser öffnen – ein Doppelklick genügt, auch ohne Internet.

Alternativ über einen lokalen Server:

```bash
cd schach
python3 -m http.server 8000
# danach http://localhost:8000 öffnen
```

## Spielmodi

* **Gegen die KI** – sechs Gegner mit eigener Persönlichkeit und frechen Sprüchen:

  | Gegner | Stufe | ca. Elo | Stil |
  | --- | --- | --- | --- |
  | 🚜 Bauer Bernd | ★ | 400 | spielt seit gestern |
  | 👟 Lisa Läufer | ★★ | 800 | liebt Diagonalen und schnelle Angriffe |
  | 🐴 Ritter Rudi | ★★★ | 1200 | edel, mutig, springt gern um die Ecke |
  | 🏰 Theo Turm | ★★★★ | 1500 | wortkarg und felsenfest |
  | 👑 Dame Dagmar | ★★★★★ | 1800 | elegant, scharfzüngig, gefährlich |
  | 🤖 Schachomat 3000 | ★★★★★★ | 2100 | hat noch nie gelächelt |

  Die Elo-Angaben sind grobe Orientierung, keine geeichten Werte. Die unteren
  drei Stufen rechnen nur ein bis drei Halbzüge tief, bewerten mit absichtlichem
  Rauschen und greifen ab und zu daneben – so machen sie menschliche Fehler.
  Die oberen drei suchen mit voller Engine und wachsender Bedenkzeit.
* **Zu zweit** – zwei Spieler an einem Gerät; das Brett dreht sich nach jedem
  Zug zur Seite, die am Zug ist, und Kommentator Kalle 🎤 ruft dazwischen.
* **Showkampf** – zwei KI-Gegner spielen gegeneinander, die Kamera kreist
  langsam ums Brett, Kalle kommentiert.

Dazu wahlweise Bedenkzeit (3 + 2, 5 + 0, 10 + 5 oder ohne Uhr) und vier
Arenen: **Neon** (Synthwave-Sonne und Raster), **Holz** (Studierzimmer mit
Lampe), **Eis** (Nordlicht und Schneefall) und **Lava** (Vulkane und Glut).

## Effekte

* Pseudo-3D-Brett mit Spiegelungen und Schatten, frei umschaltbar auf 2D
* Schlagen: Splitter der geschlagenen Figur, Schockwelle, Funken, Trefferpause,
  Kamerawackeln – je wertvoller die Figur, desto heftiger
* Schach, Doppel- und Abzugsschach: Blitzbögen vom Angreifer zum König
* Gabel-Erkennung mit Blitzen zu allen angegriffenen Figuren
* Rochade mit gleitendem König und springendem Turm, en passant mit „Geist“,
  Umwandlung mit Lichtsäule und Verwandlung
* Combo-Zähler für Schlagserien, schwebende Materialpunkte
* Matt: Zeitlupe, Kamerafahrt zum König, der König kippt um, danach Konfetti,
  Konfettikanonen und Feuerwerk (bei einer Niederlage graues Trauerkonfetti
  und eine traurige Posaune)
* Synthetisierte Soundeffekte und optionale generative Hintergrundmusik, die
  bei Spannung auf dem Brett anzieht
* Effektstärke einstellbar (dezent, normal, episch); bei „Bewegung reduzieren“
  im Betriebssystem startet das Spiel automatisch dezent

## Zugbewertung und Hilfen

Jeder Zug wird im Hintergrund von einer zweiten Engine-Instanz bewertet und
eingestuft, angelehnt an die Gewinnwahrscheinlichkeit wie bei Lichess:

| Symbol | Bedeutung |
| --- | --- |
| `!!` | brillant – bester Zug mit Figurenopfer |
| `★` | bester Zug |
| `!` | exzellent |
| `✓` | gut |
| `📖` | Buchzug (Eröffnungstheorie) |
| `?!` | ungenau |
| `?` | Fehler |
| `??` | Patzer |

Daraus ergibt sich die Genauigkeit in Prozent für beide Seiten. Dazu kommen
ein Bewertungsbalken, die Erkennung von über 80 Eröffnungen und Fallen, ein
Tipp-Knopf (zeigt den besten Zug als Pfeil), Zugrücknahme, Remisangebot,
Partie durchblättern und PGN-Export in die Zwischenablage.

## Erfolge

32 Erfolge, zum Beispiel *Schäferstündchen* (Matt in höchstens vier Zügen),
*Bauernstolz* (Matt mit einem Bauern), *Comeback*, *Saubere Weste*,
*Königsmarsch* oder *Champion der Arena* (alle sechs Gegner besiegt).
Statistik, Bilanz gegen jeden Gegner und Erfolge werden im `localStorage`
gespeichert; Sieg-Erfolge gibt es nur gegen die KI.

## Steuerung

Mit Maus oder Finger: Figur antippen und Zielfeld antippen, oder die Figur
einfach auf das Zielfeld ziehen.

| Taste | Wirkung |
| --- | --- |
| Pfeiltasten + `Enter`/`Leertaste` | Figur wählen und ziehen |
| `Esc` | Auswahl aufheben bzw. Menü öffnen |
| `U` / `Rücktaste` | Zug zurücknehmen |
| `H` | Tipp |
| `F` | Brett drehen |
| `V` | 3D/2D umschalten |
| `M` | Ton an/aus |
| `N` | Menü |
| `Bild ↑` / `Bild ↓` / `Pos1` / `Ende` | Partie durchblättern |

## Technik

* **Engine** (`js/kern.js`): 0x88-Brett, vollständige Regeln (Rochade,
  en passant, Unterverwandlung, Patt, dreifache Wiederholung, 50-Züge-Regel,
  ungenügendes Material), Zobrist-Hashing, Alpha-Beta mit Hauptvariantensuche,
  iterativer Vertiefung, Aspirationsfenstern, Transpositionstabelle,
  Nullzug-Pruning, Late-Move-Reductions, Killer- und History-Heuristik sowie
  Ruhesuche. Die Zuggenerierung ist per Perft gegen die bekannten
  Referenzstellungen geprüft.
* **Web Worker**: KI und Analyse rechnen im Hintergrund. Über einen Server
  startet `js/ki-worker.js` als eigener Worker; klappt das nicht (etwa beim
  Öffnen per `file://`), wird die in sich geschlossene Engine-Fabrik als
  Blob-Worker gestartet. Lässt die Umgebung gar keine Worker zu (z. B. eine
  strenge Content-Security-Policy), rechnet die KI im Hauptthread weiter – die
  Analyse dann mit kurzer Bedenkzeit, damit die Oberfläche flüssig bleibt.
* **Neuladen**: Läuft die Seite als Claude-Artefakt, übersteht eine laufende
  Partie das Aktualisieren der Seite – die Züge werden aus einer
  Momentaufnahme still nachgespielt, Uhren und Statistik inklusive.
* **Grafik**: Canvas 2D mit eigener Kamera (Orbit, Neigung, Fahrten),
  vorgerenderten Figuren-Sprites je Thema und einem Partikelsystem für Funken,
  Glut, Rauch, Staub und Splitter.

## Tests

```bash
cd schach
node --test
```

Geprüft werden unter anderem Perft-Zahlen, Notation, Partieende-Erkennung,
Eröffnungsbuch, Mattsuche, die Worker-Tauglichkeit der Engine, die
Worker-Datei, das Rechnen ohne Worker sowie Erfolge und Sprüche.

## Dateien

```
index.html            Aufbau der Seite
style.css             Darstellung, Layout, Responsive-Verhalten
js/kern.js            Schachregeln, Bewertung und Suche
js/eroeffnungen.js    Eröffnungsnamen und Eröffnungsbuch
js/themen.js          Farben der vier Arenen
js/figuren.js         Figurenformen, Sprites und Splitter
js/grafik.js          Brett, Kamera, Figuren und Markierungen
js/effekte.js         Partikel, Splitter, Blitze, Konfetti, Feuerwerk
js/hintergrund.js     Animierte Hintergründe der Arenen
js/klang.js           Soundeffekte und generative Musik
js/ki.js              Anbindung der Engine über Web Worker
js/ki-worker.js       Einstieg des Worker-Threads (lädt Engine und Rechenfunktion)
js/charaktere.js      Gegner, Sprüche und Kommentator
js/erfolge.js         Speicher, Einstellungen, Statistik und Erfolge
js/oberflaeche.js     Bedienelemente, Dialoge, Meldungen
js/spiel.js           Spielablauf und Steuerung
tests/                Tests für node --test
```
