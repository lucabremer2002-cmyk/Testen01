/*
 * Klang: nur die Geräusche eines echten Holzbretts, leise und ohne Musik.
 *
 * Jedes Geräusch wird beim Auslösen neu berechnet (Modalsynthese): Ein kurzer
 * Kontaktstoß regt die Eigenschwingungen des Bretts (tief, gedämpft) und der
 * Figur (hoch, sehr kurz) an. Filz unter der Figur macht den Stoß weich, Holz
 * auf Holz macht ihn hart. Die Lage auf dem Brett ändert die Klangfarbe etwas,
 * dazu kommt ein kurzer Raumanteil. Keine Audiodateien, keine Oszillatoren im
 * Dauerbetrieb; der Audiokontext startet erst nach der ersten Nutzeraktion.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  var ac = null, master = null, trocken = null, raumEin = null;
  var tonAn = true;
  var LAUT = 0.7;

  function zufall(a, b) { return a + Math.random() * (b - a); }

  // Eigenschwingungen des Bretts (Holzplatte auf dem Tisch): Frequenz, Abklingzeit, Gewicht
  var BRETT = [
    [188, 0.042, 0.5], [259, 0.040, 0.8], [338, 0.036, 1.0], [421, 0.033, 0.95],
    [517, 0.029, 0.85], [626, 0.025, 0.7], [744, 0.021, 0.55], [879, 0.018, 0.4],
    [1038, 0.014, 0.32], [1226, 0.011, 0.26], [1452, 0.0085, 0.2], [1718, 0.007, 0.16],
    [2046, 0.0058, 0.12], [2475, 0.0048, 0.09]
  ];
  // Modenform-Indizes (m, n) für die Lageabhängigkeit
  var FORM = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1], [1, 3], [3, 2], [2, 3], [3, 3], [4, 2], [2, 4], [4, 3], [3, 4], [5, 2]];
  // Eigenschwingungen einer Figur (gedrechseltes Holz mit Bleigewicht)
  var FIGUR = [[1180, 0.011, 1.0], [1730, 0.0085, 0.75], [2460, 0.0065, 0.55], [3350, 0.0048, 0.36], [4480, 0.0035, 0.2]];
  var KLICK = 2.2;
  // Größe je Figurtyp (1 Bauer … 6 König): tiefer und schwerer, je größer
  var GROESSE = { 1: 1.16, 2: 1.0, 3: 0.98, 4: 1.0, 5: 0.9, 6: 0.86 };
  var GEWICHT = { 1: 0.8, 2: 0.95, 3: 0.95, 4: 1.05, 5: 1.12, 6: 1.15 };

  function init() {
    if (ac) { return true; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { return false; }
    try { ac = new AC(); } catch (e) { ac = null; return false; }

    // Sicherheitsbegrenzer, damit nichts übersteuert
    var begrenzer = ac.createDynamicsCompressor();
    begrenzer.threshold.value = -10; begrenzer.knee.value = 6; begrenzer.ratio.value = 8;
    begrenzer.attack.value = 0.002; begrenzer.release.value = 0.12;
    begrenzer.connect(ac.destination);

    master = ac.createGain();
    master.gain.value = tonAn ? LAUT : 0;
    master.connect(begrenzer);

    trocken = ac.createGain();
    trocken.connect(master);

    // kleiner Raum: kurze, dunkle Nachhallfahne (Zimmer mit Möbeln)
    var hall = ac.createConvolver(), sr = ac.sampleRate, len = Math.round(sr * 0.32);
    var imp = ac.createBuffer(2, len, sr);
    for (var k = 0; k < 2; k++) {
      var d = imp.getChannelData(k), tp = 0;
      for (var i = 0; i < len; i++) {
        var t = i / sr;
        tp += ((Math.random() * 2 - 1) - tp) * 0.35;          // dunkles Rauschen
        d[i] = tp * Math.exp(-t / 0.075) * (t < 0.004 ? t / 0.004 : 1);
      }
      // frühe Reflexionen (Tisch, Wand)
      [[0.0062, 0.5], [0.011, 0.34], [0.0175, 0.22], [0.026, 0.14]].forEach(function (r) {
        var j = Math.round((r[0] + k * 0.0009) * sr);
        if (j < len) { d[j] += r[1]; }
      });
    }
    hall.buffer = imp;
    raumEin = ac.createGain();
    raumEin.gain.value = 0.16;
    var raumFilter = ac.createBiquadFilter();
    raumFilter.type = 'lowpass'; raumFilter.frequency.value = 2800;
    raumEin.connect(raumFilter); raumFilter.connect(hall); hall.connect(master);
    return true;
  }

  function bereit() { return ac && tonAn && ac.state === 'running'; }

  // ------------------------------------------------------------ Synthese

  // Lage (−1…1) auf dem Brett → Gewichte der Brettmoden
  function lageGewichte(lx, lz) {
    var u = (lx + 1) / 2, v = (lz + 1) / 2;
    return FORM.map(function (mn) {
      var a = Math.cos(mn[0] * Math.PI * u), b = Math.cos(mn[1] * Math.PI * v);
      return 0.4 + 0.6 * Math.abs(a * b);
    });
  }

  /*
   * Ein Aufprall als Puffer.
   * o.brett   Anregung des Bretts (0…1.5)
   * o.figur   Anregung der Figur (0…1.5)
   * o.haerte  Härte des Stoßes (Filz ≈ 0.45, Holz auf Holz ≈ 1)
   * o.groesse Frequenzfaktor der Figur, o.lage [x, z] in −1…1, o.tisch Tischanteil
   */
  function aufprall(o) {
    var sr = ac.sampleRate, dauer = 0.2, n = Math.round(sr * dauer);
    var puf = ac.createBuffer(1, n, sr), d = puf.getChannelData(0);
    var haerte = o.haerte, tc = 0.0003 + 0.0016 * (1 - haerte), gew = lageGewichte(o.lage[0], o.lage[1]);
    var verstimmt = zufall(0.975, 1.025), daempf = zufall(0.9, 1.1);
    // weicher Stoß (Filz) regt hohe Moden schwächer an
    var fc = 450 + 3200 * haerte;
    function neigung(f) { var x = f / fc; return 1 / (1 + x * x); }
    var moden = [];
    BRETT.forEach(function (m, k) {
      var f = m[0] * verstimmt * zufall(0.99, 1.01);
      moden.push([f, m[1] * daempf, m[2] * gew[k] * o.brett * neigung(f) * zufall(0.8, 1.2)]);
    });
    var gr = o.groesse * zufall(0.96, 1.04);
    FIGUR.forEach(function (m) {
      var f = m[0] * gr * zufall(0.97, 1.03);
      moden.push([f, m[1] * zufall(0.85, 1.15), m[2] * o.figur * (0.2 + 0.8 * haerte) * KLICK]);
    });
    if (o.tisch) { moden.push([zufall(68, 78), 0.045, o.tisch * 0.9]); }
    var anstieg = Math.max(0.00025, tc * 0.45);
    for (var k = 0; k < moden.length; k++) {
      var f = moden[k][0], tau = moden[k][1], a = moden[k][2];
      if (a < 0.002) { continue; }
      var w = 2 * Math.PI * f / sr, phase = Math.random() * 0.4;
      var ende = Math.min(n, Math.round(tau * 7 * sr));
      // Rekursiver Oszillator (schnell und genau genug)
      var c = 2 * Math.cos(w), y1 = Math.sin(phase - w), y2 = Math.sin(phase - 2 * w);
      var abkl = Math.exp(-1 / (tau * sr)), huell = 1;
      for (var i = 0; i < ende; i++) {
        var y = c * y1 - y2; y2 = y1; y1 = y;
        var t = i / sr;
        d[i] += a * huell * y * (t < anstieg ? t / anstieg : 1);
        huell *= abkl;
      }
    }
    // Kontaktrauschen: ein Hauch Reibung/Knack, bei Filz dumpf, bei Holz hell
    var rl = Math.round(sr * Math.max(0.0012, tc * 1.6)), lp = 0, hp = 0, alt = 0;
    var hell = 0.2 + 0.6 * haerte, rLaut = (o.figur * 0.5 + o.brett * 0.12) * (0.12 + 0.5 * haerte);
    for (i = 0; i < rl && i < n; i++) {
      var x = Math.random() * 2 - 1;
      lp += (x - lp) * hell;
      hp = lp - alt; alt = lp;
      var e = Math.sin(Math.PI * i / rl);
      d[i] += (hp * 0.7 + lp * 0.3) * rLaut * e;
    }
    // auf eine Spitze normieren, dann Lautstärke setzen
    var spitze = 0;
    for (i = 0; i < n; i++) { spitze = Math.max(spitze, Math.abs(d[i])); }
    var ziel = o.laut / (spitze || 1);
    for (i = 0; i < n; i++) { d[i] *= ziel; }
    // weich ausblenden
    var aus = Math.round(sr * 0.02);
    for (i = 0; i < aus; i++) { d[n - 1 - i] *= i / aus; }
    return puf;
  }

  function abspielen(puf, pan, verz, raum) {
    var t0 = ac.currentTime + (verz || 0);
    var src = ac.createBufferSource();
    src.buffer = puf;
    var kette = src;
    if (pan && ac.createStereoPanner) {
      var p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      src.connect(p);
      kette = p;
    }
    kette.connect(trocken);
    var rg = ac.createGain();
    rg.gain.value = raum === undefined ? 1 : raum;
    kette.connect(rg); rg.connect(raumEin);
    src.start(t0);
  }

  // Lage des Feldes (0x88) für Panorama und Klangfarbe
  function lageVon(sq) {
    if (sq === undefined || sq === null || sq < 0) { return [zufall(-0.3, 0.3), zufall(-0.3, 0.3)]; }
    return [((sq & 7) - 3.5) / 3.5, ((sq >> 4) - 3.5) / 3.5];
  }
  function panVon(sq) { return sq === undefined || sq === null || sq < 0 ? 0 : ((sq & 7) - 3.5) / 3.5 * 0.3; }

  // ------------------------------------------------------------ Geräusche

  // Figur aufsetzen; staerke ≈ 1 normal, höher bei Schach oder energischem Zug
  function setzen(sq, typ, staerke, verz) {
    typ = typ || 1; staerke = staerke || 1;
    var g = GEWICHT[typ] || 1, s = staerke * zufall(0.88, 1.08);
    abspielen(aufprall({
      brett: 1.0 * g, figur: 0.5 + 0.15 * s, haerte: Math.min(0.7, 0.33 + 0.14 * s), groesse: GROESSE[typ] || 1,
      lage: lageVon(sq), tisch: 0.12 * g * s, laut: 0.2 * Math.min(1.6, s * g)
    }), panVon(sq), verz);
  }

  var S = {
    setzen: function (sq, typ, staerke) { setzen(sq, typ, staerke); },
    // Figur leise zurückstellen (Abwahl, Zurücknehmen, Blättern)
    zurueck: function (sq, typ, verz) { setzen(sq, typ, 0.55, verz); },
    // Anheben: Filz löst sich vom Holz, kaum hörbar
    abheben: function (sq) {
      abspielen(aufprall({ brett: 0.12, figur: 0.05, haerte: 0.05, groesse: 1, lage: lageVon(sq), tisch: 0, laut: 0.022 }), panVon(sq), 0, 0.4);
    },
    // Schlagen: die Figuren berühren sich kurz (Holz auf Holz), dann setzt der Schläger auf
    schlagen: function (sq, typ, opferTyp) {
      var gr = GROESSE[opferTyp] || 1;
      abspielen(aufprall({ brett: 0.08, figur: 1.0, haerte: 1, groesse: gr * 1.05, lage: lageVon(sq), tisch: 0, laut: 0.07 }), panVon(sq), 0, 0.6);
      setzen(sq, typ, 1.25, 0.032);
    },
    // Rochade: König und Turm setzen nacheinander auf (Felder werden einzeln gemeldet)
    rochade: function (sq, typ) { setzen(sq, typ, 0.9); },
    // Umwandlung: die neue Figur wird auf das Feld gestellt
    umwandlung: function (sq, typ) { setzen(sq, typ || 5, 1.05); },
    // König fällt um: harter Aufschlag der Seite, zwei kleine Nachprellen, kurzes Rollen
    umfallen: function (sq, typ) {
      var lage = lageVon(sq), pan = panVon(sq), gr = GROESSE[typ || 6] || 0.86;
      abspielen(aufprall({ brett: 1.25, figur: 0.9, haerte: 0.8, groesse: gr, lage: lage, tisch: 0.3, laut: 0.24 }), pan, 0);
      abspielen(aufprall({ brett: 0.7, figur: 0.7, haerte: 0.85, groesse: gr * 1.02, lage: lage, tisch: 0.08, laut: 0.09 }), pan, 0.085);
      abspielen(aufprall({ brett: 0.5, figur: 0.6, haerte: 0.85, groesse: gr * 1.03, lage: lage, tisch: 0, laut: 0.045 }), pan, 0.14);
      abspielen(aufprall({ brett: 0.35, figur: 0.5, haerte: 0.8, groesse: gr * 1.04, lage: lage, tisch: 0, laut: 0.022 }), pan, 0.178);
    },
    // Aufstellen der Figuren zu Beginn: weiches Aufsetzen
    aufstellen: function (sq, typ) { setzen(sq, typ, zufall(0.5, 0.7)); }
  };

  // ------------------------------------------------------------ Schnittstelle

  FS.klang = {
    entsperren: function () {
      if (!init()) { return; }
      if (ac.state === 'suspended') { ac.resume(); }
    },
    ton: function (an) {
      tonAn = !!an;
      if (master) { master.gain.setTargetAtTime(tonAn ? LAUT : 0, ac.currentTime, 0.05); }
    },
    tonAn: function () { return tonAn; },
    // frühere Schnittstelle (Musik, Spannung) gibt es nicht mehr
    musik: function () {},
    spannung: function () {},
    spiele: function (name) {
      if (!bereit() || !S[name]) { return; }
      try { S[name].apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { /* Ton ist Kür */ }
    },
    panFuer: panVon
  };

  // auch im Hintergrund-Tab sauber pausieren
  if (root.document) {
    root.document.addEventListener('visibilitychange', function () {
      if (!ac) { return; }
      if (root.document.hidden) { ac.suspend(); } else if (tonAn) { ac.resume(); }
    });
  }

})(typeof window !== 'undefined' ? window : globalThis);
