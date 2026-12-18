/*
 * Modelle: 3D-Geometrie für Figuren und Brett (ohne Abhängigkeiten).
 *
 * Maße in Feldbreiten, y zeigt nach oben. Jede Figur steht auf y = 0, ihre
 * Achse ist die y-Achse. Bauer, Turm, Läufer, Dame und König sind Drehkörper
 * aus Staunton-Profilen; Zinnen, Krone und Kreuz kommen als eigene Teile
 * dazu. Der Springerkopf entsteht aus einem Abstandsfeld (Seitenumriss mit
 * gerundeter Dicke, Ohrenspalt und Augen), das per „Surface Nets“ in ein
 * glattes Netz verwandelt wird. Der Springer blickt nach −x, der Schlitz des
 * Läufers zeigt nach +z.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PI = Math.PI;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function glatt(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // ------------------------------------------------------------ Netz-Sammler

  // je Punkt: Lage, Normale und Umgebungsverdeckung (1 = frei, kleiner = in einer Kehle)
  function Netz() { this.p = []; this.n = []; this.a = []; this.i = []; }

  Netz.prototype.punkt = function (x, y, z, nx, ny, nz, ao) {
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    this.p.push(x, y, z);
    this.n.push(nx / l, ny / l, nz / l);
    this.a.push(ao === undefined ? 1 : ao);
    return this.p.length / 3 - 1;
  };

  // Dreieck; die Drehrichtung folgt den Punktnormalen (außen = gegen den Uhrzeigersinn)
  Netz.prototype.dreieck = function (a, b, c) {
    var p = this.p, n = this.n, a3 = a * 3, b3 = b * 3, c3 = c * 3;
    var ux = p[b3] - p[a3], uy = p[b3 + 1] - p[a3 + 1], uz = p[b3 + 2] - p[a3 + 2];
    var vx = p[c3] - p[a3], vy = p[c3 + 1] - p[a3 + 1], vz = p[c3 + 2] - p[a3 + 2];
    var kx = uy * vz - uz * vy, ky = uz * vx - ux * vz, kz = ux * vy - uy * vx;
    if (kx * kx + ky * ky + kz * kz < 1e-18) { return; }
    var sx = n[a3] + n[b3] + n[c3], sy = n[a3 + 1] + n[b3 + 1] + n[c3 + 1], sz = n[a3 + 2] + n[b3 + 2] + n[c3 + 2];
    if (kx * sx + ky * sy + kz * sz < 0) { this.i.push(a, c, b); } else { this.i.push(a, b, c); }
  };

  Netz.prototype.viereck = function (a, b, c, d) { this.dreieck(a, b, c); this.dreieck(a, c, d); };

  Netz.prototype.fertig = function () {
    return { pos: new Float32Array(this.p), nor: new Float32Array(this.n), ao: new Float32Array(this.a), idx: new Uint32Array(this.i) };
  };

  // ------------------------------------------------------------ Profilkurven

  function bezier(p0, p1, p2, p3, n) {
    var a = [];
    for (var k = 1; k <= n; k++) {
      var t = k / n, u = 1 - t;
      a.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
    return a;
  }

  // Kreisbogen ohne Startpunkt (Winkel in Grad)
  function bogen(cx, cy, r, a0, a1, n) {
    var a = [];
    for (var k = 1; k <= n; k++) {
      var w = (a0 + (a1 - a0) * k / n) * PI / 180;
      a.push([cx + r * Math.cos(w), cy + r * Math.sin(w)]);
    }
    return a;
  }

  function Profil() { this.pkte = [[0, 0]]; }
  Profil.prototype.zu = function (r, y) { this.pkte.push([r, y]); return this; };
  Profil.prototype.mehr = function (liste) { this.pkte = this.pkte.concat(liste); return this; };
  Profil.prototype.letzter = function () { return this.pkte[this.pkte.length - 1]; };
  Profil.prototype.kurve = function (p1, p2, p3, n) { this.mehr(bezier(this.letzter(), p1, p2, p3, n || 10)); return this; };
  Profil.prototype.bogen = function (cx, cy, r, a0, a1, n) { this.mehr(bogen(cx, cy, r, a0, a1, n || 6)); return this; };
  // Wulst: halbrunder Ring nach außen, beginnend am letzten Punkt
  Profil.prototype.wulst = function (r, hoehe) {
    var p = this.letzter(), h = hoehe / 2;
    return this.bogen(p[0], p[1] + h, h, 270, 450, 8).zu(p[0] - r * 0.1, p[1] + hoehe);
  };

  // Gemeinsamer Staunton-Fuß bis zum Ansatz des Körpers
  function fuss(pr, R) {
    var c = R * 0.86;
    pr.zu(R - 0.012, 0).bogen(R - 0.012, 0.012, 0.012, 270, 360, 3)
      .zu(R, 0.044).bogen(R - 0.024, 0.044, 0.024, 0, 90, 6)
      .zu(c, 0.07)
      .bogen(c, 0.1, 0.03, 270, 180, 6)
      .bogen(c - 0.03, 0.119, 0.019, 270, 450, 8);
    return pr;
  }

  // Ring mit gerundeter Kante (Kragen), beginnend am letzten Punkt
  function kragen(pr, rAussen, dicke, rDanach) {
    var p = pr.letzter(), h = dicke / 2;
    pr.zu(rAussen - h, p[1] + 0.004)
      .bogen(rAussen - h, p[1] + 0.004 + h, h, 270, 450, 8)
      .zu(rDanach, p[1] + 0.008 + dicke);
    return pr;
  }

  // Profil (r, y) an der Achse spiegeln: geschlossener Querschnitt des Drehkörpers
  function gespiegelt(pkte) {
    var poly = pkte.filter(function (p) { return true; }).map(function (p) { return [Math.max(0, p[0]), p[1]]; });
    for (var i = pkte.length - 1; i >= 0; i--) {
      if (pkte[i][0] > 1e-6) { poly.push([-pkte[i][0], pkte[i][1]]); }
    }
    return poly.filter(function (p, k) {
      var q = poly[(k + poly.length - 1) % poly.length];
      return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-9;
    });
  }

  // vorzeichenbehafteter Abstand zu einem geschlossenen Polygon (innen negativ)
  function abstand2D(poly, px, py) {
    var best = 1e9, innen = false, n = poly.length;
    for (var k = 0; k < n; k++) {
      var a = poly[(k + n - 1) % n], b = poly[k];
      var ex = b[0] - a[0], ey = b[1] - a[1], wx = px - a[0], wy = py - a[1];
      if ((a[1] > py) !== (b[1] > py) && px < ex * (py - a[1]) / ey + a[0]) { innen = !innen; }
      var t = (wx * ex + wy * ey) / (ex * ex + ey * ey || 1);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var dx = wx - ex * t, dy = wy - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; }
    }
    return innen ? -Math.sqrt(best) : Math.sqrt(best);
  }

  // Umgebungsverdeckung aus einem Abstandsfeld: entlang der Normale nachsehen,
  // wie viel Platz frei ist (in Kehlen und Spalten liegt die Gegenwand nah)
  function verdeckung(F, x, y, nx, ny, z, nz) {
    var occ = 0, gew = 1, dreiD = z !== undefined;
    for (var k = 1; k <= 5; k++) {
      var hk = 0.011 * k;
      var f = dreiD ? F(x + nx * hk, y + ny * hk, z + nz * hk) : F(x + nx * hk, y + ny * hk);
      occ += Math.max(0, hk - f) * gew;
      gew *= 0.6;
    }
    return clamp(1 - occ * 9, 0.3, 1);
  }

  // Drehkörper aus einem Profil; Knicke über `knickGrad` bekommen harte Kanten
  function drehkoerper(netz, pkte, segmente, knickGrad) {
    var knick = Math.cos((knickGrad || 34) * PI / 180);
    var segN = [], i, j;
    for (i = 0; i < pkte.length - 1; i++) {
      var dr = pkte[i + 1][0] - pkte[i][0], dy = pkte[i + 1][1] - pkte[i][1];
      var l = Math.sqrt(dr * dr + dy * dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    var schnitt = gespiegelt(pkte);
    var ringStart = [], ringEnde = [];
    function ring(r, y, nr, ny) {
      var erster = -1, nl = Math.sqrt(nr * nr + ny * ny) || 1;
      var ao = verdeckung(function (a, b) { return abstand2D(schnitt, a, b); }, r, y, nr / nl, ny / nl);
      for (j = 0; j <= segmente; j++) {
        var w = j / segmente * PI * 2, c = Math.cos(w), s = Math.sin(w);
        var k = netz.punkt(r * c, y, r * s, nr * c, ny, nr * s, ao);
        if (j === 0) { erster = k; }
      }
      return erster;
    }
    for (i = 0; i < pkte.length; i++) {
      var r = Math.max(0, pkte[i][0]), y = pkte[i][1];
      var nA = i > 0 ? segN[i - 1] : null, nB = i < segN.length ? segN[i] : null;
      if (!nA) { ringStart[i] = ring(r, y, nB[0], nB[1]); continue; }
      if (!nB) { ringEnde[i - 1] = ring(r, y, nA[0], nA[1]); continue; }
      if (nA[0] * nB[0] + nA[1] * nB[1] > knick) {
        var mr = nA[0] + nB[0], my = nA[1] + nB[1];
        var k2 = ring(r, y, mr, my);
        ringEnde[i - 1] = k2; ringStart[i] = k2;
      } else {
        ringEnde[i - 1] = ring(r, y, nA[0], nA[1]);
        ringStart[i] = ring(r, y, nB[0], nB[1]);
      }
    }
    for (i = 0; i < segN.length; i++) {
      var a = ringStart[i], b = ringEnde[i];
      for (j = 0; j < segmente; j++) { netz.viereck(a + j, a + j + 1, b + j + 1, b + j); }
    }
  }

  // ------------------------------------------------------------ Teile

  // Quader mit gerundeten Kanten (Kreuz des Königs)
  function rundQuader(netz, cx, cy, cz, hx, hy, hz, r) {
    function achse(h) {
      var a = [], m = 3, k;
      for (k = m; k >= 1; k--) { a.push(-(h - r) - r * Math.tan(k / m * PI / 4)); }
      a.push(-(h - r), h - r);
      for (k = 1; k <= m; k++) { a.push((h - r) + r * Math.tan(k / m * PI / 4)); }
      return a;
    }
    var hs = [hx, hy, hz], ach = [achse(hx), achse(hy), achse(hz)];
    for (var f = 0; f < 3; f++) {
      for (var vz = -1; vz <= 1; vz += 2) {
        var u = (f + 1) % 3, v = (f + 2) % 3, au = ach[u], av = ach[v], basis = [];
        for (var a = 0; a < au.length; a++) {
          basis[a] = [];
          for (var b = 0; b < av.length; b++) {
            var p = [0, 0, 0];
            p[f] = vz * hs[f]; p[u] = au[a]; p[v] = av[b];
            var q = [clamp(p[0], -(hx - r), hx - r), clamp(p[1], -(hy - r), hy - r), clamp(p[2], -(hz - r), hz - r)];
            var d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
            var l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1;
            basis[a][b] = netz.punkt(cx + q[0] + d[0] / l * r, cy + q[1] + d[1] / l * r, cz + q[2] + d[2] / l * r, d[0], d[1], d[2]);
          }
        }
        for (a = 0; a < au.length - 1; a++) {
          for (var b2 = 0; b2 < av.length - 1; b2++) {
            netz.viereck(basis[a][b2], basis[a + 1][b2], basis[a + 1][b2 + 1], basis[a][b2 + 1]);
          }
        }
      }
    }
  }

  // Kugel
  function kugel(netz, cx, cy, cz, r, nb, nl) {
    var start = netz.p.length / 3, i, j;
    for (i = 0; i <= nb; i++) {
      var th = i / nb * PI, st = Math.sin(th), ct = Math.cos(th);
      for (j = 0; j <= nl; j++) {
        var ph = j / nl * PI * 2, x = st * Math.cos(ph), z = st * Math.sin(ph);
        netz.punkt(cx + r * x, cy + r * ct, cz + r * z, x, ct, z);
      }
    }
    for (i = 0; i < nb; i++) {
      for (j = 0; j < nl; j++) {
        var a = start + i * (nl + 1) + j;
        netz.viereck(a, a + 1, a + nl + 2, a + nl + 1);
      }
    }
  }

  // Zinne: Ringsegment mit Außen-, Innenwand, Deckel und Stirnseiten (abgerundete Oberkante)
  function zinne(netz, rIn, rAus, y0, y1, w0, w1, n) {
    var j, w, c, s, k, rund = 0.008;
    function band(r, nrich) {
      var erster = netz.p.length / 3;
      for (j = 0; j <= n; j++) {
        w = w0 + (w1 - w0) * j / n; c = Math.cos(w); s = Math.sin(w);
        netz.punkt(r * c, y0, r * s, nrich * c, 0, nrich * s);
        netz.punkt(r * c, y1 - rund, r * s, nrich * c, 0, nrich * s);
      }
      for (j = 0; j < n; j++) { k = erster + j * 2; netz.viereck(k, k + 2, k + 3, k + 1); }
    }
    band(rAus, 1);
    band(rIn, -1);
    // Rundung und Deckel über die Breite der Wand
    var schritte = 6, reihe = [];
    for (var q = 0; q <= schritte; q++) {
      var t = q / schritte, phi = t * PI;            // von außen über oben nach innen
      var rr = (rAus + rIn) / 2 + Math.cos(phi) * (rAus - rIn) / 2;
      var yy = y1 - rund + Math.sin(phi) * rund;
      var nr = Math.cos(phi), ny = Math.sin(phi);
      reihe[q] = netz.p.length / 3;
      for (j = 0; j <= n; j++) {
        w = w0 + (w1 - w0) * j / n; c = Math.cos(w); s = Math.sin(w);
        netz.punkt(rr * c, yy, rr * s, nr * c, ny, nr * s);
      }
    }
    for (q = 0; q < schritte; q++) {
      for (j = 0; j < n; j++) { netz.viereck(reihe[q] + j, reihe[q] + j + 1, reihe[q + 1] + j + 1, reihe[q + 1] + j); }
    }
    // Stirnseiten
    [w0, w1].forEach(function (ww, seite) {
      var cc = Math.cos(ww), ss = Math.sin(ww);
      var nx = seite ? -ss : ss, nz = seite ? cc : -cc;
      var a = netz.punkt(rIn * cc, y0, rIn * ss, nx, 0, nz), b = netz.punkt(rAus * cc, y0, rAus * ss, nx, 0, nz);
      var cIdx = netz.punkt(rAus * cc, y1 - rund, rAus * ss, nx, 0, nz), d = netz.punkt(rIn * cc, y1 - rund, rIn * ss, nx, 0, nz);
      netz.viereck(a, b, cIdx, d);
      var mitte = netz.punkt((rIn + rAus) / 2 * cc, y1 - rund, (rIn + rAus) / 2 * ss, nx, 0, nz);
      var vorher = -1;
      for (var q2 = 0; q2 <= schritte; q2++) {
        var ph = q2 / schritte * PI;
        var r2 = (rAus + rIn) / 2 + Math.cos(ph) * (rAus - rIn) / 2, y2 = y1 - rund + Math.sin(ph) * rund;
        var pk = netz.punkt(r2 * cc, y2, r2 * ss, nx, 0, nz);
        if (vorher >= 0) { netz.dreieck(mitte, vorher, pk); }
        vorher = pk;
      }
    });
  }

  // Krone der Dame: dünner Ring, dessen Oberkante in Zacken ausläuft
  function kronenRing(netz, rIn, rAus, y0, hoehe, n) {
    var j, w, c, s, h, start;
    function wand(r, nrich) {
      start = netz.p.length / 3;
      for (j = 0; j <= n; j++) {
        w = j / n * PI * 2; c = Math.cos(w); s = Math.sin(w); h = hoehe(w);
        netz.punkt(r * c, y0, r * s, nrich * c, 0, nrich * s);
        netz.punkt(r * c, h, r * s, nrich * c, 0, nrich * s);
      }
      for (j = 0; j < n; j++) { var k = start + j * 2; netz.viereck(k, k + 2, k + 3, k + 1); }
    }
    wand(rAus, 1);
    wand(rIn, -1);
    start = netz.p.length / 3;
    for (j = 0; j <= n; j++) {
      w = j / n * PI * 2; c = Math.cos(w); s = Math.sin(w); h = hoehe(w);
      var dh = (hoehe(w + 0.01) - hoehe(w - 0.01)) / 0.02 / ((rIn + rAus) / 2);
      var nx = -dh * -s, nz = -dh * c;
      netz.punkt(rAus * c, h, rAus * s, nx, 1, nz);
      netz.punkt(rIn * c, h, rIn * s, nx, 1, nz);
    }
    for (j = 0; j < n; j++) { var k2 = start + j * 2; netz.viereck(k2, k2 + 2, k2 + 3, k2 + 1); }
  }

  // ------------------------------------------------------------ Figuren

  var SEG = 56;

  function bauer() {
    var pr = fuss(new Profil(), 0.26);
    pr.kurve([0.15, 0.17], [0.078, 0.27], [0.074, 0.385], 12);
    kragen(pr, 0.132, 0.034, 0.066);
    var kc = 0.57, kr = 0.122, a0 = -Math.acos(0.066 / kr) * 180 / PI;
    pr.zu(0.066, kc + kr * Math.sin(a0 * PI / 180)).bogen(0, kc, kr, a0, 90, 16);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    return { netz: n, hoehe: kc + kr, radius: 0.26, kopf: 0.12 };
  }

  function turm() {
    var pr = fuss(new Profil(), 0.29);
    pr.kurve([0.18, 0.2], [0.152, 0.38], [0.158, 0.55], 12);
    kragen(pr, 0.19, 0.03, 0.166);
    pr.kurve([0.176, 0.64], [0.206, 0.672], [0.214, 0.705], 8)
      .zu(0.214, 0.748).zu(0.152, 0.748).zu(0.152, 0.722).zu(0, 0.722);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    var anzahl = 6, luecke = 0.34;
    for (var i = 0; i < anzahl; i++) {
      var w0 = (i + luecke / 2) / anzahl * PI * 2, w1 = (i + 1 - luecke / 2) / anzahl * PI * 2;
      zinne(n, 0.152, 0.214, 0.746, 0.835, w0, w1, 8);
    }
    return { netz: n, hoehe: 0.835, radius: 0.29, kopf: 0.21 };
  }

  function laeufer() {
    var pr = fuss(new Profil(), 0.285);
    pr.kurve([0.15, 0.19], [0.086, 0.33], [0.084, 0.52], 12);
    kragen(pr, 0.138, 0.028, 0.096);
    kragen(pr, 0.114, 0.018, 0.074);
    // Die Mitra entsteht als Abstandsfeld (wegen des Schlitzes); der gedrehte Körper
    // endet am oberen Kragen und reicht ein Stück verdeckt unter den Kopf.
    var ansatz = pr.letzter().slice();
    pr.zu(0.05, ansatz[1] + 0.002);
    var kopf = new Profil();
    kopf.pkte = [ansatz];
    kopf.kurve([0.116, 0.635], [0.136, 0.69], [0.134, 0.74], 10)
      .kurve([0.133, 0.83], [0.08, 0.91], [0.03, 0.952], 12)
      .zu(0.021, 0.962);
    var kc = 0.992, kr = 0.034, a0 = -Math.acos(0.021 / kr) * 180 / PI;
    kopf.zu(0.021, kc + kr * Math.sin(a0 * PI / 180)).bogen(0, kc, kr, a0, 90, 8);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    laeuferKopf(n, kopf.pkte, ansatz[1] - 0.012);
    return { netz: n, hoehe: kc + kr, radius: 0.285, kopf: 0.13 };
  }

  // Mitra des Läufers: Drehkörper als Abstandsfeld, dazu der schräg eingesägte
  // Schlitz (durchgehend in z, von rechts unten bis kurz hinter die Achse)
  function laeuferKopf(netz, kopfPkte, yUnten) {
    var rechts = [[kopfPkte[0][0], yUnten]].concat(kopfPkte);
    var poly = gespiegelt(rechts);
    var H2 = 0.001, R0 = 0, RMAX = 0.16, Y0 = yUnten - 0.008, YMAX = kopfPkte[kopfPkte.length - 1][1] + 0.01;
    var NR = Math.ceil((RMAX - R0) / H2) + 1, NY = Math.ceil((YMAX - Y0) / H2) + 1;
    var feld = abstandsfeld(poly, R0, Y0, H2, NR, NY);
    function kopf(x, y, z) {
      var fr = Math.sqrt(x * x + z * z) / H2, fy = (y - Y0) / H2, i = Math.floor(fr), j = Math.floor(fy);
      if (i < 0 || j < 0 || i >= NR - 1 || j >= NY - 1) { return 0.1; }
      var tx = fr - i, ty = fy - j, k = j * NR + i;
      return (feld[k] * (1 - tx) + feld[k + 1] * tx) * (1 - ty) + (feld[k + NR] * (1 - tx) + feld[k + NR + 1] * tx) * ty;
    }
    // Schlitz: Ende E (oben, knapp links der Achse), Richtung D nach rechts unten
    var EX = -0.022, EY = 0.912, DX = Math.cos(-0.80), DY = Math.sin(-0.80), W = 0.0115, K = 0.005;
    function schlitz(x, y) {
      var ux = x - EX, uy = y - EY, u = ux * DX + uy * DY, v = -ux * DY + uy * DX;
      return u > 0 ? Math.abs(v) - W : Math.sqrt(u * u + v * v) - W;
    }
    function F(x, y, z) {
      var a = kopf(x, y, z), b = -schlitz(x, y);
      var hk = Math.max(K - Math.abs(a - b), 0) / K;
      return Math.max(a, b) + hk * hk * K * 0.25;
    }
    var h = 0.0055, x0 = -0.15, y0 = yUnten - 0.006, z0 = -0.15;
    var nx = Math.ceil(0.3 / h) + 1, ny = Math.ceil((YMAX - y0) / h) + 1, nz = nx;
    var werte = new Float32Array(nx * ny * nz), i, j, k;
    for (k = 0; k < nz; k++) {
      var z = z0 + k * h;
      for (j = 0; j < ny; j++) {
        var y = y0 + j * h;
        for (i = 0; i < nx; i++) { werte[(k * ny + j) * nx + i] = F(x0 + i * h, y, z); }
      }
    }
    surfaceNets(netz, werte, nx, ny, nz, x0, y0, z0, h, F);
  }

  function dame() {
    var pr = fuss(new Profil(), 0.31);
    pr.kurve([0.165, 0.2], [0.094, 0.38], [0.092, 0.6], 12);
    kragen(pr, 0.155, 0.028, 0.104);
    kragen(pr, 0.13, 0.018, 0.084);
    pr.kurve([0.088, 0.8], [0.128, 0.9], [0.17, 0.95], 12)
      .bogen(0.162, 0.952, 0.009, 350, 450, 4)
      .zu(0.142, 0.962)
      .kurve([0.124, 1.02], [0.07, 1.058], [0.024, 1.062], 10);
    var kc = 1.105, kr = 0.042, a0 = -Math.acos(0.022 / kr) * 180 / PI;
    pr.zu(0.022, kc + kr * Math.sin(a0 * PI / 180)).bogen(0, kc, kr, a0, 90, 10);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    var zacken = 8;
    kronenRing(n, 0.15, 0.176, 0.93, function (w) {
      return 0.968 + 0.052 * Math.pow(Math.abs(Math.cos(w * zacken / 2)), 2.2);
    }, 128);
    for (var i = 0; i < zacken; i++) {
      var w = i / zacken * PI * 2;
      kugel(n, Math.cos(w) * 0.163, 1.032, Math.sin(w) * 0.163, 0.019, 8, 12);
    }
    return { netz: n, hoehe: kc + kr, radius: 0.31, kopf: 0.18 };
  }

  function koenig() {
    var pr = fuss(new Profil(), 0.31);
    pr.kurve([0.165, 0.2], [0.098, 0.4], [0.096, 0.65], 12);
    kragen(pr, 0.16, 0.03, 0.108);
    kragen(pr, 0.134, 0.018, 0.088);
    pr.kurve([0.092, 0.85], [0.13, 0.95], [0.168, 0.99], 12)
      .bogen(0.158, 0.994, 0.011, 340, 450, 5)
      .zu(0.15, 1.006)
      .kurve([0.14, 1.055], [0.08, 1.078], [0.04, 1.08], 10)
      .zu(0.03, 1.088).zu(0.046, 1.092).zu(0.046, 1.104).zu(0.026, 1.108).zu(0, 1.108);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    rundQuader(n, 0, 1.19, 0, 0.022, 0.09, 0.017, 0.008);
    rundQuader(n, 0, 1.2, 0, 0.068, 0.02, 0.017, 0.008);
    return { netz: n, hoehe: 1.28, radius: 0.31, kopf: 0.17 };
  }

  // ------------------------------------------------------------ Springer

  // Seitenumriss des Kopfes (blickt nach −x), in Weltmaßen
  function springerUmriss() {
    var pk = [[-0.2, 0.12]];
    function c(a, b, d) { pk = pk.concat(bezier(pk[pk.length - 1], a, b, d, 10)); }
    function q(a, d) {
      var p0 = pk[pk.length - 1];
      c([p0[0] + (a[0] - p0[0]) * 2 / 3, p0[1] + (a[1] - p0[1]) * 2 / 3], [d[0] + (a[0] - d[0]) * 2 / 3, d[1] + (a[1] - d[1]) * 2 / 3], d);
    }
    function l(d) { var p0 = pk[pk.length - 1]; for (var k = 1; k <= 6; k++) { pk.push([p0[0] + (d[0] - p0[0]) * k / 6, p0[1] + (d[1] - p0[1]) * k / 6]); } }
    c([-0.25, 0.13], [-0.278, 0.16], [-0.284, 0.19]);
    c([-0.31, 0.262], [-0.288, 0.338], [-0.218, 0.388]);
    c([-0.161, 0.425], [-0.127, 0.438], [-0.127, 0.475]);
    c([-0.172, 0.488], [-0.242, 0.475], [-0.288, 0.494]);
    q([-0.345, 0.519], [-0.339, 0.575]);
    c([-0.334, 0.619], [-0.322, 0.644], [-0.288, 0.675]);
    c([-0.219, 0.738], [-0.15, 0.812], [-0.094, 0.885]);
    l([-0.036, 0.995]);
    l([0.022, 0.928]);
    q([0.08, 0.9], [0.127, 0.862]);
    c([0.253, 0.75], [0.334, 0.525], [0.311, 0.35]);
    q([0.299, 0.25], [0.284, 0.19]);
    c([0.28, 0.16], [0.25, 0.13], [0.2, 0.12]);
    l([-0.2, 0.12]);
    pk.pop();
    return pk;
  }

  // Vorzeichenbehaftetes 2D-Abstandsfeld eines Polygons auf einem Gitter
  function abstandsfeld(poly, x0, y0, h, nx, ny) {
    var feld = new Float32Array(nx * ny), n = poly.length;
    // Float64: Anfangs- und Endpunkt jeder Kante müssen exakt zu den Nachbarkanten passen,
    // sonst kippt die Innen/Außen-Parität in Rasterzeilen, die genau durch eine Ecke laufen.
    var ax = new Float64Array(n), ay = new Float64Array(n), bys = new Float64Array(n), ex = new Float64Array(n), ey = new Float64Array(n), el = new Float64Array(n);
    for (var k = 0; k < n; k++) {
      var a = poly[(k + n - 1) % n], b = poly[k];
      ax[k] = a[0]; ay[k] = a[1]; bys[k] = b[1]; ex[k] = b[0] - a[0]; ey[k] = b[1] - a[1];
      el[k] = 1 / (ex[k] * ex[k] + ey[k] * ey[k] || 1);
    }
    for (var j = 0; j < ny; j++) {
      var py = y0 + j * h;
      for (var i = 0; i < nx; i++) {
        var px = x0 + i * h, best = 1e9, innen = false;
        for (k = 0; k < n; k++) {
          var wx = px - ax[k], wy = py - ay[k];
          if ((ay[k] > py) !== (bys[k] > py) && px < ex[k] * (py - ay[k]) / ey[k] + ax[k]) { innen = !innen; }
          var t = (wx * ex[k] + wy * ey[k]) * el[k];
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          var dx = wx - ex[k] * t, dy = wy - ey[k] * t, d = dx * dx + dy * dy;
          if (d < best) { best = d; }
        }
        feld[j * nx + i] = innen ? -Math.sqrt(best) : Math.sqrt(best);
      }
    }
    return feld;
  }

  function springerKopf(netz) {
    var umriss = springerUmriss();
    var h2 = 0.005, X0 = -0.38, Y0 = 0.08, NX = Math.ceil(0.74 / h2) + 1, NY = Math.ceil(0.97 / h2) + 1;
    var feld = abstandsfeld(umriss, X0, Y0, h2, NX, NY);
    function s2(x, y) {
      var fx = (x - X0) / h2, fy = (y - Y0) / h2, i = Math.floor(fx), j = Math.floor(fy);
      if (i < 0 || j < 0 || i >= NX - 1 || j >= NY - 1) { return 0.1; }
      var tx = fx - i, ty = fy - j, k = j * NX + i;
      return (feld[k] * (1 - tx) + feld[k + 1] * tx) * (1 - ty) + (feld[k + NX] * (1 - tx) + feld[k + NX + 1] * tx) * ty;
    }
    // Seitenflächen leicht gewölbt, alle Kanten mit Radius RUND gerundet (auch die Ohrspitze)
    var RUND = 0.028;
    function dicke(x, y) {
      var w = 0.118 - 0.026 * glatt(0.2, 0.72, y);
      w *= 1 - 0.28 * glatt(-0.19, -0.345, x);
      w = w + (0.072 - w) * glatt(0.84, 0.95, y);
      return w;
    }
    function halbDicke(x, y, s) { return dicke(x, y) * (0.72 + 0.28 * Math.sqrt(clamp(-s / 0.09, 0, 1))); }
    // Extrusion mit gerundeten Kanten (exaktes Abstandsfeld)
    function extrusion(s, az, w) {
      var dx = s + RUND, dz = az - (w - RUND);
      var ax = Math.max(dx, 0), ay = Math.max(dz, 0);
      return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(dx, dz), 0) - RUND;
    }
    var AUGE = [-0.158, 0.742], NUESTER = [-0.302, 0.598];
    var augeZ = halbDicke(AUGE[0], AUGE[1], s2(AUGE[0], AUGE[1])) + 0.006;
    var nuesterZ = halbDicke(NUESTER[0], NUESTER[1], s2(NUESTER[0], NUESTER[1])) + 0.004;
    // Feinheiten: Augen, Nüstern, Mähnenkamm
    function details(f, x, y, az) {
      var ex = x - AUGE[0], ey = y - AUGE[1];
      if (ex * ex + ey * ey < 0.0016) {
        var ez = az - augeZ;
        f = Math.max(f, 0.02 - Math.sqrt(ex * ex + ey * ey * 0.7 + ez * ez));
      }
      var nx2 = x - NUESTER[0], ny2 = y - NUESTER[1];
      if (nx2 * nx2 + ny2 * ny2 < 0.0009) {
        var nz2 = az - nuesterZ;
        f = Math.max(f, 0.013 - Math.sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2));
      }
      return f;
    }
    function F(x, y, z) {
      var s = s2(x, y), az = Math.abs(z);
      return details(extrusion(s, az, halbDicke(x, y, s)), x, y, az);
    }
    var h = 0.0072, x0 = -0.37, y0 = 0.105, z0 = -0.135;
    var nx = Math.ceil(0.72 / h) + 1, ny = Math.ceil(0.91 / h) + 1, nz = Math.ceil(0.27 / h) + 1;
    var werte = new Float32Array(nx * ny * nz), i, j, k;
    for (j = 0; j < ny; j++) {
      var y = y0 + j * h;
      for (i = 0; i < nx; i++) {
        var x = x0 + i * h, s = s2(x, y), we = halbDicke(x, y, s);
        for (k = 0; k < nz; k++) {
          var az = Math.abs(z0 + k * h);
          werte[(k * ny + j) * nx + i] = details(extrusion(s, az, we), x, y, az);
        }
      }
    }
    surfaceNets(netz, werte, nx, ny, nz, x0, y0, z0, h, F);
  }

  // Surface Nets: je Zelle mit Vorzeichenwechsel ein Punkt, je Kante mit Wechsel ein Viereck
  function surfaceNets(netz, werte, nx, ny, nz, x0, y0, z0, h, F) {
    var cx = nx - 1, cy = ny - 1, cz = nz - 1;
    var zelle = new Int32Array(cx * cy * cz).fill(-1);
    var ecken = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    var kanten = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var v = new Float32Array(8), i, j, k, e;
    function wert(a, b, c) { return werte[(c * ny + b) * nx + a]; }
    for (k = 0; k < cz; k++) {
      for (j = 0; j < cy; j++) {
        for (i = 0; i < cx; i++) {
          var innen = 0;
          for (e = 0; e < 8; e++) {
            v[e] = wert(i + ecken[e][0], j + ecken[e][1], k + ecken[e][2]);
            if (v[e] < 0) { innen++; }
          }
          if (innen === 0 || innen === 8) { continue; }
          var sx = 0, sy = 0, sz = 0, anz = 0;
          for (e = 0; e < 12; e++) {
            var a = kanten[e][0], b = kanten[e][1];
            if ((v[a] < 0) === (v[b] < 0)) { continue; }
            var t = v[a] / (v[a] - v[b]);
            sx += ecken[a][0] + (ecken[b][0] - ecken[a][0]) * t;
            sy += ecken[a][1] + (ecken[b][1] - ecken[a][1]) * t;
            sz += ecken[a][2] + (ecken[b][2] - ecken[a][2]) * t;
            anz++;
          }
          var px = x0 + (i + sx / anz) * h, py = y0 + (j + sy / anz) * h, pz = z0 + (k + sz / anz) * h;
          var d = 0.0015;
          var gx = F(px + d, py, pz) - F(px - d, py, pz);
          var gy = F(px, py + d, pz) - F(px, py - d, pz);
          var gz = F(px, py, pz + d) - F(px, py, pz - d);
          var gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
          // ein Newton-Schritt zurück auf die Fläche (begrenzt, an Graten ist der Gradient unzuverlässig)
          var f0 = F(px, py, pz), steig = gl / (2 * d);
          if (steig > 0.3) {
            var schritt = clamp(f0 / steig, -h * 0.4, h * 0.4);
            px -= gx / gl * schritt; py -= gy / gl * schritt; pz -= gz / gl * schritt;
          }
          // in der eigenen Zelle bleiben
          px = clamp(px, x0 + i * h, x0 + (i + 1) * h);
          py = clamp(py, y0 + j * h, y0 + (j + 1) * h);
          pz = clamp(pz, z0 + k * h, z0 + (k + 1) * h);
          zelle[(k * cy + j) * cx + i] = netz.punkt(px, py, pz, gx, gy, gz, verdeckung(F, px, py, gx / gl, gy / gl, pz, gz / gl));
        }
      }
    }
    function z(a, b, c) { return zelle[(c * cy + b) * cx + a]; }
    function quad(p, q, r, s) {
      if (p < 0 || q < 0 || r < 0 || s < 0) { return; }
      netz.viereck(p, q, r, s);
    }
    for (k = 1; k < cz; k++) {
      for (j = 1; j < cy; j++) {
        for (i = 0; i < cx; i++) {
          if ((wert(i, j, k) < 0) !== (wert(i + 1, j, k) < 0)) { quad(z(i, j - 1, k - 1), z(i, j, k - 1), z(i, j, k), z(i, j - 1, k)); }
        }
      }
    }
    for (k = 1; k < cz; k++) {
      for (j = 0; j < cy; j++) {
        for (i = 1; i < cx; i++) {
          if ((wert(i, j, k) < 0) !== (wert(i, j + 1, k) < 0)) { quad(z(i - 1, j, k - 1), z(i, j, k - 1), z(i, j, k), z(i - 1, j, k)); }
        }
      }
    }
    for (k = 0; k < cz; k++) {
      for (j = 1; j < cy; j++) {
        for (i = 1; i < cx; i++) {
          if ((wert(i, j, k) < 0) !== (wert(i, j, k + 1) < 0)) { quad(z(i - 1, j - 1, k), z(i, j - 1, k), z(i, j, k), z(i - 1, j, k)); }
        }
      }
    }
  }

  function springer() {
    var pr = fuss(new Profil(), 0.285);
    pr.kurve([0.2, 0.15], [0.206, 0.16], [0.205, 0.172], 4).zu(0.19, 0.18).zu(0, 0.18);
    var n = new Netz();
    drehkoerper(n, pr.pkte, SEG);
    springerKopf(n);
    return { netz: n, hoehe: 0.995, radius: 0.285, kopf: 0.2 };
  }

  // ------------------------------------------------------------ Zerlegen in Bruchstücke

  // Teilt ein Netz nach Voronoi-Zellen zufälliger Keime in offene Schalen
  function zerlege(daten, anzahl, zufall, hoehe, radius) {
    zufall = zufall || Math.random;
    var keime = [], i, k;
    for (i = 0; i < anzahl; i++) {
      var w = zufall() * PI * 2, r = Math.sqrt(zufall()) * radius * 0.75;
      keime.push([Math.cos(w) * r, (0.06 + zufall() * 0.94) * hoehe, Math.sin(w) * r]);
    }
    var pos = daten.pos, nor = daten.nor, idx = daten.idx, aoD = daten.ao;
    var gruppen = keime.map(function () { return []; });
    for (i = 0; i < idx.length; i += 3) {
      var a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      var mx = (pos[a] + pos[b] + pos[c]) / 3, my = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, mz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      var best = 0, bd = Infinity;
      for (k = 0; k < keime.length; k++) {
        var dx = mx - keime[k][0], dy = (my - keime[k][1]) * 0.8, dz = mz - keime[k][2], d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = k; }
      }
      gruppen[best].push(i);
    }
    var teile = [];
    gruppen.forEach(function (g) {
      if (g.length < 6) { return; }
      var abb = {}, p = [], n = [], ao = [], ix = [], sx = 0, sy = 0, sz = 0, anz = 0;
      g.forEach(function (t) {
        for (var e = 0; e < 3; e++) {
          var o = idx[t + e];
          if (abb[o] === undefined) {
            abb[o] = p.length / 3;
            p.push(pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]);
            n.push(nor[o * 3], nor[o * 3 + 1], nor[o * 3 + 2]);
            ao.push(aoD ? aoD[o] : 1);
            sx += pos[o * 3]; sy += pos[o * 3 + 1]; sz += pos[o * 3 + 2]; anz++;
          }
          ix.push(abb[o]);
        }
      });
      var mitte = [sx / anz, sy / anz, sz / anz];
      for (var q = 0; q < p.length; q += 3) { p[q] -= mitte[0]; p[q + 1] -= mitte[1]; p[q + 2] -= mitte[2]; }
      teile.push({ pos: new Float32Array(p), nor: new Float32Array(n), ao: new Float32Array(ao), idx: new Uint32Array(ix), mitte: mitte });
    });
    return teile;
  }

  // ------------------------------------------------------------ Brett

  // Brettkörper: Oberseite mit Fase, Seitenflächen; UV über die ganze Oberseite
  function brett(B, dicke, fase) {
    var p = [], n = [], uv = [], ix = [];
    function pk(x, y, z, nx, ny, nz, u, v) {
      p.push(x, y, z); n.push(nx, ny, nz); uv.push(u, v);
      return p.length / 3 - 1;
    }
    function quad(a, b, c, d) { ix.push(a, b, c, a, c, d); }
    function U(x) { return (x + B) / (2 * B); }
    var i = B - fase;
    // Oberseite (Normale nach oben, gegen den Uhrzeigersinn von oben gesehen)
    quad(pk(-i, 0, i, 0, 1, 0, U(-i), U(i)), pk(i, 0, i, 0, 1, 0, U(i), U(i)), pk(i, 0, -i, 0, 1, 0, U(i), U(-i)), pk(-i, 0, -i, 0, 1, 0, U(-i), U(-i)));
    // Fasen und Seiten je Kante
    var s = Math.SQRT1_2;
    var kanten = [
      { a: [-1, 1], b: [1, 1], n: [0, 1] }, { a: [1, 1], b: [1, -1], n: [1, 0] },
      { a: [1, -1], b: [-1, -1], n: [0, -1] }, { a: [-1, -1], b: [-1, 1], n: [-1, 0] }
    ];
    kanten.forEach(function (k) {
      var nx = k.n[0], nz = k.n[1];
      var ai = [k.a[0] * i, k.a[1] * i], bi = [k.b[0] * i, k.b[1] * i];
      var aa = [k.a[0] * B, k.a[1] * B], ba = [k.b[0] * B, k.b[1] * B];
      quad(pk(ai[0], 0, ai[1], nx * s, s, nz * s, U(ai[0]), U(ai[1])), pk(aa[0], -fase, aa[1], nx * s, s, nz * s, U(aa[0]), U(aa[1])),
        pk(ba[0], -fase, ba[1], nx * s, s, nz * s, U(ba[0]), U(ba[1])), pk(bi[0], 0, bi[1], nx * s, s, nz * s, U(bi[0]), U(bi[1])));
      // Seitenfläche: Textur vom Rand der Oberseite, Maserung längs
      var tiefe = 0.005;
      function rv(x, z, t) { return [U(x) - nx * t, U(z) - nz * t]; }
      var t0 = rv(aa[0], aa[1], 0), t1 = rv(aa[0], aa[1], tiefe), t2 = rv(ba[0], ba[1], tiefe), t3 = rv(ba[0], ba[1], 0);
      quad(pk(aa[0], -fase, aa[1], nx, 0, nz, t0[0], t0[1]), pk(aa[0], -dicke, aa[1], nx, 0, nz, t1[0], t1[1]),
        pk(ba[0], -dicke, ba[1], nx, 0, nz, t2[0], t2[1]), pk(ba[0], -fase, ba[1], nx, 0, nz, t3[0], t3[1]));
    });
    // Unterseite
    quad(pk(-B, -dicke, -B, 0, -1, 0, 0, 0), pk(B, -dicke, -B, 0, -1, 0, 1, 0), pk(B, -dicke, B, 0, -1, 0, 1, 1), pk(-B, -dicke, B, 0, -1, 0, 0, 1));
    return { pos: new Float32Array(p), nor: new Float32Array(n), uv: new Float32Array(uv), idx: new Uint32Array(ix) };
  }

  // ------------------------------------------------------------ Schnittstelle

  var BAUER = { 1: bauer, 2: springer, 3: laeufer, 4: turm, 5: dame, 6: koenig };
  var cache = {};

  function figur(typ) {
    if (!cache[typ]) {
      var m = BAUER[typ]();
      var d = m.netz.fertig();
      d.hoehe = m.hoehe; d.radius = m.radius; d.kopf = m.kopf;
      cache[typ] = d;
    }
    return cache[typ];
  }

  FS.modelle = {
    figur: figur,
    brett: brett,
    zerlege: zerlege,
    springerUmriss: springerUmriss,
    // Höhe und Fußradius ohne das Netz zu bauen (für Treffer und Kamera)
    MASSE: { 1: [0.692, 0.26], 2: [0.995, 0.285], 3: [1.026, 0.285], 4: [0.835, 0.29], 5: [1.147, 0.31], 6: [1.28, 0.31] }
  };
})(typeof window !== 'undefined' ? window : globalThis);
