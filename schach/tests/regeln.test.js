/*
 * Regeltests für den Schachkern.  Aufruf im Ordner schach: node --test
 *
 * Perft-Zahlen (Anzahl legaler Zugfolgen bis zur Tiefe n) aus der
 * Chess Programming Wiki – sie decken Rochade, en passant, Umwandlung,
 * Fesselungen und Schachgebote vollständig ab.
 */
'use strict';

var test = require('node:test');
var assert = require('node:assert');
var baueKern = require('../js/kern.js').baueKern;

var K = baueKern({ ttBits: 16 });

function perft(fen, tiefe) {
  K.ladeFen(fen);
  return K.perft(tiefe);
}

function spiele(fen, zuege) {
  K.ladeFen(fen || K.START_FEN);
  zuege.split(/\s+/).filter(Boolean).forEach(function (u) {
    var m = K.zugAusUci(u);
    assert.ok(m, 'Zug nicht legal: ' + u + ' in ' + K.fen());
    assert.ok(K.zieh(m));
  });
}

test('Perft Grundstellung', function () {
  assert.strictEqual(perft(K.START_FEN, 1), 20);
  assert.strictEqual(perft(K.START_FEN, 2), 400);
  assert.strictEqual(perft(K.START_FEN, 3), 8902);
  assert.strictEqual(perft(K.START_FEN, 4), 197281);
});

test('Perft Kiwipete (Rochade, en passant, Fesselungen)', function () {
  var fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  assert.strictEqual(perft(fen, 1), 48);
  assert.strictEqual(perft(fen, 2), 2039);
  assert.strictEqual(perft(fen, 3), 97862);
});

test('Perft Stellung 3 (Endspiel mit en passant und Schach)', function () {
  var fen = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
  assert.strictEqual(perft(fen, 1), 14);
  assert.strictEqual(perft(fen, 2), 191);
  assert.strictEqual(perft(fen, 3), 2812);
  assert.strictEqual(perft(fen, 4), 43238);
  assert.strictEqual(perft(fen, 5), 674624);
});

test('Perft Stellung 4 (Umwandlungen)', function () {
  var fen = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1';
  assert.strictEqual(perft(fen, 1), 6);
  assert.strictEqual(perft(fen, 2), 264);
  assert.strictEqual(perft(fen, 3), 9467);
});

test('Perft Stellung 5 und 6', function () {
  assert.strictEqual(perft('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3), 62379);
  assert.strictEqual(perft('r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3), 89890);
});

test('FEN wird unverändert gelesen und geschrieben', function () {
  [
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3'
  ].forEach(function (f) {
    K.ladeFen(f);
    assert.strictEqual(K.fen(), f);
  });
});

test('Inkrementelle Werte bleiben nach Zügen und Rücknahmen stimmig', function () {
  K.ladeFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  var start = K.fen();
  var rng = 12345;
  function zufall(n) { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng % n; }
  for (var partie = 0; partie < 40; partie++) {
    var tiefe = 0;
    for (var z = 0; z < 60; z++) {
      var legal = K.legaleZuege();
      if (!legal.length) { break; }
      assert.ok(K.zieh(legal[zufall(legal.length)]));
      tiefe++;
      assert.ok(K.pruefeKonsistenz(), 'inkonsistent nach Zug in ' + K.fen());
    }
    while (tiefe--) { K.zurueck(); assert.ok(K.pruefeKonsistenz()); }
    assert.strictEqual(K.fen(), start);
  }
});

test('Notation: Mehrdeutigkeit, Rochade, Umwandlung, Schach und Matt', function () {
  K.ladeFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('e1g1'), false), 'O-O');
  assert.strictEqual(K.san(K.zugAusUci('e1c1'), true), '0-0-0');
  assert.strictEqual(K.san(K.zugAusUci('a1d1'), false), 'Rd1');
  assert.strictEqual(K.san(K.zugAusUci('a1a8'), false), 'Rxa8+');
  K.ladeFen('7k/1P6/8/8/8/8/8/K7 w - - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('b7b8q'), false), 'b8=Q+');
  assert.strictEqual(K.san(K.zugAusUci('b7b8n'), true), 'b8=S');
  K.ladeFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('a1a8'), true), 'Ta8#');
  K.ladeFen('N3k3/8/8/8/8/8/8/N3K3 w - - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('a1b3'), false), 'Nb3');
  K.ladeFen('k7/8/8/8/8/8/8/N1N1K3 w - - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('a1b3'), false), 'Nab3');
  K.ladeFen('k7/8/8/N7/8/8/8/N3K3 w - - 0 1');
  assert.strictEqual(K.san(K.zugAusUci('a1b3'), false), 'N1b3');
});

test('En passant nur direkt nach dem Doppelschritt', function () {
  spiele(null, 'e2e4 a7a6 e4e5 d7d5');
  var m = K.zugAusUci('e5d6');
  assert.ok(m && K.zugInfo(m).ep);
  spiele(null, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
  assert.strictEqual(K.zugAusUci('e5d6'), 0);
});

test('Rochade nicht durch Schach und nicht aus dem Schach', function () {
  K.ladeFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.ok(K.zugAusUci('e1g1'));
  K.ladeFen('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1');
  assert.strictEqual(K.zugAusUci('e1g1'), 0);         // f1 und g1 bedroht? f2-Turm hält f1
  K.ladeFen('4k3/8/8/8/8/8/8/R3K1rR w KQ - 0 1');
  assert.strictEqual(K.zugAusUci('e1c1'), 0);         // König steht im Schach
  K.ladeFen('4k3/8/8/8/8/8/8/Rr2K2R w KQ - 0 1');
  assert.strictEqual(K.zugAusUci('e1c1'), 0);         // b1 besetzt
});

test('Partieende: Matt, Patt, Wiederholung, 50 Züge, Material', function () {
  spiele(null, 'f2f3 e7e5 g2g4 d8h4');
  assert.deepStrictEqual([K.status().grund, K.status().sieger], ['matt', 1]);
  K.ladeFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.strictEqual(K.status().grund, 'patt');
  spiele(null, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.strictEqual(K.status().grund, 'wiederholung');
  K.ladeFen('4k3/8/8/8/8/8/8/4K2R w - - 99 80');
  assert.strictEqual(K.status().ende, false);
  K.zieh(K.zugAusUci('h1h2'));
  assert.strictEqual(K.status().grund, 'fuenfzig');
  K.ladeFen('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1');
  assert.strictEqual(K.status().grund, 'material');
  K.ladeFen('4k3/8/8/2b5/8/8/8/2B1K3 w - - 0 1');
  assert.strictEqual(K.status().grund, 'material');     // beide Läufer auf dunklen Feldern
  K.ladeFen('4k3/8/8/3b4/8/8/8/2B1K3 w - - 0 1');
  assert.strictEqual(K.status().ende, false);
});

test('Bewertung ist farbsymmetrisch', function () {
  var paare = [
    ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 2 3'],
    ['8/5k2/8/3P4/8/8/2K5/8 w - - 0 1', '8/2k5/8/8/3p4/8/5K2/8 b - - 0 1']
  ];
  paare.forEach(function (p) {
    K.ladeFen(p[0]); var a = K.bewerte();
    K.ladeFen(p[1]); var b = K.bewerte();
    assert.strictEqual(a, b, p[0]);
  });
});
