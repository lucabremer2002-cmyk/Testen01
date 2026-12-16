/*
 * Eröffnungen: Namen für die Anzeige und ein kleines Buch für die KI.
 *
 * Jede Zeile ist eine Zugfolge in Koordinatenschreibweise (UCI). Der Name
 * gilt ab dem letzten Zug der Zeile; die längste passende Zeile gewinnt.
 * Zeilen mit buch: true darf die KI als Buchzüge spielen, die übrigen
 * (Fallen, Kuriositäten) werden nur erkannt und kommentiert.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  var ZEILEN = [
    // Grobe Einordnung
    ['Königsbauerneröffnung', 'e2e4', true],
    ['Damenbauerneröffnung', 'd2d4', true],
    ['Offene Partie', 'e2e4 e7e5', true],
    ['Königsspringerspiel', 'e2e4 e7e5 g1f3', true],
    ['Königsspringerspiel', 'e2e4 e7e5 g1f3 b8c6', true],
    ['Damenbauernspiel', 'd2d4 d7d5', true],
    ['Damenbauernspiel', 'd2d4 d7d5 g1f3 g8f6', true],
    ['Indische Verteidigung', 'd2d4 g8f6', true],
    ['Indische Verteidigung', 'd2d4 g8f6 c2c4', true],

    // Offene Spiele
    ['Italienische Partie', 'e2e4 e7e5 g1f3 b8c6 f1c4', true],
    ['Italienisch: Giuoco Piano', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4 e5d4', true],
    ['Italienisch: Giuoco Pianissimo', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 c2c3', true],
    ['Evans-Gambit', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3', true],
    ['Zweispringerspiel im Nachzuge', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7', true],
    ['Zweispringerspiel: Hauptvariante', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 c6a5', true],
    ['Fegatello-Angriff („Gebratene Leber“)', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7', false],
    ['Spanische Partie', 'e2e4 e7e5 g1f3 b8c6 f1b5', true],
    ['Spanisch: Geschlossene Variante', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8', true],
    ['Spanisch: Morphy-Verteidigung', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4', true],
    ['Spanisch: Berliner Verteidigung', 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4 d2d4 e4d6', true],
    ['Spanisch: Abtauschvariante', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6 e1g1 f7f6', true],
    ['Schottische Partie', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6', true],
    ['Vierspringerspiel', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 f1b5 f8b4', true],
    ['Russische Verteidigung', 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5', true],
    ['Stafford-Gambit', 'e2e4 e7e5 g1f3 g8f6 f3e5 b8c6', false],
    ['Philidor-Verteidigung', 'e2e4 e7e5 g1f3 d7d6 d2d4 g8f6 b1c3 b8d7', true],
    ['Königsgambit', 'e2e4 e7e5 f2f4', true],
    ['Angenommenes Königsgambit', 'e2e4 e7e5 f2f4 e5f4 g1f3 g7g5', true],
    ['Abgelehntes Königsgambit', 'e2e4 e7e5 f2f4 f8c5 g1f3 d7d6', true],
    ['Wiener Partie', 'e2e4 e7e5 b1c3 g8f6 f2f4 d7d5', true],
    ['Läuferspiel', 'e2e4 e7e5 f1c4 g8f6 d2d3 c7c6', true],
    ['Mittelgambit', 'e2e4 e7e5 d2d4 e5d4 d1d4 b8c6', true],
    ['Damenausflug (Parham-Angriff)', 'e2e4 e7e5 d1h5', false],
    ['Elefantengambit', 'e2e4 e7e5 g1f3 d7d5', false],
    ['Lettisches Gambit', 'e2e4 e7e5 g1f3 f7f5', false],
    ['Damiano-Verteidigung', 'e2e4 e7e5 g1f3 f7f6', false],
    ['Seekadettenmatt (Légal-Falle)', 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5 g4d1 c4f7 e8e7 c3d5', false],
    ['Schäfermatt', 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7', false],
    ['Schäfermatt', 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7', false],

    // Halboffene Spiele
    ['Sizilianische Verteidigung', 'e2e4 c7c5', true],
    ['Sizilianisch: Offene Variante', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3', true],
    ['Sizilianisch: Najdorf-Variante', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1e3 e7e5', true],
    ['Sizilianisch: Drachenvariante', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6 c1e3 f8g7', true],
    ['Sizilianisch: Klassische Variante', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 b8c6', true],
    ['Sizilianisch: Sweschnikow-Variante', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5', true],
    ['Sizilianisch: Taimanow-Variante', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6', true],
    ['Sizilianisch: Alapin-Variante', 'e2e4 c7c5 c2c3 g8f6 e4e5 f6d5 d2d4 c5d4', true],
    ['Sizilianisch: Geschlossene Variante', 'e2e4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7', true],
    ['Sizilianisch: Morra-Gambit', 'e2e4 c7c5 d2d4 c5d4 c2c3', true],
    ['Französische Verteidigung', 'e2e4 e7e6 d2d4 d7d5', true],
    ['Französisch: Vorstoßvariante', 'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6', true],
    ['Französisch: Winawer-Variante', 'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4 e4e5 c7c5', true],
    ['Französisch: Tarrasch-Variante', 'e2e4 e7e6 d2d4 d7d5 b1d2 g8f6', true],
    ['Französisch: Abtauschvariante', 'e2e4 e7e6 d2d4 d7d5 e4d5 e6d5', true],
    ['Caro-Kann-Verteidigung', 'e2e4 c7c6 d2d4 d7d5', true],
    ['Caro-Kann: Hauptvariante', 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6', true],
    ['Caro-Kann: Vorstoßvariante', 'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6', true],
    ['Skandinavische Verteidigung', 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6', true],
    ['Aljechin-Verteidigung', 'e2e4 g8f6 e4e5 f6d5 d2d4 d7d6 g1f3', true],
    ['Pirc-Verteidigung', 'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6', true],
    ['Moderne Verteidigung', 'e2e4 g7g6 d2d4 f8g7 b1c3 d7d6', true],
    ['Nimzowitsch-Verteidigung', 'e2e4 b8c6', false],
    ['Owen-Verteidigung', 'e2e4 b7b6', false],

    // Geschlossene Spiele
    ['Damengambit', 'd2d4 d7d5 c2c4', true],
    ['Angenommenes Damengambit', 'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6', true],
    ['Abgelehntes Damengambit', 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7', true],
    ['Slawische Verteidigung', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4', true],
    ['Halbslawische Verteidigung', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 e7e6', true],
    ['Tarrasch-Verteidigung', 'd2d4 d7d5 c2c4 e7e6 b1c3 c7c5', true],
    ['Londoner System', 'd2d4 d7d5 c1f4 g8f6 e2e3 c7c5', true],
    ['Londoner System', 'd2d4 g8f6 c1f4 d7d5 e2e3', true],
    ['Blackmar-Diemer-Gambit', 'd2d4 d7d5 e2e4 d5e4 b1c3', false],
    ['Königsindische Verteidigung', 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8', true],
    ['Grünfeld-Indische Verteidigung', 'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5', true],
    ['Nimzowitsch-Indische Verteidigung', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8', true],
    ['Damenindische Verteidigung', 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3', true],
    ['Katalanische Eröffnung', 'd2d4 g8f6 c2c4 e7e6 g2g3 d7d5 f1g2', true],
    ['Benoni-Verteidigung', 'd2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5', true],
    ['Wolga-Gambit', 'd2d4 g8f6 c2c4 c7c5 d4d5 b7b5', true],
    ['Budapester Gambit', 'd2d4 g8f6 c2c4 e7e5', false],
    ['Holländische Verteidigung', 'd2d4 f7f5 g2g3 g8f6 f1g2', true],
    ['Trompowsky-Angriff', 'd2d4 g8f6 c1g5 e7e6', true],
    ['Englund-Gambit', 'd2d4 e7e5', false],

    // Flankeneröffnungen
    ['Englische Eröffnung', 'c2c4', true],
    ['Englisch: Umgekehrtes Sizilianisch', 'c2c4 e7e5 b1c3 g8f6 g2g3', true],
    ['Englisch: Symmetrievariante', 'c2c4 c7c5 b1c3 b8c6 g2g3', true],
    ['Réti-Eröffnung', 'g1f3', true],
    ['Réti-Eröffnung', 'g1f3 d7d5 c2c4', true],
    ['Bird-Eröffnung', 'f2f4 d7d5 g1f3', false],
    ['Larsen-Eröffnung', 'b2b3 e7e5 c1b2', false],
    ['Königsfianchetto', 'g2g3 d7d5 f1g2', false],
    ['Narrenmatt', 'f2f3 e7e5 g2g4 d8h4', false],
    ['Narrenmatt', 'f2f3 e7e6 g2g4 d8h4', false],
    ['Narrenmatt', 'f2f4 e7e5 g2g4 d8h4', false],
    ['Narrenmatt', 'f2f4 e7e6 g2g4 d8h4', false]
  ];

  // Präfixbaum: Schlüssel ist die bisherige Zugfolge, Wert die Folgezüge mit Gewicht
  var buch = {}, namen = {};
  ZEILEN.forEach(function (z) {
    var zuege = z[1].split(' ');
    namen[zuege.join(' ')] = z[0];
    if (!z[2]) { return; }
    for (var i = 0; i < zuege.length; i++) {
      var schluessel = zuege.slice(0, i).join(' ');
      var folge = buch[schluessel] || (buch[schluessel] = {});
      folge[zuege[i]] = (folge[zuege[i]] || 0) + 1;
    }
  });

  // Name der längsten bekannten Zeile, die die Partie bis hierhin abdeckt
  function name(zuege) {
    for (var n = Math.min(zuege.length, 24); n > 0; n--) {
      var nm = namen[zuege.slice(0, n).join(' ')];
      if (nm) { return { name: nm, laenge: n }; }
    }
    return null;
  }

  // Buchzug für die KI (gewichteter Zufall) oder null
  function buchzug(zuege, zufall) {
    var folge = buch[zuege.join(' ')];
    if (!folge) { return null; }
    var liste = Object.keys(folge), summe = 0, i;
    for (i = 0; i < liste.length; i++) { summe += folge[liste[i]]; }
    var r = (zufall || Math.random)() * summe;
    for (i = 0; i < liste.length; i++) {
      r -= folge[liste[i]];
      if (r < 0) { return liste[i]; }
    }
    return liste[liste.length - 1];
  }

  function istBuchzug(zuegeVorher, zug) {
    var folge = buch[zuegeVorher.join(' ')];
    return !!(folge && folge[zug]);
  }

  FS.eroeffnungen = { ZEILEN: ZEILEN, name: name, buchzug: buchzug, istBuchzug: istBuchzug };
})(typeof window !== 'undefined' ? window : globalThis);
