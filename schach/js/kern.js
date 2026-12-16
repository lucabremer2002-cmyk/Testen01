/*
 * Schachkern: Regeln, Zuggenerator, Bewertung und Suche.
 *
 * Die gesamte Logik steckt in der Fabrik baueKern(), die keine Variablen von
 * außen benutzt. Derselbe Quelltext läuft so im Hauptthread (Regeln, Notation)
 * und – per Function.prototype.toString kopiert – in Web Workern für KI und
 * Analyse, auch wenn die Seite direkt als Datei geöffnet wird.
 *
 *   Brett       0x88-Darstellung, Figur = Farbe << 3 | Typ (Weiß 0, Schwarz 1)
 *   Züge        ganze Zahlen: von | nach << 7 | Umwandlung << 14 | Flags
 *               | geschlagene Figur << 21 | ziehende Figur << 25
 *   Hash        Zobrist mit zwei 32-Bit-Hälften (ohne BigInt)
 *   Bewertung   Material und Feldtabellen (Mittel- und Endspiel überblendet),
 *               Bauernstruktur, Freibauern, Mobilität, Läuferpaar, Türme auf
 *               offenen Linien, Königsschutz, Mattführung im Endspiel
 *   Suche       iterative Vertiefung, Alpha-Beta mit Hauptvariantensuche,
 *               Aspirationsfenster, Transpositionstabelle, Nullzug, späte
 *               Zugreduktion, Killer- und History-Heuristik, Schachverlängerung,
 *               Ruhesuche mit Delta-Pruning
 */
(function (root) {
  'use strict';

  function baueKern(optionen) {
    'use strict';
    optionen = optionen || {};

    // ------------------------------------------------------------ Konstanten

    var BAUER = 1, SPRINGER = 2, LAEUFER = 3, TURM = 4, DAME = 5, KOENIG = 6;
    var WEISS = 0, SCHWARZ = 1;

    var F_SCHLAG = 1 << 17, F_EP = 1 << 18, F_ROCHADE = 1 << 19, F_DOPPEL = 1 << 20;

    var MATT = 30000, MATT_GRENZE = 29000, UNENDLICH = 32000;
    var MAXTIEFE = 96;          // Halbzüge in einem Suchpfad (inklusive Ruhesuche)
    var MAXHIST = 4096;         // Halbzüge in Partie und Suche zusammen
    var EXAKT = 1, UNTEN = 2, OBEN = 3;

    var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    var SPRINGER_D = [33, 31, 18, 14, -33, -31, -18, -14];
    var LAEUFER_D = [15, 17, -15, -17];
    var TURM_D = [16, -16, 1, -1];
    var KOENIG_D = [15, 16, 17, 1, -1, -15, -16, -17];

    var FELDER = new Int32Array(64);
    var i;
    for (i = 0; i < 64; i++) { FELDER[i] = (i >> 3) * 16 + (i & 7); }

    // Rochaderechte: 1 = Weiß kurz, 2 = Weiß lang, 4 = Schwarz kurz, 8 = Schwarz lang
    var ROCH_MASKE = new Int32Array(128);
    for (i = 0; i < 128; i++) { ROCH_MASKE[i] = 15; }
    ROCH_MASKE[0] = 13; ROCH_MASKE[4] = 12; ROCH_MASKE[7] = 14;
    ROCH_MASKE[112] = 7; ROCH_MASKE[116] = 3; ROCH_MASKE[119] = 11;

    // ------------------------------------------------------------ Zobrist

    var saat = 0x2545F491;
    function zufall32() {
      saat ^= saat << 13; saat ^= saat >>> 17; saat ^= saat << 5;
      return saat | 0;
    }
    var zLo = new Int32Array(16 * 128), zHi = new Int32Array(16 * 128);
    for (i = 0; i < 16 * 128; i++) { zLo[i] = zufall32(); zHi[i] = zufall32(); }
    var zRochLo = new Int32Array(16), zRochHi = new Int32Array(16);
    for (i = 0; i < 16; i++) { zRochLo[i] = zufall32(); zRochHi[i] = zufall32(); }
    var zEpLo = new Int32Array(128), zEpHi = new Int32Array(128);
    for (i = 0; i < 128; i++) { zEpLo[i] = zufall32(); zEpHi[i] = zufall32(); }
    var zSeiteLo = zufall32(), zSeiteHi = zufall32();

    // ------------------------------------------------------------ Feldtabellen
    // Werte aus Sicht von Weiß, erste Zeile = 8. Reihe (a8 … h8).

    var WERT_MG = [0, 100, 320, 330, 500, 900, 0];
    var WERT_EG = [0, 120, 300, 320, 520, 930, 0];
    var PHASE_W = [0, 0, 1, 1, 2, 4, 0];

    var T_BAUER_MG = [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0
    ];
    var T_BAUER_EG = [
      0, 0, 0, 0, 0, 0, 0, 0,
      60, 60, 60, 60, 60, 60, 60, 60,
      35, 35, 35, 35, 35, 35, 35, 35,
      20, 20, 20, 20, 20, 20, 20, 20,
      10, 10, 10, 10, 10, 10, 10, 10,
      5, 5, 5, 5, 5, 5, 5, 5,
      0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0
    ];
    var T_SPRINGER = [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50
    ];
    var T_LAEUFER = [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20
    ];
    var T_TURM = [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0
    ];
    var T_DAME = [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20
    ];
    var T_KOENIG_MG = [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20
    ];
    var T_KOENIG_EG = [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50
    ];

    var PASS_MG = [0, 5, 5, 10, 20, 35, 55, 0];
    var PASS_EG = [0, 10, 15, 25, 40, 65, 100, 0];

    var pstMg = new Int16Array(16 * 128), pstEg = new Int16Array(16 * 128);
    (function () {
      var mgT = [null, T_BAUER_MG, T_SPRINGER, T_LAEUFER, T_TURM, T_DAME, T_KOENIG_MG];
      var egT = [null, T_BAUER_EG, T_SPRINGER, T_LAEUFER, T_TURM, T_DAME, T_KOENIG_EG];
      for (var typ = 1; typ <= 6; typ++) {
        for (var k = 0; k < 64; k++) {
          var sq = FELDER[k], r = sq >> 4, f = sq & 7;
          var iw = (7 - r) * 8 + f, is = r * 8 + f;
          pstMg[typ * 128 + sq] = WERT_MG[typ] + mgT[typ][iw];
          pstEg[typ * 128 + sq] = WERT_EG[typ] + egT[typ][iw];
          pstMg[(8 | typ) * 128 + sq] = WERT_MG[typ] + mgT[typ][is];
          pstEg[(8 | typ) * 128 + sq] = WERT_EG[typ] + egT[typ][is];
        }
      }
    })();

    // ------------------------------------------------------------ Zustand

    var brett = new Int8Array(128);
    var seite = WEISS, rochade = 0, ep = -1, halbzuege = 0, zugNr = 1;
    var koenig = new Int32Array(2);
    var hashLo = 0, hashHi = 0;
    var mg = new Int32Array(2), eg = new Int32Array(2), phaseC = new Int32Array(2);
    var hPly = 0;

    var uRoch = new Int8Array(MAXHIST), uEp = new Int16Array(MAXHIST), uHalb = new Int16Array(MAXHIST);
    var uLo = new Int32Array(MAXHIST), uHi = new Int32Array(MAXHIST), uZug = new Int32Array(MAXHIST);
    var uMg0 = new Int32Array(MAXHIST), uMg1 = new Int32Array(MAXHIST);
    var uEg0 = new Int32Array(MAXHIST), uEg1 = new Int32Array(MAXHIST);
    var uPh0 = new Int8Array(MAXHIST), uPh1 = new Int8Array(MAXHIST);
    var posLo = new Int32Array(MAXHIST + 1), posHi = new Int32Array(MAXHIST + 1);

    function entferne(sq) {
      var p = brett[sq], k = p * 128 + sq, c = p >> 3;
      hashLo ^= zLo[k]; hashHi ^= zHi[k];
      mg[c] -= pstMg[k]; eg[c] -= pstEg[k]; phaseC[c] -= PHASE_W[p & 7];
      brett[sq] = 0;
    }

    function setze(sq, p) {
      var k = p * 128 + sq, c = p >> 3;
      hashLo ^= zLo[k]; hashHi ^= zHi[k];
      mg[c] += pstMg[k]; eg[c] += pstEg[k]; phaseC[c] += PHASE_W[p & 7];
      brett[sq] = p;
    }

    // ------------------------------------------------------------ Züge

    function zugBau(von, nach, fig, opfer, umw, flags) {
      return von | (nach << 7) | (umw << 14) | flags | (opfer << 21) | (fig << 25);
    }

    function angegriffen(sq, von) {
      var t, p, i, d, fb = von << 3;
      if (von === WEISS) {
        t = sq - 15; if (!(t & 0x88) && brett[t] === BAUER) { return true; }
        t = sq - 17; if (!(t & 0x88) && brett[t] === BAUER) { return true; }
      } else {
        t = sq + 15; if (!(t & 0x88) && brett[t] === (BAUER | 8)) { return true; }
        t = sq + 17; if (!(t & 0x88) && brett[t] === (BAUER | 8)) { return true; }
      }
      for (i = 0; i < 8; i++) {
        t = sq + SPRINGER_D[i];
        if (!(t & 0x88) && brett[t] === (SPRINGER | fb)) { return true; }
        t = sq + KOENIG_D[i];
        if (!(t & 0x88) && brett[t] === (KOENIG | fb)) { return true; }
      }
      for (i = 0; i < 4; i++) {
        d = TURM_D[i]; t = sq + d;
        while (!(t & 0x88)) {
          p = brett[t];
          if (p) { if (p === (TURM | fb) || p === (DAME | fb)) { return true; } break; }
          t += d;
        }
        d = LAEUFER_D[i]; t = sq + d;
        while (!(t & 0x88)) {
          p = brett[t];
          if (p) { if (p === (LAEUFER | fb) || p === (DAME | fb)) { return true; } break; }
          t += d;
        }
      }
      return false;
    }

    // Alle Felder mit Figuren der Farbe `von`, die `sq` angreifen
    function angreiferAuf(sq, von) {
      var res = [], t, p, i, d, fb = von << 3;
      if (von === WEISS) {
        t = sq - 15; if (!(t & 0x88) && brett[t] === BAUER) { res.push(t); }
        t = sq - 17; if (!(t & 0x88) && brett[t] === BAUER) { res.push(t); }
      } else {
        t = sq + 15; if (!(t & 0x88) && brett[t] === (BAUER | 8)) { res.push(t); }
        t = sq + 17; if (!(t & 0x88) && brett[t] === (BAUER | 8)) { res.push(t); }
      }
      for (i = 0; i < 8; i++) {
        t = sq + SPRINGER_D[i];
        if (!(t & 0x88) && brett[t] === (SPRINGER | fb)) { res.push(t); }
        t = sq + KOENIG_D[i];
        if (!(t & 0x88) && brett[t] === (KOENIG | fb)) { res.push(t); }
      }
      for (i = 0; i < 4; i++) {
        d = TURM_D[i]; t = sq + d;
        while (!(t & 0x88)) {
          p = brett[t];
          if (p) { if (p === (TURM | fb) || p === (DAME | fb)) { res.push(t); } break; }
          t += d;
        }
        d = LAEUFER_D[i]; t = sq + d;
        while (!(t & 0x88)) {
          p = brett[t];
          if (p) { if (p === (LAEUFER | fb) || p === (DAME | fb)) { res.push(t); } break; }
          t += d;
        }
      }
      return res;
    }

    // Felder, die die Figur auf `sq` angreift (für Gabeln und Fesselungen)
    function angriffeVon(sq) {
      var p = brett[sq], res = [], typ = p & 7, c = p >> 3, t, i, d, dirs;
      if (!p) { return res; }
      if (typ === BAUER) {
        var v = c === WEISS ? 16 : -16;
        t = sq + v - 1; if (!(t & 0x88)) { res.push(t); }
        t = sq + v + 1; if (!(t & 0x88)) { res.push(t); }
        return res;
      }
      if (typ === SPRINGER || typ === KOENIG) {
        dirs = typ === SPRINGER ? SPRINGER_D : KOENIG_D;
        for (i = 0; i < 8; i++) { t = sq + dirs[i]; if (!(t & 0x88)) { res.push(t); } }
        return res;
      }
      dirs = typ === LAEUFER ? LAEUFER_D : typ === TURM ? TURM_D : KOENIG_D;
      for (i = 0; i < dirs.length; i++) {
        d = dirs[i]; t = sq + d;
        while (!(t & 0x88)) { res.push(t); if (brett[t]) { break; } t += d; }
      }
      return res;
    }

    function erzeugeZuegeIn(zl, n0, nurSchlaege) {
      var n = n0, us = seite, them = us ^ 1, k, sq, p, typ, t, q, i, d, dirs;
      for (k = 0; k < 64; k++) {
        sq = FELDER[k]; p = brett[sq];
        if (!p || (p >> 3) !== us) { continue; }
        typ = p & 7;
        if (typ === BAUER) {
          var vor = us === WEISS ? 16 : -16;
          var startR = us === WEISS ? 1 : 6, zielR = us === WEISS ? 7 : 0;
          t = sq + vor;
          if (!(t & 0x88) && brett[t] === 0) {
            if ((t >> 4) === zielR) {
              zl[n++] = zugBau(sq, t, p, 0, DAME, 0);
              if (!nurSchlaege) {
                zl[n++] = zugBau(sq, t, p, 0, SPRINGER, 0);
                zl[n++] = zugBau(sq, t, p, 0, TURM, 0);
                zl[n++] = zugBau(sq, t, p, 0, LAEUFER, 0);
              }
            } else if (!nurSchlaege) {
              zl[n++] = zugBau(sq, t, p, 0, 0, 0);
              if ((sq >> 4) === startR && brett[t + vor] === 0) {
                zl[n++] = zugBau(sq, t + vor, p, 0, 0, F_DOPPEL);
              }
            }
          }
          for (i = -1; i <= 1; i += 2) {
            t = sq + vor + i;
            if (t & 0x88) { continue; }
            q = brett[t];
            if (q && (q >> 3) === them) {
              if ((t >> 4) === zielR) {
                zl[n++] = zugBau(sq, t, p, q, DAME, F_SCHLAG);
                if (!nurSchlaege) {
                  zl[n++] = zugBau(sq, t, p, q, SPRINGER, F_SCHLAG);
                  zl[n++] = zugBau(sq, t, p, q, TURM, F_SCHLAG);
                  zl[n++] = zugBau(sq, t, p, q, LAEUFER, F_SCHLAG);
                }
              } else {
                zl[n++] = zugBau(sq, t, p, q, 0, F_SCHLAG);
              }
            } else if (t === ep) {
              zl[n++] = zugBau(sq, t, p, BAUER | (them << 3), 0, F_SCHLAG | F_EP);
            }
          }
        } else if (typ === SPRINGER || typ === KOENIG) {
          dirs = typ === SPRINGER ? SPRINGER_D : KOENIG_D;
          for (i = 0; i < 8; i++) {
            t = sq + dirs[i];
            if (t & 0x88) { continue; }
            q = brett[t];
            if (!q) { if (!nurSchlaege) { zl[n++] = zugBau(sq, t, p, 0, 0, 0); } }
            else if ((q >> 3) === them) { zl[n++] = zugBau(sq, t, p, q, 0, F_SCHLAG); }
          }
          if (typ === KOENIG && !nurSchlaege) {
            if (us === WEISS && sq === 4) {
              if ((rochade & 1) && !brett[5] && !brett[6] && brett[7] === TURM &&
                  !angegriffen(4, them) && !angegriffen(5, them) && !angegriffen(6, them)) {
                zl[n++] = zugBau(4, 6, p, 0, 0, F_ROCHADE);
              }
              if ((rochade & 2) && !brett[3] && !brett[2] && !brett[1] && brett[0] === TURM &&
                  !angegriffen(4, them) && !angegriffen(3, them) && !angegriffen(2, them)) {
                zl[n++] = zugBau(4, 2, p, 0, 0, F_ROCHADE);
              }
            } else if (us === SCHWARZ && sq === 116) {
              if ((rochade & 4) && !brett[117] && !brett[118] && brett[119] === (TURM | 8) &&
                  !angegriffen(116, them) && !angegriffen(117, them) && !angegriffen(118, them)) {
                zl[n++] = zugBau(116, 118, p, 0, 0, F_ROCHADE);
              }
              if ((rochade & 8) && !brett[115] && !brett[114] && !brett[113] && brett[112] === (TURM | 8) &&
                  !angegriffen(116, them) && !angegriffen(115, them) && !angegriffen(114, them)) {
                zl[n++] = zugBau(116, 114, p, 0, 0, F_ROCHADE);
              }
            }
          }
        } else {
          dirs = typ === LAEUFER ? LAEUFER_D : typ === TURM ? TURM_D : KOENIG_D;
          for (i = 0; i < dirs.length; i++) {
            d = dirs[i]; t = sq + d;
            while (!(t & 0x88)) {
              q = brett[t];
              if (!q) {
                if (!nurSchlaege) { zl[n++] = zugBau(sq, t, p, 0, 0, 0); }
              } else {
                if ((q >> 3) === them) { zl[n++] = zugBau(sq, t, p, q, 0, F_SCHLAG); }
                break;
              }
              t += d;
            }
          }
        }
      }
      return n - n0;
    }

    // Führt einen pseudolegalen Zug aus; ist er illegal, wird er sofort
    // zurückgenommen und false geliefert.
    function mache(m) {
      var von = m & 127, nach = (m >> 7) & 127, umw = (m >> 14) & 7;
      var opfer = (m >> 21) & 15, fig = (m >> 25) & 15, h = hPly;
      uRoch[h] = rochade; uEp[h] = ep; uHalb[h] = halbzuege; uLo[h] = hashLo; uHi[h] = hashHi;
      uMg0[h] = mg[0]; uMg1[h] = mg[1]; uEg0[h] = eg[0]; uEg1[h] = eg[1];
      uPh0[h] = phaseC[0]; uPh1[h] = phaseC[1]; uZug[h] = m;

      if (ep !== -1) { hashLo ^= zEpLo[ep]; hashHi ^= zEpHi[ep]; }
      if (m & F_EP) { entferne(nach + (seite === WEISS ? -16 : 16)); }
      else if (opfer) { entferne(nach); }
      entferne(von);
      setze(nach, umw ? (umw | (seite << 3)) : fig);
      if (m & F_ROCHADE) {
        if (nach === 6) { entferne(7); setze(5, TURM); }
        else if (nach === 2) { entferne(0); setze(3, TURM); }
        else if (nach === 118) { entferne(119); setze(117, TURM | 8); }
        else { entferne(112); setze(115, TURM | 8); }
      }
      if ((fig & 7) === KOENIG) { koenig[seite] = nach; }

      hashLo ^= zRochLo[rochade]; hashHi ^= zRochHi[rochade];
      rochade &= ROCH_MASKE[von] & ROCH_MASKE[nach];
      hashLo ^= zRochLo[rochade]; hashHi ^= zRochHi[rochade];

      ep = -1;
      if (m & F_DOPPEL) {
        var g = seite === WEISS ? (BAUER | 8) : BAUER;
        if ((!((nach + 1) & 0x88) && brett[nach + 1] === g) || (!((nach - 1) & 0x88) && brett[nach - 1] === g)) {
          ep = (von + nach) >> 1;
          hashLo ^= zEpLo[ep]; hashHi ^= zEpHi[ep];
        }
      }
      halbzuege = ((fig & 7) === BAUER || opfer) ? 0 : halbzuege + 1;
      if (seite === SCHWARZ) { zugNr++; }
      seite ^= 1;
      hashLo ^= zSeiteLo; hashHi ^= zSeiteHi;
      hPly++;
      posLo[hPly] = hashLo; posHi[hPly] = hashHi;

      if (angegriffen(koenig[seite ^ 1], seite)) { nimmZurueck(); return false; }
      return true;
    }

    function nimmZurueck() {
      hPly--;
      var h = hPly, m = uZug[h];
      seite ^= 1;
      if (seite === SCHWARZ) { zugNr--; }
      var von = m & 127, nach = (m >> 7) & 127, opfer = (m >> 21) & 15, fig = (m >> 25) & 15;
      brett[nach] = 0;
      brett[von] = fig;
      if (m & F_EP) { brett[nach + (seite === WEISS ? -16 : 16)] = opfer; }
      else if (opfer) { brett[nach] = opfer; }
      if (m & F_ROCHADE) {
        if (nach === 6) { brett[5] = 0; brett[7] = TURM; }
        else if (nach === 2) { brett[3] = 0; brett[0] = TURM; }
        else if (nach === 118) { brett[117] = 0; brett[119] = TURM | 8; }
        else { brett[115] = 0; brett[112] = TURM | 8; }
      }
      if ((fig & 7) === KOENIG) { koenig[seite] = von; }
      rochade = uRoch[h]; ep = uEp[h]; halbzuege = uHalb[h]; hashLo = uLo[h]; hashHi = uHi[h];
      mg[0] = uMg0[h]; mg[1] = uMg1[h]; eg[0] = uEg0[h]; eg[1] = uEg1[h];
      phaseC[0] = uPh0[h]; phaseC[1] = uPh1[h];
    }

    function macheNull() {
      var h = hPly;
      uEp[h] = ep; uHalb[h] = halbzuege; uLo[h] = hashLo; uHi[h] = hashHi; uZug[h] = 0;
      if (ep !== -1) { hashLo ^= zEpLo[ep]; hashHi ^= zEpHi[ep]; ep = -1; }
      seite ^= 1;
      hashLo ^= zSeiteLo; hashHi ^= zSeiteHi;
      halbzuege = 0;          // Wiederholungen über den Nullzug hinweg zählen nicht
      hPly++;
      posLo[hPly] = hashLo; posHi[hPly] = hashHi;
    }

    function nimmNullZurueck() {
      hPly--;
      var h = hPly;
      seite ^= 1;
      ep = uEp[h]; halbzuege = uHalb[h]; hashLo = uLo[h]; hashHi = uHi[h];
    }

    function imSchach() { return angegriffen(koenig[seite], seite ^ 1); }

    function istWiederholung() {
      var grenze = hPly - halbzuege;
      if (grenze < 0) { grenze = 0; }
      for (var k = hPly - 2; k >= grenze; k -= 2) {
        if (posLo[k] === hashLo && posHi[k] === hashHi) { return true; }
      }
      return false;
    }

    function wiederholungen() {
      var grenze = hPly - halbzuege, n = 1;
      if (grenze < 0) { grenze = 0; }
      for (var k = hPly - 2; k >= grenze; k -= 2) {
        if (posLo[k] === hashLo && posHi[k] === hashHi) { n++; }
      }
      return n;
    }

    // König gegen König, König mit einer Leichtfigur, Läufer gleicher Feldfarbe
    function unzureichend() {
      var leicht = 0, laeufer = [0, 0, 0, 0], springer = 0;
      for (var k = 0; k < 64; k++) {
        var sq = FELDER[k], p = brett[sq], typ = p & 7;
        if (!p || typ === KOENIG) { continue; }
        if (typ === BAUER || typ === TURM || typ === DAME) { return false; }
        leicht++;
        if (typ === SPRINGER) { springer++; }
        else { laeufer[(p >> 3) * 2 + (((sq >> 4) + (sq & 7)) & 1)]++; }
      }
      if (leicht <= 1) { return true; }
      if (springer === 0) {
        // nur Läufer: Remis, wenn alle auf derselben Feldfarbe stehen
        var hell = laeufer[1] + laeufer[3], dunkel = laeufer[0] + laeufer[2];
        if (hell === 0 || dunkel === 0) { return true; }
      }
      return false;
    }

    // ------------------------------------------------------------ Bewertung

    var bW = new Int32Array(8), bS = new Int32Array(8);
    var wMin = new Int32Array(8), sMax = new Int32Array(8);
    var bauernListe = new Int32Array(32), figurListe = new Int32Array(32);

    function zentrumAbstand(sq) {
      var f = sq & 7, r = sq >> 4;
      return Math.max(3 - f, f - 4) + Math.max(3 - r, r - 4);
    }

    function bewerte() {
      var mgw = mg[0] - mg[1], egw = eg[0] - eg[1];
      var ph = phaseC[0] + phaseC[1];
      if (ph > 24) { ph = 24; }
      var f, r, k, sq, p, nb = 0, nf = 0;
      for (f = 0; f < 8; f++) { bW[f] = 0; bS[f] = 0; wMin[f] = 8; sMax[f] = -1; }
      for (k = 0; k < 64; k++) {
        sq = FELDER[k]; p = brett[sq];
        if (!p) { continue; }
        if ((p & 7) === BAUER) {
          f = sq & 7; r = sq >> 4;
          if (p === BAUER) { bW[f]++; if (r < wMin[f]) { wMin[f] = r; } }
          else { bS[f]++; if (r > sMax[f]) { sMax[f] = r; } }
          bauernListe[nb++] = sq;
        } else if ((p & 7) !== KOENIG) {
          figurListe[nf++] = sq;
        }
      }

      // Bauernstruktur
      var bauernW = 0, bauernS = 0;
      for (f = 0; f < 8; f++) {
        bauernW += bW[f]; bauernS += bS[f];
        if (bW[f]) {
          if (bW[f] > 1) { mgw -= 12 * (bW[f] - 1); egw -= 20 * (bW[f] - 1); }
          if ((f === 0 || !bW[f - 1]) && (f === 7 || !bW[f + 1])) { mgw -= 12 * bW[f]; egw -= 15 * bW[f]; }
        }
        if (bS[f]) {
          if (bS[f] > 1) { mgw += 12 * (bS[f] - 1); egw += 20 * (bS[f] - 1); }
          if ((f === 0 || !bS[f - 1]) && (f === 7 || !bS[f + 1])) { mgw += 12 * bS[f]; egw += 15 * bS[f]; }
        }
      }
      for (k = 0; k < nb; k++) {
        sq = bauernListe[k]; p = brett[sq]; f = sq & 7; r = sq >> 4;
        var frei = true, g;
        if (p === BAUER) {
          for (g = f - 1; g <= f + 1; g++) { if (g >= 0 && g < 8 && sMax[g] > r) { frei = false; } }
          if (frei) { mgw += PASS_MG[r]; egw += PASS_EG[r]; }
        } else {
          for (g = f - 1; g <= f + 1; g++) { if (g >= 0 && g < 8 && wMin[g] < r) { frei = false; } }
          if (frei) { mgw -= PASS_MG[7 - r]; egw -= PASS_EG[7 - r]; }
        }
      }

      // Figuren: Mobilität, Türme, Läuferpaar
      var laeuferW = 0, laeuferS = 0, matW = 0, matS = 0;
      for (k = 0; k < nf; k++) {
        sq = figurListe[k]; p = brett[sq];
        var typ = p & 7, c = p >> 3, vz = c ? -1 : 1, mob = 0, t, d, q, j, dirs;
        if (c) { matS += WERT_MG[typ]; } else { matW += WERT_MG[typ]; }
        if (typ === SPRINGER) {
          for (j = 0; j < 8; j++) {
            t = sq + SPRINGER_D[j];
            if (!(t & 0x88)) { q = brett[t]; if (!q || (q >> 3) !== c) { mob++; } }
          }
          mgw += vz * 4 * (mob - 4); egw += vz * 4 * (mob - 4);
          continue;
        }
        dirs = typ === LAEUFER ? LAEUFER_D : typ === TURM ? TURM_D : KOENIG_D;
        for (j = 0; j < dirs.length; j++) {
          d = dirs[j]; t = sq + d;
          while (!(t & 0x88)) {
            q = brett[t];
            if (!q) { mob++; } else { if ((q >> 3) !== c) { mob++; } break; }
            t += d;
          }
        }
        if (typ === LAEUFER) {
          mgw += vz * 5 * (mob - 7); egw += vz * 5 * (mob - 7);
          if (c) { laeuferS++; } else { laeuferW++; }
        } else if (typ === TURM) {
          mgw += vz * 2 * (mob - 7); egw += vz * 4 * (mob - 7);
          f = sq & 7;
          var eigene = c ? bS[f] : bW[f], fremde = c ? bW[f] : bS[f];
          if (!eigene) {
            if (!fremde) { mgw += vz * 25; egw += vz * 10; } else { mgw += vz * 12; egw += vz * 5; }
          }
          r = sq >> 4;
          if ((c === WEISS && r === 6) || (c === SCHWARZ && r === 1)) { mgw += vz * 20; egw += vz * 10; }
        } else {
          mgw += vz * (mob - 14); egw += vz * 2 * (mob - 14);
        }
      }
      if (laeuferW >= 2) { mgw += 30; egw += 50; }
      if (laeuferS >= 2) { mgw -= 30; egw -= 50; }

      // Königsschutz im Mittelspiel: Bauernschild und offene Linien
      if (ph >= 8) {
        mgw += koenigsschild(WEISS) - koenigsschild(SCHWARZ);
      }

      // Mattführung: ohne Bauern beim Verteidiger den König an den Rand treiben
      if (ph <= 12) {
        var wMat = matW + bauernW * 100, sMat = matS + bauernS * 100;
        if (wMat - sMat >= 300 && bauernS === 0) {
          egw += 10 * zentrumAbstand(koenig[1]) + 4 * (14 - koenigsAbstand());
        } else if (sMat - wMat >= 300 && bauernW === 0) {
          egw -= 10 * zentrumAbstand(koenig[0]) + 4 * (14 - koenigsAbstand());
        }
      }

      mgw += seite === WEISS ? 10 : -10;
      var wert = ((mgw * ph + egw * (24 - ph)) / 24) | 0;

      // Ohne Bauern reicht ein kleiner Vorteil nicht zum Sieg
      if (wert > 0 && bauernW === 0 && matW - matS < 400) { wert = wert >> 2; }
      else if (wert < 0 && bauernS === 0 && matS - matW < 400) { wert = -((-wert) >> 2); }

      return seite === WEISS ? wert : -wert;
    }

    function koenigsAbstand() {
      var a = koenig[0], b = koenig[1];
      return Math.abs((a & 7) - (b & 7)) + Math.abs((a >> 4) - (b >> 4));
    }

    function koenigsschild(c) {
      var k = koenig[c], f = k & 7, r = k >> 4, wert = 0, g, bauer = c === WEISS ? BAUER : BAUER | 8;
      var grund = c === WEISS ? r <= 1 : r >= 6;
      if (!grund || (f >= 3 && f <= 4)) { return 0; }
      var vor = c === WEISS ? 16 : -16;
      for (g = f - 1; g <= f + 1; g++) {
        if (g < 0 || g > 7) { continue; }
        var s1 = k - f + g + vor, s2 = s1 + vor;
        if (!(s1 & 0x88) && brett[s1] === bauer) { wert += 12; }
        else if (!(s2 & 0x88) && brett[s2] === bauer) { wert += 6; }
        else { wert -= 10; }
        if ((c === WEISS ? bW[g] : bS[g]) === 0) { wert -= 15; }
      }
      return wert;
    }

    // ------------------------------------------------------------ Suche

    var TT_BITS = optionen.ttBits || 18;
    var TT_GROESSE = 1 << TT_BITS, TT_MASKE = TT_GROESSE - 1;
    var ttLo = null, ttHi, ttZug, ttWert, ttTiefe, ttFlag;

    function ttAnlegen() {
      if (ttLo) { return; }
      ttLo = new Int32Array(TT_GROESSE); ttHi = new Int32Array(TT_GROESSE);
      ttZug = new Int32Array(TT_GROESSE); ttWert = new Int16Array(TT_GROESSE);
      ttTiefe = new Int8Array(TT_GROESSE); ttFlag = new Uint8Array(TT_GROESSE);
    }

    function ttLeeren() {
      if (!ttLo) { return; }
      ttLo.fill(0); ttHi.fill(0); ttZug.fill(0); ttWert.fill(0); ttTiefe.fill(0); ttFlag.fill(0);
    }

    function wertZuTT(w, ply) { return w >= MATT_GRENZE ? w + ply : w <= -MATT_GRENZE ? w - ply : w; }
    function wertAusTT(w, ply) { return w >= MATT_GRENZE ? w - ply : w <= -MATT_GRENZE ? w + ply : w; }

    var zl = new Int32Array(MAXTIEFE * 256), zw = new Int32Array(MAXTIEFE * 256);
    var killer = new Int32Array(MAXTIEFE * 2), historie = new Int32Array(16 * 128);
    var pvTab = new Int32Array(MAXTIEFE * MAXTIEFE), pvLaenge = new Int32Array(MAXTIEFE + 1);
    var knoten = 0, abbruch = false, zeitAktiv = false, deadline = 0, knotenLimit = 0;

    var jetzt = (typeof performance !== 'undefined' && performance.now)
      ? function () { return performance.now(); }
      : function () { return Date.now(); };

    function pruefeZeit() {
      if (zeitAktiv && jetzt() > deadline) { abbruch = true; }
      if (knotenLimit && knoten > knotenLimit) { abbruch = true; }
    }

    function bewerteZuege(a, n, ttZ, ply) {
      var k1 = killer[ply * 2], k2 = killer[ply * 2 + 1];
      for (var j = a; j < a + n; j++) {
        var m = zl[j], w;
        if (m === ttZ) { w = 2000000; }
        else if (m & F_SCHLAG) { w = 1000000 + ((m >> 21) & 7) * 100 - ((m >> 25) & 7) + ((m >> 14) & 7) * 10; }
        else if ((m >> 14) & 7) { w = 900000 + ((m >> 14) & 7); }
        else if (m === k1) { w = 800000; }
        else if (m === k2) { w = 790000; }
        else { w = historie[((m >> 25) & 15) * 128 + ((m >> 7) & 127)]; }
        zw[j] = w;
      }
    }

    function waehle(j, ende) {
      var best = j, bw = zw[j], k, t;
      for (k = j + 1; k < ende; k++) { if (zw[k] > bw) { bw = zw[k]; best = k; } }
      if (best !== j) {
        t = zl[j]; zl[j] = zl[best]; zl[best] = t;
        t = zw[j]; zw[j] = zw[best]; zw[best] = t;
      }
    }

    function ruhesuche(alpha, beta, ply) {
      pvLaenge[ply] = ply;
      knoten++;
      if ((knoten & 2047) === 0) { pruefeZeit(); }
      if (abbruch) { return 0; }
      var stand = bewerte();
      if (ply >= MAXTIEFE - 2) { return stand; }
      if (stand >= beta) { return stand; }
      if (stand > alpha) { alpha = stand; }
      var a = ply * 256, n = erzeugeZuegeIn(zl, a, true), ende = a + n, j, m;
      for (j = a; j < ende; j++) {
        m = zl[j];
        zw[j] = ((m >> 21) & 7) * 100 - ((m >> 25) & 7) + ((m >> 14) & 7) * 1000;
      }
      for (j = a; j < ende; j++) {
        waehle(j, ende);
        m = zl[j];
        if (!((m >> 14) & 7) && stand + WERT_EG[(m >> 21) & 7] + 200 <= alpha) { continue; }
        if (!mache(m)) { continue; }
        var w = -ruhesuche(-beta, -alpha, ply + 1);
        nimmZurueck();
        if (abbruch) { return 0; }
        if (w > alpha) {
          if (w >= beta) { return w; }
          alpha = w;
        }
      }
      return alpha;
    }

    function sucheKnoten(tiefe, alpha, beta, ply, nullOk) {
      pvLaenge[ply] = ply;
      if (ply >= MAXTIEFE - 2) { return bewerte(); }
      var pvKnoten = beta - alpha > 1;
      if (ply > 0) {
        if (halbzuege >= 100 || istWiederholung()) { return 0; }
        if (phaseC[0] + phaseC[1] <= 2 && unzureichend()) { return 0; }
        var ma = -MATT + ply, mb = MATT - ply - 1;
        if (alpha < ma) { alpha = ma; }
        if (beta > mb) { beta = mb; }
        if (alpha >= beta) { return alpha; }
      }
      var schach = angegriffen(koenig[seite], seite ^ 1);
      if (schach) { tiefe++; }
      if (tiefe <= 0) { return ruhesuche(alpha, beta, ply); }
      knoten++;
      if ((knoten & 2047) === 0) { pruefeZeit(); }
      if (abbruch) { return 0; }

      var idx = hashLo & TT_MASKE, ttZ = 0;
      if (ttLo[idx] === hashLo && ttHi[idx] === hashHi) {
        ttZ = ttZug[idx];
        if (!pvKnoten && ttTiefe[idx] >= tiefe) {
          var tw = wertAusTT(ttWert[idx], ply), fl = ttFlag[idx];
          if (fl === EXAKT || (fl === UNTEN && tw >= beta) || (fl === OBEN && tw <= alpha)) { return tw; }
        }
      }

      if (!schach && !pvKnoten) {
        var stat = bewerte();
        if (tiefe <= 3 && stat - 100 * tiefe >= beta && beta < MATT_GRENZE && beta > -MATT_GRENZE) { return stat; }
        if (nullOk && tiefe >= 3 && stat >= beta && phaseC[seite] > 0) {
          macheNull();
          var nw = -sucheKnoten(tiefe - 1 - (tiefe >= 7 ? 3 : 2), -beta, -beta + 1, ply + 1, false);
          nimmNullZurueck();
          if (abbruch) { return 0; }
          if (nw >= beta) { return nw >= MATT_GRENZE ? beta : nw; }
        }
      }

      var a = ply * 256, n = erzeugeZuegeIn(zl, a, false), ende = a + n;
      bewerteZuege(a, n, ttZ, ply);
      var legal = 0, besterW = -UNENDLICH, besterZ = 0, flag = OBEN, j, m, w;
      for (j = a; j < ende; j++) {
        waehle(j, ende);
        m = zl[j];
        if (!mache(m)) { continue; }
        legal++;
        var ruhig = (m & F_SCHLAG) === 0 && ((m >> 14) & 7) === 0;
        if (legal === 1) {
          w = -sucheKnoten(tiefe - 1, -beta, -alpha, ply + 1, true);
        } else {
          var red = 0;
          if (tiefe >= 3 && legal > 3 && ruhig && !schach && zw[j] < 790000 &&
              !angegriffen(koenig[seite], seite ^ 1)) {
            red = legal > 12 ? 2 : 1;
          }
          w = -sucheKnoten(tiefe - 1 - red, -alpha - 1, -alpha, ply + 1, true);
          if (w > alpha && red) { w = -sucheKnoten(tiefe - 1, -alpha - 1, -alpha, ply + 1, true); }
          if (w > alpha && w < beta) { w = -sucheKnoten(tiefe - 1, -beta, -alpha, ply + 1, true); }
        }
        nimmZurueck();
        if (abbruch) { return 0; }
        if (w > besterW) {
          besterW = w; besterZ = m;
          if (w > alpha) {
            alpha = w; flag = EXAKT;
            var basis = ply * MAXTIEFE, nl = pvLaenge[ply + 1];
            pvTab[basis + ply] = m;
            for (var q = ply + 1; q < nl; q++) { pvTab[basis + q] = pvTab[basis + MAXTIEFE + q]; }
            pvLaenge[ply] = nl > ply + 1 ? nl : ply + 1;
            if (w >= beta) {
              flag = UNTEN;
              if (ruhig) {
                if (killer[ply * 2] !== m) { killer[ply * 2 + 1] = killer[ply * 2]; killer[ply * 2] = m; }
                var hi = ((m >> 25) & 15) * 128 + ((m >> 7) & 127);
                historie[hi] += tiefe * tiefe;
                if (historie[hi] > 600000) { for (q = 0; q < historie.length; q++) { historie[q] >>= 1; } }
              }
              break;
            }
          }
        }
      }
      if (legal === 0) { return schach ? -MATT + ply : 0; }
      if (ttLo[idx] !== hashLo || ttHi[idx] !== hashHi || ttTiefe[idx] <= tiefe || flag === EXAKT) {
        ttLo[idx] = hashLo; ttHi[idx] = hashHi; ttZug[idx] = besterZ;
        ttWert[idx] = wertZuTT(besterW, ply); ttTiefe[idx] = tiefe; ttFlag[idx] = flag;
      }
      return besterW;
    }

    function gauss() {
      var u = 1 - Math.random(), v = Math.random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    // Schwache Stufen: jeden Zug der Wurzel einzeln bewerten und verrauschen.
    function sucheSchwach(legal, opt, start) {
      var d = opt.tiefe || 1, sigma = opt.rauschen || 0;
      var besterZ = legal[0], besterV = -Infinity, echt = 0, werte = [];
      zeitAktiv = false;
      for (var j = 0; j < legal.length; j++) {
        var m = legal[j];
        mache(m);
        var w = d <= 1 ? -ruhesuche(-UNENDLICH, UNENDLICH, 1) : -sucheKnoten(d - 1, -UNENDLICH, UNENDLICH, 1, true);
        nimmZurueck();
        werte.push(w);
        var v = w + (Math.abs(w) >= MATT_GRENZE ? 0 : gauss() * sigma);
        if (v > besterV) { besterV = v; besterZ = m; echt = w; }
      }
      if (opt.zufall && Math.random() < opt.zufall) {
        var k = Math.floor(Math.random() * legal.length);
        besterZ = legal[k]; echt = werte[k];
      }
      return { zug: besterZ, wert: echt, tiefe: d, pv: [besterZ], knoten: knoten, zeit: jetzt() - start };
    }

    function suche(opt) {
      opt = opt || {};
      ttAnlegen();
      var start = jetzt();
      var legal = legaleZuege();
      knoten = 0; abbruch = false; zeitAktiv = false;
      knotenLimit = opt.knoten || 0;
      deadline = start + (opt.zeit || 1000);
      killer.fill(0);
      for (var j = 0; j < historie.length; j++) { historie[j] >>= 2; }
      if (!legal.length) {
        return { zug: 0, wert: imSchach() ? -MATT : 0, tiefe: 0, pv: [], knoten: 0, zeit: 0 };
      }
      if (opt.einzeln) { return sucheSchwach(legal, opt, start); }

      var maxT = Math.min(opt.tiefe || 64, MAXTIEFE - 12);
      var bester = legal[0], wert = 0, fertig = 0, pv = [legal[0]];
      for (var d = 1; d <= maxT; d++) {
        zeitAktiv = d > 1;
        var w, alpha = -UNENDLICH, beta = UNENDLICH;
        if (d >= 4 && Math.abs(wert) < MATT_GRENZE) {
          alpha = wert - 40; beta = wert + 40;
          w = sucheKnoten(d, alpha, beta, 0, false);
          if (!abbruch && (w <= alpha || w >= beta)) { w = sucheKnoten(d, -UNENDLICH, UNENDLICH, 0, false); }
        } else {
          w = sucheKnoten(d, alpha, beta, 0, false);
        }
        if (abbruch) { break; }
        if (pvLaenge[0] > 0 && pvTab[0]) {
          bester = pvTab[0];
          pv = [];
          for (var q = 0; q < pvLaenge[0]; q++) { pv.push(pvTab[q]); }
        }
        wert = w; fertig = d;
        if (Math.abs(w) >= MATT_GRENZE && MATT - Math.abs(w) <= d) { break; }
        if (jetzt() - start > (opt.zeit || 1000) * 0.5) { break; }
      }
      return { zug: bester, wert: wert, tiefe: fertig, pv: pv, knoten: knoten, zeit: jetzt() - start };
    }

    // ------------------------------------------------------------ Partie-Schnittstelle

    var apiPuffer = new Int32Array(256);

    function legaleZuege() {
      var n = erzeugeZuegeIn(apiPuffer, 0, false), res = [];
      for (var j = 0; j < n; j++) {
        var m = apiPuffer[j];
        if (mache(m)) { nimmZurueck(); res.push(m); }
      }
      return res;
    }

    var FEN_FIG = { P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6, p: 9, n: 10, b: 11, r: 12, q: 13, k: 14 };
    var FIG_FEN = ['', 'P', 'N', 'B', 'R', 'Q', 'K', '', '', 'p', 'n', 'b', 'r', 'q', 'k'];

    function feldName(sq) { return 'abcdefgh'.charAt(sq & 7) + ((sq >> 4) + 1); }
    function feldAusName(s) {
      var f = s.charCodeAt(0) - 97, r = s.charCodeAt(1) - 49;
      if (f < 0 || f > 7 || r < 0 || r > 7) { return -1; }
      return r * 16 + f;
    }

    function ladeFen(fen) {
      var teile = String(fen || START_FEN).trim().split(/\s+/);
      brett.fill(0); mg.fill(0); eg.fill(0); phaseC.fill(0);
      hashLo = 0; hashHi = 0; koenig[0] = -1; koenig[1] = -1;
      var r = 7, f = 0, s = teile[0];
      for (var j = 0; j < s.length; j++) {
        var ch = s.charAt(j);
        if (ch === '/') { r--; f = 0; }
        else if (ch >= '1' && ch <= '8') { f += +ch; }
        else if (FEN_FIG[ch]) {
          if (r < 0 || f > 7) { throw new Error('Ungültige FEN: ' + fen); }
          var p = FEN_FIG[ch], sq = r * 16 + f;
          setze(sq, p);
          if ((p & 7) === KOENIG) { koenig[p >> 3] = sq; }
          f++;
        } else { throw new Error('Ungültige FEN: ' + fen); }
      }
      if (koenig[0] < 0 || koenig[1] < 0) { throw new Error('FEN ohne König: ' + fen); }
      seite = teile[1] === 'b' ? SCHWARZ : WEISS;
      rochade = 0;
      var ro = teile[2] || '-';
      if (ro.indexOf('K') >= 0 && brett[4] === KOENIG && brett[7] === TURM) { rochade |= 1; }
      if (ro.indexOf('Q') >= 0 && brett[4] === KOENIG && brett[0] === TURM) { rochade |= 2; }
      if (ro.indexOf('k') >= 0 && brett[116] === (KOENIG | 8) && brett[119] === (TURM | 8)) { rochade |= 4; }
      if (ro.indexOf('q') >= 0 && brett[116] === (KOENIG | 8) && brett[112] === (TURM | 8)) { rochade |= 8; }
      hashLo ^= zRochLo[rochade]; hashHi ^= zRochHi[rochade];
      ep = -1;
      if (teile[3] && teile[3] !== '-') {
        var e = feldAusName(teile[3]);
        if (e >= 0) {
          var bauerSq = seite === WEISS ? e - 16 : e + 16, eigener = seite === WEISS ? BAUER : BAUER | 8;
          if ((!((bauerSq + 1) & 0x88) && brett[bauerSq + 1] === eigener) ||
              (!((bauerSq - 1) & 0x88) && brett[bauerSq - 1] === eigener)) {
            ep = e; hashLo ^= zEpLo[ep]; hashHi ^= zEpHi[ep];
          }
        }
      }
      if (seite === SCHWARZ) { hashLo ^= zSeiteLo; hashHi ^= zSeiteHi; }
      halbzuege = parseInt(teile[4], 10) || 0;
      zugNr = parseInt(teile[5], 10) || 1;
      hPly = 0;
      posLo[0] = hashLo; posHi[0] = hashHi;
    }

    function fen() {
      var s = '', r, f, leer;
      for (r = 7; r >= 0; r--) {
        leer = 0;
        for (f = 0; f < 8; f++) {
          var p = brett[r * 16 + f];
          if (!p) { leer++; continue; }
          if (leer) { s += leer; leer = 0; }
          s += FIG_FEN[p];
        }
        if (leer) { s += leer; }
        if (r) { s += '/'; }
      }
      var ro = (rochade & 1 ? 'K' : '') + (rochade & 2 ? 'Q' : '') + (rochade & 4 ? 'k' : '') + (rochade & 8 ? 'q' : '');
      return s + ' ' + (seite === WEISS ? 'w' : 'b') + ' ' + (ro || '-') + ' ' +
        (ep >= 0 ? feldName(ep) : '-') + ' ' + halbzuege + ' ' + zugNr;
    }

    function uci(m) {
      if (!m) { return ''; }
      var u = (m >> 14) & 7;
      return feldName(m & 127) + feldName((m >> 7) & 127) + (u ? 'nbrq'.charAt(u - 2) : '');
    }

    function zugAusUci(s) {
      if (!s || s.length < 4) { return 0; }
      var von = feldAusName(s.substr(0, 2)), nach = feldAusName(s.substr(2, 2));
      var u = s.length > 4 ? 'nbrq'.indexOf(s.charAt(4).toLowerCase()) + 2 : 0;
      var legal = legaleZuege(), ersatz = 0;
      for (var j = 0; j < legal.length; j++) {
        var m = legal[j];
        if ((m & 127) !== von || ((m >> 7) & 127) !== nach) { continue; }
        var mu = (m >> 14) & 7;
        if (mu === u) { return m; }
        if (!u && mu === DAME) { ersatz = m; }
      }
      return ersatz;
    }

    var BUCHST_EN = ['', '', 'N', 'B', 'R', 'Q', 'K'], BUCHST_DE = ['', '', 'S', 'L', 'T', 'D', 'K'];

    // Kurze algebraische Notation (vor dem Ausführen des Zuges aufrufen)
    function san(m, deutsch) {
      var B = deutsch ? BUCHST_DE : BUCHST_EN;
      var von = m & 127, nach = (m >> 7) & 127, fig = (m >> 25) & 15, typ = fig & 7, u = (m >> 14) & 7;
      var s;
      if (m & F_ROCHADE) {
        s = (nach & 7) === 6 ? (deutsch ? '0-0' : 'O-O') : (deutsch ? '0-0-0' : 'O-O-O');
      } else if (typ === BAUER) {
        s = (m & F_SCHLAG) ? 'abcdefgh'.charAt(von & 7) + 'x' + feldName(nach) : feldName(nach);
        if (u) { s += '=' + B[u]; }
      } else {
        s = B[typ];
        var legal = legaleZuege(), mehr = false, linie = false, reihe = false;
        for (var j = 0; j < legal.length; j++) {
          var l = legal[j];
          if (l === m || ((l >> 7) & 127) !== nach || ((l >> 25) & 15) !== fig) { continue; }
          mehr = true;
          if ((l & 7) === (von & 7)) { linie = true; }
          if (((l & 127) >> 4) === (von >> 4)) { reihe = true; }
        }
        if (mehr) {
          if (!linie) { s += 'abcdefgh'.charAt(von & 7); }
          else if (!reihe) { s += (von >> 4) + 1; }
          else { s += feldName(von); }
        }
        if (m & F_SCHLAG) { s += 'x'; }
        s += feldName(nach);
      }
      if (mache(m)) {
        if (imSchach()) { s += legaleZuege().length ? '+' : '#'; }
        nimmZurueck();
      }
      return s;
    }

    function status() {
      var legal = legaleZuege(), schach = imSchach();
      if (!legal.length) {
        return schach ? { ende: true, grund: 'matt', sieger: seite ^ 1, schach: true }
                      : { ende: true, grund: 'patt', sieger: -1, schach: false };
      }
      if (halbzuege >= 100) { return { ende: true, grund: 'fuenfzig', sieger: -1, schach: schach }; }
      if (wiederholungen() >= 3) { return { ende: true, grund: 'wiederholung', sieger: -1, schach: schach }; }
      if (unzureichend()) { return { ende: true, grund: 'material', sieger: -1, schach: schach }; }
      return { ende: false, grund: null, sieger: -1, schach: schach, zuege: legal.length };
    }

    function perftRek(d, ply) {
      var a = ply * 256, n = erzeugeZuegeIn(zl, a, false), s = 0;
      for (var j = a; j < a + n; j++) {
        if (mache(zl[j])) {
          s += d === 1 ? 1 : perftRek(d - 1, ply + 1);
          nimmZurueck();
        }
      }
      return s;
    }

    // Prüfhilfe für Tests: inkrementelle Werte gegen eine Neuberechnung
    function pruefeKonsistenz() {
      var m0 = 0, m1 = 0, e0 = 0, e1 = 0, p0 = 0, p1 = 0, lo = 0, hi = 0;
      for (var k = 0; k < 64; k++) {
        var sq = FELDER[k], p = brett[sq];
        if (!p) { continue; }
        var x = p * 128 + sq;
        lo ^= zLo[x]; hi ^= zHi[x];
        if (p >> 3) { m1 += pstMg[x]; e1 += pstEg[x]; p1 += PHASE_W[p & 7]; }
        else { m0 += pstMg[x]; e0 += pstEg[x]; p0 += PHASE_W[p & 7]; }
      }
      lo ^= zRochLo[rochade]; hi ^= zRochHi[rochade];
      if (ep >= 0) { lo ^= zEpLo[ep]; hi ^= zEpHi[ep]; }
      if (seite === SCHWARZ) { lo ^= zSeiteLo; hi ^= zSeiteHi; }
      return m0 === mg[0] && m1 === mg[1] && e0 === eg[0] && e1 === eg[1] &&
        p0 === phaseC[0] && p1 === phaseC[1] && lo === hashLo && hi === hashHi &&
        brett[koenig[0]] === KOENIG && brett[koenig[1]] === (KOENIG | 8);
    }

    function zugInfo(m) {
      return {
        von: m & 127, nach: (m >> 7) & 127, umw: (m >> 14) & 7,
        opfer: (m >> 21) & 15, figur: (m >> 25) & 15,
        schlag: !!(m & F_SCHLAG), ep: !!(m & F_EP), rochade: !!(m & F_ROCHADE), doppel: !!(m & F_DOPPEL)
      };
    }

    ladeFen(START_FEN);

    return {
      BAUER: BAUER, SPRINGER: SPRINGER, LAEUFER: LAEUFER, TURM: TURM, DAME: DAME, KOENIG: KOENIG,
      WEISS: WEISS, SCHWARZ: SCHWARZ, MATT: MATT, MATT_GRENZE: MATT_GRENZE, START_FEN: START_FEN,
      WERT: [0, 1, 3, 3, 5, 9, 0],
      ladeFen: ladeFen,
      fen: fen,
      legaleZuege: legaleZuege,
      zieh: function (m) { return mache(m); },
      zurueck: function () { if (hPly > 0) { nimmZurueck(); } },
      ply: function () { return hPly; },
      seite: function () { return seite; },
      figur: function (sq) { return brett[sq]; },
      koenigsfeld: function (c) { return koenig[c]; },
      halbzuege: function () { return halbzuege; },
      zugnummer: function () { return zugNr; },
      rochaderechte: function () { return rochade; },
      imSchach: imSchach,
      angegriffen: angegriffen,
      angreiferAuf: angreiferAuf,
      angriffeVon: angriffeVon,
      status: status,
      wiederholungen: wiederholungen,
      unzureichend: unzureichend,
      san: san,
      uci: uci,
      zugAusUci: zugAusUci,
      zugInfo: zugInfo,
      feldName: feldName,
      feldAusName: feldAusName,
      bewerte: bewerte,
      suche: suche,
      ttLeeren: ttLeeren,
      perft: function (d) { return d <= 0 ? 1 : perftRek(d, 0); },
      pruefeKonsistenz: pruefeKonsistenz,
      hash: function () { return [hashLo, hashHi]; }
    };
  }

  var FS = root.FS = root.FS || {};
  FS.baueKern = baueKern;
  FS.kern = baueKern();
  if (typeof module === 'object' && module.exports) { module.exports = { baueKern: baueKern }; }
})(typeof window !== 'undefined' ? window : globalThis);
