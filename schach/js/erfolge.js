/*
 * Speicher (localStorage mit Rückfall), Einstellungen, Statistik und Erfolge.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PRAEFIX = 'funkenschach.';
  var fluechtig = {};

  var speicher = {
    lade: function (schluessel, standard) {
      var roh = null;
      try { roh = root.localStorage.getItem(PRAEFIX + schluessel); } catch (e) { roh = fluechtig[schluessel] || null; }
      if (roh === null || roh === undefined) { return standard; }
      try { return JSON.parse(roh); } catch (e) { return standard; }
    },
    sichere: function (schluessel, wert) {
      var roh = JSON.stringify(wert);
      fluechtig[schluessel] = roh;
      try { root.localStorage.setItem(PRAEFIX + schluessel, roh); } catch (e) { /* privat oder voll */ }
    }
  };

  var ruhigBevorzugt = false;
  try { ruhigBevorzugt = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { ruhigBevorzugt = false; }

  var STANDARD = {
    thema: 'holz', ansicht: '3d', effekte: ruhigBevorzugt ? 'dezent' : 'normal', wackeln: !ruhigBevorzugt,
    ton: true, balken: true, bewertung: true, koordinaten: true, autoDrehen: true,
    modus: 'ki', gegner: 'bernd', farbe: 'weiss', uhr: 'ohne', showWeiss: 'rudi', showSchwarz: 'dagmar'
  };

  // Stand 2: Holz ist jetzt die Grundeinstellung (echte 3D-Figuren); wer noch die
  // alte Vorgabe „Neon“ gespeichert hat, wechselt einmalig mit.
  var STAND = 2;

  function ladeEinstellungen() {
    var e = speicher.lade('einstellungen', {}), r = {};
    if (e && typeof e === 'object' && (e.stand || 1) < STAND && e.thema === 'neon') { e.thema = 'holz'; }
    Object.keys(STANDARD).forEach(function (k) { r[k] = (e && e[k] !== undefined) ? e[k] : STANDARD[k]; });
    r.stand = STAND;
    return r;
  }

  // ------------------------------------------------------------ Erfolge

  var LISTE = [
    { id: 'erster_sieg', symbol: '🏆', name: 'Erster Sieg', text: 'Gewinne deine erste Partie gegen die KI.' },
    { id: 'schaefer', symbol: '🐑', name: 'Schäferstündchen', text: 'Setze in höchstens vier Zügen matt.' },
    { id: 'kurz', symbol: '⚡', name: 'Kurzer Prozess', text: 'Gewinne in weniger als 20 Zügen.' },
    { id: 'en_passant', symbol: '👻', name: 'En passant!', text: 'Schlage einen Bauern im Vorbeigehen.' },
    { id: 'karriere', symbol: '👑', name: 'Karriere', text: 'Wandle einen Bauern in eine Dame um.' },
    { id: 'bescheiden', symbol: '🎩', name: 'Bescheidenheit', text: 'Wandle in etwas anderes als eine Dame um.' },
    { id: 'gabel', symbol: '🍴', name: 'Gabelstapler', text: 'Greife mit einem Zug zwei wertvolle Figuren an.' },
    { id: 'doppelschach', symbol: '✌️', name: 'Doppelt hält besser', text: 'Gib ein Doppelschach.' },
    { id: 'brillant', symbol: '💎', name: 'Geniestreich', text: 'Spiele einen brillanten Zug (!!).' },
    { id: 'weste', symbol: '🧼', name: 'Saubere Weste', text: 'Gewinne ohne Fehler und ohne Patzer.' },
    { id: 'praezision', symbol: '🎯', name: 'Präzision', text: 'Gewinne mit mindestens 90 % Genauigkeit.' },
    { id: 'comeback', symbol: '🔥', name: 'Comeback', text: 'Gewinne aus einer klar verlorenen Stellung.' },
    { id: 'ohne_dame', symbol: '💪', name: 'Ohne Dame geht’s auch', text: 'Gewinne, nachdem du deine Dame verloren hast.' },
    { id: 'bauernmatt', symbol: '🌾', name: 'Bauernstolz', text: 'Setze mit einem Bauern matt.' },
    { id: 'springermatt', symbol: '🐴', name: 'Rösselsprung', text: 'Setze mit einem Springer matt.' },
    { id: 'rochadematt', symbol: '🏰', name: 'Königlicher Abgang', text: 'Setze mit einer Rochade matt.' },
    { id: 'koenigsmarsch', symbol: '🧭', name: 'Königsmarsch', text: 'Führe deinen König bis auf die gegnerische Grundreihe.' },
    { id: 'combo', symbol: '💥', name: 'Combo!', text: 'Schlage in drei eigenen Zügen hintereinander.' },
    { id: 'patt', symbol: '🤝', name: 'Patt-Situation', text: 'Beende eine Partie mit einem Patt.' },
    { id: 'deja_vu', symbol: '🔁', name: 'Déjà-vu', text: 'Remis durch dreifache Stellungswiederholung.' },
    { id: 'nervenstark', symbol: '⏱️', name: 'Nervenstark', text: 'Gewinne mit weniger als 10 Sekunden auf der Uhr.' },
    { id: 'marathon', symbol: '🏃', name: 'Marathon', text: 'Spiele eine Partie mit über 80 Zügen.' },
    { id: 'zeitreise', symbol: '⏪', name: 'Zeitreisender', text: 'Nimm in einer Partie zehn Züge zurück.' },
    { id: 'show', symbol: '🍿', name: 'Showmaster', text: 'Sieh dir einen kompletten Showkampf an.' },
    { id: 'stammgast', symbol: '🎟️', name: 'Stammgast', text: 'Spiele zehn Partien.' }
  ];

  function gegnerErfolge() {
    return FS.charaktere.GEGNER.map(function (g) {
      return { id: 'besiegt_' + g.id, symbol: g.avatar, name: 'Bezwinger: ' + g.name, text: 'Besiege ' + g.name + '.' };
    }).concat([{ id: 'champion', symbol: '🥇', name: 'Champion der Arena', text: 'Besiege alle sechs Gegner.' }]);
  }

  var alleErfolge = null;
  function alle() {
    if (!alleErfolge) { alleErfolge = LISTE.concat(gegnerErfolge()); }
    return alleErfolge;
  }

  var erreicht = speicher.lade('erfolge', {});
  var statistik = speicher.lade('statistik', { partien: 0, gegner: {}, besteGenauigkeit: 0, zuege: 0 });

  function freischalten(id) {
    if (erreicht[id]) { return null; }
    var e = null;
    alle().forEach(function (x) { if (x.id === id) { e = x; } });
    if (!e) { return null; }
    erreicht[id] = Date.now();
    speicher.sichere('erfolge', erreicht);
    return e;
  }

  FS.speicher = speicher;
  FS.einstellungen = {
    STANDARD: STANDARD,
    lade: ladeEinstellungen,
    sichere: function (e) { speicher.sichere('einstellungen', e); },
    ruhigBevorzugt: ruhigBevorzugt
  };

  FS.erfolge = {
    alle: alle,
    erreicht: function (id) { return !!erreicht[id]; },
    anzahl: function () { return Object.keys(erreicht).length; },
    // gibt den Erfolg zurück, wenn er neu ist, sonst null
    freischalten: freischalten,
    statistik: function () { return statistik; },
    gegnerBilanz: function (id) { return statistik.gegner[id] || { s: 0, n: 0, r: 0 }; },
    // Partie verbuchen; liefert neu freigeschaltete Erfolge
    verbuche: function (p) {
      var neu = [];
      function e(id) { var x = freischalten(id); if (x) { neu.push(x); } }
      statistik.partien++;
      statistik.zuege += p.zuege || 0;
      if (p.modus === 'ki' && p.gegner) {
        var b = statistik.gegner[p.gegner] || { s: 0, n: 0, r: 0 };
        if (p.ergebnis === 'sieg') { b.s++; } else if (p.ergebnis === 'niederlage') { b.n++; } else { b.r++; }
        statistik.gegner[p.gegner] = b;
      }
      if (p.genauigkeit && p.ergebnis === 'sieg' && p.genauigkeit > statistik.besteGenauigkeit) {
        statistik.besteGenauigkeit = Math.round(p.genauigkeit);
      }
      speicher.sichere('statistik', statistik);

      if (statistik.partien >= 10) { e('stammgast'); }
      if ((p.zuege || 0) > 80) { e('marathon'); }
      if (p.grund === 'patt') { e('patt'); }
      if (p.grund === 'wiederholung') { e('deja_vu'); }
      if (p.modus === 'show' && p.vollstaendig) { e('show'); }
      if (p.modus === 'ki' && p.ergebnis === 'sieg') {
        e('erster_sieg');
        e('besiegt_' + p.gegner);
        var alleBesiegt = FS.charaktere.GEGNER.every(function (g) { return !!erreicht['besiegt_' + g.id]; });
        if (alleBesiegt) { e('champion'); }
        if (p.grund === 'matt' && p.eigeneZuege <= 4) { e('schaefer'); }
        if (p.eigeneZuege < 20) { e('kurz'); }
        if (p.analysiert && !p.fehler && !p.patzer) { e('weste'); }
        if (p.analysiert && p.genauigkeit >= 90) { e('praezision'); }
        if (p.tiefsterWert <= -300) { e('comeback'); }
        if (p.dameVerloren) { e('ohne_dame'); }
        if (p.restzeit !== null && p.restzeit !== undefined && p.restzeit < 10000) { e('nervenstark'); }
        if (p.grund === 'matt' && p.mattFigur === 1) { e('bauernmatt'); }
        if (p.grund === 'matt' && p.mattFigur === 2) { e('springermatt'); }
        if (p.grund === 'matt' && p.mattRochade) { e('rochadematt'); }
      }
      return neu;
    },
    zuruecksetzen: function () {
      erreicht = {};
      statistik = { partien: 0, gegner: {}, besteGenauigkeit: 0, zuege: 0 };
      speicher.sichere('erfolge', erreicht);
      speicher.sichere('statistik', statistik);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
