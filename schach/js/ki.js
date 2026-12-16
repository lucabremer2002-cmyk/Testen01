/*
 * KI-Anbindung: Die Engine läuft in Web Workern (aus dem Quelltext von
 * baueKern als Blob erzeugt, funktioniert daher auch per Doppelklick auf
 * index.html). Ein Worker sucht die Züge des Gegners, ein zweiter bewertet
 * die gespielten Züge. Ohne Worker-Unterstützung wird im Hauptthread gerechnet.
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
      '};\n';
  }

  function Rechner(ttBits) {
    this.ttBits = ttBits;
    this.worker = null;
    this.warte = {};
    this.zaehler = 0;
    this.kern = null;
    this.erzeuge();
  }

  Rechner.prototype.erzeuge = function () {
    var self = this;
    if (!root.Worker || !root.Blob || !root.URL) { return; }
    try {
      var url = URL.createObjectURL(new Blob([quelle(this.ttBits)], { type: 'application/javascript' }));
      var w = new Worker(url);
      w.onmessage = function (e) {
        var auftrag = self.warte[e.data.id];
        delete self.warte[e.data.id];
        if (auftrag) { auftrag.ok(e.data); }
      };
      w.onerror = function (ev) {
        if (ev && ev.preventDefault) { ev.preventDefault(); }
        self.aufHauptthread();
      };
      this.worker = w;
    } catch (e) {
      this.worker = null;
    }
  };

  // Worker nicht nutzbar: offene Aufträge im Hauptthread erledigen
  Rechner.prototype.aufHauptthread = function () {
    if (this.worker) { try { this.worker.terminate(); } catch (e) { /* egal */ } }
    this.worker = null;
    var offen = this.warte, self = this;
    this.warte = {};
    Object.keys(offen).forEach(function (id) {
      var a = offen[id];
      setTimeout(function () { a.ok(rechne(self.hauptKern(), a.daten)); }, 20);
    });
  };

  Rechner.prototype.hauptKern = function () {
    if (!this.kern) { this.kern = FS.baueKern({ ttBits: 17 }); }
    return this.kern;
  };

  Rechner.prototype.frage = function (fen, zuege, opt) {
    var self = this, id = ++this.zaehler;
    var daten = { id: id, fen: fen, zuege: zuege.slice(), opt: opt || {} };
    return new Promise(function (ok) {
      if (self.worker) {
        self.warte[id] = { ok: ok, daten: daten };
        self.worker.postMessage(daten);
      } else {
        // kurz warten, damit die Oberfläche vorher noch zeichnen kann
        setTimeout(function () { ok(rechne(self.hauptKern(), daten)); }, 40);
      }
    });
  };

  // laufende Suche verwerfen: Worker neu starten, offene Anfragen mit null beantworten
  Rechner.prototype.abbrechen = function () {
    var offen = this.warte, ids = Object.keys(offen);
    this.warte = {};
    if (ids.length && this.worker) {
      try { this.worker.terminate(); } catch (e) { /* egal */ }
      this.worker = null;
      this.erzeuge();
    }
    ids.forEach(function (id) { offen[id].ok(null); });
  };

  Rechner.prototype.beschaeftigt = function () { return Object.keys(this.warte).length > 0; };

  Rechner.prototype.leeren = function () {
    if (this.worker) { this.worker.postMessage({ art: 'leeren' }); }
    if (this.kern) { this.kern.ttLeeren(); }
  };

  var ki = null, analyse = null;

  FS.ki = {
    start: function () {
      if (!ki) { ki = new Rechner(19); }
      if (!analyse) { analyse = new Rechner(18); }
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
    rechne: rechne
  };
})(typeof window !== 'undefined' ? window : globalThis);
