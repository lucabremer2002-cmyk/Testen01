/*
 * Tests für KI-Anbindung, Erfolge und Gegner-Sprüche (ohne Browser).
 */
'use strict';

var test = require('node:test');
var assert = require('node:assert');
var vm = require('node:vm');
var baueKern = require('../js/kern.js').baueKern;
require('../js/charaktere.js');
require('../js/erfolge.js');
require('../js/ki.js');
var FS = globalThis.FS;

var K = baueKern({ ttBits: 16 });

function istLegal(fen, zuege, uci) {
  K.ladeFen(fen);
  zuege.forEach(function (u) { K.zieh(K.zugAusUci(u)); });
  return K.legaleZuege().some(function (m) { return K.uci(m) === uci; });
}

test('KI-Brücke: rechne spielt die Züge nach und liefert einen legalen Zug', function () {
  var zuege = ['e2e4', 'e7e5', 'g1f3'];
  var r = FS.ki.rechne(baueKern({ ttBits: 14 }), { id: 7, fen: K.START_FEN, zuege: zuege, opt: { tiefe: 4 } });
  assert.strictEqual(r.id, 7);
  assert.strictEqual(r.seite, 1, 'Schwarz ist am Zug');
  assert.ok(istLegal(K.START_FEN, zuege, r.zug), r.zug + ' ist legal');
  assert.strictEqual(r.pv[0], r.zug, 'Hauptvariante beginnt mit dem Zug');
});

test('KI-Brücke: in einer Mattstellung gibt es keinen Zug', function () {
  // Schäfermatt: Schwarz ist matt
  var fen = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4';
  var r = FS.ki.rechne(baueKern({ ttBits: 12 }), { id: 1, fen: fen, zuege: [], opt: { tiefe: 3 } });
  assert.strictEqual(r.zug, null);
  assert.ok(r.schach);
});

test('Engine-Quelltext läuft eigenständig (Voraussetzung für den Blob-Worker)', function () {
  var sandkasten = {};
  var k = vm.runInNewContext('(' + FS.baueKern.toString() + ')({ ttBits: 12 })', sandkasten);
  var r = k.suche({ tiefe: 3 });
  assert.ok(r.zug, 'Suche liefert in der Sandbox einen Zug');
  assert.deepStrictEqual(Object.keys(sandkasten), [], 'keine globalen Variablen angelegt');
});

test('Worker-Datei lädt Engine und Rechenfunktion nach und antwortet', function () {
  var fs = require('node:fs'), pfad = require('node:path');
  var gesendet = [];
  var ctx = { location: { search: '?tt=12' }, postMessage: function (m) { gesendet.push(m); } };
  ctx.self = ctx;
  ctx.importScripts = function () {
    Array.prototype.forEach.call(arguments, function (datei) {
      vm.runInContext(fs.readFileSync(pfad.join(__dirname, '..', 'js', datei), 'utf8'), ctx, { filename: datei });
    });
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(pfad.join(__dirname, '..', 'js', 'ki-worker.js'), 'utf8'), ctx, { filename: 'ki-worker.js' });
  assert.strictEqual(gesendet.length, 1);
  assert.strictEqual(gesendet[0].bereit, true, 'meldet sich nach dem Laden');
  ctx.onmessage({ data: { id: 3, fen: K.START_FEN, zuege: ['e2e4'], opt: { tiefe: 3 } } });
  assert.strictEqual(gesendet[1].id, 3);
  assert.ok(istLegal(K.START_FEN, ['e2e4'], gesendet[1].zug), gesendet[1].zug + ' ist legal');
  ctx.onmessage({ data: { art: 'leeren' } });
  assert.strictEqual(gesendet.length, 2, 'Leeren beantwortet nichts');
});

test('Abbrechen im Hauptthread beantwortet offene Anfragen mit null', async function () {
  var r = new FS.ki.Rechner(12, 30, 0);
  var p1 = r.frage(K.START_FEN, [], { tiefe: 2 });
  assert.ok(r.beschaeftigt());
  r.abbrechen();
  assert.strictEqual(await p1, null);
  assert.ok(!r.beschaeftigt());
  var p2 = await r.frage(K.START_FEN, ['e2e4'], { tiefe: 2 });
  assert.ok(istLegal(K.START_FEN, ['e2e4'], p2.zug));
});

test('Ohne Web Worker rechnet die KI im Hauptthread', async function () {
  FS.ki.start();
  assert.strictEqual(FS.ki.imWorker(), false);
  var r = await FS.ki.zug(K.START_FEN, ['d2d4'], { tiefe: 3 });
  assert.ok(istLegal(K.START_FEN, ['d2d4'], r.zug));
  var a = await FS.ki.analysiere(K.START_FEN, ['d2d4', 'd7d5'], { tiefe: 3 });
  assert.strictEqual(a.seite, 0);
  assert.ok(typeof a.wert === 'number');
});

function partie(p) {
  var basis = {
    modus: 'ki', gegner: 'bernd', ergebnis: 'sieg', grund: 'matt', zuege: 30, eigeneZuege: 30,
    analysiert: true, fehler: 1, patzer: 0, genauigkeit: 70, tiefsterWert: 0,
    dameVerloren: false, restzeit: null, mattFigur: 5, mattRochade: false, vollstaendig: false
  };
  Object.keys(p || {}).forEach(function (k) { basis[k] = p[k]; });
  return basis;
}
function ids(liste) { return liste.map(function (e) { return e.id; }).sort(); }

test('Erfolge: Schäfermatt gegen Bernd schaltet die passenden Erfolge frei', function () {
  FS.erfolge.zuruecksetzen();
  var neu = ids(FS.erfolge.verbuche(partie({ zuege: 4, eigeneZuege: 4, fehler: 0, genauigkeit: 96 })));
  assert.deepStrictEqual(neu, ['besiegt_bernd', 'erster_sieg', 'kurz', 'praezision', 'schaefer', 'weste']);
  // dieselbe Partie noch einmal: nichts Neues mehr
  assert.deepStrictEqual(FS.erfolge.verbuche(partie({ zuege: 4, eigeneZuege: 4, fehler: 0, genauigkeit: 96 })), []);
  assert.deepStrictEqual(FS.erfolge.gegnerBilanz('bernd'), { s: 2, n: 0, r: 0 });
  assert.strictEqual(FS.erfolge.statistik().besteGenauigkeit, 96);
});

test('Erfolge: Niederlagen und Zweierpartien bringen keine Sieg-Erfolge', function () {
  FS.erfolge.zuruecksetzen();
  assert.deepStrictEqual(FS.erfolge.verbuche(partie({ ergebnis: 'niederlage' })), []);
  assert.deepStrictEqual(FS.erfolge.verbuche(partie({ modus: 'zwei', gegner: null })), []);
  assert.deepStrictEqual(FS.erfolge.gegnerBilanz('bernd'), { s: 0, n: 1, r: 0 });
  assert.strictEqual(FS.erfolge.anzahl(), 0);
});

test('Erfolge: Sondermatts, Comeback, Zeitnot und Champion', function () {
  FS.erfolge.zuruecksetzen();
  var neu = ids(FS.erfolge.verbuche(partie({ mattFigur: 1, tiefsterWert: -450, dameVerloren: true, restzeit: 4200 })));
  ['bauernmatt', 'comeback', 'ohne_dame', 'nervenstark'].forEach(function (id) {
    assert.ok(neu.indexOf(id) >= 0, id + ' fehlt');
  });
  assert.ok(neu.indexOf('champion') < 0);
  var champion = false;
  FS.charaktere.GEGNER.forEach(function (g) {
    var x = ids(FS.erfolge.verbuche(partie({ gegner: g.id, grund: 'aufgabe' })));
    if (x.indexOf('champion') >= 0) { champion = true; }
  });
  assert.ok(champion, 'Champion nach Siegen gegen alle Gegner');
  assert.strictEqual(FS.erfolge.erreicht('stammgast'), false, 'erst sieben Partien gespielt');
  FS.erfolge.zuruecksetzen();
});

test('Jeder Gegner hat Sprüche für alle Anlässe, Kalle für alle Kommentare', function () {
  var gegnerAnlaesse = ['begruessung', 'schlaegt', 'verliert', 'verliert_dame', 'schach_gibt', 'schach_bekommt',
    'spieler_patzer', 'spieler_brillant', 'ki_vorteil', 'ki_nachteil', 'sieg', 'niederlage', 'remis',
    'zuruecknehmen', 'remis_ja', 'remis_nein', 'umwandlung', 'denkt'];
  FS.charaktere.GEGNER.forEach(function (g) {
    gegnerAnlaesse.forEach(function (art) {
      assert.ok(typeof FS.charaktere.spruch(g, art) === 'string', g.name + ': ' + art);
    });
  });
  ['start', 'schlag', 'dame_weg', 'schach', 'doppelschach', 'gabel', 'rochade', 'umwandlung', 'en_passant',
    'brillant', 'patzer', 'matt', 'remis', 'zeitnot'].forEach(function (art) {
    assert.ok(typeof FS.charaktere.spruch(FS.charaktere.KALLE, art) === 'string', 'Kalle: ' + art);
  });
  assert.strictEqual(FS.charaktere.spruch(FS.charaktere.KALLE, 'gibt_es_nicht'), null);
});
