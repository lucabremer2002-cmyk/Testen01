/*
 * Effekte: Partikel, zersplitternde Figuren, Schockwellen, Licht, Blitze,
 * Kamerawackeln, Hit-Stop, Zeitlupe sowie Konfetti und Feuerwerk über dem
 * ganzen Fenster.
 *
 * Weltpartikel leben in Brettkoordinaten (y nach oben) und prallen vom Brett
 * ab; sie werden über die Hooks der Grafik gezeichnet. Konfetti und Feuerwerk
 * laufen auf einer eigenen Leinwand über der Oberfläche.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PI = Math.PI;

  var stufe = 1;               // Partikelmenge: dezent 0,35 · normal 1 · episch 1,8
  var wackelFaktor = 1;
  var zeitEffekte = true;      // Hit-Stop und Zeitlupe

  var welt = [];               // Funken, Glut, Rauch, Staub, Späne
  var splitterListe = [];      // Bruchstücke von Figuren (2D-Sprites)
  var splitter3d = [];         // Bruchstücke der 3D-Modelle
  var splitterId = 1;
  var boden = [];              // Ringe, Lichtflecken, Brandflecken
  var saeulen = [];            // Lichtsäulen
  var boegen = [];             // Blitzbögen
  var schirm = [];             // Konfetti, Feuerwerk, Sterne (Bildschirm)
  var raketen = [];
  var blitzSchirm = { farbe: '#fff', a: 0 };
  var vignette = { farbe: '#ff0000', a: 0 };

  var trauma = 0, zeitWackel = 0;
  var hitStop = 0, lupeZiel = 1, lupeRest = 0, skala = 1;

  var fx = null, fxCtx = null, fxW = 0, fxH = 0, fxDpr = 1, fxLeer = true;
  var knallHook = null;

  function zufall(a, b) { return a + Math.random() * (b - a); }
  function wahl(liste) { return liste[Math.floor(Math.random() * liste.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function menge(n) { return Math.max(1, Math.round(n * stufe)); }
  function thema() { return FS.grafik.themaDaten(); }

  // weiche Leuchtpunkte je Farbe zwischenspeichern
  var punktCache = {};
  function leuchtPunkt(farbe) {
    var c = punktCache[farbe];
    if (c) { return c; }
    c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.18, farbe);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    punktCache[farbe] = c;
    return c;
  }
  var rauchCache = {};
  function rauchPunkt(farbe) {
    var c = rauchCache[farbe];
    if (c) { return c; }
    c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, FS.grafik.P.hexA(farbe, 0.55));
    rg.addColorStop(0.6, FS.grafik.P.hexA(farbe, 0.22));
    rg.addColorStop(1, FS.grafik.P.hexA(farbe, 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    rauchCache[farbe] = c;
    return c;
  }

  // ------------------------------------------------------------ Zeit

  function zeitSkala(dtReal) {
    if (hitStop > 0) { hitStop -= dtReal; return 0; }
    var ziel = 1;
    if (lupeRest > 0) { lupeRest -= dtReal; ziel = lupeZiel; }
    skala += (ziel - skala) * Math.min(1, dtReal * (ziel < skala ? 14 : 3));
    if (Math.abs(skala - ziel) < 0.002) { skala = ziel; }
    return skala;
  }

  // ------------------------------------------------------------ Wackeln

  function rauschen(t, a) { return Math.sin(t * 1.7 + a) * 0.5 + Math.sin(t * 3.1 + a * 2.3) * 0.3 + Math.sin(t * 5.3 + a * 0.7) * 0.2; }

  function wackeln(dtReal) {
    trauma = Math.max(0, trauma - dtReal * 1.5);
    zeitWackel += dtReal * 28;
    var s = trauma * trauma * wackelFaktor;
    return { x: 16 * s * rauschen(zeitWackel, 0), y: 12 * s * rauschen(zeitWackel, 4.1), rot: 0.022 * s * rauschen(zeitWackel, 8.3) };
  }

  // ------------------------------------------------------------ Weltpartikel

  // art: 0 Funke, 1 Glut, 2 Rauch, 3 Staub, 4 Span
  function partikel(o) {
    if (welt.length > 1800) { welt.splice(0, 200); }
    o.leben = o.maxLeben = o.leben || 1;
    o.rot = o.rot || 0; o.vrot = o.vrot || 0;
    welt.push(o);
    return o;
  }

  function funken(x, y, z, n, farben, tempo, opt) {
    opt = opt || {};
    for (var i = 0; i < menge(n); i++) {
      var w = Math.random() * PI * 2, h = zufall(-0.2, 1), v = zufall(0.35, 1) * (tempo || 6);
      var r = Math.sqrt(1 - h * h);
      partikel({
        art: 0, x: x, y: y, z: z,
        vx: Math.cos(w) * r * v + (opt.vx || 0), vy: h * v + (opt.vy || 1.5), vz: Math.sin(w) * r * v + (opt.vz || 0),
        leben: zufall(0.35, 0.9) * (opt.dauer || 1), groesse: zufall(0.02, 0.05), farbe: wahl(farben), g: opt.g || 9, abprall: true
      });
    }
  }

  function glut(x, y, z, n, farben) {
    for (var i = 0; i < menge(n); i++) {
      partikel({
        art: 1, x: x + zufall(-0.3, 0.3), y: y + zufall(0, 0.4), z: z + zufall(-0.3, 0.3),
        vx: zufall(-0.8, 0.8), vy: zufall(0.4, 1.8), vz: zufall(-0.8, 0.8),
        leben: zufall(0.8, 1.8), groesse: zufall(0.05, 0.11), farbe: wahl(farben), g: -0.3, luft: 1.2
      });
    }
  }

  function rauch(x, y, z, n, farbe, groesse) {
    for (var i = 0; i < menge(n); i++) {
      partikel({
        art: 2, x: x + zufall(-0.25, 0.25), y: y + zufall(0, 0.3), z: z + zufall(-0.25, 0.25),
        vx: zufall(-0.5, 0.5), vy: zufall(0.3, 0.9), vz: zufall(-0.5, 0.5),
        leben: zufall(1, 1.9), groesse: zufall(0.35, 0.6) * (groesse || 1), farbe: farbe, g: -0.2, luft: 1.5,
        wachsen: zufall(0.6, 1.2)
      });
    }
  }

  function staub(x, z, n, farbe) {
    for (var i = 0; i < menge(n); i++) {
      var w = Math.random() * PI * 2, v = zufall(0.8, 1.8);
      partikel({
        art: 3, x: x + Math.cos(w) * 0.25, y: 0.03, z: z + Math.sin(w) * 0.25,
        vx: Math.cos(w) * v, vy: zufall(0.1, 0.5), vz: Math.sin(w) * v,
        leben: zufall(0.4, 0.8), groesse: zufall(0.14, 0.26), farbe: farbe || thema().partikel.staub, g: 0.5, luft: 4, wachsen: 1.2
      });
    }
  }

  function spaene(x, y, z, n, farben, tempo) {
    for (var i = 0; i < menge(n); i++) {
      var w = Math.random() * PI * 2, v = zufall(1.5, 1) * (tempo || 4);
      partikel({
        art: 4, x: x, y: y, z: z,
        vx: Math.cos(w) * v, vy: zufall(2, 5), vz: Math.sin(w) * v,
        leben: zufall(1.2, 2.2), groesse: zufall(0.04, 0.09), farbe: wahl(farben), g: 12, abprall: true,
        rot: zufall(0, PI), vrot: zufall(-14, 14)
      });
    }
  }

  // Leuchtspur hinter ziehenden Figuren
  var spurTakt = 0;
  function spur(f, dt) {
    spurTakt += dt;
    if (spurTakt < 0.012 || stufe < 0.5) { return; }
    spurTakt = 0;
    var th = thema(), st = f.farbe === 0 ? th.weiss : th.schwarz;
    var farbe = st.leuchten || th.seite.akzent;
    partikel({
      art: 1, x: f.x + zufall(-0.08, 0.08), y: f.y + zufall(0.15, 0.55), z: f.z + zufall(-0.08, 0.08),
      vx: 0, vy: 0.2, vz: 0, leben: 0.35, groesse: zufall(0.07, 0.12), farbe: farbe, g: 0, luft: 2
    });
  }

  function aktualisiereWelt(dt) {
    for (var i = welt.length - 1; i >= 0; i--) {
      var p = welt[i];
      p.leben -= dt;
      if (p.leben <= 0) { welt[i] = welt[welt.length - 1]; welt.pop(); continue; }
      p.vy -= (p.g || 0) * dt;
      if (p.luft) { var d = Math.max(0, 1 - p.luft * dt); p.vx *= d; p.vy *= d; p.vz *= d; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.vrot * dt;
      if (p.abprall && p.y < 0 && Math.abs(p.x) < 4.6 && Math.abs(p.z) < 4.6) {
        p.y = 0; p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6; p.vrot *= 0.5;
        if (p.art === 0 && Math.random() < 0.5) { p.leben *= 0.5; }
      }
    }
    for (i = splitterListe.length - 1; i >= 0; i--) {
      var s = splitterListe[i];
      s.leben -= dt;
      if (s.leben <= 0) { splitterListe.splice(i, 1); continue; }
      s.vy -= 13 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.rot += s.vrot * dt;
      if (s.y < s.ruhe && Math.abs(s.x) < 4.6 && Math.abs(s.z) < 4.6) {
        s.y = s.ruhe;
        if (Math.abs(s.vy) > 0.6) { s.vy = -s.vy * 0.32; } else { s.vy = 0; }
        s.vx *= 0.55; s.vz *= 0.55; s.vrot *= 0.5;
      }
    }
    for (i = splitter3d.length - 1; i >= 0; i--) {
      var t = splitter3d[i];
      t.leben -= dt;
      if (t.leben <= 0) { splitter3d.splice(i, 1); continue; }
      t.vy -= 13 * dt;
      t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
      t.winkel += t.vwinkel * dt;
      if (t.y < t.ruhe && Math.abs(t.x) < 4.6 && Math.abs(t.z) < 4.6) {
        t.y = t.ruhe;
        if (Math.abs(t.vy) > 0.7) { t.vy = -t.vy * 0.3; } else { t.vy = 0; }
        t.vx *= 0.5; t.vz *= 0.5; t.vwinkel *= 0.45;
      }
      t.skala = Math.min(1, t.leben / 0.55);
    }
    for (i = boden.length - 1; i >= 0; i--) {
      boden[i].t += dt;
      if (boden[i].t >= boden[i].dauer) { boden.splice(i, 1); }
    }
    for (i = saeulen.length - 1; i >= 0; i--) {
      saeulen[i].t += dt;
      if (saeulen[i].t >= saeulen[i].dauer) { saeulen.splice(i, 1); }
    }
    for (i = boegen.length - 1; i >= 0; i--) {
      var b = boegen[i];
      b.t += dt; b.neu -= dt;
      if (b.t >= b.dauer) { boegen.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------ Boden

  function schockwelle(x, z, radius, farbe, dauer, dicke) {
    boden.push({ art: 'ring', x: x, z: z, r: radius, farbe: farbe, t: 0, dauer: dauer || 0.6, dicke: dicke || 1 });
  }
  function lichtblitz(x, z, farbe, radius, staerke, dauer) {
    boden.push({ art: 'licht', x: x, z: z, r: radius || 1.5, farbe: farbe, t: 0, dauer: dauer || 0.5, staerke: staerke || 1 });
  }
  function brandfleck(x, z, groesse) {
    boden.push({ art: 'brand', x: x + zufall(-0.05, 0.05), z: z + zufall(-0.05, 0.05), r: (groesse || 0.45) * zufall(0.9, 1.15), t: 0, dauer: 6, w: Math.random() * PI });
  }

  var _p = {};
  function zeichneBoden(c, P) {
    for (var i = 0; i < boden.length; i++) {
      var b = boden[i], k = b.t / b.dauer;
      if (b.art === 'ring') {
        var r = b.r * (1 - Math.pow(1 - k, 2.2)), a = (1 - k);
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.beginPath();
        for (var j = 0; j <= 48; j++) {
          var w = j / 48 * PI * 2;
          P.proj(b.x + Math.cos(w) * r, 0.02, b.z + Math.sin(w) * r, _p);
          if (j) { c.lineTo(_p.x, _p.y); } else { c.moveTo(_p.x, _p.y); }
        }
        P.proj(b.x, 0, b.z, _p);
        c.strokeStyle = P.hexA(b.farbe, a * 0.9);
        c.lineWidth = Math.max(1, _p.s * 0.12 * (1 - k) * b.dicke);
        c.shadowColor = b.farbe; c.shadowBlur = 18 * (1 - k);
        c.stroke();
        c.strokeStyle = P.hexA('#ffffff', a * 0.6);
        c.lineWidth = Math.max(0.5, _p.s * 0.03 * (1 - k) * b.dicke);
        c.stroke();
        c.restore();
      } else if (b.art === 'licht') {
        var la = (1 - k) * (1 - k) * b.staerke;
        c.save();
        c.globalCompositeOperation = 'lighter';
        P.lokal(c, b.x, 0, b.z);
        var g = c.createRadialGradient(0, 0, 0, 0, 0, b.r);
        g.addColorStop(0, P.hexA('#ffffff', 0.55 * la));
        g.addColorStop(0.25, P.hexA(b.farbe, 0.55 * la));
        g.addColorStop(1, P.hexA(b.farbe, 0));
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, b.r, 0, PI * 2); c.fill();
        c.restore();
      } else if (b.art === 'brand') {
        var ba = k < 0.7 ? 0.55 : 0.55 * (1 - (k - 0.7) / 0.3);
        c.save();
        P.lokal(c, b.x, 0, b.z);
        c.rotate(b.w);
        c.scale(1, 0.8);
        var gb = c.createRadialGradient(0, 0, 0, 0, 0, b.r);
        gb.addColorStop(0, 'rgba(10,6,4,' + ba.toFixed(3) + ')');
        gb.addColorStop(0.55, 'rgba(20,12,8,' + (ba * 0.6).toFixed(3) + ')');
        gb.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gb;
        c.beginPath(); c.arc(0, 0, b.r, 0, PI * 2); c.fill();
        if (k < 0.35) {
          c.globalCompositeOperation = 'lighter';
          var glut = 1 - k / 0.35;
          var gg = c.createRadialGradient(0, 0, 0, 0, 0, b.r * 0.6);
          gg.addColorStop(0, P.hexA(thema().partikel.glut, 0.5 * glut));
          gg.addColorStop(1, P.hexA(thema().partikel.glut, 0));
          c.fillStyle = gg;
          c.beginPath(); c.arc(0, 0, b.r * 0.6, 0, PI * 2); c.fill();
        }
        c.restore();
      }
    }
  }

  // ------------------------------------------------------------ Splitter

  function zufallsAchse() {
    var w = Math.random() * PI * 2, h = zufall(-1, 1), r = Math.sqrt(1 - h * h);
    return [Math.cos(w) * r, h, Math.sin(w) * r];
  }

  // 3D: das Modell zerfällt in vorbereitete Schalenstücke
  function zerbrich3D(f, impuls, staerke) {
    var teile = FS.szene3d.splitterTeile(f.typ);
    var masse = FS.modelle.MASSE[f.typ] || [1, 0.3];
    var drehung = Math.random() * PI * 2, c = Math.cos(drehung), s = Math.sin(drehung);
    teile.forEach(function (t, i) {
      var mx = t.mitte[0], my = t.mitte[1], mz = t.mitte[2];
      var wx = c * mx + s * mz, wz = -s * mx + c * mz;
      var rl = Math.sqrt(wx * wx + wz * wz) || 1;
      var v = zufall(1.4, 3.4) * (1 + (staerke || 0) * 0.06);
      splitter3d.push({
        id: splitterId++, typ: f.typ, farbe: f.farbe, teil: i,
        x: f.x + wx, y: f.y + my, z: f.z + wz,
        vx: wx / rl * v + (impuls ? impuls.x * 2.2 : 0) + zufall(-0.4, 0.4),
        vy: zufall(2, 4.4) * (0.45 + 0.7 * my / masse[0]),
        vz: wz / rl * v + (impuls ? impuls.z * 2.2 : 0) + zufall(-0.4, 0.4),
        achse: zufallsAchse(), winkel: 0, vwinkel: zufall(-11, 11), drehung: drehung,
        skala: 1, leben: zufall(1.7, 2.5), ruhe: Math.max(0.02, (t.radius || 0.1) * 0.4)
      });
    });
    FS.grafik.entferne(f);
  }

  function zerbrich(f, impuls, staerke) {
    var G = FS.grafik;
    if (G.gl && G.gl() && FS.szene3d && FS.szene3d.aktiv()) { zerbrich3D(f, impuls, staerke); return; }
    var sp = FS.figuren.sprite(f.typ, f.farbe, G.thema());
    var r = G.figurRechteck(f);
    var n = Math.round(clamp(9 * Math.sqrt(stufe) + (staerke || 0) * 2, 5, 18));
    var stuecke = FS.figuren.splitter(sp, f.typ, n);
    var K = G.P.K;
    var auf = G.aufrecht();
    // Bezugspunkt wie beim Zeichnen: Fuß vorne an der Standfläche
    var bx = f.x + Math.sin(K.yaw) * 0.3 * auf, bz = f.z + Math.cos(K.yaw) * 0.3 * auf;
    G.proj(bx, f.y, bz, _p);
    var proPx = r.m / _p.s;                       // Welteinheiten je Sprite-Pixel
    var ankerVersatz = r.ankerY - sp.ankerY;      // 2D: Bezugspunkt Figurenmitte
    var mitteY = -(sp.ankerY - sp.k * FS.figuren.PAD) * 0.5;
    stuecke.forEach(function (s) {
      var dxw = s.dx * proPx, dyw = -(s.dy - ankerVersatz) * proPx;
      // Bildschirm-rechts = K.R, Bildschirm-oben = K.U
      var x = bx + K.Rx * dxw + K.Ux * dyw;
      var y = f.y + K.Uy * dyw;
      var z = bz + K.Rz * dxw + K.Uz * dyw;
      var rx = s.dx, ry = s.dy - mitteY, l = Math.sqrt(rx * rx + ry * ry) || 1;
      var v = zufall(2.2, 4.8) * (1 + (staerke || 0) * 0.08);
      var ox = rx / l * v, oy = -ry / l * v;
      splitterListe.push({
        bild: s.bild, x: x, y: Math.max(0.02, y), z: z,
        vx: K.Rx * ox + (impuls ? impuls.x * 2.2 : 0) + zufall(-0.6, 0.6),
        vy: K.Uy * oy * 0.6 + zufall(2.5, 5.5) * (0.6 + 0.4 * auf),
        vz: K.Rz * ox + (impuls ? impuls.z * 2.2 : 0) + zufall(-0.6, 0.6),
        rot: 0, vrot: zufall(-9, 9), proPx: proPx, leben: zufall(1.5, 2.4), maxLeben: 2.4,
        ruhe: 0.02 + Math.random() * 0.03
      });
    });
    G.entferne(f);
  }

  function sammleObjekte(liste, P) {
    splitterListe.forEach(function (s) {
      P.proj(s.x, s.y, s.z, _p);
      liste.push({ z: _p.z, zeichne: zeichneSplitter, s: s });
    });
  }

  function zeichneSplitter(c, P) {
    var s = this.s;
    P.proj(s.x, s.y, s.z, _p);
    var m = _p.s * s.proPx;
    var a = Math.min(1, s.leben / 0.45);
    c.save();
    c.globalAlpha = a;
    c.translate(_p.x, _p.y);
    c.rotate(s.rot);
    c.scale(m, m);
    c.drawImage(s.bild, -s.bild.width / 2, -s.bild.height / 2);
    c.restore();
  }

  // ------------------------------------------------------------ Säulen und Bögen

  function lichtsaeule(x, z, farbe, dauer) {
    saeulen.push({ x: x, z: z, farbe: farbe, t: 0, dauer: dauer || 1.4 });
  }

  function blitzbogen(von, nach, farbe, dauer) {
    boegen.push({ von: von, nach: nach, farbe: farbe, t: 0, dauer: dauer || 1.3, neu: 0, pfad: null });
  }

  var _q = {};
  function zackenPfad(x0, y0, x1, y1, tiefe, streuung, aus) {
    if (tiefe === 0) { aus.push(x1, y1); return; }
    var mx = (x0 + x1) / 2 + (Math.random() - 0.5) * streuung;
    var my = (y0 + y1) / 2 + (Math.random() - 0.5) * streuung;
    zackenPfad(x0, y0, mx, my, tiefe - 1, streuung * 0.55, aus);
    zackenPfad(mx, my, x1, y1, tiefe - 1, streuung * 0.55, aus);
  }

  function zeichneAdditiv(c, P) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    var i, p;
    for (i = 0; i < welt.length; i++) {
      p = welt[i];
      var a = clamp(p.leben / p.maxLeben, 0, 1);
      P.proj(p.x, p.y, p.z, _p);
      if (p.art === 0) {
        P.proj(p.x - p.vx * 0.035, p.y - p.vy * 0.035, p.z - p.vz * 0.035, _q);
        c.strokeStyle = p.farbe;
        c.globalAlpha = a;
        c.lineWidth = Math.max(1, p.groesse * _p.s);
        c.beginPath(); c.moveTo(_q.x, _q.y); c.lineTo(_p.x, _p.y); c.stroke();
      } else if (p.art === 1) {
        var gr = p.groesse * _p.s * 2.4;
        c.globalAlpha = a;
        c.drawImage(leuchtPunkt(p.farbe), _p.x - gr, _p.y - gr, gr * 2, gr * 2);
      }
    }
    // Lichtsäulen (in der Draufsicht ein pulsierender Lichtkreis)
    var auf = P.aufrecht;
    for (i = 0; i < saeulen.length; i++) {
      var s = saeulen[i], k = s.t / s.dauer;
      var hell = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      P.proj(s.x, 0, s.z, _p);
      c.globalAlpha = 1;
      if (auf > 0.05) {
        var breite = _p.s * (0.9 + 0.4 * Math.sin(k * PI)) * (0.6 + 0.4 * hell);
        var g = c.createLinearGradient(_p.x - breite / 2, 0, _p.x + breite / 2, 0);
        g.addColorStop(0, P.hexA(s.farbe, 0));
        g.addColorStop(0.35, P.hexA(s.farbe, 0.5 * hell * auf));
        g.addColorStop(0.5, P.hexA('#ffffff', 0.85 * hell * auf));
        g.addColorStop(0.65, P.hexA(s.farbe, 0.5 * hell * auf));
        g.addColorStop(1, P.hexA(s.farbe, 0));
        c.fillStyle = g;
        c.fillRect(_p.x - breite / 2, 0, breite, _p.y + _p.s * 0.1);
      }
      if (auf < 0.95) {
        var rad = _p.s * (0.7 + 0.5 * Math.sin(k * PI));
        var rg = c.createRadialGradient(_p.x, _p.y, 0, _p.x, _p.y, rad);
        rg.addColorStop(0, P.hexA('#ffffff', 0.8 * hell * (1 - auf)));
        rg.addColorStop(0.4, P.hexA(s.farbe, 0.5 * hell * (1 - auf)));
        rg.addColorStop(1, P.hexA(s.farbe, 0));
        c.fillStyle = rg;
        c.beginPath(); c.arc(_p.x, _p.y, rad, 0, PI * 2); c.fill();
      }
    }
    c.restore();

    // Rauch, Staub und Späne normal überblendet
    c.save();
    for (i = 0; i < welt.length; i++) {
      p = welt[i];
      if (p.art < 2) { continue; }
      var a2 = clamp(p.leben / p.maxLeben, 0, 1);
      P.proj(p.x, p.y, p.z, _p);
      if (p.art === 4) {
        c.globalAlpha = Math.min(1, a2 * 2);
        c.fillStyle = p.farbe;
        c.save();
        c.translate(_p.x, _p.y);
        c.rotate(p.rot);
        var sg = p.groesse * _p.s;
        c.fillRect(-sg, -sg * 0.45, sg * 2, sg * 0.9);
        c.restore();
      } else {
        var alter = 1 - a2;
        var rr = p.groesse * _p.s * (1 + alter * (p.wachsen || 0.8));
        c.globalAlpha = a2 * (p.art === 3 ? 0.8 : 0.9);
        c.drawImage(rauchPunkt(p.farbe), _p.x - rr, _p.y - rr, rr * 2, rr * 2);
      }
    }
    c.restore();

    // Blitzbögen
    for (i = 0; i < boegen.length; i++) {
      var b = boegen[i];
      if (b.neu <= 0 || !b.pfad) {
        b.neu = 0.05;
        P.proj(b.von.x, b.von.y, b.von.z, _p);
        P.proj(b.nach.x, b.nach.y, b.nach.z, _q);
        var l = Math.sqrt((_q.x - _p.x) * (_q.x - _p.x) + (_q.y - _p.y) * (_q.y - _p.y));
        b.pfad = [_p.x, _p.y];
        zackenPfad(_p.x, _p.y, _q.x, _q.y, 5, l * 0.28, b.pfad);
      }
      var ab = 1 - b.t / b.dauer;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(b.pfad[0], b.pfad[1]);
      for (var j = 2; j < b.pfad.length; j += 2) { c.lineTo(b.pfad[j], b.pfad[j + 1]); }
      c.shadowColor = b.farbe; c.shadowBlur = 18;
      c.strokeStyle = P.hexA(b.farbe, 0.8 * ab);
      c.lineWidth = 4;
      c.stroke();
      c.shadowBlur = 0;
      c.strokeStyle = P.hexA('#ffffff', 0.9 * ab);
      c.lineWidth = 1.5;
      c.stroke();
      c.restore();
    }
  }

  // ------------------------------------------------------------ Bildschirm-Effekte

  function fxGroesse() {
    if (!fx) { return; }
    fxDpr = Math.min(2, root.devicePixelRatio || 1);
    fxW = root.innerWidth; fxH = root.innerHeight;
    fx.width = Math.round(fxW * fxDpr); fx.height = Math.round(fxH * fxDpr);
  }

  var KONFETTI_FARBEN = ['#ff3b6b', '#ffd23f', '#3bceac', '#4d8bff', '#b15cff', '#ff8c42', '#ffffff'];

  function konfetti(n, farben) {
    farben = farben || KONFETTI_FARBEN;
    for (var i = 0; i < menge(n || 160); i++) {
      schirm.push({
        art: 'konfetti', x: zufall(-0.1, 1.1) * fxW, y: zufall(-0.6, -0.02) * fxH,
        vx: zufall(-60, 60), vy: zufall(40, 160), rot: zufall(0, PI * 2), vrot: zufall(-6, 6),
        phase: zufall(0, PI * 2), vphase: zufall(5, 12), b: zufall(7, 13), h: zufall(4, 7),
        farbe: wahl(farben), leben: zufall(5, 8)
      });
    }
  }

  function kanone(x, y, richtung, n, farben) {
    farben = farben || KONFETTI_FARBEN;
    for (var i = 0; i < menge(n || 60); i++) {
      var w = richtung + zufall(-0.45, 0.45), v = zufall(500, 1100);
      schirm.push({
        art: 'konfetti', x: x, y: y, vx: Math.cos(w) * v, vy: Math.sin(w) * v, rot: zufall(0, PI * 2), vrot: zufall(-10, 10),
        phase: zufall(0, PI * 2), vphase: zufall(6, 14), b: zufall(7, 13), h: zufall(4, 7), farbe: wahl(farben), leben: zufall(4, 6), luft: 1.6
      });
    }
  }

  function rakete(farben) {
    farben = farben || KONFETTI_FARBEN;
    raketen.push({
      x: zufall(0.15, 0.85) * fxW, y: fxH + 10, vx: zufall(-40, 40), vy: -zufall(650, 900),
      ziel: zufall(0.15, 0.45) * fxH, farbe: wahl(farben), farbe2: wahl(farben), spur: 0
    });
  }

  var feuerwerkTimer = [];
  function feuerwerk(anzahl, dauer, farben) {
    anzahl = Math.max(1, Math.round((anzahl || 6) * Math.sqrt(stufe)));
    for (var i = 0; i < anzahl; i++) {
      feuerwerkTimer.push(setTimeout(function () { rakete(farben); }, (i / anzahl) * (dauer || 3) * 1000 + Math.random() * 300));
    }
  }

  function zerplatze(r) {
    var n = menge(70), form = Math.random();
    for (var i = 0; i < n; i++) {
      var w = i / n * PI * 2 + zufall(-0.05, 0.05), v = zufall(140, 330);
      if (form < 0.3) { v = 260 + Math.sin(w * 5) * 80; }
      schirm.push({
        art: 'funke', x: r.x, y: r.y, vx: Math.cos(w) * v, vy: Math.sin(w) * v,
        farbe: i % 3 === 0 ? r.farbe2 : r.farbe, leben: zufall(0.9, 1.6), max: 1.6, luft: 1.4, g: 160, gross: zufall(1.6, 2.8)
      });
    }
    blitzSchirm.farbe = r.farbe; blitzSchirm.a = Math.max(blitzSchirm.a, 0.08);
    if (knallHook) { knallHook(); }
  }

  function sterne(x, y, n, farben) {
    farben = farben || ['#ffe066', '#ffffff', '#ffd23f'];
    for (var i = 0; i < menge(n || 24); i++) {
      var w = Math.random() * PI * 2, v = zufall(80, 260);
      schirm.push({ art: 'stern', x: x, y: y, vx: Math.cos(w) * v, vy: Math.sin(w) * v - 60, farbe: wahl(farben), leben: zufall(0.6, 1.1), max: 1.1, luft: 2.5, g: 120, rot: zufall(0, PI), vrot: zufall(-6, 6), gross: zufall(5, 9) });
    }
  }

  function schirmBlitz(farbe, a) { blitzSchirm.farbe = farbe || '#ffffff'; blitzSchirm.a = Math.max(blitzSchirm.a, a || 0.4); }
  function setzeVignette(farbe, a) { vignette.farbe = farbe; vignette.a = Math.max(vignette.a, a || 0.5); }

  function sternPfad(c, r) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var w = i / 10 * PI * 2 - PI / 2, rr = i % 2 ? r * 0.45 : r;
      if (i) { c.lineTo(Math.cos(w) * rr, Math.sin(w) * rr); } else { c.moveTo(Math.cos(w) * rr, Math.sin(w) * rr); }
    }
    c.closePath();
  }

  function aktualisiereSchirm(dtReal) {
    if (!fx) { return; }
    var aktiv = schirm.length || raketen.length || blitzSchirm.a > 0.005 || vignette.a > 0.005;
    if (!aktiv) {
      if (!fxLeer) { fxCtx.setTransform(1, 0, 0, 1, 0, 0); fxCtx.clearRect(0, 0, fx.width, fx.height); fxLeer = true; }
      return;
    }
    fxLeer = false;
    var c = fxCtx, i;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, fx.width, fx.height);
    c.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);

    if (vignette.a > 0.005) {
      var vg = c.createRadialGradient(fxW / 2, fxH / 2, Math.min(fxW, fxH) * 0.35, fxW / 2, fxH / 2, Math.max(fxW, fxH) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, FS.grafik.P.hexA(vignette.farbe, vignette.a));
      c.fillStyle = vg;
      c.fillRect(0, 0, fxW, fxH);
      vignette.a *= Math.pow(0.08, dtReal);
    }

    for (i = raketen.length - 1; i >= 0; i--) {
      var r = raketen[i];
      r.vy += 380 * dtReal;
      r.x += r.vx * dtReal; r.y += r.vy * dtReal;
      r.spur += dtReal;
      if (r.spur > 0.016) {
        r.spur = 0;
        schirm.push({ art: 'funke', x: r.x, y: r.y, vx: zufall(-20, 20), vy: zufall(10, 60), farbe: '#ffd9a0', leben: 0.45, max: 0.45, luft: 2, g: 40, gross: 1.6 });
      }
      if (r.y <= r.ziel || r.vy >= -60) { zerplatze(r); raketen.splice(i, 1); }
    }

    for (i = schirm.length - 1; i >= 0; i--) {
      var p = schirm[i];
      p.leben -= dtReal;
      if (p.leben <= 0 || p.y > fxH + 40) { schirm[i] = schirm[schirm.length - 1]; schirm.pop(); continue; }
      if (p.luft) { var d = Math.max(0, 1 - p.luft * dtReal); p.vx *= d; p.vy *= d; }
      if (p.art === 'konfetti') {
        p.vy += 260 * dtReal;
        if (p.vy > 170 && !p.luft) { p.vy = 170; }
        if (p.luft && p.vy > 170) { p.vy = 170; }
        p.vx += Math.sin(p.phase * 0.7) * 30 * dtReal;
        p.phase += p.vphase * dtReal;
        p.rot += p.vrot * dtReal;
      } else {
        p.vy += (p.g || 0) * dtReal;
        if (p.vrot) { p.rot += p.vrot * dtReal; }
      }
      p.x += p.vx * dtReal; p.y += p.vy * dtReal;
    }

    c.save();
    for (i = 0; i < schirm.length; i++) {
      p = schirm[i];
      if (p.art !== 'konfetti') { continue; }
      c.globalAlpha = Math.min(1, p.leben);
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.scale(1, Math.cos(p.phase));
      c.fillStyle = p.farbe;
      c.fillRect(-p.b / 2, -p.h / 2, p.b, p.h);
      c.restore();
    }
    c.restore();

    c.save();
    c.globalCompositeOperation = 'lighter';
    for (i = 0; i < schirm.length; i++) {
      p = schirm[i];
      if (p.art === 'konfetti') { continue; }
      var a = clamp(p.leben / (p.max || 1), 0, 1);
      c.globalAlpha = a;
      if (p.art === 'stern') {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.fillStyle = p.farbe;
        sternPfad(c, p.gross);
        c.fill();
        c.restore();
      } else {
        var gg = p.gross * 3.2;
        c.drawImage(leuchtPunkt(p.farbe), p.x - gg, p.y - gg, gg * 2, gg * 2);
      }
    }
    c.restore();

    if (blitzSchirm.a > 0.005) {
      c.globalAlpha = blitzSchirm.a;
      c.fillStyle = blitzSchirm.farbe;
      c.fillRect(0, 0, fxW, fxH);
      c.globalAlpha = 1;
      blitzSchirm.a *= Math.pow(0.004, dtReal);
    }
  }

  // ------------------------------------------------------------ Zusammengesetzte Effekte

  // Einschlag beim Schlagen: Funken, Glut, Rauch, Splitter, Ring, Licht
  function einschlag(x, z, wert, farbeOpfer) {
    var th = thema(), pf = th.partikel;
    var w = Math.max(1, wert || 1);
    funken(x, 0.45, z, 22 + w * 9, pf.funken, 5 + w * 0.6);
    glut(x, 0.2, z, 6 + w * 2, pf.funken);
    rauch(x, 0.2, z, 3 + Math.round(w * 0.8), pf.rauch, 0.8 + w * 0.08);
    spaene(x, 0.5, z, 6 + w * 2, [farbeOpfer || pf.staub, pf.staub, pf.glut], 2.5 + w * 0.3);
    lichtblitz(x, z, pf.glut, 1.3 + w * 0.22, 1, 0.55);
    schockwelle(x, z, 1.2 + w * 0.32, th.seite.akzent, 0.55 + w * 0.03, 1 + w * 0.12);
    if (w >= 5) { schockwelle(x, z, 2.6 + w * 0.2, th.seite.akzent2, 0.9, 1.6); }
    brandfleck(x, z, 0.38 + w * 0.025);
  }

  function zurueckSetzen() {
    welt.length = 0; splitterListe.length = 0; splitter3d.length = 0; boden.length = 0; saeulen.length = 0; boegen.length = 0;
    schirm.length = 0; raketen.length = 0;
    feuerwerkTimer.forEach(clearTimeout); feuerwerkTimer = [];
    blitzSchirm.a = 0; vignette.a = 0; trauma = 0; hitStop = 0; lupeRest = 0; skala = 1;
  }

  var E = FS.effekte = {
    init: function (fxCanvas) {
      fx = fxCanvas;
      fxCtx = fx.getContext('2d');
      fxGroesse();
      root.addEventListener('resize', fxGroesse);
      var G = FS.grafik;
      G.hook('boden', zeichneBoden);
      G.hook('objekte', sammleObjekte);
      G.hook('additiv', zeichneAdditiv);
      G.hook('bild', function (dtReal, dt) { aktualisiereWelt(dt); aktualisiereSchirm(dtReal); });
    },
    stufe: function (s) {
      if (s === 'dezent') { stufe = 0.35; zeitEffekte = false; }
      else if (s === 'episch') { stufe = 1.8; zeitEffekte = true; }
      else { stufe = 1; zeitEffekte = true; }
    },
    stufeWert: function () { return stufe; },
    wackelnAn: function (an) { wackelFaktor = an ? (stufe > 1.5 ? 1.35 : 1) : 0; },
    zeitSkala: zeitSkala,
    wackeln: wackeln,
    trauma: function (m) { trauma = Math.min(1, trauma + m * (stufe > 1.5 ? 1.25 : stufe < 0.5 ? 0.5 : 1)); },
    hitStop: function (ms) { if (zeitEffekte) { hitStop = Math.max(hitStop, ms / 1000 * (stufe > 1.5 ? 1.3 : 1)); } },
    zeitlupe: function (faktor, dauer) { if (zeitEffekte) { lupeZiel = faktor; lupeRest = dauer; } },
    zeitlupeEnde: function () { lupeRest = 0; },
    funken: funken, glut: glut, rauch: rauch, staub: staub, spaene: spaene, spur: spur,
    schockwelle: schockwelle, lichtblitz: lichtblitz, brandfleck: brandfleck,
    zerbrich: zerbrich, lichtsaeule: lichtsaeule, blitzbogen: blitzbogen,
    einschlag: einschlag,
    konfetti: konfetti, kanone: kanone, feuerwerk: feuerwerk, sterne: sterne,
    schirmBlitz: schirmBlitz, vignette: setzeVignette,
    knall: function (fn) { knallHook = fn; },
    zurueckSetzen: zurueckSetzen,
    bodenListe: function () { return boden; },
    splitter3d: function () { return splitter3d; },
    splitter3dLeeren: function () { splitter3d.length = 0; },
    aktiv: function () { return welt.length + splitterListe.length + splitter3d.length + schirm.length + raketen.length; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
