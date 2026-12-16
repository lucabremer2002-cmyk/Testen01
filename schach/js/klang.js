/*
 * Klang: alle Geräusche werden mit der Web-Audio-API synthetisiert
 * (keine Audiodateien). Dazu eine ruhige, generative Hintergrundmusik.
 * Der Audiokontext startet erst nach der ersten Nutzeraktion.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  var ac = null, master = null, sfx = null, hallEin = null, musikBus = null, echo = null;
  var rauschPuffer = null;
  var tonAn = true, musikAn = false;
  var spannung = 0;

  function zufall(a, b) { return a + Math.random() * (b - a); }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function init() {
    if (ac) { return true; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { return false; }
    try { ac = new AC(); } catch (e) { ac = null; return false; }

    var komp = ac.createDynamicsCompressor();
    komp.threshold.value = -14; komp.knee.value = 12; komp.ratio.value = 4;
    komp.attack.value = 0.003; komp.release.value = 0.2;
    komp.connect(ac.destination);

    master = ac.createGain();
    master.gain.value = tonAn ? 0.8 : 0;
    master.connect(komp);

    sfx = ac.createGain();
    sfx.gain.value = 1;
    sfx.connect(master);

    // Hall aus abklingendem Rauschen
    var hall = ac.createConvolver(), len = Math.round(ac.sampleRate * 2.2);
    var imp = ac.createBuffer(2, len, ac.sampleRate);
    for (var k = 0; k < 2; k++) {
      var d = imp.getChannelData(k);
      for (var i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    }
    hall.buffer = imp;
    hallEin = ac.createGain();
    hallEin.gain.value = 0.32;
    hallEin.connect(hall);
    hall.connect(master);

    // Musik mit Echo
    musikBus = ac.createGain();
    musikBus.gain.value = 0;
    musikBus.connect(master);
    echo = ac.createDelay(1);
    echo.delayTime.value = 0.375;
    var rueck = ac.createGain();
    rueck.gain.value = 0.32;
    var echoFilter = ac.createBiquadFilter();
    echoFilter.type = 'lowpass'; echoFilter.frequency.value = 2200;
    echo.connect(echoFilter); echoFilter.connect(rueck); rueck.connect(echo);
    echoFilter.connect(musikBus);

    rauschPuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    var r = rauschPuffer.getChannelData(0);
    for (i = 0; i < r.length; i++) { r[i] = Math.random() * 2 - 1; }
    return true;
  }

  function bereit() { return ac && tonAn && ac.state === 'running'; }

  function panner(wert) {
    if (!wert || !ac.createStereoPanner) { return null; }
    var p = ac.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, wert));
    return p;
  }

  // Grundbaustein: Oszillator mit Hüllkurve
  function ton(f, dauer, o) {
    o = o || {};
    var ziel = o.bus || sfx;
    var t0 = ac.currentTime + (o.v || 0);
    var osc = ac.createOscillator();
    osc.type = o.typ || 'sine';
    osc.frequency.setValueAtTime(f, t0);
    if (o.ziel) { osc.frequency.exponentialRampToValueAtTime(o.ziel, t0 + (o.gleit || dauer)); }
    if (o.verstimmt) { osc.detune.value = o.verstimmt; }
    var g = ac.createGain();
    var a = o.a || 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.laut || 0.25, t0 + a);
    if (o.halten) { g.gain.setValueAtTime(o.laut || 0.25, t0 + a + o.halten); }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dauer);
    var kette = osc;
    if (o.filter) {
      var bq = ac.createBiquadFilter();
      bq.type = o.filter.typ || 'lowpass';
      bq.frequency.setValueAtTime(o.filter.f, t0);
      bq.Q.value = o.filter.q || 0.8;
      if (o.filter.ziel) { bq.frequency.exponentialRampToValueAtTime(o.filter.ziel, t0 + dauer); }
      osc.connect(bq);
      kette = bq;
    }
    if (o.vibrato) {
      var lfo = ac.createOscillator(), lg = ac.createGain();
      lfo.frequency.value = o.vibrato.f;
      lg.gain.value = o.vibrato.tiefe;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t0); lfo.stop(t0 + dauer + 0.05);
    }
    kette.connect(g);
    var pan = panner(o.pan);
    if (pan) { g.connect(pan); pan.connect(ziel); } else { g.connect(ziel); }
    if (o.hall) {
      var hg = ac.createGain();
      hg.gain.value = o.hall;
      g.connect(hg); hg.connect(hallEin);
    }
    if (o.echo && echo) {
      var eg = ac.createGain();
      eg.gain.value = o.echo;
      g.connect(eg); eg.connect(echo);
    }
    osc.start(t0);
    osc.stop(t0 + dauer + 0.05);
  }

  // Grundbaustein: gefiltertes Rauschen
  function rausch(dauer, o) {
    o = o || {};
    var t0 = ac.currentTime + (o.v || 0);
    var src = ac.createBufferSource();
    src.buffer = rauschPuffer;
    var bq = ac.createBiquadFilter();
    bq.type = o.typ || 'bandpass';
    bq.frequency.setValueAtTime(o.f || 1000, t0);
    bq.Q.value = o.q || 1;
    if (o.ziel) { bq.frequency.exponentialRampToValueAtTime(o.ziel, t0 + (o.gleit || dauer)); }
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.laut || 0.3, t0 + (o.a || 0.003));
    if (o.halten) { g.gain.setValueAtTime(o.laut || 0.3, t0 + (o.a || 0.003) + o.halten); }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dauer);
    src.connect(bq); bq.connect(g);
    var pan = panner(o.pan);
    if (pan) { g.connect(pan); pan.connect(o.bus || sfx); } else { g.connect(o.bus || sfx); }
    if (o.hall) {
      var hg = ac.createGain();
      hg.gain.value = o.hall;
      g.connect(hg); hg.connect(hallEin);
    }
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + dauer + 0.05);
  }

  // ------------------------------------------------------------ Geräusche

  var S = {
    // Figur setzt auf: hölzernes „Tock“
    zug: function (pan, schwer) {
      var f = zufall(0.92, 1.08);
      ton(170 * f, 0.16, { ziel: 80 * f, gleit: 0.12, laut: schwer ? 0.5 : 0.38, pan: pan, hall: 0.12 });
      rausch(0.07, { f: 1300 * f, q: 1.6, laut: 0.28, pan: pan });
      ton(620 * f, 0.05, { typ: 'triangle', laut: 0.06, pan: pan });
    },
    aufnehmen: function (pan) {
      ton(880, 0.07, { typ: 'triangle', laut: 0.07, ziel: 1250, pan: pan });
      rausch(0.04, { f: 4000, q: 2, laut: 0.05, pan: pan });
    },
    abwahl: function () { ton(700, 0.08, { typ: 'triangle', laut: 0.05, ziel: 480 }); },
    // Schlagen: Krachen, Wumms und bei großen Figuren ein metallisches Nachklingen
    schlag: function (wert, pan) {
      var w = Math.max(1, wert || 1), s = Math.min(1, 0.45 + w * 0.07);
      rausch(0.22 + w * 0.03, { typ: 'lowpass', f: 5200, ziel: 300, laut: 0.5 * s, pan: pan, hall: 0.25 });
      rausch(0.08, { f: 2500, q: 0.8, laut: 0.35 * s, pan: pan });
      ton(140, 0.3 + w * 0.03, { ziel: 38, gleit: 0.25, laut: 0.7 * s, pan: pan });
      if (w >= 3) {
        ton(zufall(560, 640), 0.9, { typ: 'triangle', laut: 0.07, verstimmt: 9, hall: 0.4, pan: pan, v: 0.01 });
        ton(zufall(880, 940), 0.7, { typ: 'sine', laut: 0.05, hall: 0.4, pan: pan, v: 0.01 });
      }
      if (w >= 5) {
        ton(55, 1.0, { ziel: 30, laut: 0.7, a: 0.01 });
        rausch(0.9, { typ: 'lowpass', f: 900, ziel: 80, laut: 0.35, v: 0.03, hall: 0.4 });
      }
    },
    schach: function () {
      ton(98, 0.35, { typ: 'sawtooth', laut: 0.16, filter: { f: 900, ziel: 200 } });
      ton(1046, 0.55, { typ: 'triangle', laut: 0.16, hall: 0.4, v: 0.02, vibrato: { f: 7, tiefe: 8 } });
      ton(1568, 0.45, { typ: 'sine', laut: 0.1, hall: 0.4, v: 0.05 });
      rausch(0.25, { f: 6000, q: 3, laut: 0.06, v: 0.02 });
    },
    rochade: function () {
      rausch(0.45, { f: 400, ziel: 2600, gleit: 0.3, q: 2.5, laut: 0.22, hall: 0.2 });
      ton(330, 0.3, { typ: 'triangle', ziel: 660, laut: 0.06 });
    },
    umwandlung: function () {
      [60, 64, 67, 72, 76, 79, 84].forEach(function (m, i) {
        ton(mtof(m + 12), 0.5, { typ: 'triangle', laut: 0.11, v: i * 0.06, hall: 0.5 });
        ton(mtof(m + 24), 0.35, { typ: 'sine', laut: 0.05, v: i * 0.06 + 0.02, hall: 0.5 });
      });
      rausch(1.1, { f: 7000, q: 1, laut: 0.07, a: 0.3, hall: 0.4 });
      ton(mtof(36), 1.2, { typ: 'sawtooth', laut: 0.1, filter: { f: 300, ziel: 2400 }, a: 0.2 });
    },
    sieg: function () {
      var t = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]];
      var zeiten = [0, 0.22, 0.44, 0.7], laengen = [0.24, 0.24, 0.3, 1.8];
      t.forEach(function (akk, i) {
        akk.forEach(function (m) {
          ton(mtof(m), laengen[i], { typ: 'sawtooth', laut: 0.07, v: zeiten[i], filter: { f: 2600, q: 1 }, hall: 0.4, a: 0.02, verstimmt: zufall(-6, 6) });
          ton(mtof(m), laengen[i], { typ: 'square', laut: 0.025, v: zeiten[i], filter: { f: 1800 }, hall: 0.3 });
        });
      });
      ton(mtof(36), 2.4, { typ: 'triangle', laut: 0.25, v: 0.7 });
      rausch(0.4, { typ: 'lowpass', f: 3000, ziel: 200, laut: 0.25, v: 0.7, hall: 0.3 });
    },
    niederlage: function () {
      // Posaune: wah wah wah waaah
      [[58, 0, 0.38], [57, 0.42, 0.38], [56, 0.84, 0.38], [55, 1.26, 1.4]].forEach(function (n, i) {
        ton(mtof(n[0] - 12), n[2], {
          typ: 'sawtooth', laut: 0.2, v: n[1], a: 0.04, filter: { f: 500, ziel: 1400, q: 4 },
          vibrato: i === 3 ? { f: 5.5, tiefe: 4 } : null, hall: 0.2
        });
      });
    },
    remis: function () {
      ton(mtof(67), 0.5, { typ: 'triangle', laut: 0.14, hall: 0.4 });
      ton(mtof(72), 0.9, { typ: 'triangle', laut: 0.14, v: 0.25, hall: 0.4 });
      ton(mtof(64), 0.9, { typ: 'sine', laut: 0.08, v: 0.25, hall: 0.4 });
    },
    illegal: function () {
      ton(150, 0.16, { typ: 'square', ziel: 90, laut: 0.08, filter: { f: 900 } });
      ton(140, 0.18, { typ: 'square', ziel: 85, laut: 0.06, v: 0.09, filter: { f: 700 } });
    },
    tick: function (dringend) {
      ton(dringend ? 2200 : 1700, 0.03, { typ: 'square', laut: 0.035, filter: { typ: 'highpass', f: 1200 } });
    },
    klick: function () { ton(1200, 0.045, { typ: 'triangle', laut: 0.05, ziel: 900 }); },
    erfolg: function () {
      [76, 79, 83, 88].forEach(function (m, i) {
        ton(mtof(m + 12), 0.9, { typ: 'sine', laut: 0.1, v: i * 0.08, hall: 0.6 });
        ton(mtof(m + 24), 0.5, { typ: 'triangle', laut: 0.03, v: i * 0.08, hall: 0.6 });
      });
    },
    brillant: function () {
      var penta = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
      for (var i = 0; i < 12; i++) {
        ton(mtof(penta[Math.floor(Math.random() * penta.length)] + 12), 0.6, { typ: 'sine', laut: 0.06, v: i * 0.045, hall: 0.7, echo: 0.3 });
      }
      ton(mtof(60), 1.6, { typ: 'triangle', laut: 0.08, a: 0.15, hall: 0.6 });
    },
    patzer: function () {
      ton(mtof(43), 0.9, { typ: 'sawtooth', laut: 0.13, filter: { f: 700, ziel: 160 }, hall: 0.3 });
      ton(mtof(44), 0.9, { typ: 'sawtooth', laut: 0.11, filter: { f: 700, ziel: 160 }, hall: 0.3 });
      ton(mtof(31), 1.0, { typ: 'sine', laut: 0.3 });
    },
    fehler: function () {
      ton(mtof(55), 0.35, { typ: 'triangle', laut: 0.1, ziel: mtof(50), hall: 0.2 });
    },
    gabel: function () {
      rausch(0.5, { f: 3200, q: 6, laut: 0.12, hall: 0.3 });
      ton(1900, 0.3, { typ: 'sawtooth', laut: 0.03, ziel: 2900, filter: { typ: 'highpass', f: 1500 } });
      ton(2400, 0.25, { typ: 'square', laut: 0.02, v: 0.08, ziel: 1700, filter: { typ: 'highpass', f: 1500 } });
    },
    geist: function () {
      ton(mtof(79), 1.0, { typ: 'sine', laut: 0.08, ziel: mtof(91), vibrato: { f: 6, tiefe: 18 }, hall: 0.6 });
      ton(mtof(74), 1.0, { typ: 'sine', laut: 0.06, v: 0.1, ziel: mtof(86), vibrato: { f: 5, tiefe: 14 }, hall: 0.6 });
    },
    intro: function () {
      rausch(1.4, { f: 200, ziel: 3500, gleit: 1.3, q: 1.5, laut: 0.2, a: 1.0, hall: 0.3 });
      ton(48, 1.6, { ziel: 32, laut: 0.75, v: 1.25, a: 0.01 });
      rausch(0.8, { typ: 'lowpass', f: 1800, ziel: 90, laut: 0.4, v: 1.25, hall: 0.5 });
      ton(mtof(57), 1.8, { typ: 'sawtooth', laut: 0.06, v: 1.25, filter: { f: 400, ziel: 2400 }, hall: 0.5 });
      ton(mtof(64), 1.8, { typ: 'sawtooth', laut: 0.05, v: 1.25, filter: { f: 400, ziel: 2400 }, hall: 0.5 });
    },
    aufprall: function (pan) {
      var f = zufall(0.85, 1.2);
      ton(140 * f, 0.12, { ziel: 70, laut: 0.22, pan: pan });
      rausch(0.05, { f: 1600 * f, q: 1.4, laut: 0.12, pan: pan });
    },
    knall: function () {
      ton(70, 0.5, { ziel: 35, laut: 0.35 });
      rausch(0.25, { typ: 'lowpass', f: 2400, ziel: 300, laut: 0.25, hall: 0.4 });
      for (var i = 0; i < 6; i++) { rausch(0.04, { typ: 'highpass', f: 4000, laut: 0.06, v: 0.15 + Math.random() * 0.5 }); }
    },
    wusch: function () { rausch(0.35, { f: 600, ziel: 2400, q: 2, laut: 0.12 }); },
    blitz: function () {
      rausch(0.6, { typ: 'highpass', f: 2500, laut: 0.12, hall: 0.3 });
      ton(60, 0.5, { typ: 'sawtooth', laut: 0.08, filter: { f: 400 } });
    },
    zeitknapp: function () {
      ton(mtof(81), 0.12, { typ: 'square', laut: 0.05, filter: { f: 3000 } });
      ton(mtof(81), 0.12, { typ: 'square', laut: 0.05, v: 0.16, filter: { f: 3000 } });
    },
    blase: function () { ton(520, 0.12, { typ: 'sine', ziel: 900, laut: 0.05 }); }
  };

  // ------------------------------------------------------------ Musik

  var AKKORDE = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  var musik = { timer: null, naechste: 0, schritt: 0 };
  var ACHTEL = 0.28;

  function musikNote(m, t0, dauer, o) {
    var v = t0 - ac.currentTime;
    if (v < 0) { return; }
    o.v = v; o.bus = musikBus;
    ton(mtof(m), dauer, o);
  }

  function planeMusik() {
    if (!ac || !musikAn) { return; }
    while (musik.naechste < ac.currentTime + 0.5) {
      var s = musik.schritt, takt = Math.floor(s / 16) % AKKORDE.length, akk = AKKORDE[takt];
      var t0 = musik.naechste;
      if (s % 16 === 0) {
        akk.forEach(function (m) {
          musikNote(m - 12, t0, 16 * ACHTEL + 0.6, { typ: 'sawtooth', laut: 0.035, a: 1.2, filter: { f: 500 + spannung * 900, q: 0.7 }, verstimmt: zufall(-8, 8), hall: 0.5 });
        });
        musikNote(akk[0] - 24, t0, 8 * ACHTEL, { typ: 'triangle', laut: 0.11, a: 0.05 });
        musikNote(akk[0] - 24, t0 + 8 * ACHTEL, 8 * ACHTEL, { typ: 'triangle', laut: 0.09, a: 0.05 });
      }
      var muster = [0, 2, 1, 2, 0, 2, 1, 2];
      if (s % 2 === 0 || Math.random() < 0.35) {
        var ok = akk[muster[s % 8]] + 12 + (Math.random() < 0.15 ? 12 : 0);
        musikNote(ok, t0, 0.5, { typ: 'triangle', laut: 0.045 + spannung * 0.02, echo: 0.6, hall: 0.3 });
      }
      if (spannung > 0.45 && s % 2 === 1) {
        var v = t0 - ac.currentTime;
        if (v >= 0) { rausch(0.04, { typ: 'highpass', f: 7000, laut: 0.03 * spannung, v: v, bus: musikBus }); }
      }
      musik.naechste += ACHTEL;
      musik.schritt++;
    }
  }

  function musikStarten() {
    if (!ac || musik.timer) { return; }
    musik.naechste = ac.currentTime + 0.1;
    musik.timer = setInterval(planeMusik, 120);
    musikBus.gain.cancelScheduledValues(ac.currentTime);
    musikBus.gain.setTargetAtTime(0.75, ac.currentTime, 0.8);
  }

  function musikStoppen() {
    if (!ac) { return; }
    if (musik.timer) { clearInterval(musik.timer); musik.timer = null; }
    musikBus.gain.cancelScheduledValues(ac.currentTime);
    musikBus.gain.setTargetAtTime(0, ac.currentTime, 0.3);
  }

  // ------------------------------------------------------------ Schnittstelle

  FS.klang = {
    entsperren: function () {
      if (!init()) { return; }
      if (ac.state === 'suspended') { ac.resume(); }
      if (musikAn) { musikStarten(); }
    },
    ton: function (an) {
      tonAn = !!an;
      if (master) { master.gain.setTargetAtTime(tonAn ? 0.8 : 0, ac.currentTime, 0.05); }
      if (!tonAn) { musikStoppen(); } else if (musikAn && ac) { musikStarten(); }
    },
    tonAn: function () { return tonAn; },
    musik: function (an) {
      musikAn = !!an;
      if (!ac) { return; }
      if (musikAn && tonAn) { musikStarten(); } else { musikStoppen(); }
    },
    spannung: function (w) { spannung = Math.max(0, Math.min(1, w)); },
    spiele: function (name) {
      if (!bereit() || !S[name]) { return; }
      try { S[name].apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { /* Audio ist Kür */ }
    },
    panFuer: function (sq) { return ((sq & 7) - 3.5) / 3.5 * 0.45; }
  };

  // auch im Hintergrund-Tab sauber pausieren
  if (root.document) {
    root.document.addEventListener('visibilitychange', function () {
      if (!ac) { return; }
      if (root.document.hidden) { ac.suspend(); } else if (tonAn) { ac.resume(); }
    });
  }

})(typeof window !== 'undefined' ? window : globalThis);
