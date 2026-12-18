/*
 * Grafik: Kamera, Projektion, Brett und Figuren auf dem Canvas.
 *
 * Welt: Das Brett liegt in der x-z-Ebene (y nach oben), ein Feld ist eine
 * Einheit, a1 liegt bei x = −3,5, z = +3,5 (Weiß sitzt auf der +z-Seite).
 * Die Kamera kreist um die Brettmitte (Gierwinkel, Neigung, Abstand). Die
 * Figuren sind aufrechte Sprites (Seitenansicht wie bei echten Figuren), die
 * bei der Draufsicht (2D) flach in die Feldmitte rücken.
 *
 * Mit WebGL2 zeichnet FS.szene3d Brett und Figuren als echte 3D-Modelle auf
 * eine eigene Leinwand unter dieser; hier bleiben dann nur Funken, Texte und
 * (in der Draufsicht) die Figurensymbole. Ohne WebGL2 ist das Brett eine
 * vorberechnete Textur, die in 10 × 10 Zellen per affinen Dreiecken
 * perspektivisch gezeichnet wird, und die Figuren sind Sprites.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PI = Math.PI;

  var B = 4.62;                 // halbe Kantenlänge mit Rahmen
  var DICKE = 0.32;             // Brettdicke
  var PITCH_3D = 50 * PI / 180, PITCH_2D = PI / 2;
  var DIST = 14;
  var NETZ = 10;                // Unterteilung der Brett-Textur

  var cv, ctx, dpr = 1, W = 1, H = 1;
  var themaId = 'neon', T = null;
  var kam = { yaw: 0, pitch: PITCH_3D, dist: DIST, zx: 0, zy: 0, zz: 0 };
  var tweens = [];
  var orbitTempo = 0;
  var parallax = { x: 0, y: 0, zielX: 0, zielY: 0, an: true };
  var ist3D = true;
  var zeit = 0, echtZeit = 0;

  // aktuelle Kamerabasis
  var K = { Rx: 1, Rz: 0, Ux: 0, Uy: 1, Uz: 0, Fx: 0, Fy: 0, Fz: -1, Cx: 0, Cy: 0, Cz: 0, focal: 1, cx: 0, cy: 0 };
  var wackel = { x: 0, y: 0, rot: 0 };

  var textur = null, texturSchluessel = '';
  var cache = null, cacheCtx = null, cacheSchluessel = '';

  var figuren = [];
  var naechsteId = 1;
  var hooks = { bild: [], boden: [], objekte: [], additiv: [], overlay: [] };

  var mark = { letzter: null, auswahl: -1, ziele: [], schach: -1, hover: -1, cursor: -1, pfeil: null, pfeil2: null };
  var abzeichen = null;
  var koordinatenAn = true;

  // 3D-Darstellung (WebGL2)
  var gl3d = false, glCv = null, glDpr = 1, glDprZiel = 1, glDprMax = 0, flach = 0;
  var messung = { summe: 0, n: 0, gut: 0 };

  // ------------------------------------------------------------ Hilfen

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function glatt(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  var EASE = {
    linear: function (t) { return t; },
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    aus: function (t) { return 1 - Math.pow(1 - t, 3); },
    ein: function (t) { return t * t * t; },
    zurueck: function (t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    sanft: function (t) { return 1 - Math.pow(1 - t, 2); }
  };

  function feldX(sq) { return (sq & 7) - 3.5; }
  function feldZ(sq) { return 3.5 - (sq >> 4); }

  function zufallsFolge(saat) {
    var s = saat | 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }

  // ------------------------------------------------------------ Kamera

  function basis(yaw, pitch, dist, zx, zy, zz, o) {
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    o.Rx = cy; o.Rz = -sy;
    o.Ux = -sy * sp; o.Uy = cp; o.Uz = -cy * sp;
    o.Fx = -sy * cp; o.Fy = -sp; o.Fz = -cy * cp;
    o.Cx = zx + dist * sy * cp; o.Cy = zy + dist * sp; o.Cz = zz + dist * cy * cp;
    return o;
  }

  var REF = {}, FIT = { f: 1, cx: 0, cy: 0 }, orbitMisch = 0;
  function berechneFit(pitch) {
    // Brett von vorn einpassen; beim Kreisen zusätzlich die Diagonale (45°) berücksichtigen
    fitFuer(0, pitch);
    var f0 = FIT.f, cx0 = FIT.cx, cy0 = FIT.cy;
    if (orbitMisch > 0.001) {
      fitFuer(PI / 4, pitch);
      var m = orbitMisch, f45 = Math.min(f0, FIT.f);
      K.focal = f0 + (f45 - f0) * m;
      K.cx = cx0 + (FIT.cx - cx0) * m;
      K.cy = cy0 + (FIT.cy - cy0) * m;
    } else {
      K.focal = f0; K.cx = cx0; K.cy = cy0;
    }
  }
  function fitFuer(yaw, pitch) {
    basis(yaw, pitch, DIST, 0, 0, 0, REF);
    var pkte = [
      [-B, 0, -B], [B, 0, -B], [-B, 0, B], [B, 0, B], [-B, -DICKE, B], [B, -DICKE, B],
      [-3.6, 1.35 * glatt((PI / 2 - pitch) / 0.6), -3.5], [3.6, 1.35 * glatt((PI / 2 - pitch) / 0.6), -3.5]
    ];
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pkte.forEach(function (p) {
      var vx = p[0] - REF.Cx, vy = p[1] - REF.Cy, vz = p[2] - REF.Cz;
      var xc = vx * REF.Rx + vz * REF.Rz;
      var yc = vx * REF.Ux + vy * REF.Uy + vz * REF.Uz;
      var zc = vx * REF.Fx + vy * REF.Fy + vz * REF.Fz;
      var sx = xc / zc, sy = -yc / zc;
      if (sx < minX) { minX = sx; } if (sx > maxX) { maxX = sx; }
      if (sy < minY) { minY = sy; } if (sy > maxY) { maxY = sy; }
    });
    var rand = Math.min(W, H) * 0.025;
    var f = Math.min((W - 2 * rand) / (maxX - minX), (H - 2 * rand) / (maxY - minY));
    FIT.f = f;
    FIT.cx = W / 2 - f * (minX + maxX) / 2;
    FIT.cy = H / 2 - f * (minY + maxY) / 2;
  }

  function aktualisiereKamera(dtReal) {
    // Tweens
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      tw.t += dtReal;
      var k = clamp(tw.t / tw.dauer, 0, 1), e = tw.ease(k);
      Object.keys(tw.ziel).forEach(function (n) { kam[n] = lerp(tw.start[n], tw.ziel[n], e); });
      if (tw.zusatz) { tw.zusatz(k, e); }
      if (k >= 1) { tweens.splice(i, 1); if (tw.fertig) { tw.fertig(); } }
    }
    if (orbitTempo) { kam.yaw += orbitTempo * dtReal; }
    orbitMisch += ((orbitTempo ? 1 : 0) - orbitMisch) * Math.min(1, dtReal * 1.5);
    var ziehX = parallax.an ? parallax.zielX : 0, ziehY = parallax.an ? parallax.zielY : 0;
    parallax.x += (ziehX - parallax.x) * Math.min(1, dtReal * 3);
    parallax.y += (ziehY - parallax.y) * Math.min(1, dtReal * 3);
    if (Math.abs(parallax.x - ziehX) < 1e-4) { parallax.x = ziehX; }
    if (Math.abs(parallax.y - ziehY) < 1e-4) { parallax.y = ziehY; }
    var yaw = kam.yaw + parallax.x * 0.035;
    // Hochkant oder kleine Fläche (Handy): steiler von oben schauen – das Brett wird größer
    // und die Höhe besser genutzt; auf breiten Flächen bleibt der flachere 3D-Blick.
    var hoch = clamp((H / W - 0.75) / 0.45, 0, 1), klein = clamp((620 - W) / 240, 0, 1);
    var basisPitch = kam.pitch + (PI / 2 - kam.pitch) * 0.42 * Math.max(hoch * 0.8, klein);
    var pitch = Math.min(PI / 2, basisPitch - parallax.y * 0.025);
    berechneFit(basisPitch);
    basis(yaw, pitch, kam.dist, kam.zx, kam.zy, kam.zz, K);
    K.yaw = yaw; K.pitch = pitch;
  }

  function kameraZu(ziel, dauer, ease, fertig, zusatz) {
    var start = {};
    Object.keys(ziel).forEach(function (n) { start[n] = kam[n]; });
    tweens = tweens.filter(function (t) {
      return !Object.keys(ziel).some(function (n) { return n in t.ziel; });
    });
    if (!dauer) {
      Object.keys(ziel).forEach(function (n) { kam[n] = ziel[n]; });
      if (fertig) { fertig(); }
      return;
    }
    tweens.push({ start: start, ziel: ziel, dauer: dauer, t: 0, ease: EASE[ease || 'inOut'], fertig: fertig, zusatz: zusatz });
  }

  // nächstgelegener gleichwertiger Gierwinkel (kein Umweg über 360°)
  function naheYaw(ziel) {
    var d = ziel - kam.yaw;
    d = ((d + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
    return kam.yaw + d;
  }

  // ------------------------------------------------------------ Projektion

  function proj(x, y, z, o) {
    var vx = x - K.Cx, vy = y - K.Cy, vz = z - K.Cz;
    var xc = vx * K.Rx + vz * K.Rz;
    var yc = vx * K.Ux + vy * K.Uy + vz * K.Uz;
    var zc = vx * K.Fx + vy * K.Fy + vz * K.Fz;
    if (zc < 0.2) { zc = 0.2; }
    var s = K.focal / zc;
    o.x = K.cx + xc * s; o.y = K.cy - yc * s; o.s = s; o.z = zc;
    return o;
  }

  var _a = {}, _b = {}, _c = {};
  // Lokale affine Näherung der Projektion um (x, y, z) auf der Bodenebene
  function lokal(c, x, y, z) {
    proj(x, y, z, _a); proj(x + 0.01, y, z, _b); proj(x, y, z + 0.01, _c);
    c.transform((_b.x - _a.x) * 100, (_b.y - _a.y) * 100, (_c.x - _a.x) * 100, (_c.y - _a.y) * 100, _a.x, _a.y);
    return _a.s;
  }

  // Bildschirmpunkt → Punkt auf der Ebene y = hoehe
  function bodenpunkt(sx, sy, hoehe) {
    var xc = (sx - K.cx) / K.focal, yc = -(sy - K.cy) / K.focal;
    var dx = xc * K.Rx + yc * K.Ux + K.Fx;
    var dy = yc * K.Uy + K.Fy;
    var dz = xc * K.Rz + yc * K.Uz + K.Fz;
    if (dy > -1e-6) { return null; }
    var t = ((hoehe || 0) - K.Cy) / dy;
    return { x: K.Cx + t * dx, z: K.Cz + t * dz };
  }

  function feldUnter(sx, sy) {
    var p = bodenpunkt(sx, sy, 0);
    if (!p) { return -1; }
    var f = Math.floor(p.x + 4), r = Math.floor(4 - p.z);
    if (f < 0 || f > 7 || r < 0 || r > 7) { return -1; }
    return r * 16 + f;
  }

  function aufrecht() { return glatt((PI / 2 - K.pitch) / 0.62); }

  // ------------------------------------------------------------ Textur

  function baueTextur(th, groesse) {
    var c = document.createElement('canvas');
    c.width = c.height = groesse;
    var g = c.getContext('2d');
    var ppw = groesse / (2 * B);
    var zf = zufallsFolge(1234567);
    var br = th.brett;
    function px(w) { return (w + B) * ppw; }
    var a0 = px(-4), a1 = px(4), fs = ppw;

    // Rahmen
    g.fillStyle = br.rahmen;
    g.fillRect(0, 0, groesse, groesse);
    var rg = g.createLinearGradient(0, 0, groesse, groesse);
    rg.addColorStop(0, 'rgba(255,255,255,0.07)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0)');
    rg.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = rg;
    g.fillRect(0, 0, groesse, groesse);

    var i, j, f, r;
    if (br.muster === 'holz') {
      for (i = 0; i < 260; i++) {
        var yy = zf() * groesse;
        g.strokeStyle = 'rgba(' + (zf() < 0.5 ? '0,0,0' : '255,220,170') + ',' + (0.04 + zf() * 0.07) + ')';
        g.lineWidth = 0.6 + zf() * 2;
        g.beginPath();
        for (var xx = 0; xx <= groesse; xx += groesse / 40) {
          var w = Math.sin(xx * 0.004 + i) * 6 + Math.sin(xx * 0.017 + i * 3) * 2;
          if (xx === 0) { g.moveTo(xx, yy + w); } else { g.lineTo(xx, yy + w); }
        }
        g.stroke();
      }
    } else if (br.muster === 'eis') {
      var eg = g.createRadialGradient(groesse * 0.3, groesse * 0.25, 0, groesse * 0.5, groesse * 0.5, groesse * 0.75);
      eg.addColorStop(0, br.kante);
      eg.addColorStop(1, br.rahmenRand);
      g.globalAlpha = 0.55; g.fillStyle = eg; g.fillRect(0, 0, groesse, groesse); g.globalAlpha = 1;
      for (i = 0; i < 900; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.1 + zf() * 0.4) + ')';
        g.fillRect(zf() * groesse, zf() * groesse, 1 + zf() * 2, 1 + zf() * 2);
      }
    } else if (br.muster === 'lava') {
      for (i = 0; i < 1600; i++) {
        g.fillStyle = zf() < 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.05)';
        g.fillRect(zf() * groesse, zf() * groesse, 1 + zf() * 3, 1 + zf() * 3);
      }
    } else {
      for (i = 0; i < 400; i++) {
        g.fillStyle = 'rgba(120,200,255,' + (0.05 + zf() * 0.15) + ')';
        g.fillRect(zf() * groesse, zf() * groesse, 1.5, 1.5);
      }
    }

    // Felder
    for (r = 0; r < 8; r++) {
      for (f = 0; f < 8; f++) {
        var x0 = px(f - 4), y0 = px(4 - r - 1), hell = (f + r) % 2 === 1;
        g.save();
        g.beginPath(); g.rect(x0, y0, fs, fs); g.clip();
        g.fillStyle = hell ? br.hell : br.dunkel;
        g.fillRect(x0, y0, fs, fs);
        if (br.muster === 'holz') {
          var quer = (f + r) % 2 === 0;
          for (i = 0; i < 26; i++) {
            g.strokeStyle = 'rgba(' + (zf() < 0.65 ? '70,35,10' : '255,235,200') + ',' + (0.05 + zf() * (hell ? 0.1 : 0.14)) + ')';
            g.lineWidth = 0.5 + zf() * 1.8;
            g.beginPath();
            var off = zf() * fs, ph = zf() * 10;
            for (j = 0; j <= 16; j++) {
              var t = j / 16 * fs, wv = Math.sin(t * 0.06 + ph) * fs * 0.03 + Math.sin(t * 0.21 + ph * 2) * fs * 0.008;
              var qx = quer ? x0 + t : x0 + off + wv, qy = quer ? y0 + off + wv : y0 + t;
              if (j === 0) { g.moveTo(qx, qy); } else { g.lineTo(qx, qy); }
            }
            g.stroke();
          }
          var lg = g.createLinearGradient(x0, y0, x0 + fs, y0 + fs);
          lg.addColorStop(0, 'rgba(255,255,255,0.08)'); lg.addColorStop(1, 'rgba(0,0,0,0.08)');
          g.fillStyle = lg; g.fillRect(x0, y0, fs, fs);
        } else if (br.muster === 'eis') {
          var ig = g.createLinearGradient(x0, y0, x0 + fs, y0 + fs);
          ig.addColorStop(0, 'rgba(255,255,255,' + (hell ? 0.5 : 0.25) + ')');
          ig.addColorStop(0.6, 'rgba(255,255,255,0)');
          ig.addColorStop(1, 'rgba(0,30,80,0.12)');
          g.fillStyle = ig; g.fillRect(x0, y0, fs, fs);
          for (i = 0; i < 26; i++) {
            g.fillStyle = 'rgba(255,255,255,' + (0.15 + zf() * 0.45) + ')';
            g.fillRect(x0 + zf() * fs, y0 + zf() * fs, 1 + zf() * 1.5, 1 + zf() * 1.5);
          }
          for (i = 0; i < 2; i++) {
            g.strokeStyle = 'rgba(255,255,255,' + (hell ? 0.55 : 0.4) + ')';
            g.lineWidth = 0.8;
            g.beginPath();
            var cx = x0 + zf() * fs, cy = y0 + zf() * fs;
            g.moveTo(cx, cy);
            for (j = 0; j < 5; j++) { cx += (zf() - 0.5) * fs * 0.4; cy += (zf() - 0.5) * fs * 0.4; g.lineTo(cx, cy); }
            g.stroke();
          }
        } else if (br.muster === 'lava') {
          for (i = 0; i < 70; i++) {
            g.fillStyle = zf() < 0.55 ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.07)';
            g.fillRect(x0 + zf() * fs, y0 + zf() * fs, 1 + zf() * 2.5, 1 + zf() * 2.5);
          }
          var vg = g.createRadialGradient(x0 + fs / 2, y0 + fs / 2, fs * 0.1, x0 + fs / 2, y0 + fs / 2, fs * 0.75);
          vg.addColorStop(0, 'rgba(255,255,255,' + (hell ? 0.05 : 0.02) + ')');
          vg.addColorStop(1, 'rgba(0,0,0,0.35)');
          g.fillStyle = vg; g.fillRect(x0, y0, fs, fs);
        } else {
          var ng = g.createRadialGradient(x0 + fs * 0.5, y0 + fs * 0.5, 0, x0 + fs * 0.5, y0 + fs * 0.5, fs * 0.72);
          ng.addColorStop(0, 'rgba(255,255,255,' + (hell ? 0.08 : 0.04) + ')');
          ng.addColorStop(1, 'rgba(0,0,0,0.22)');
          g.fillStyle = ng; g.fillRect(x0, y0, fs, fs);
          g.strokeStyle = 'rgba(255,255,255,' + (hell ? 0.08 : 0.05) + ')';
          g.lineWidth = fs * 0.04;
          g.strokeRect(x0 + fs * 0.06, y0 + fs * 0.06, fs * 0.88, fs * 0.88);
        }
        g.restore();
      }
    }

    // Linien und Kanten
    g.save();
    if (br.muster === 'lava') {
      g.strokeStyle = br.linie; g.shadowColor = br.kante; g.shadowBlur = fs * 0.18;
      for (i = 0; i <= 8; i++) {
        for (var achse = 0; achse < 2; achse++) {
          g.lineWidth = fs * (0.025 + zf() * 0.03);
          g.beginPath();
          for (j = 0; j <= 32; j++) {
            var lauf = a0 + (a1 - a0) * j / 32, quer2 = a0 + fs * i + (zf() - 0.5) * fs * 0.06;
            if (achse) { if (j) { g.lineTo(quer2, lauf); } else { g.moveTo(quer2, lauf); } }
            else if (j) { g.lineTo(lauf, quer2); } else { g.moveTo(lauf, quer2); }
          }
          g.stroke();
        }
      }
    } else if (br.muster === 'neon' || br.muster === 'eis') {
      g.strokeStyle = br.linie;
      g.lineWidth = fs * (br.muster === 'neon' ? 0.022 : 0.016);
      if (br.muster === 'neon') { g.shadowColor = br.kante; g.shadowBlur = fs * 0.12; }
      for (i = 0; i <= 8; i++) {
        g.beginPath(); g.moveTo(a0 + fs * i, a0); g.lineTo(a0 + fs * i, a1); g.stroke();
        g.beginPath(); g.moveTo(a0, a0 + fs * i); g.lineTo(a1, a0 + fs * i); g.stroke();
      }
    }
    g.restore();

    // Innenkante um das Spielfeld
    g.save();
    g.strokeStyle = br.kante;
    g.lineWidth = fs * (br.muster === 'holz' ? 0.035 : 0.03);
    if (br.muster !== 'holz') { g.shadowColor = br.kante; g.shadowBlur = fs * 0.25; }
    g.strokeRect(a0 - fs * 0.06, a0 - fs * 0.06, a1 - a0 + fs * 0.12, a1 - a0 + fs * 0.12);
    // Außenkante
    g.strokeStyle = br.kante2;
    g.lineWidth = fs * 0.025;
    g.strokeRect(fs * 0.12, fs * 0.12, groesse - fs * 0.24, groesse - fs * 0.24);
    g.restore();
    if (br.muster === 'neon') {
      g.save();
      g.fillStyle = br.kante;
      g.shadowColor = br.kante; g.shadowBlur = fs * 0.2;
      [[a0, a0], [a1, a0], [a0, a1], [a1, a1]].forEach(function (p) {
        g.beginPath(); g.arc(p[0] + (p[0] < groesse / 2 ? -fs * 0.3 : fs * 0.3), p[1] + (p[1] < groesse / 2 ? -fs * 0.3 : fs * 0.3), fs * 0.06, 0, PI * 2); g.fill();
      });
      g.restore();
    }
    return c;
  }

  function sichereTextur() {
    var groesse = Math.max(W, H) * dpr > 1100 ? 2048 : 1024;
    var s = themaId + ':' + groesse;
    if (s !== texturSchluessel) {
      textur = baueTextur(T, groesse);
      texturSchluessel = s;
      cacheSchluessel = '';
    }
  }

  // ------------------------------------------------------------ Brett zeichnen

  var netz = [];
  function dreieck(c, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2, sx, sy, sw, sh) {
    var mx = (x0 + x1 + x2) / 3, my = (y0 + y1 + y2) / 3;
    function aus(x, m) { return x + (x - m) * 0.012 + (x > m ? 0.35 : -0.35); }
    c.save();
    c.beginPath();
    c.moveTo(aus(x0, mx), aus(y0, my)); c.lineTo(aus(x1, mx), aus(y1, my)); c.lineTo(aus(x2, mx), aus(y2, my));
    c.closePath();
    c.clip();
    var du1 = u1 - u0, dv1 = v1 - v0, du2 = u2 - u0, dv2 = v2 - v0;
    var det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-9) { c.restore(); return; }
    var dx1 = x1 - x0, dy1 = y1 - y0, dx2 = x2 - x0, dy2 = y2 - y0;
    var a = (dx1 * dv2 - dx2 * dv1) / det, cc = (dx2 * du1 - dx1 * du2) / det;
    var b = (dy1 * dv2 - dy2 * dv1) / det, d = (dy2 * du1 - dy1 * du2) / det;
    var e = x0 - a * u0 - cc * v0, f = y0 - b * u0 - d * v0;
    c.transform(a, b, cc, d, e, f);
    c.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
    c.restore();
  }

  function zeichneBrett(c) {
    var tg = textur.width, i, j, p = {};
    // Schatten unter dem Brett
    c.save();
    c.beginPath();
    [[-B - 0.15, B + 0.25], [B + 0.15, B + 0.25], [B + 0.15, -B - 0.1], [-B - 0.15, -B - 0.1]].forEach(function (q, k) {
      proj(q[0], -DICKE - 0.05, q[1], p);
      if (k) { c.lineTo(p.x, p.y); } else { c.moveTo(p.x, p.y); }
    });
    c.closePath();
    c.shadowColor = 'rgba(0,0,0,0.75)';
    c.shadowBlur = 40;
    c.shadowOffsetY = 18;
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.fill();
    c.restore();

    // Seitenflächen
    var seiten = [
      { n: [0, 1], a: [-B, B], b: [B, B] }, { n: [0, -1], a: [B, -B], b: [-B, -B] },
      { n: [1, 0], a: [B, B], b: [B, -B] }, { n: [-1, 0], a: [-B, -B], b: [-B, B] }
    ];
    seiten.forEach(function (s) {
      var px = (s.a[0] + s.b[0]) / 2, pz = (s.a[1] + s.b[1]) / 2;
      if ((K.Cx - px) * s.n[0] + (K.Cz - pz) * s.n[1] <= 0) { return; }
      var q = [proj(s.a[0], 0, s.a[1], {}), proj(s.b[0], 0, s.b[1], {}), proj(s.b[0], -DICKE, s.b[1], {}), proj(s.a[0], -DICKE, s.a[1], {})];
      c.beginPath();
      q.forEach(function (o, k) { if (k) { c.lineTo(o.x, o.y); } else { c.moveTo(o.x, o.y); } });
      c.closePath();
      var g = c.createLinearGradient(0, Math.min(q[0].y, q[1].y), 0, Math.max(q[2].y, q[3].y));
      g.addColorStop(0, T.brett.rahmenRand);
      g.addColorStop(1, T.brett.seite);
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = T.brett.kante2;
      c.globalAlpha = 0.5; c.lineWidth = 1; c.stroke(); c.globalAlpha = 1;
    });

    // Grundfläche gegen Nahtlücken
    c.beginPath();
    [[-B, -B], [B, -B], [B, B], [-B, B]].forEach(function (q, k) {
      proj(q[0], 0, q[1], p);
      if (k) { c.lineTo(p.x, p.y); } else { c.moveTo(p.x, p.y); }
    });
    c.closePath();
    c.fillStyle = T.brett.rahmen;
    c.fill();

    // Netz projizieren
    var n = NETZ;
    for (i = 0; i <= n; i++) {
      netz[i] = netz[i] || [];
      for (j = 0; j <= n; j++) {
        netz[i][j] = proj(-B + 2 * B * i / n, 0, -B + 2 * B * j / n, netz[i][j] || {});
      }
    }
    var zelle = tg / n;
    for (i = 0; i < n; i++) {
      for (j = 0; j < n; j++) {
        var p00 = netz[i][j], p10 = netz[i + 1][j], p01 = netz[i][j + 1], p11 = netz[i + 1][j + 1];
        var u0 = i * zelle, v0 = j * zelle, u1 = u0 + zelle, v1 = v0 + zelle;
        var sx = Math.max(0, u0 - 2), sy = Math.max(0, v0 - 2);
        var sw = Math.min(tg - sx, zelle + 4), sh = Math.min(tg - sy, zelle + 4);
        dreieck(c, textur, p00.x, p00.y, p10.x, p10.y, p11.x, p11.y, u0, v0, u1, v0, u1, v1, sx, sy, sw, sh);
        dreieck(c, textur, p00.x, p00.y, p11.x, p11.y, p01.x, p01.y, u0, v0, u1, v1, u0, v1, sx, sy, sw, sh);
      }
    }

    // Koordinaten (immer lesbar, an den dem Betrachter zugewandten Kanten)
    if (koordinatenAn) {
      var weissUnten = Math.cos(K.yaw) >= 0;
      var kante = 4 + (B - 4) * 0.5;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (i = 0; i < 8; i++) {
        var x = i - 3.5, zz = weissUnten ? kante : -kante;
        proj(x, 0, zz, p);
        c.font = '600 ' + Math.max(8, p.s * 0.26).toFixed(1) + 'px "Segoe UI", system-ui, sans-serif';
        c.fillStyle = T.brett.koordinaten;
        c.globalAlpha = 0.85;
        c.fillText('abcdefgh'.charAt(i), p.x, p.y);
        var zr = 3.5 - i, xx = weissUnten ? -kante : kante;
        proj(xx, 0, zr, p);
        c.font = '600 ' + Math.max(8, p.s * 0.26).toFixed(1) + 'px "Segoe UI", system-ui, sans-serif';
        c.fillText(String(i + 1), p.x, p.y);
      }
      c.globalAlpha = 1;
    }
  }

  function brettImCache() {
    var schluessel = [K.Cx, K.Cy, K.Cz, K.Rx, K.Rz, K.Uy, K.focal, K.cx, K.cy].map(function (v) { return v.toFixed(4); }).join(',') +
      '|' + W + 'x' + H + '|' + texturSchluessel + '|' + koordinatenAn;
    if (schluessel === cacheSchluessel && cache) { return; }
    if (!cache) { cache = document.createElement('canvas'); cacheCtx = cache.getContext('2d'); }
    if (cache.width !== cv.width || cache.height !== cv.height) { cache.width = cv.width; cache.height = cv.height; }
    cacheCtx.setTransform(1, 0, 0, 1, 0, 0);
    cacheCtx.clearRect(0, 0, cache.width, cache.height);
    cacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    zeichneBrett(cacheCtx);
    cacheSchluessel = schluessel;
  }

  // ------------------------------------------------------------ Markierungen

  function quadFeld(c, sq, einzug, hoehe) {
    var x = feldX(sq), z = feldZ(sq), e = 0.5 - (einzug || 0), p = {};
    c.beginPath();
    [[-e, -e], [e, -e], [e, e], [-e, e]].forEach(function (d, k) {
      proj(x + d[0], hoehe || 0, z + d[1], p);
      if (k) { c.lineTo(p.x, p.y); } else { c.moveTo(p.x, p.y); }
    });
    c.closePath();
  }

  function zeichneMarkierungen(c) {
    var m = T.mark, t = echtZeit;
    if (mark.letzter) {
      c.fillStyle = m.letzter;
      mark.letzter.forEach(function (sq) { quadFeld(c, sq, 0.01); c.fill(); });
    }
    if (mark.schach >= 0) {
      c.save();
      lokal(c, feldX(mark.schach), 0, feldZ(mark.schach));
      var puls = 0.65 + 0.35 * Math.sin(t * 7);
      var g = c.createRadialGradient(0, 0, 0, 0, 0, 0.75);
      g.addColorStop(0, m.schach);
      g.addColorStop(0.45, hexA(m.schach, 0.55 * puls));
      g.addColorStop(1, hexA(m.schach, 0));
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 0.75, 0, PI * 2); c.fill();
      c.restore();
    }
    if (mark.auswahl >= 0) {
      c.save();
      quadFeld(c, mark.auswahl, 0.02);
      c.fillStyle = hexA(m.auswahl, 0.28);
      c.fill();
      c.shadowColor = m.auswahl; c.shadowBlur = 14;
      c.strokeStyle = m.auswahl;
      c.lineWidth = 2.5;
      c.globalAlpha = 0.75 + 0.25 * Math.sin(t * 5);
      c.stroke();
      c.restore();
    }
    if (mark.hover >= 0) {
      quadFeld(c, mark.hover, 0.02);
      c.fillStyle = hexA(m.ziel, 0.3);
      c.fill();
    }
    mark.ziele.forEach(function (z, k) {
      c.save();
      lokal(c, feldX(z.sq), 0, feldZ(z.sq));
      var puls = 0.5 + 0.5 * Math.sin(t * 4 - k * 0.6);
      if (z.schlag) {
        c.strokeStyle = m.schlagZiel;
        c.shadowColor = m.schlagZiel; c.shadowBlur = 10;
        c.lineWidth = 0.065;
        c.globalAlpha = 0.65 + 0.35 * puls;
        c.beginPath(); c.arc(0, 0, 0.43, 0, PI * 2); c.stroke();
      } else {
        var g = c.createRadialGradient(0, 0, 0, 0, 0, 0.24);
        g.addColorStop(0, hexA(m.ziel, 0.95));
        g.addColorStop(0.45, hexA(m.ziel, 0.55));
        g.addColorStop(1, hexA(m.ziel, 0));
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, 0.17 + 0.05 * puls, 0, PI * 2); c.fill();
      }
      c.restore();
    });
    if (mark.cursor >= 0) {
      c.save();
      quadFeld(c, mark.cursor, 0.04);
      c.setLineDash([6, 5]);
      c.lineDashOffset = -t * 20;
      c.strokeStyle = m.cursor; c.lineWidth = 2.5;
      c.shadowColor = m.cursor; c.shadowBlur = 8;
      c.stroke();
      c.restore();
    }
    if (mark.pfeil) { zeichnePfeil(c, mark.pfeil.von, mark.pfeil.nach, mark.pfeil.farbe || m.hinweis, 0.85); }
    if (mark.pfeil2) { zeichnePfeil(c, mark.pfeil2.von, mark.pfeil2.nach, mark.pfeil2.farbe || m.hinweis, 0.6); }
  }

  function zeichnePfeil(c, von, nach, farbe, alpha) {
    var x0 = feldX(von), z0 = feldZ(von), x1 = feldX(nach), z1 = feldZ(nach);
    var dx = x1 - x0, dz = z1 - z0, l = Math.sqrt(dx * dx + dz * dz);
    if (l < 0.01) { return; }
    dx /= l; dz /= l;
    var nx = -dz, nz = dx, w = 0.09, kw = 0.27, kl = 0.42;
    var sx = x0 + dx * 0.25, sz = z0 + dz * 0.25, ex = x1 - dx * 0.12, ez = z1 - dz * 0.12;
    var bx = ex - dx * kl, bz = ez - dz * kl;
    var pkte = [
      [sx + nx * w, sz + nz * w], [bx + nx * w, bz + nz * w], [bx + nx * kw, bz + nz * kw], [ex, ez],
      [bx - nx * kw, bz - nz * kw], [bx - nx * w, bz - nz * w], [sx - nx * w, sz - nz * w]
    ];
    var p = {};
    c.save();
    c.beginPath();
    pkte.forEach(function (q, k) { proj(q[0], 0.02, q[1], p); if (k) { c.lineTo(p.x, p.y); } else { c.moveTo(p.x, p.y); } });
    c.closePath();
    c.globalAlpha = alpha * (0.8 + 0.2 * Math.sin(echtZeit * 5));
    c.fillStyle = farbe;
    c.shadowColor = farbe; c.shadowBlur = 16;
    c.fill();
    c.restore();
  }

  var hexCache = {};
  function hexA(hex, a) {
    if (hex.charAt(0) !== '#') { return hex; }
    var rgb = hexCache[hex];
    if (!rgb) {
      var v = parseInt(hex.slice(1), 16);
      rgb = hexCache[hex] = ((v >> 16) & 255) + ',' + ((v >> 8) & 255) + ',' + (v & 255);
    }
    return 'rgba(' + rgb + ',' + a.toFixed(3) + ')';
  }

  // ------------------------------------------------------------ Figuren

  // Zielhöhe in Feldern bei Draufsicht (2D)
  var ZIEL_2D = [0, 0.66, 0.78, 0.8, 0.72, 0.86, 0.9];

  function neueFigur(typ, farbe, sq) {
    return {
      id: naechsteId++, typ: typ, farbe: farbe, sq: sq,
      x: feldX(sq), y: 0, z: feldZ(sq),
      sx: 1, sy: 1, sv: 0, rot: 0, rotV: 0, alpha: 1, blitz: 0, schein: 0,
      anim: null, weg: false, gezogen: false, hebe: 0, hebeZiel: 0, kipp: null, morph: null, geist: null
    };
  }

  function figurAuf(sq) {
    for (var i = 0; i < figuren.length; i++) {
      var f = figuren[i];
      if (f.sq === sq && !f.weg) { return f; }
    }
    return null;
  }

  function setzeStellung(brett) {
    figuren = [];
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { continue; }
      var p = brett(sq);
      if (p) { figuren.push(neueFigur(p & 7, p >> 3, sq)); }
    }
    return figuren;
  }

  // Figuren an eine neue Stellung angleichen (Rücknahme, Partie ansehen)
  function synchronisiere(brett, dauer) {
    var ziel = [], sq, i;
    for (sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { continue; }
      var p = brett(sq);
      if (p) { ziel.push({ sq: sq, typ: p & 7, farbe: p >> 3 }); }
    }
    var frei = figuren.filter(function (f) { return !f.weg; });
    var zugeordnet = [];
    // 1. gleiche Figur auf gleichem Feld
    ziel = ziel.filter(function (z) {
      for (var k = 0; k < frei.length; k++) {
        var f = frei[k];
        if (f.sq === z.sq && f.typ === z.typ && f.farbe === z.farbe) { frei.splice(k, 1); zugeordnet.push(f); return false; }
      }
      return true;
    });
    // 2. nächstgelegene passende Figur
    ziel.forEach(function (z) {
      var best = -1, bd = Infinity;
      for (var k = 0; k < frei.length; k++) {
        var f = frei[k];
        if (f.typ !== z.typ || f.farbe !== z.farbe) { continue; }
        var d = Math.abs(feldX(f.sq) - feldX(z.sq)) + Math.abs(feldZ(f.sq) - feldZ(z.sq));
        if (d < bd) { bd = d; best = k; }
      }
      var f2;
      if (best >= 0) {
        f2 = frei.splice(best, 1)[0];
        bewege(f2, z.sq, { dauer: dauer || 0.3, art: 'gleiten' });
      } else {
        // neue Figur blendet ein
        f2 = neueFigur(z.typ, z.farbe, z.sq);
        f2.alpha = dauer ? 0 : 1;
        f2.einblenden = dauer ? 1 : 0;
        f2.blitz = dauer ? 1 : 0;
        figuren.push(f2);
      }
      zugeordnet.push(f2);
    });
    // 3. übrige verschwinden
    frei.forEach(function (f) {
      if (dauer) { f.weg = true; f.ausblenden = 1; } else { f.entfernt = true; }
    });
    figuren = figuren.filter(function (f) { return !f.entfernt; });
    for (i = 0; i < figuren.length; i++) { figuren[i].hebeZiel = 0; }
  }

  // Bewegung einer Figur; liefert ein Promise beim Aufsetzen
  function bewege(f, nach, opt) {
    opt = opt || {};
    return new Promise(function (fertig) {
      var x1 = feldX(nach), z1 = feldZ(nach);
      var d = Math.sqrt((x1 - f.x) * (x1 - f.x) + (z1 - f.z) * (z1 - f.z));
      var art = opt.art || (f.typ === 2 ? 'springen' : 'gleiten');
      var dauer = opt.dauer || clamp(0.2 + d * 0.045, 0.24, 0.5) * (art === 'springen' ? 1.15 : 1);
      f.sq = nach;
      f.anim = {
        art: art, t: 0, dauer: dauer, x0: f.x, z0: f.z, y0: f.y, x1: x1, z1: z1,
        hoehe: opt.hoehe !== undefined ? opt.hoehe : (art === 'springen' ? 0.7 + d * 0.12 : 0.18 + d * 0.02),
        fertig: fertig, spur: opt.spur
      };
    });
  }

  function aktualisiereFiguren(dt) {
    for (var i = figuren.length - 1; i >= 0; i--) {
      var f = figuren[i];
      if (f.anim) {
        var a = f.anim;
        a.t += dt;
        var k = clamp(a.t / a.dauer, 0, 1);
        var e = a.art === 'springen' ? EASE.inOut(k) : EASE.inOut(k);
        f.x = lerp(a.x0, a.x1, e);
        f.z = lerp(a.z0, a.z1, e);
        var bogen = 4 * k * (1 - k);
        f.y = lerp(a.y0, 0, k) + a.hoehe * bogen;
        if (a.art === 'springen') { f.rot = Math.sin(k * PI) * 0.18 * (a.x1 > a.x0 ? 1 : -1) * (Math.cos(K.yaw) >= 0 ? 1 : -1); }
        if (a.spur && FS.effekte) { FS.effekte.spur(f, dt); }
        if (k >= 1) {
          f.anim = null; f.y = 0; f.rot = 0;
          f.sy = 0.8; f.sx = 1.14; f.sv = 0;
          if (a.fertig) { a.fertig(f); }
        }
      } else if (f.gezogen) {
        f.x += (f.zielX - f.x) * Math.min(1, dt * 22);
        f.z += (f.zielZ - f.z) * Math.min(1, dt * 22);
        f.y += (0.5 - f.y) * Math.min(1, dt * 12);
        var vx = (f.zielX - f.x);
        var zielRot = clamp(vx * 0.5, -0.45, 0.45) * (Math.cos(K.yaw) >= 0 ? 1 : -1);
        f.rotV += ((zielRot - f.rot) * 120 - f.rotV * 12) * dt;
        f.rot += f.rotV * dt;
      } else if (!f.kipp) {
        var ziel = f.hebeZiel ? f.hebeZiel * (1 + 0.25 * Math.sin(zeit * 5)) : 0;
        f.y += (ziel - f.y) * Math.min(1, dt * 12);
        if (Math.abs(f.rot) > 0.0005 || Math.abs(f.rotV) > 0.0005) {
          f.rotV += (-f.rot * 140 - f.rotV * 10) * dt;
          f.rot += f.rotV * dt;
        } else { f.rot = 0; f.rotV = 0; }
      }
      if (f.kipp) {
        var kp = f.kipp;
        kp.t += dt;
        var q = clamp(kp.t / kp.dauer, 0, 1);
        var fall = q < 0.75 ? EASE.ein(q / 0.75) : 1 + Math.sin((q - 0.75) / 0.25 * PI) * 0.06 * (1 - q);
        f.rot = kp.richtung * fall * 1.45;
        f.y = 0;
        if (q >= 0.75 && !kp.aufgeschlagen) { kp.aufgeschlagen = true; if (kp.aufschlag) { kp.aufschlag(); } }
        if (q >= 1 && !kp.erledigt) { kp.erledigt = true; if (kp.fertig) { kp.fertig(); } }
      }
      // Stauchen und Strecken (gedämpfte Feder)
      var ds = 1 - f.sy;
      f.sv += (ds * 260 - f.sv * 14) * dt;
      f.sy += f.sv * dt;
      f.sx = 1 - (f.sy - 1) * 0.7;
      if (Math.abs(f.sy - 1) < 0.0005 && Math.abs(f.sv) < 0.001) { f.sy = 1; f.sx = 1; f.sv = 0; }
      if (f.blitz > 0) { f.blitz = Math.max(0, f.blitz - dt * 2.5); }
      if (f.einblenden) { f.einblenden = Math.max(0, f.einblenden - dt * 3); f.alpha = 1 - f.einblenden; }
      if (f.ausblenden) {
        f.ausblenden = Math.max(0, f.ausblenden - dt * 3);
        f.alpha = f.ausblenden;
        if (!f.ausblenden) { figuren.splice(i, 1); continue; }
      }
      if (f.morph) {
        f.morph.t += dt;
        var mq = clamp(f.morph.t / f.morph.dauer, 0, 1);
        if (mq >= 0.5 && !f.morph.getauscht) {
          f.morph.getauscht = true; f.typ = f.morph.neu; f.blitz = 1; f.sy = 1.35; f.sv = 0;
          if (f.morph.beimTausch) { f.morph.beimTausch(); }
        }
        if (mq >= 1) { f.morph = null; }
      }
      if (f.geist) {
        f.geist.t += dt;
        var gq = clamp(f.geist.t / 1.4, 0, 1);
        f.y = gq * 1.6;
        f.alpha = 1 - gq;
        f.rot = Math.sin(gq * 18) * 0.15;
        if (gq >= 1) { figuren.splice(i, 1); }
      }
    }
  }

  var _p = {}, _q = {};
  function figurAnker(f, o) {
    var auf = aufrecht();
    // Fußpunkt vorne an der Standfläche (Richtung Kamera), in 2D die Feldmitte
    var vor = 0.3 * auf;
    proj(f.x + Math.sin(K.yaw) * vor, f.y, f.z + Math.cos(K.yaw) * vor, o);
    return auf;
  }

  // Ankerzeile im Sprite: aufrecht der Fuß, in der Draufsicht die Figurenmitte
  function ankerHoehe(sp, auf) {
    var hoehePx = sp.ankerY - sp.k * FS.figuren.PAD;
    return lerp(sp.ankerY - hoehePx * 0.5, sp.ankerY, auf);
  }

  function spriteMass(f, sp, s, auf) {
    var sk2d = ZIEL_2D[f.typ] / sp.figurHoehe;
    var sk = lerp(sk2d, 1, auf);
    return sp.weltHoehe * s * sk / sp.hoehe;     // Bildpunkte je Sprite-Pixel
  }

  function zeichneFigur(c, f, spiegel) {
    if (f.alpha <= 0.002) { return; }
    var sp = FS.figuren.sprite(f.typ, f.farbe, themaId);
    var auf = figurAnker(f, _p);
    var m = spriteMass(f, sp, _p.s, auf);
    var ay = ankerHoehe(sp, auf);
    c.save();
    c.translate(_p.x, _p.y);
    if (spiegel) {
      // Spiegelung auf glänzendem Brett: an der Standfläche nach unten geklappt
      c.globalAlpha = f.alpha * spiegel;
      c.scale(m * f.sx, -m * f.sy);
      c.drawImage(sp.bild, -sp.ankerX, -ay);
      c.restore();
      return;
    }
    if (f.rot) { c.rotate(f.rot); }
    c.scale(m * f.sx, m * f.sy);
    if (f.schein > 0.01 || f.hebeZiel > 0) {
      c.globalAlpha = Math.max(f.schein, f.hebeZiel > 0 ? 0.85 : 0) * f.alpha;
      c.drawImage(sp.schein, -sp.ankerX, -ay);
    }
    c.globalAlpha = f.alpha;
    c.drawImage(sp.bild, -sp.ankerX, -ay);
    if (f.blitz > 0) {
      c.globalAlpha = f.blitz * f.alpha;
      c.drawImage(sp.silhouette, -sp.ankerX, -ay);
    }
    c.restore();
  }

  // Bildschirm-Rechteck einer Figur (für Treffer und Abzeichen)
  function figurRechteck(f) {
    if (gl3d) { return figurRechteckGL(f); }
    var sp = FS.figuren.sprite(f.typ, f.farbe, themaId);
    var auf = figurAnker(f, _q);
    var m = spriteMass(f, sp, _q.s, auf);
    var ay = ankerHoehe(sp, auf);
    return { x: _q.x - sp.ankerX * m, y: _q.y - ay * m, b: sp.breite * m, h: sp.hoehe * m, m: m, ax: _q.x, ay: _q.y, ankerY: ay, sp: sp, z: _q.z };
  }

  function figurUnter(sx, sy, filter) {
    var treffer = null, tz = Infinity;
    figuren.forEach(function (f) {
      if (f.weg || f.alpha < 0.5 || (filter && !filter(f))) { return; }
      if (gl3d) {
        var z = trifftGL(f, sx, sy);
        if (z >= 0 && z < tz) { tz = z; treffer = f; }
        return;
      }
      var r = figurRechteck(f);
      if (sx < r.x || sx > r.x + r.b || sy < r.y || sy > r.y + r.h) { return; }
      var lx = (sx - r.x) / r.m, ly = (sy - r.y) / r.m;
      if (!FS.figuren.trifft(r.sp, f.typ, lx, ly)) { return; }
      if (r.z < tz) { tz = r.z; treffer = f; }
    });
    return treffer;
  }

  function zeichneSchatten(c, f) {
    if (f.alpha <= 0.01) { return; }
    c.save();
    var auf = aufrecht();
    lokal(c, f.x + 0.06 * auf, 0.001, f.z + 0.08 * auf);
    var r = (f.typ === 1 ? 0.3 : 0.38) * (1 + f.y * 0.35);
    var g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    var a = (0.5 - Math.min(0.35, f.y * 0.25)) * f.alpha * (0.45 + 0.55 * auf);
    g.addColorStop(0, 'rgba(0,0,0,' + a.toFixed(3) + ')');
    g.addColorStop(0.6, 'rgba(0,0,0,' + (a * 0.6).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, PI * 2); c.fill();
    c.restore();
  }

  function zeichneAbzeichen(c) {
    if (!abzeichen) { return; }
    var alter = echtZeit - abzeichen.start;
    if (alter > abzeichen.dauer) { abzeichen = null; return; }
    var f = figurAuf(abzeichen.sq);
    if (!f) { return; }
    var r = figurRechteck(f);
    var pop = alter < 0.35 ? EASE.zurueck(alter / 0.35) : 1;
    var aus = alter > abzeichen.dauer - 0.4 ? (abzeichen.dauer - alter) / 0.4 : 1;
    var groesse = clamp(r.b * 0.2, 13, 26) * pop;
    var x = r.x + r.b * 0.76, y = r.y + r.h * 0.2 + (1 - aufrecht()) * r.h * 0.12;
    c.save();
    c.globalAlpha = aus;
    c.shadowColor = abzeichen.farbe; c.shadowBlur = 12;
    c.fillStyle = abzeichen.farbe;
    c.beginPath(); c.arc(x, y, groesse, 0, PI * 2); c.fill();
    c.shadowBlur = 0;
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke();
    c.fillStyle = '#fff';
    c.font = '800 ' + (groesse * (abzeichen.symbol.length > 1 ? 0.95 : 1.15)).toFixed(1) + 'px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(abzeichen.symbol, x, y + groesse * 0.06);
    c.restore();
  }

  // ------------------------------------------------------------ 3D (WebGL2)

  function glStart() {
    if (!FS.szene3d || !FS.modelle || root.FS_OHNE_GL) { return false; }
    glCv = document.createElement('canvas');
    glCv.className = 'brett-gl';
    glCv.setAttribute('aria-hidden', 'true');
    cv.parentNode.insertBefore(glCv, cv);
    if (!FS.szene3d.init(glCv, glVerloren)) {
      glCv.parentNode.removeChild(glCv);
      glCv = null;
      return false;
    }
    FS.szene3d.koordinaten(koordinatenAn);
    FS.szene3d.vorbereiten();
    return true;
  }

  // Grafikkontext verloren: auf die 2D-Darstellung zurückfallen
  function glVerloren() {
    gl3d = false;
    if (glCv && glCv.parentNode) { glCv.parentNode.removeChild(glCv); }
    glCv = null;
    if (FS.effekte && FS.effekte.splitter3dLeeren) { FS.effekte.splitter3dLeeren(); }
    groesseAnpassen();
  }

  var MASSE_ERSATZ = [1, 0.3];
  function masse(f) { return (FS.modelle && FS.modelle.MASSE[f.typ]) || MASSE_ERSATZ; }

  // Treffer auf eine 3D-Figur: Kegelstumpf um die projizierte Achse
  function trifftGL(f, sx, sy) {
    var m = masse(f);
    proj(f.x, f.y, f.z, _q);
    if (flach > 0.5) {
      var g = _q.s * 0.47;
      return Math.abs(sx - _q.x) < g && Math.abs(sy - _q.y) < g ? _q.z : -1;
    }
    var x0 = _q.x, y0 = _q.y, s0 = _q.s, z0 = _q.z;
    proj(f.x, f.y + m[0] * f.sy * (1 - flach), f.z, _p);
    var vx = _p.x - x0, vy = _p.y - y0, l2 = vx * vx + vy * vy || 1;
    var t = clamp(((sx - x0) * vx + (sy - y0) * vy) / l2, -0.12, 1);
    var cx = x0 + vx * Math.max(0, t), cy = y0 + vy * Math.max(0, t);
    var r = lerp(m[1] * 1.05 * s0, m[1] * 0.62 * _p.s, clamp(t, 0, 1));
    var dx = sx - cx, dy = sy - cy;
    return dx * dx + dy * dy <= r * r ? z0 : -1;
  }

  function figurRechteckGL(f) {
    var m = masse(f), h = m[0] * f.sy * (1 - flach), r = m[1];
    var fx = K.Fx, fz = K.Fz, fl = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= fl; fz /= fl;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var pkte = [[r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [r * 0.6, h, 0], [-r * 0.6, h, 0], [0, h, 0]];
    pkte.forEach(function (q) {
      proj(f.x + K.Rx * q[0] + fx * q[2], f.y + q[1], f.z + K.Rz * q[0] + fz * q[2], _p);
      if (_p.x < minX) { minX = _p.x; } if (_p.x > maxX) { maxX = _p.x; }
      if (_p.y < minY) { minY = _p.y; } if (_p.y > maxY) { maxY = _p.y; }
    });
    proj(f.x, f.y, f.z, _q);
    if (flach > 0.5) {
      var g = _q.s;
      return { x: _q.x - g * 0.42, y: _q.y - g * 0.46, b: g * 0.84, h: g * 0.92, m: _q.s, ax: _q.x, ay: _q.y, z: _q.z };
    }
    return { x: minX, y: minY, b: maxX - minX, h: maxY - minY, m: _q.s, ax: _q.x, ay: _q.y, z: _q.z };
  }

  // Draufsicht: gerenderte Figurenbilder statt flacher Modelle
  var symbolListe = [];
  function zeichneSymbole(c, staerke) {
    symbolListe.length = 0;
    figuren.forEach(function (f) { if (f.alpha > 0.01) { symbolListe.push(f); } });
    symbolListe.sort(function (a, b) { return (a.gezogen ? 1 : 0) - (b.gezogen ? 1 : 0) || a.y - b.y; });
    symbolListe.forEach(function (f) {
      var bild = FS.szene3d.figurBild(f.typ, f.farbe, themaId);
      if (!bild) { return; }
      proj(f.x, f.y, f.z, _p);
      var g = _p.s * 1.02 * (1 + f.y * 0.18);
      var hp = masse(f)[0] / 1.4 * g;
      var basis = 0.957 * g;
      c.save();
      c.globalAlpha = f.alpha * staerke;
      c.translate(_p.x, _p.y);
      if (f.rot) { c.rotate(f.rot); }
      c.scale(f.sx, f.sy);
      var y0 = -(basis - hp / 2);
      c.drawImage(bild, -g / 2, y0, g, g);
      if (f.blitz > 0.01) {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = f.blitz * f.alpha * staerke * 0.7;
        c.drawImage(bild, -g / 2, y0, g, g);
      }
      c.restore();
    });
  }

  function zeichneGL() {
    var auf = aufrecht();
    flach = 1 - glatt((auf - 0.12) / 0.5);
    FS.szene3d.zeichne({
      K: K, W: W, H: H, wackel: wackel, themaId: themaId, T: T, figuren: figuren, mark: mark,
      zeit: echtZeit, auf: auf, flach: flach,
      boden: FS.effekte && FS.effekte.bodenListe ? FS.effekte.bodenListe() : null,
      splitter: FS.effekte && FS.effekte.splitter3d ? FS.effekte.splitter3d() : null
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(W / 2 + wackel.x, H / 2 + wackel.y);
    ctx.rotate(wackel.rot);
    ctx.translate(-W / 2, -H / 2);
    if (flach > 0.01) { zeichneSymbole(ctx, glatt((flach - 0.15) / 0.6)); }
    var P = G.P;
    hooks.additiv.forEach(function (fn) { fn(ctx, P); });
    zeichneAbzeichen(ctx);
    hooks.overlay.forEach(function (fn) { fn(ctx, P); });
  }

  // Auflösung an die Leistung anpassen (nur nach unten, mit vorsichtiger Erholung)
  function qualitaetMessen(dtReal) {
    if (!gl3d || root.FS_FESTE_QUALITAET || echtZeit < 4 || (root.document && root.document.hidden)) { return; }
    messung.summe += dtReal; messung.n++;
    if (messung.summe < 2.5) { return; }
    var mittel = messung.summe / messung.n;
    messung.summe = 0; messung.n = 0;
    if (mittel > 0.03 && glDpr > 1.01) {
      glDprMax = Math.max(1, glDpr - (glDpr > 2 ? 0.5 : 0.25));
      messung.gut = 0;
      groesseAnpassen();
    } else if (mittel < 0.0175 && glDpr < glDprZiel - 0.01) {
      if (++messung.gut >= 4) { glDprMax = Math.min(glDprZiel, glDpr + 0.25); messung.gut = 0; groesseAnpassen(); }
    } else { messung.gut = 0; }
  }

  // ------------------------------------------------------------ Hauptzeichnung

  function brettPolygon(c, rand) {
    var p = {}, e = 4 + (rand || 0);
    c.beginPath();
    [[-e, -e], [e, -e], [e, e], [-e, e]].forEach(function (q, k) {
      proj(q[0], 0, q[1], p);
      if (k) { c.lineTo(p.x, p.y); } else { c.moveTo(p.x, p.y); }
    });
    c.closePath();
  }

  var objekte = [];
  function zeichne() {
    if (gl3d) { zeichneGL(); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    sichereTextur();
    brettImCache();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(W / 2 + wackel.x, H / 2 + wackel.y);
    ctx.rotate(wackel.rot);
    ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(cache, 0, 0, W, H);

    var P = G.P;
    hooks.boden.forEach(function (fn) { fn(ctx, P); });
    zeichneMarkierungen(ctx);

    var auf = aufrecht();
    // Spiegelungen
    if (T.brett.spiegelung > 0 && auf > 0.3) {
      ctx.save();
      brettPolygon(ctx, 0);
      ctx.clip();
      figuren.forEach(function (f) { if (!f.kipp) { zeichneFigur(ctx, f, T.brett.spiegelung * auf * Math.max(0, 1 - f.y * 0.8)); } });
      ctx.restore();
    }
    figuren.forEach(function (f) { zeichneSchatten(ctx, f); });

    // Tiefensortierte Objekte: Figuren und Splitter
    objekte.length = 0;
    var gezogen = null;
    figuren.forEach(function (f) {
      if (f.gezogen) { gezogen = f; return; }
      figurAnker(f, _p);
      objekte.push({ z: _p.z + (f.anim ? -0.01 : 0), f: f });
    });
    hooks.objekte.forEach(function (fn) { fn(objekte, P); });
    objekte.sort(function (a, b) { return b.z - a.z; });
    for (var i = 0; i < objekte.length; i++) {
      var o = objekte[i];
      if (o.f) { zeichneFigur(ctx, o.f); } else if (o.zeichne) { o.zeichne(ctx, P); }
    }
    if (gezogen) { zeichneFigur(ctx, gezogen); }

    hooks.additiv.forEach(function (fn) { fn(ctx, P); });
    zeichneAbzeichen(ctx);
    hooks.overlay.forEach(function (fn) { fn(ctx, P); });
  }

  // ------------------------------------------------------------ Schleife

  var letzt = 0, laeuft = false;
  function schleife(ts) {
    if (!laeuft) { return; }
    var dtReal = letzt ? Math.min(0.05, (ts - letzt) / 1000) : 0.016;
    letzt = ts;
    var skala = FS.effekte ? FS.effekte.zeitSkala(dtReal) : 1;
    var dt = dtReal * skala;
    zeit += dt; echtZeit += dtReal;
    G.P.zeit = zeit; G.P.echtZeit = echtZeit;
    for (var i = 0; i < hooks.bild.length; i++) { hooks.bild[i](dtReal, dt); }
    aktualisiereKamera(dtReal);
    G.P.aufrecht = aufrecht();
    qualitaetMessen(dtReal);
    aktualisiereFiguren(dt);
    if (FS.effekte) {
      var w = FS.effekte.wackeln(dtReal);
      wackel.x = w.x; wackel.y = w.y; wackel.rot = w.rot;
    }
    zeichne();
    requestAnimationFrame(schleife);
  }

  function groesseAnpassen() {
    var r = cv.getBoundingClientRect();
    var geraet = root.devicePixelRatio || 1;
    dpr = Math.min(gl3d ? 3 : 2, geraet);
    W = Math.max(50, r.width); H = Math.max(50, r.height);
    var bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    if (gl3d) {
      glDprZiel = Math.min(3, Math.max(1, geraet));
      if (!glDprMax) { glDprMax = glDprZiel; }
      glDpr = Math.min(glDprZiel, glDprMax);
      FS.szene3d.groesse(Math.round(W * glDpr), Math.round(H * glDpr));
    }
    G.P.W = W; G.P.H = H; G.P.dpr = dpr;
    cacheSchluessel = '';
  }

  // ------------------------------------------------------------ Schnittstelle

  var G = FS.grafik = {
    P: {
      proj: proj, lokal: lokal, K: K, zeit: 0, echtZeit: 0, W: 1, H: 1, dpr: 1, aufrecht: 1,
      feldX: feldX, feldZ: feldZ, hexA: hexA
    },
    EASE: EASE,
    start: function (canvas) {
      cv = canvas;
      ctx = cv.getContext('2d');
      T = FS.themen[themaId];
      gl3d = glStart();
      groesseAnpassen();
      if (root.ResizeObserver) { new root.ResizeObserver(groesseAnpassen).observe(cv); }
      root.addEventListener('resize', groesseAnpassen);
      aktualisiereKamera(0);
      laeuft = true;
      requestAnimationFrame(schleife);
    },
    groesseAnpassen: groesseAnpassen,
    thema: function (id) {
      if (id && FS.themen[id]) { themaId = id; T = FS.themen[id]; }
      return themaId;
    },
    themaDaten: function () { return T; },
    hook: function (art, fn) { hooks[art].push(fn); },
    kamera: kam,
    kameraZu: kameraZu,
    naheYaw: naheYaw,
    orbit: function (tempo) { orbitTempo = tempo || 0; },
    parallax: function (nx, ny) { parallax.zielX = nx; parallax.zielY = ny; },
    parallaxAn: function (an) { parallax.an = an; },
    ist3D: function () { return ist3D; },
    setze3D: function (an, dauer) {
      ist3D = an;
      kameraZu({ pitch: an ? PITCH_3D : PITCH_2D }, dauer === undefined ? 0.9 : dauer, 'inOut');
    },
    PITCH_3D: PITCH_3D, PITCH_2D: PITCH_2D, DIST: DIST,
    blickVon: function (farbe, dauer, fertig) {
      var ziel = naheYaw(farbe === 1 ? PI : 0);
      kameraZu({ yaw: ziel }, dauer === undefined ? 1.1 : dauer, 'inOut', fertig, dauer ? function (k) {
        kam.dist = DIST * (1 + 0.22 * Math.sin(k * PI));
      } : null);
    },
    koordinaten: function (an) {
      koordinatenAn = !!an; cacheSchluessel = '';
      if (FS.szene3d) { FS.szene3d.koordinaten(koordinatenAn); }
    },
    proj: proj,
    bodenpunkt: bodenpunkt,
    feldUnter: feldUnter,
    figurUnter: figurUnter,
    figurRechteck: figurRechteck,
    figuren: function () { return figuren; },
    figurAuf: figurAuf,
    neueFigur: function (typ, farbe, sq) { var f = neueFigur(typ, farbe, sq); figuren.push(f); return f; },
    entferne: function (f) { var i = figuren.indexOf(f); if (i >= 0) { figuren.splice(i, 1); } },
    setzeStellung: setzeStellung,
    synchronisiere: synchronisiere,
    bewege: bewege,
    markierung: mark,
    abzeichen: function (sq, symbol, farbe, dauer) {
      abzeichen = sq < 0 ? null : { sq: sq, symbol: symbol, farbe: farbe, start: echtZeit, dauer: dauer || 3.2 };
    },
    feldX: feldX, feldZ: feldZ,
    zeit: function () { return zeit; },
    echtZeit: function () { return echtZeit; },
    canvas: function () { return cv; },
    groesse: function () { return { W: W, H: H }; },
    aufrecht: aufrecht,
    gl: function () { return gl3d; },
    glAufloesung: function () { return gl3d ? glDpr : 0; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
