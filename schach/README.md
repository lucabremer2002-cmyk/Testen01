# Funkenschach – Schach mit Wumms

Schach für den Browser, bei dem jeder Zug ein kleines Spektakel ist: Figuren
zersplittern beim Schlagen, Schach wird mit Blitzbögen angezeigt, eine Dame zu
verlieren läuft in Zeitlupe ab, und beim Matt kippt der König unter Konfetti und
Feuerwerk um. Darunter steckt eine vollständige Schach-Engine mit Zugbewertung
wie bei den großen Schachseiten.

Reines HTML, CSS und JavaScript – ohne Framework, ohne Build-Schritt, ohne
Abhängigkeiten. 3D-Grafik (WebGL 2, mit Canvas als Ausweichlösung) und
Brettgeräusche (Web Audio) werden komplett im Code erzeugt; es gibt keine
Bild-, Modell- oder Tondateien.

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

  | Gegner | Figur | Stufe | ca. Elo | Stil |
  | --- | --- | --- | --- | --- |
  | Bauer Bernd | Bauer | ★ | 400 | spielt seit gestern |
  | Lisa Läufer | Läufer | ★★ | 800 | liebt Diagonalen und schnelle Angriffe |
  | Ritter Rudi | Springer | ★★★ | 1200 | edel, mutig, springt gern um die Ecke |
  | Theo Turm | Turm | ★★★★ | 1500 | wortkarg und felsenfest |
  | Dame Dagmar | Dame | ★★★★★ | 1800 | elegant, scharfzüngig, gefährlich |
  | Schachomat 3000 | König | ★★★★★★ | 2100 | hat noch nie gelächelt |

  Als Bild trägt jeder Gegner seine Figur, gerendert mit demselben 3D-Modell
  wie auf dem Brett.

  Die Elo-Angaben sind grobe Orientierung, keine geeichten Werte. Die unteren
  drei Stufen rechnen nur ein bis drei Halbzüge tief, bewerten mit absichtlichem
  Rauschen und greifen ab und zu daneben – so machen sie menschliche Fehler.
  Die oberen drei suchen mit voller Engine und wachsender Bedenkzeit.
* **Zu zweit** – zwei Spieler an einem Gerät; das Brett dreht sich nach jedem
  Zug zur Seite, die am Zug ist, und Kommentator Kalle ruft dazwischen.
* **Showkampf** – zwei KI-Gegner spielen gegeneinander, die Kamera kreist
  langsam ums Brett, Kalle kommentiert.

Dazu wahlweise Bedenkzeit (3 + 2, 5 + 0, 10 + 5 oder ohne Uhr) und vier
Arenen: **Holz** (Studierzimmer mit Lampe, Standard), **Neon** (Synthwave-Sonne
und Raster), **Eis** (Nordlicht und Schneefall) und **Lava** (Vulkane und Glut).

## Effekte

* Echtes 3D-Brett in voller Bildschirmauflösung: gedrechselte
  Staunton-Figuren mit geschnitztem Springerkopf und eingeschnittener
  Läufermitra, Glanz wie lackiertes Holz, weiche Schatten, Spiegelungen auf
  dem Brett und Umgebungsverdeckung in Kerben und Fugen; jederzeit
  umschaltbar auf eine flache 2D-Draufsicht
* Schlagen: Splitter der geschlagenen Figur, Schockwelle, Funken, Trefferpause,
  Kamerawackeln – je wertvoller die Figur, desto heftiger
* Schach, Doppel- und Abzugsschach: Blitzbögen vom Angreifer zum König
* Gabel-Erkennung mit Blitzen zu allen angegriffenen Figuren
* Rochade mit gleitendem König und springendem Turm, en passant mit „Geist“,
  Umwandlung mit Lichtsäule und Verwandlung
* Combo-Zähler für Schlagserien, schwebende Materialpunkte
* Matt: Zeitlupe, Kamerafahrt zum König, der König kippt um, danach Konfetti,
  Konfettikanonen und Feuerwerk (bei einer Niederlage graues Trauerkonfetti)
* Effektstärke einstellbar (dezent, normal, episch); bei „Bewegung reduzieren“
  im Betriebssystem startet das Spiel automatisch dezent

## Klang

Keine Soundeffekte und keine Musik – zu hören ist nur, was auch an einem
echten Holzbrett passiert, und zwar leise:

* Aufsetzen einer Figur mit Filzboden: kurzes, gedämpftes Klopfen; schwere
  Figuren klingen tiefer, ein Schachgebot wird etwas fester gesetzt
* Schlagen: ein leises Holz-auf-Holz-Klicken, dann das Aufsetzen
* Rochade: zwei Figuren nacheinander
* Zurückstellen (Auswahl aufheben, Zugrücknahme, Blättern): sanft und leiser
* Aufgabe und Matt: der König kippt um und klackert kurz nach
* Aufstellen der Figuren zu Beginn: leises Klappern

Jedes Geräusch wird im Moment des Zuges berechnet, abhängig von Figur, Wucht
und Feld. Ohne Zug ist es still – keine Uhr, die tickt, kein Dauerton.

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
* **3D-Modelle** (`js/modelle.js`): Bauer, Läufer, Turm, Dame und König sind
  Drehkörper aus Staunton-Profilen. Springerkopf und Läuferkopf entstehen aus
  Abstandsfeldern, die per *Surface Nets* in glatte Netze verwandelt werden
  (beim Läufer mit echtem, eingeschnittenem Schlitz). Jeder Eckpunkt bekommt
  einen vorberechneten Verdeckungswert für dunkle Kerben und Fugen.
* **Grafik** (`js/szene3d.js`, `js/grafik.js`): WebGL 2 mit GGX-Glanz und
  Klarlack, prozeduraler Studio-Umgebung, Schattenkarte mit weichen Rändern,
  Spiegelbildern auf dem Brett und ACES-Tonwerten, gerendert in der echten
  Pixeldichte des Geräts. Die Bretttextur wird je Thema auf der GPU gebacken.
  Die Darstellungsqualität passt sich der Bildrate an. Kamera (Orbit,
  Neigung, Fahrten) und Partikelsystem für Funken, Glut, Rauch und Staub
  liegen in `js/grafik.js` bzw. `js/effekte.js`. Ohne WebGL 2 zeichnet ein
  Canvas-2D-Renderer mit Figuren-Sprites.
* **Klang** (`js/klang.js`): Modalsynthese – ein kurzer Kontaktstoß regt die
  Eigenschwingungen von Brett und Figur an; Filz macht ihn weich, Holz auf
  Holz hart. Dazu ein kurzer Raumhall und ein Begrenzer. Der Audiokontext
  startet erst nach der ersten Nutzeraktion.
* **Symbole** (`js/symbole.js`): einheitliche Liniensymbole als SVG statt
  Emoji, scharf in jeder Auflösung.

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
js/modelle.js         3D-Geometrie der Figuren (Drehkörper, Abstandsfelder)
js/szene3d.js         WebGL-2-Darstellung von Brett, Figuren und Schatten
js/figuren.js         Figurenformen, Sprites (2D) und Figurenbilder
js/grafik.js          Kamera, Brett, Figuren und Markierungen
js/symbole.js         SVG-Liniensymbole für die Oberfläche
js/effekte.js         Partikel, Splitter, Blitze, Konfetti, Feuerwerk
js/hintergrund.js     Animierte Hintergründe der Arenen
js/klang.js           Leise Brettgeräusche (Modalsynthese)
js/ki.js              Anbindung der Engine über Web Worker
js/ki-worker.js       Einstieg des Worker-Threads (lädt Engine und Rechenfunktion)
js/charaktere.js      Gegner, Sprüche und Kommentator
js/erfolge.js         Speicher, Einstellungen, Statistik und Erfolge
js/oberflaeche.js     Bedienelemente, Dialoge, Meldungen
js/spiel.js           Spielablauf und Steuerung
tests/                Tests für node --test
```
