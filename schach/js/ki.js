/*
 * KI-Anbindung: Die Engine läuft in Web Workern. Ein Worker sucht die Züge
 * des Gegners, ein zweiter bewertet die gespielten Züge.
 *
 * Wege zum Worker, der Reihe nach probiert:
 *  1. eigene Datei js/ki-worker.js (über http/https, auch bei strenger CSP ohne blob:)
 *  2. Blob aus dem Quelltext von baueKern (klappt auch per Doppelklick auf index.html)
 *  3. ohne Worker im Hauptthread – Analysen dann verzögert und kürzer, damit die
 *     Animationen nicht ruckeln
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  // Läuft im Worker und im Hauptthread: Stellung aufbauen, suchen, Ergebnis als UCI
  function rechne(K, d) {
    K.ladeFen(d.fen);
    for (var i = 0; i < d.zuege.length; i++) {
      var m = K.zugAusUci(d.zuege[i]);
      if (!m || !K.zieh(m)) { break; }
    }
    var r = K.suche(d.opt || {});
    return {
      id: d.id, zug: r.zug ? K.uci(r.zug) : null, wert: r.wert, tiefe: r.tiefe,
      pv: r.pv.map(function (z) { return K.uci(z); }), knoten: r.knoten, zeit: r.zeit,
      seite: K.seite(), schach: K.imSchach()
    };
  }

  function quelle(ttBits) {
    return '"use strict";\n' +
      'var K = (' + FS.baueKern.toString() + ')({ ttBits: ' + ttBits + ' });\n' +
      'var rechne = ' + rechne.toString() + ';\n' +
      'self.onmessage = function (e) {\n' +
      '  var d = e.data;\n' +
      '  if (d.art === "leeren") { K.ttLeeren(); return; }\n' +
      '  self.postMessage(rechne(K, d));\n' +
      '};\n' +
      'self.postMessage({ bereit: true });\n';
  }

  // Adresse der Worker-Datei neben dieser Datei (nur über http/https sinnvoll)
  var workerDatei = null;
  try {
    var skript = root.document && root.document.currentScript;
    var treffer = skript && /^(https?:.*\/)ki\.js(\?[^#]*)?$/.exec(skript.src || '');
    if (treffer) { workerDatei = treffer[1] + 'ki-worker.js'; }
  } catch (e) { workerDatei = null; }

  var WEGE = [
    function (tt) { return workerDatei ? new Worker(workerDatei + '?tt=' + tt) : null; },
    function (tt) {
      if (!root.Blob || !root.URL) { return null; }
      return new Worker(URL.createObjectURL(new Blob([quelle(tt)], { type: 'application/javascript' })));
    }
  ];

  // verzoegerung/zeitDeckel gelten nur, wenn im Hauptthread gerechnet werden muss
  function Rechner(ttBits, verzoegerung, zeitDeckel) {
    this.ttBits = ttBits;
    this.verzoegerung = verzoegerung || 40;
    this.zeitDeckel = zeitDeckel || 0;
    this.worker = null;
    this.bereit = false;
    this.weg = 0;
    this.guterWeg = -1;
    this.wacht = 0;
    this.warte = {};
    this.hier = {};
    this.zaehler = 0;
    this.kern = null;
    this.erzeuge();
  }

  Rechner.prototype.erzeuge = function () {
    this.weg = this.guterWeg >= 0 ? this.guterWeg : 0;
    this.naechsterWeg();
  };

  Rechner.prototype.naechsterWeg = function () {
    this.worker = null;
    this.bereit = false;
    clearTimeout(this.wacht);
    if (!root.Worker) { this.weg = WEGE.length; return; }
    while (this.weg < WEGE.length) {
      var nr = this.weg++, w = null;
      try { w = WEGE[nr](this.ttBits); } catch (e) { w = null; }
      if (w) { this.binde(w, nr); return; }
    }
  };

  Rechner.prototype.binde = function (w, nr) {
    var self = this;
    this.worker = w;
    w.onmessage = function (e) {
      var d = e.data || {};
      if (!self.bereit) { self.bereit = true; self.guterWeg = nr; clearTimeout(self.wacht); }
      if (d.bereit) { return; }
      var auftrag = self.warte[d.id];
      delete self.warte[d.id];
      if (auftrag) { auftrag.ok(d); }
    };
    w.onerror = function (ev) {
      if (ev && ev.preventDefault) { ev.preventDefault(); }
      if (self.worker === w) { self.verwerfe(w); }
    };
    // meldet sich der Worker gar nicht, gilt dieser Weg als gescheitert
    this.wacht = setTimeout(function () {
      if (self.worker === w && !self.bereit) { self.verwerfe(w); }
    }, 6000);
  };

  // Worker unbrauchbar: hat er noch nie geantwortet, den nächsten Weg probieren
  // und offene Aufträge dorthin schicken – sonst im Hauptthread weiterrechnen
  Rechner.prototype.verwerfe = function (w) {
    try { w.terminate(); } catch (e) { /* egal */ }
    clearTimeout(this.wacht);
    if (!this.bereit) {
      this.naechsterWeg();
      if (this.worker) {
        var self = this;
        Object.keys(this.warte).forEach(function (id) { self.worker.postMessage(self.warte[id].daten); });
        return;
      }
    }
    this.weg = WEGE.length;
    this.aufHauptthread();
  };

  Rechner.prototype.aufHauptthread = function () {
    if (this.worker) { try { this.worker.terminate(); } catch (e) { /* egal */ } }
    this.worker = null;
    var offen = this.warte, self = this;
    this.warte = {};
    Object.keys(offen).forEach(function (id) { self.spaeter(id, offen[id].ok, offen[id].daten); });
  };

  Rechner.prototype.hauptKern = function () {
    if (!this.kern) { this.kern = FS.baueKern({ ttBits: 17 }); }
    return this.kern;
  };

  // im Hauptthread: kurz warten (die Oberfläche soll erst zeichnen), dann rechnen
  Rechner.prototype.spaeter = function (id, ok, daten) {
    var self = this;
    this.hier[id] = {
      ok: ok,
      timer: setTimeout(function () {
        delete self.hier[id];
        var opt = {};
        Object.keys(daten.opt || {}).forEach(function (k) { opt[k] = daten.opt[k]; });
        if (self.zeitDeckel) { opt.zeit = Math.min(opt.zeit || self.zeitDeckel, self.zeitDeckel); }
        ok(rechne(self.hauptKern(), { id: daten.id, fen: daten.fen, zuege: daten.zuege, opt: opt }));
      }, this.verzoegerung)
    };
  };

  Rechner.prototype.frage = function (fen, zuege, opt) {
    var self = this, id = ++this.zaehler;
    var daten = { id: id, fen: fen, zuege: zuege.slice(), opt: opt || {} };
    return new Promise(function (ok) {
      if (self.worker) {
        self.warte[id] = { ok: ok, daten: daten };
        self.worker.postMessage(daten);
      } else {
        self.spaeter(id, ok, daten);
      }
    });
  };

  // laufende Suche verwerfen: Worker neu starten, offene Anfragen mit null beantworten
  Rechner.prototype.abbrechen = function () {
    var offen = this.warte, ids = Object.keys(offen), hier = this.hier;
    this.warte = {};
    this.hier = {};
    if (ids.length && this.worker) {
      try { this.worker.terminate(); } catch (e) { /* egal */ }
      this.worker = null;
      this.erzeuge();
    }
    ids.forEach(function (id) { offen[id].ok(null); });
    Object.keys(hier).forEach(function (id) { clearTimeout(hier[id].timer); hier[id].ok(null); });
  };

  Rechner.prototype.beschaeftigt = function () {
    return Object.keys(this.warte).length > 0 || Object.keys(this.hier).length > 0;
  };

  Rechner.prototype.leeren = function () {
    if (this.worker) { this.worker.postMessage({ art: 'leeren' }); }
    if (this.kern) { this.kern.ttLeeren(); }
  };

  var ki = null, analyse = null;

  FS.ki = {
    start: function () {
      if (!ki) { ki = new Rechner(19, 40, 0); }
      if (!analyse) { analyse = new Rechner(18, 900, 220); }
    },
    zug: function (fen, zuege, opt) { return ki.frage(fen, zuege, opt); },
    analysiere: function (fen, zuege, opt) { return analyse.frage(fen, zuege, opt); },
    abbrechenKi: function () { if (ki) { ki.abbrechen(); } },
    abbrechenAnalyse: function () { if (analyse) { analyse.abbrechen(); } },
    neuePartie: function () {
      if (ki) { ki.abbrechen(); ki.leeren(); }
      if (analyse) { analyse.abbrechen(); analyse.leeren(); }
    },
    imWorker: function () { return !!(ki && ki.worker); },
    // für Tests: welcher Weg trägt (0 Datei, 1 Blob, -1 noch keiner/Hauptthread)
    info: function () { return ki ? { worker: !!ki.worker, bereit: ki.bereit, weg: ki.guterWeg } : null; },
    rechne: rechne,
    Rechner: Rechner
  };
})(typeof window !== 'undefined' ? window : globalThis);
