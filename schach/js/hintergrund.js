/*
 * Animierter Hintergrund je Thema: Synthwave-Gitter mit Sonne (Neon),
 * Lichtkegel mit tanzendem Staub (Holz), Polarlicht mit Schneefall (Eis),
 * Vulkane mit aufsteigender Glut (Lava).
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PI = Math.PI;

  var cv = null, ctx = null, W = 1, H = 1, dpr = 1;
  var art = 'neon', T = null;
  var t = 0, letzt = 0;
  var teilchen = [];
  var sternschnuppe = null;
  var puls = { farbe: '#ffffff', a: 0 };
  var ruhig = false;
  var statischBild = null, statischSchluessel = '';
  var bandBild = null;

  function zufall(a, b) { return a + Math.random() * (b - a); }

  function hexA(hex, a) { return FS.grafik ? FS.grafik.P.hexA(hex, a) : hex; }

  function groesse() {
    dpr = Math.min(1.5, root.devicePixelRatio || 1);
    W = Math.max(1, root.innerWidth); H = Math.max(1, root.innerHeight);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    statischSchluessel = '';
    neueTeilchen();
  }

  function neueTeilchen() {
    teilchen = [];
    var flaeche = W * H, i;
    if (art === 'neon') {
      for (i = 0; i < Math.min(170, flaeche / 7000); i++) {
        teilchen.push({ x: Math.random() * W, y: Math.random() * H * 0.55, r: zufall(0.4, 1.6), ph: zufall(0, PI * 2), v: zufall(0.6, 2.4) });
      }
    } else if (art === 'holz') {
      for (i = 0; i < Math.min(80, flaeche / 16000); i++) {
        teilchen.push({ x: Math.random() * W, y: Math.random() * H, vx: zufall(-6, 6), vy: zufall(-5, 3), r: zufall(0.8, 2.6), ph: zufall(0, PI * 2) });
      }
    } else if (art === 'eis') {
      for (i = 0; i < Math.min(160, flaeche / 6500); i++) {
        teilchen.push({ x: Math.random() * W, y: Math.random() * H, vy: zufall(14, 42), r: zufall(0.7, 2.6), ph: zufall(0, PI * 2), w: zufall(0.4, 1.4) });
      }
    } else {
      for (i = 0; i < Math.min(90, flaeche / 12000); i++) { teilchen.push(neueGlut(true)); }
    }
  }

  function neueGlut(irgendwo) {
    return {
      x: Math.random() * W, y: irgendwo ? Math.random() * H : H + 10,
      vx: zufall(-8, 8), vy: -zufall(18, 60), r: zufall(0.8, 2.4), ph: zufall(0, PI * 2),
      farbe: Math.random() < 0.5 ? '#ff8a1f' : (Math.random() < 0.5 ? '#ffcf5a' : '#ff3d00')
    };
  }

  // ------------------------------------------------------------ statische Ebene

  function berge(g, basisY, hoehe, zacken, farbe, rand, saat) {
    var s = saat;
    function zz() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, basisY);
    var x = 0, schritt = W / zacken;
    var pkte = [[0, basisY]];
    while (x < W) {
      x += schritt * (0.6 + zz() * 0.8);
      var y = basisY - hoehe * (0.25 + zz() * 0.75);
      pkte.push([Math.min(W, x), y]);
      x += schritt * (0.4 + zz() * 0.5);
      pkte.push([Math.min(W, x), basisY - hoehe * zz() * 0.3]);
    }
    pkte.forEach(function (p) { g.lineTo(p[0], p[1]); });
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = farbe;
    g.fill();
    if (rand) {
      g.beginPath();
      pkte.forEach(function (p, k) { if (k) { g.lineTo(p[0], p[1]); } else { g.moveTo(p[0], p[1]); } });
      g.strokeStyle = rand;
      g.lineWidth = 1.5;
      g.shadowColor = rand; g.shadowBlur = 10;
      g.stroke();
      g.shadowBlur = 0;
    }
  }

  function baueStatisch() {
    var schluessel = art + W + 'x' + H + dpr;
    if (statischSchluessel === schluessel) { return; }
    statischSchluessel = schluessel;
    if (!statischBild) { statischBild = document.createElement('canvas'); }
    statischBild.width = cv.width; statischBild.height = cv.height;
    var g = statischBild.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var s = T.seite;
    var lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, s.oben);
    lg.addColorStop(1, s.unten);
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);
    var m = Math.min(W, H), horizont = H * 0.6;

    if (art === 'neon') {
      // Sonne mit Streifen
      var R = m * 0.3, sonne = document.createElement('canvas');
      sonne.width = sonne.height = Math.ceil(R * 2 * dpr);
      var sg = sonne.getContext('2d');
      sg.scale(dpr, dpr);
      var gr = sg.createLinearGradient(0, 0, 0, R * 2);
      gr.addColorStop(0, '#ffe66d'); gr.addColorStop(0.45, '#ff5fa2'); gr.addColorStop(1, '#8b2cff');
      sg.fillStyle = gr;
      sg.beginPath(); sg.arc(R, R, R, 0, PI * 2); sg.fill();
      sg.globalCompositeOperation = 'destination-out';
      for (var i = 0; i < 7; i++) {
        var y = R * (1.0 + i * 0.14), d = 2 + i * 1.6;
        sg.fillRect(0, y, R * 2, d);
      }
      g.save();
      g.shadowColor = '#ff5fa2'; g.shadowBlur = 60;
      g.globalAlpha = 0.85;
      g.drawImage(sonne, W / 2 - R, horizont - R * 1.25, R * 2, R * 2);
      g.restore();
      berge(g, horizont, m * 0.12, 9, '#12062b', '#e879f9', 7);
      var bg = g.createLinearGradient(0, horizont, 0, H);
      bg.addColorStop(0, '#120428'); bg.addColorStop(1, '#05020f');
      g.fillStyle = bg;
      g.fillRect(0, horizont, W, H - horizont);
      var hg = g.createLinearGradient(0, horizont - 3, 0, horizont + 3);
      hg.addColorStop(0, 'rgba(232,121,249,0)'); hg.addColorStop(0.5, 'rgba(255,170,250,0.9)'); hg.addColorStop(1, 'rgba(232,121,249,0)');
      g.fillStyle = hg;
      g.fillRect(0, horizont - 3, W, 6);
    } else if (art === 'holz') {
      // Wandvertäfelung und Lichtkegel einer Lampe
      g.globalAlpha = 0.07;
      for (var x = 0; x < W; x += 90) {
        g.fillStyle = (x / 90) % 2 ? '#000000' : '#5a3a22';
        g.fillRect(x, 0, 90, H);
      }
      g.globalAlpha = 1;
      var lk = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.65);
      lk.addColorStop(0, 'rgba(255,196,120,0.34)');
      lk.addColorStop(0.45, 'rgba(255,160,80,0.10)');
      lk.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lk;
      g.fillRect(0, 0, W, H);
    } else if (art === 'eis') {
      for (var k = 0; k < 120; k++) {
        g.fillStyle = 'rgba(255,255,255,' + zufall(0.15, 0.6).toFixed(2) + ')';
        g.fillRect(Math.random() * W, Math.random() * H * 0.5, 1.2, 1.2);
      }
      berge(g, H * 0.78, m * 0.22, 7, '#0b2742', 'rgba(190,235,255,0.7)', 3);
      berge(g, H * 0.86, m * 0.14, 11, '#0f3354', 'rgba(220,245,255,0.5)', 11);
    } else {
      berge(g, H * 0.8, m * 0.3, 5, '#140605', '#ff5a1f', 5);
      berge(g, H * 0.9, m * 0.12, 12, '#0c0403', '#ff3d00', 13);
      // glühende Risse
      g.save();
      g.strokeStyle = '#ff6a00'; g.lineWidth = 1.6; g.shadowColor = '#ff3d00'; g.shadowBlur = 12;
      for (var r = 0; r < 9; r++) {
        var x0 = Math.random() * W, y0 = H * zufall(0.9, 1);
        g.beginPath(); g.moveTo(x0, y0);
        for (var j = 0; j < 6; j++) { x0 += zufall(-40, 40); y0 += zufall(-4, 10); g.lineTo(x0, y0); }
        g.stroke();
      }
      g.restore();
    }

    // Vignette
    var vg = g.createRadialGradient(W / 2, H / 2, m * 0.3, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  // Polarlicht-Streifen: senkrechter Verlauf, wird spaltenweise gestreckt
  function band() {
    if (bandBild) { return bandBild; }
    bandBild = document.createElement('canvas');
    bandBild.width = 4; bandBild.height = 128;
    var g = bandBild.getContext('2d'), lg = g.createLinearGradient(0, 0, 0, 128);
    lg.addColorStop(0, 'rgba(120,255,200,0)');
    lg.addColorStop(0.55, 'rgba(120,255,200,0.55)');
    lg.addColorStop(0.8, 'rgba(110,200,255,0.35)');
    lg.addColorStop(1, 'rgba(160,120,255,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 4, 128);
    return bandBild;
  }

  // ------------------------------------------------------------ Bild

  function zeichne(dt) {
    var g = ctx, i, p;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(statischBild, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var tempo = ruhig ? 0.25 : 1;

    if (art === 'neon') {
      var horizont = H * 0.6;
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (i = 0; i < teilchen.length; i++) {
        p = teilchen[i];
        var a = 0.35 + 0.65 * Math.abs(Math.sin(t * p.v + p.ph));
        g.fillStyle = 'rgba(220,240,255,' + (a * 0.8).toFixed(3) + ')';
        g.fillRect(p.x, p.y, p.r, p.r);
      }
      // Sternschnuppe
      if (!sternschnuppe && !ruhig && Math.random() < dt * 0.08) {
        sternschnuppe = { x: zufall(0.1, 0.9) * W, y: zufall(0.05, 0.3) * H, vx: zufall(-500, 500), vy: zufall(120, 260), t: 0 };
      }
      if (sternschnuppe) {
        var ss = sternschnuppe;
        ss.t += dt; ss.x += ss.vx * dt; ss.y += ss.vy * dt;
        var sa = Math.max(0, 1 - ss.t / 0.9);
        var lg = g.createLinearGradient(ss.x, ss.y, ss.x - ss.vx * 0.12, ss.y - ss.vy * 0.12);
        lg.addColorStop(0, 'rgba(255,255,255,' + sa.toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(125,249,255,0)');
        g.strokeStyle = lg; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(ss.x, ss.y); g.lineTo(ss.x - ss.vx * 0.12, ss.y - ss.vy * 0.12); g.stroke();
        if (ss.t > 0.9) { sternschnuppe = null; }
      }
      // Gitterboden
      var fluchtX = W / 2, tiefe = H - horizont;
      g.strokeStyle = 'rgba(232,121,249,0.42)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (i = -14; i <= 14; i++) {
        g.moveTo(fluchtX + i * 6, horizont);
        g.lineTo(fluchtX + i * W * 0.16, H);
      }
      var versatz = (t * 0.35 * tempo) % 1;
      for (i = 0; i < 14; i++) {
        var q = (i + versatz) / 14;
        var y = horizont + tiefe * q * q;
        g.moveTo(0, y); g.lineTo(W, y);
      }
      g.stroke();
      g.restore();
    } else if (art === 'holz') {
      var flackern = 0.85 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 3.1) + 0.05 * Math.sin(t * 17);
      g.save();
      g.globalCompositeOperation = 'lighter';
      var lk = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.min(W, H) * 0.6);
      lk.addColorStop(0, 'rgba(255,190,110,' + (0.1 * flackern).toFixed(3) + ')');
      lk.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = lk;
      g.fillRect(0, 0, W, H);
      for (i = 0; i < teilchen.length; i++) {
        p = teilchen[i];
        p.x += (p.vx + Math.sin(t * 0.7 + p.ph) * 4) * dt * tempo;
        p.y += (p.vy + Math.cos(t * 0.5 + p.ph) * 3) * dt * tempo;
        if (p.x < -10) { p.x = W + 10; } else if (p.x > W + 10) { p.x = -10; }
        if (p.y < -10) { p.y = H + 10; } else if (p.y > H + 10) { p.y = -10; }
        var dx = (p.x - W / 2) / W, dy = (p.y - H * 0.42) / H;
        var licht = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 1.8);
        var al = (0.15 + 0.6 * licht) * (0.6 + 0.4 * Math.sin(t * 2 + p.ph));
        g.fillStyle = 'rgba(255,220,160,' + al.toFixed(3) + ')';
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, PI * 2); g.fill();
      }
      g.restore();
    } else if (art === 'eis') {
      g.save();
      g.globalCompositeOperation = 'lighter';
      var b = band(), sp = 14;
      for (var k = 0; k < 3; k++) {
        var hoehe = H * (0.22 + k * 0.05);
        for (var x = -sp; x < W + sp; x += sp) {
          var yy = H * (0.1 + k * 0.07) + Math.sin(x * 0.0035 + t * 0.25 * tempo + k * 2.1) * H * 0.06 +
            Math.sin(x * 0.011 - t * 0.4 * tempo + k) * H * 0.018;
          var hell = 0.35 + 0.35 * Math.sin(x * 0.006 + t * 0.6 * tempo + k * 1.7) + 0.2 * Math.sin(x * 0.021 - t * tempo);
          if (hell <= 0.02) { continue; }
          g.globalAlpha = hell * (k === 1 ? 0.55 : 0.4);
          g.drawImage(b, x, yy, sp + 1, hoehe);
        }
      }
      g.globalAlpha = 1;
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (i = 0; i < teilchen.length; i++) {
        p = teilchen[i];
        p.y += p.vy * dt * tempo;
        p.x += Math.sin(t * p.w + p.ph) * 12 * dt * tempo;
        if (p.y > H + 5) { p.y = -5; p.x = Math.random() * W; }
        g.globalAlpha = 0.35 + p.r * 0.2;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    } else {
      g.save();
      g.globalCompositeOperation = 'lighter';
      var glimmen = 0.6 + 0.25 * Math.sin(t * 1.3) + 0.15 * Math.sin(t * 3.7);
      var bg = g.createLinearGradient(0, H, 0, H * 0.55);
      bg.addColorStop(0, 'rgba(255,80,0,' + (0.35 * glimmen).toFixed(3) + ')');
      bg.addColorStop(1, 'rgba(255,80,0,0)');
      g.fillStyle = bg;
      g.fillRect(0, H * 0.55, W, H * 0.45);
      for (i = 0; i < teilchen.length; i++) {
        p = teilchen[i];
        p.x += (p.vx + Math.sin(t * 2 + p.ph) * 10) * dt * tempo;
        p.y += p.vy * dt * tempo;
        if (p.y < -10) { teilchen[i] = neueGlut(false); continue; }
        var ga = Math.min(1, p.y / H + 0.2) * (0.5 + 0.5 * Math.sin(t * 9 + p.ph));
        g.fillStyle = hexA(p.farbe, Math.max(0, ga));
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, PI * 2); g.fill();
      }
      g.restore();
    }

    if (puls.a > 0.004) {
      var pg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
      pg.addColorStop(0, hexA(puls.farbe, 0));
      pg.addColorStop(1, hexA(puls.farbe, puls.a));
      g.fillStyle = pg;
      g.fillRect(0, 0, W, H);
      puls.a *= Math.pow(0.05, dt);
    }
  }

  function schleife(ts) {
    var dt = letzt ? Math.min(0.05, (ts - letzt) / 1000) : 0.016;
    letzt = ts;
    t += dt;
    baueStatisch();
    zeichne(dt);
    requestAnimationFrame(schleife);
  }

  FS.hintergrund = {
    start: function (canvas) {
      cv = canvas;
      ctx = cv.getContext('2d');
      T = FS.themen[art];
      groesse();
      root.addEventListener('resize', groesse);
      requestAnimationFrame(schleife);
    },
    thema: function (id) {
      if (!FS.themen[id]) { return; }
      art = FS.themen[id].umgebung || id;
      T = FS.themen[id];
      statischSchluessel = '';
      if (cv) { neueTeilchen(); }
    },
    puls: function (farbe, staerke) { puls.farbe = farbe; puls.a = Math.max(puls.a, staerke || 0.3); },
    ruhig: function (an) { ruhig = !!an; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
