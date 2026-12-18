/*
 * Figuren: eigene Staunton-Silhouetten als Pfade und daraus gerenderte Sprites.
 *
 * Bauer, Läufer, Turm, Dame und König sind Drehkörper: Die rechte Hälfte des
 * Umrisses wird beschrieben und gespiegelt. Der Springer hat einen eigenen
 * Pfad. Koordinaten in Entwurfseinheiten (König 100 hoch), y wächst nach unten.
 *
 * Je Thema und Farbe entsteht ein Sprite mit Zylinderschattierung, Glanzlicht,
 * Kontur und (bei leuchtenden Themen) Schein. Dazu eine weiße Silhouette für
 * Trefferblitze und ein weicher Schein für die Auswahl.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  var PAD = 12;               // Rand für Kontur und Schein (Einheiten)
  var BREITE = 70;            // Breite des Entwurfsrahmens (Einheiten)

  function z(v) { return Math.round(v * 100) / 100; }

  function segText(s, spiegel, ziel) {
    var m = spiegel ? -1 : 1;
    switch (s[0]) {
      case 'L': return 'L' + z(m * ziel[0]) + ' ' + z(ziel[1]);
      case 'Q': return 'Q' + z(m * s[1]) + ' ' + z(s[2]) + ' ' + z(m * ziel[0]) + ' ' + z(ziel[1]);
      case 'C':
        return spiegel
          ? 'C' + z(-s[3]) + ' ' + z(s[4]) + ' ' + z(-s[1]) + ' ' + z(s[2]) + ' ' + z(-ziel[0]) + ' ' + z(ziel[1])
          : 'C' + z(s[1]) + ' ' + z(s[2]) + ' ' + z(s[3]) + ' ' + z(s[4]) + ' ' + z(ziel[0]) + ' ' + z(ziel[1]);
      case 'A': return 'A' + z(s[1]) + ' ' + z(s[1]) + ' 0 0 ' + s[2] + ' ' + z(m * ziel[0]) + ' ' + z(ziel[1]);
    }
    return '';
  }

  function endpunkt(s) { return [s[s.length - 2], s[s.length - 1]]; }

  // Segmente vorwärts (ohne M)
  function vorwaerts(segs) {
    return segs.map(function (s) { return segText(s, false, endpunkt(s)); }).join('');
  }

  // Dieselben Segmente gespiegelt und rückwärts durchlaufen
  function spiegelRueck(start, segs) {
    var punkte = [start];
    segs.forEach(function (s) { punkte.push(endpunkt(s)); });
    var d = '';
    for (var i = segs.length - 1; i >= 0; i--) {
      var s = segs[i];
      if (s[0] === 'C') {
        d += 'C' + z(-s[3]) + ' ' + z(s[4]) + ' ' + z(-s[1]) + ' ' + z(s[2]) + ' ' + z(-punkte[i][0]) + ' ' + z(punkte[i][1]);
      } else {
        d += segText(s, true, punkte[i]);
      }
    }
    return d;
  }

  // Sockel: vom Ansatz des Körpers (26·s, H−15) bis zur Mitte unten
  function sockel(s, H) {
    return [
      ['L', 28 * s, H - 14.5],
      ['Q', 31 * s, H - 13.5, 28.5 * s, H - 11.5],
      ['L', 27 * s, H - 10.5],
      ['L', 30 * s, H - 9.5],
      ['Q', 33 * s, H - 8.5, 32.5 * s, H - 6],
      ['L', 32.5 * s, H - 2.5],
      ['Q', 32.5 * s, H, 29.5 * s, H],
      ['L', 0, H]
    ];
  }

  function drehkoerper(oben, s, H) {
    var segs = oben.concat(sockel(s, H));
    return 'M0 0' + vorwaerts(segs) + spiegelRueck([0, 0], segs) + 'Z';
  }

  var FORMEN = {};

  // Bauer
  FORMEN[1] = {
    hoehe: 58,
    pfad: drehkoerper([
      ['A', 11, 1, 6.6, 19.8],
      ['L', 7, 21.5],
      ['L', 12.5, 22.5],
      ['Q', 15.5, 24, 12.5, 25.5],
      ['L', 8, 26.5],
      ['C', 8.5, 34, 13, 40.5, 26 * 0.84, 43]
    ], 0.84, 58),
    extra: [],
    details: ['M-12 24 L12 24', 'M-21 46 Q0 49 21 46']
  };

  // Turm
  FORMEN[4] = {
    hoehe: 66,
    pfad: drehkoerper([
      ['L', 4.5, 0], ['L', 4.5, 6], ['L', 9, 6], ['L', 9, 0], ['L', 20, 0],
      ['L', 20, 11],
      ['Q', 20, 13, 17.5, 14],
      ['L', 15.5, 16],
      ['L', 15.5, 18],
      ['C', 16, 30, 16.5, 41, 18, 46],
      ['Q', 20.5, 49.5, 26 * 0.97, 51]
    ], 0.97, 66),
    extra: [],
    details: ['M-18 11.5 L18 11.5', 'M-15.5 17 L15.5 17', 'M-18 46 Q0 48 18 46', 'M-24 54 Q0 57 24 54']
  };

  // Läufer
  FORMEN[3] = {
    hoehe: 84,
    pfad: drehkoerper([
      ['A', 4.5, 1, 2.83, 8],
      ['L', 2.6, 9],
      ['C', 10, 12.5, 14, 19, 14, 26],
      ['C', 14, 32, 11, 36, 8, 38],
      ['L', 13, 39],
      ['Q', 16.5, 40.5, 13, 42],
      ['L', 9, 43],
      ['C', 9.5, 55, 14, 64.5, 26 * 0.92, 69]
    ], 0.92, 84),
    extra: [],
    details: ['M-11 40.5 L11 40.5', 'M-22 72 Q0 75 22 72'],
    schlitz: 'M-5.5 28 L6 16.5'
  };

  // Dame
  FORMEN[5] = {
    hoehe: 92,
    pfad: drehkoerper([
      ['A', 4.8, 1, 2.65, 8.8],
      ['L', 3.5, 14],
      ['L', 8.5, 9.5],
      ['L', 11.5, 15.5],
      ['L', 17.5, 9],
      ['C', 16.5, 18, 13, 26, 10.5, 32],
      ['L', 14.5, 33],
      ['Q', 18, 34.5, 14.5, 36],
      ['L', 10.5, 37],
      ['C', 11, 57, 16, 72, 26, 77]
    ], 1, 92),
    extra: [[8.5, 8.6, 2.5], [17.5, 8.2, 2.6], [-8.5, 8.6, 2.5], [-17.5, 8.2, 2.6]],
    details: ['M-12.5 27 Q0 30 12.5 27', 'M-12 34.5 L12 34.5', 'M-24 80 Q0 83 24 80']
  };

  // König
  FORMEN[6] = {
    hoehe: 100,
    pfad: drehkoerper([
      ['L', 2.6, 0], ['L', 2.6, 4.5], ['L', 7.2, 4.5], ['L', 7.2, 9.3], ['L', 2.6, 9.3],
      ['L', 2.6, 14.5],
      ['L', 6, 15.5],
      ['C', 12, 16, 16.5, 18.5, 16, 23],
      ['C', 15.5, 30, 12.5, 35, 11, 39],
      ['L', 15, 40],
      ['Q', 18.5, 41.5, 15, 43],
      ['L', 11, 44],
      ['C', 11.5, 64, 16, 79, 26, 85]
    ], 1, 100),
    extra: [],
    details: ['M-15.5 23.5 Q0 26.5 15.5 23.5', 'M-13.5 31 Q0 33.5 13.5 31', 'M-12.5 41.5 L12.5 41.5', 'M-24 88 Q0 91 24 88']
  };

  // Springer (blickt nach links)
  (function () {
    var H = 80, s = 0.95, j = 26 * s;
    var sock = sockel(s, H);
    var d = 'M' + z(-j) + ' ' + (H - 15) +
      'C-27 59 -25 53 -19 49' +
      'C-14 46 -11 45 -11 42' +
      'C-15 41 -21 42 -25 40.5' +
      'Q-30 38.5 -29.5 34' +
      'C-29 30.5 -28 28.5 -25 26' +
      'C-19 21 -13 15 -8 9' +
      'L-6 1.5 L-1.5 6 L3 0' +
      'Q7 8 11 11' +
      'C22 20 29 38 27 52' +
      'Q26 60 ' + z(j) + ' ' + (H - 15) +
      vorwaerts(sock) + spiegelRueck([j, H - 15], sock) + 'Z';
    FORMEN[2] = {
      hoehe: H,
      pfad: d,
      extra: [],
      details: ['M-27 38.5 Q-24 37.5 -21.5 38.5', 'M-11 42 Q-17 36 -15 29', 'M7 10 Q20 22 23 44', 'M-22 68 Q0 71 22 68'],
      auge: [-13.5, 21, 2.3, 1.7],
      nuester: [-26.2, 32.5, 1.3],
      maehne: 'M9 12 Q15 15 14 20 M15 21 Q21 26 19 31 M20 32 Q25 38 23 44'
    };
  })();

  // Weltmaßstab: Entwurfseinheiten je Feld (König ≈ 1,25 Felder hoch)
  var EINHEIT = 0.0125;

  var pfadCache = {};
  function pfad2d(typ) {
    if (!pfadCache[typ]) { pfadCache[typ] = new Path2D(FORMEN[typ].pfad); }
    return pfadCache[typ];
  }

  function zeichneSilhouette(ctx, typ) {
    var f = FORMEN[typ];
    ctx.fill(pfad2d(typ));
    f.extra.forEach(function (k) { ctx.beginPath(); ctx.arc(k[0], k[1], k[2], 0, Math.PI * 2); ctx.fill(); });
  }

  function leinwand(b, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(b)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  function mische(hex, anteil, mitHex) {
    var a = parseInt(hex.slice(1), 16), b = parseInt((mitHex || '#ffffff').slice(1), 16);
    var r = (a >> 16) & 255, g = (a >> 8) & 255, bl = a & 255;
    var r2 = (b >> 16) & 255, g2 = (b >> 8) & 255, b2 = b & 255;
    r = Math.round(r + (r2 - r) * anteil); g = Math.round(g + (g2 - g) * anteil); bl = Math.round(bl + (b2 - bl) * anteil);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  // Ein Sprite rendern: Kanten in px je Einheit `k`
  function baueSprite(typ, farbe, thema, k) {
    var f = FORMEN[typ], st = farbe === 0 ? thema.weiss : thema.schwarz;
    var W = (BREITE + 2 * PAD) * k, Hh = (f.hoehe + 2 * PAD) * k;
    var ox = (BREITE / 2 + PAD) * k, oy = PAD * k;

    // 1) Körper mit Schattierung
    var a = leinwand(W, Hh), ca = a.getContext('2d');
    ca.setTransform(k, 0, 0, k, ox, oy);
    ca.fillStyle = st.koerper;
    zeichneSilhouette(ca, typ);
    ca.globalCompositeOperation = 'source-atop';
    var hell = farbe === 0;
    var g = ca.createLinearGradient(-34, 0, 34, 0);
    g.addColorStop(0, 'rgba(0,0,0,' + (hell ? 0.42 : 0.55) + ')');
    g.addColorStop(0.16, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.3, 'rgba(255,255,255,' + (0.22 + st.glanz * 0.25) + ')');
    g.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    g.addColorStop(0.68, 'rgba(0,0,0,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,' + (hell ? 0.5 : 0.62) + ')');
    ca.fillStyle = g;
    ca.fillRect(-40, -5, 80, f.hoehe + 10);
    var gv = ca.createLinearGradient(0, 0, 0, f.hoehe);
    gv.addColorStop(0, 'rgba(255,255,255,0.18)');
    gv.addColorStop(0.55, 'rgba(255,255,255,0)');
    gv.addColorStop(0.86, 'rgba(0,0,0,0.12)');
    gv.addColorStop(1, 'rgba(0,0,0,0.38)');
    ca.fillStyle = gv;
    ca.fillRect(-40, -5, 80, f.hoehe + 10);
    // Glanzstreifen
    var gs = ca.createLinearGradient(-15, 0, -6, 0);
    gs.addColorStop(0, 'rgba(255,255,255,0)');
    gs.addColorStop(0.5, 'rgba(255,255,255,' + st.glanz * 0.75 + ')');
    gs.addColorStop(1, 'rgba(255,255,255,0)');
    ca.fillStyle = gs;
    ca.fillRect(-15, -5, 9, f.hoehe + 10);
    // Randlicht in der Leuchtfarbe
    if (st.leuchten) {
      var gr = ca.createLinearGradient(-34, 0, 34, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.8, 'rgba(0,0,0,0)');
      gr.addColorStop(1, st.leuchten);
      ca.globalAlpha = hell ? 0.35 : 0.6;
      ca.fillStyle = gr;
      ca.fillRect(-40, -5, 80, f.hoehe + 10);
      ca.globalAlpha = 1;
    }
    // Details: Rillen, Schlitz, Auge
    ca.lineCap = 'round'; ca.lineJoin = 'round';
    ca.strokeStyle = hell ? 'rgba(40,20,10,0.35)' : 'rgba(0,0,0,0.55)';
    ca.lineWidth = 1.3;
    f.details.forEach(function (d) { ca.stroke(new Path2D(d)); });
    ca.strokeStyle = hell ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)';
    ca.lineWidth = 0.8;
    ca.save(); ca.translate(0, 1.2);
    f.details.forEach(function (d) { ca.stroke(new Path2D(d)); });
    ca.restore();
    if (f.schlitz) {
      ca.strokeStyle = st.kontur; ca.lineWidth = 2.6;
      ca.stroke(new Path2D(f.schlitz));
    }
    if (f.maehne) {
      ca.strokeStyle = hell ? 'rgba(40,20,10,0.4)' : 'rgba(0,0,0,0.6)';
      ca.lineWidth = 1.4;
      ca.stroke(new Path2D(f.maehne));
    }
    if (f.auge) {
      ca.fillStyle = st.kontur;
      ca.beginPath(); ca.ellipse(f.auge[0], f.auge[1], f.auge[2], f.auge[3], -0.4, 0, Math.PI * 2); ca.fill();
      ca.fillStyle = 'rgba(255,255,255,0.8)';
      ca.beginPath(); ca.arc(f.auge[0] - 0.7, f.auge[1] - 0.5, 0.6, 0, Math.PI * 2); ca.fill();
      ca.fillStyle = st.kontur;
      ca.beginPath(); ca.arc(f.nuester[0], f.nuester[1], f.nuester[2], 0, Math.PI * 2); ca.fill();
    }

    // 2) Silhouette (für Kontur, Blitz und Schein)
    var sil = leinwand(W, Hh), cs = sil.getContext('2d');
    cs.setTransform(k, 0, 0, k, ox, oy);
    cs.fillStyle = '#ffffff';
    zeichneSilhouette(cs, typ);

    var kontur = leinwand(W, Hh), ck = kontur.getContext('2d');
    ck.drawImage(sil, 0, 0);
    ck.globalCompositeOperation = 'source-in';
    ck.fillStyle = st.kontur;
    ck.fillRect(0, 0, W, Hh);

    // 3) Endgültiges Sprite: Schein, Kontur (Dilatation), Körper
    var b = leinwand(W, Hh), cb = b.getContext('2d');
    if (st.leuchten && st.leuchtStaerke > 0) {
      cb.save();
      cb.shadowColor = st.leuchten;
      cb.shadowBlur = 9 * k;
      cb.globalAlpha = st.leuchtStaerke;
      cb.drawImage(kontur, 0, 0);
      cb.drawImage(kontur, 0, 0);
      cb.restore();
    }
    var r = 1.9 * k;
    for (var w = 0; w < 16; w++) {
      var t = w / 16 * Math.PI * 2;
      cb.drawImage(kontur, Math.cos(t) * r, Math.sin(t) * r);
    }
    cb.drawImage(a, 0, 0);

    // Schein für die Auswahl
    var schein = leinwand(W, Hh), cg = schein.getContext('2d');
    cg.save();
    cg.shadowColor = thema.mark.auswahl;
    cg.shadowBlur = 10 * k;
    cg.shadowOffsetX = 10000;
    cg.drawImage(sil, -10000, 0);
    cg.drawImage(sil, -10000, 0);
    cg.restore();

    return {
      bild: b, silhouette: sil, schein: schein,
      breite: W, hoehe: Hh, k: k,
      // Ankerpunkt: Mitte unten der Figur im Sprite (px)
      ankerX: ox, ankerY: oy + f.hoehe * k,
      // Weltgröße
      weltHoehe: (f.hoehe + 2 * PAD) * EINHEIT,
      weltBreite: (BREITE + 2 * PAD) * EINHEIT,
      figurHoehe: f.hoehe * EINHEIT
    };
  }

  var spriteCache = {};
  var K_STANDARD = 3.2;

  function sprite(typ, farbe, themaId) {
    var schluessel = themaId + ':' + farbe + ':' + typ;
    if (!spriteCache[schluessel]) {
      spriteCache[schluessel] = baueSprite(typ, farbe, FS.themen[themaId], K_STANDARD);
    }
    return spriteCache[schluessel];
  }

  var bildCache = {};
  // Kleines Bild (data-URL) für Menüs und die Liste geschlagener Figuren
  function bildUrl(typ, farbe, themaId) {
    // Mit 3D-Darstellung: Bild aus dem echten Modell
    if (FS.szene3d && FS.szene3d.aktiv() && FS.grafik && FS.grafik.gl && FS.grafik.gl()) {
      var url = FS.szene3d.bildUrl(typ, farbe, themaId);
      if (url) { return url; }
    }
    var schluessel = themaId + ':' + farbe + ':' + typ;
    if (!bildCache[schluessel]) {
      var sp = sprite(typ, farbe, themaId);
      var c = leinwand(96, 96), cc = c.getContext('2d');
      var hoehe = 100 + 2 * PAD, sk = 92 / (hoehe * sp.k);
      var b = sp.breite * sk, h = sp.hoehe * sk;
      cc.drawImage(sp.bild, (96 - b) / 2, 96 - h - 2, b, h);
      bildCache[schluessel] = c.toDataURL('image/png');
    }
    return bildCache[schluessel];
  }

  // Ist der Punkt (in Sprite-Pixeln) auf der Figur?
  function trifft(sp, typ, x, y) {
    var ctx = trefferCtx();
    var ox = sp.ankerX, oy = sp.ankerY - FORMEN[typ].hoehe * sp.k;
    var ux = (x - ox) / sp.k, uy = (y - oy) / sp.k;
    if (ctx.isPointInPath(pfad2d(typ), ux, uy)) { return true; }
    return FORMEN[typ].extra.some(function (e) { return (ux - e[0]) * (ux - e[0]) + (uy - e[1]) * (uy - e[1]) <= e[2] * e[2]; });
  }

  var tctx = null;
  function trefferCtx() {
    if (!tctx) { tctx = leinwand(2, 2).getContext('2d'); }
    return tctx;
  }

  // Splitter für zerbrechende Figuren: Fächer aus Dreiecken um einen Einschlagpunkt
  function splitter(sp, typ, anzahl, zufall) {
    zufall = zufall || Math.random;
    var f = FORMEN[typ], k = sp.k;
    var x0 = sp.ankerX - 34 * k, x1 = sp.ankerX + 34 * k;
    var y0 = sp.ankerY - f.hoehe * k, y1 = sp.ankerY;
    var cx = (x0 + x1) / 2 + (zufall() - 0.5) * 20 * k;
    var cy = y0 + (y1 - y0) * (0.35 + zufall() * 0.3);
    var n = anzahl || 12, winkel = [];
    for (var i = 0; i < n; i++) { winkel.push((i + zufall() * 0.7) / n * Math.PI * 2); }
    var R = Math.max(x1 - x0, y1 - y0);
    var res = [];
    for (i = 0; i < n; i++) {
      var a1 = winkel[i], a2 = winkel[(i + 1) % n] + (i === n - 1 ? Math.PI * 2 : 0);
      var am = (a1 + a2) / 2, rm = R * (0.25 + zufall() * 0.25);
      // zwei Teile je Sektor: innen und außen
      var innen = [[cx, cy], [cx + Math.cos(a1) * rm, cy + Math.sin(a1) * rm], [cx + Math.cos(am) * rm * 1.1, cy + Math.sin(am) * rm * 1.1], [cx + Math.cos(a2) * rm, cy + Math.sin(a2) * rm]];
      var aussen = [[cx + Math.cos(a1) * rm, cy + Math.sin(a1) * rm], [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R], [cx + Math.cos(a2) * R, cy + Math.sin(a2) * R], [cx + Math.cos(a2) * rm, cy + Math.sin(a2) * rm], [cx + Math.cos(am) * rm * 1.1, cy + Math.sin(am) * rm * 1.1]];
      [innen, aussen].forEach(function (poly) {
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, sx = 0, sy = 0;
        poly.forEach(function (p) {
          minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]);
          maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]);
          sx += p[0]; sy += p[1];
        });
        minX = Math.max(0, Math.floor(minX)); minY = Math.max(0, Math.floor(minY));
        maxX = Math.min(sp.breite, Math.ceil(maxX)); maxY = Math.min(sp.hoehe, Math.ceil(maxY));
        if (maxX - minX < 2 || maxY - minY < 2) { return; }
        var mx = sx / poly.length, my = sy / poly.length;
        var c = leinwand(maxX - minX, maxY - minY), cc = c.getContext('2d');
        cc.beginPath();
        poly.forEach(function (p, j) { if (j) { cc.lineTo(p[0] - minX, p[1] - minY); } else { cc.moveTo(p[0] - minX, p[1] - minY); } });
        cc.closePath();
        cc.clip();
        cc.drawImage(sp.bild, -minX, -minY);
        // leere Splitter verwerfen
        var daten = cc.getImageData(0, 0, c.width, c.height).data, sichtbar = 0;
        for (var q = 3; q < daten.length; q += 16) { if (daten[q] > 40) { sichtbar++; if (sichtbar > 6) { break; } } }
        if (sichtbar <= 6) { return; }
        res.push({ bild: c, dx: (minX + maxX) / 2 - sp.ankerX, dy: (minY + maxY) / 2 - sp.ankerY, mx: mx - sp.ankerX, my: my - sp.ankerY });
      });
    }
    return res;
  }

  function leeren() { spriteCache = {}; bildCache = {}; }

  FS.figuren = {
    FORMEN: FORMEN, EINHEIT: EINHEIT, PAD: PAD,
    sprite: sprite, bildUrl: bildUrl, trifft: trifft, splitter: splitter, leeren: leeren,
    pfad2d: pfad2d
  };
})(typeof window !== 'undefined' ? window : globalThis);
