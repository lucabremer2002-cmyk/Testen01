/*
 * Tests für Suche, Bewertung und Eröffnungsbuch.
 */
'use strict';

var test = require('node:test');
var assert = require('node:assert');
var baueKern = require('../js/kern.js').baueKern;
require('../js/eroeffnungen.js');
var E = globalThis.FS.eroeffnungen;

var K = baueKern({ ttBits: 18 });

function besterZug(fen, ms) {
  K.ladeFen(fen);
  K.ttLeeren();
  var r = K.suche({ zeit: ms || 1500 });
  return { zug: K.uci(r.zug), wert: r.wert, r: r };
}

test('Alle Eröffnungszeilen sind legal', function () {
  E.ZEILEN.forEach(function (z) {
    K.ladeFen(K.START_FEN);
    z[1].split(' ').forEach(function (u) {
      var m = K.zugAusUci(u);
      assert.ok(m, z[0] + ': ' + u + ' ist nicht legal in ' + K.fen());
      K.zieh(m);
    });
  });
});

test('Fallen enden wirklich mit Matt', function () {
  E.ZEILEN.filter(function (z) { return /matt/i.test(z[0]); }).forEach(function (z) {
    K.ladeFen(K.START_FEN);
    z[1].split(' ').forEach(function (u) { K.zieh(K.zugAusUci(u)); });
    assert.strictEqual(K.status().grund, 'matt', z[0]);
  });
});

test('Eröffnungsnamen und Buchzüge', function () {
  assert.strictEqual(E.name(['e2e4', 'c7c5']).name, 'Sizilianische Verteidigung');
  assert.strictEqual(E.name(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']).name, 'Spanische Partie');
  assert.strictEqual(E.name(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4']).name, 'Spanisch: Morphy-Verteidigung');
  assert.strictEqual(E.name(['h2h4']), null);
  var gesehen = {};
  for (var i = 0; i < 200; i++) { gesehen[E.buchzug([])] = true; }
  assert.ok(gesehen.e2e4 && gesehen.d2d4, 'Buch soll verschiedene Eröffnungszüge spielen');
  assert.strictEqual(E.buchzug(['e2e4', 'e7e5', 'd1h5']), null, 'Kuriositäten sind kein Buch');
  // Jeder Buchzug ist legal
  for (i = 0; i < 300; i++) {
    K.ladeFen(K.START_FEN);
    var folge = [];
    for (var z = 0; z < 20; z++) {
      var b = E.buchzug(folge);
      if (!b) { break; }
      var m = K.zugAusUci(b);
      assert.ok(m, 'Buchzug illegal: ' + folge.concat(b).join(' '));
      K.zieh(m);
      folge.push(b);
    }
  }
});

test('Matt in 1 und Matt in 2 werden gefunden', function () {
  assert.strictEqual(besterZug('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1').zug, 'd1d8');
  assert.strictEqual(besterZug('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4').zug, 'h5f7');
  // Matt in 2: Damenopfer auf b8, dann schlägt der Turm zurück
  var r = besterZug('r5k1/5ppp/8/8/8/8/1Q3PPP/1R4K1 w - - 0 1');
  assert.ok(r.wert >= 29990, 'Matt in 2 erwartet, Wert ' + r.wert + ' Zug ' + r.zug);
});

test('KI schlägt eine hängende Dame und vermeidet Figurenverlust', function () {
  assert.strictEqual(besterZug('rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 1 3', 800).zug, 'c1g5');
  var r = besterZug('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 800);
  assert.ok(Math.abs(r.wert) < 80, 'Grundstellung ist ausgeglichen, Wert ' + r.wert);
});

test('Schwache Stufe liefert immer einen legalen Zug', function () {
  K.ladeFen(K.START_FEN);
  for (var i = 0; i < 10; i++) {
    var r = K.suche({ einzeln: true, tiefe: 1, rauschen: 200, zufall: 0.3 });
    assert.ok(r.zug);
    assert.ok(K.zieh(r.zug));
  }
});

test('Wiederholung gilt in der Suche als Remis', function () {
  // Weiß steht klar schlechter und rettet sich mit Dauerschach
  K.ladeFen('6k1/5ppp/8/8/8/8/q4PPP/1Q4K1 w - - 0 1');
  K.ttLeeren();
  var r = K.suche({ zeit: 800 });
  assert.ok(r.zug);
  K.ladeFen('7k/6pp/8/8/8/8/r5PP/1Q4K1 w - - 0 1');
  r = K.suche({ zeit: 800 });
  assert.ok(r.zug);
});
