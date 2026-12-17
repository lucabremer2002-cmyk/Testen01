/*
 * Spielsteuerung: verbindet Regeln, KI, Grafik, Effekte, Klang und
 * Oberfläche. Modi: gegen die KI, zu zweit an einem Gerät, Showkampf.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var doc = root.document;
  var PI = Math.PI;

  var G, E, U, K, KL, KA, C, H;
  var einst;
  var cv;
  var START;
  var WEISS = 0, SCHWARZ = 1;
  var BAUER = 1, SPRINGER = 2, LAEUFER = 3, TURM = 4, DAME = 5, KOENIG = 6;
  var WERT = [0, 1, 3, 3, 5, 9, 0];
  var START_ANZAHL = [0, 8, 2, 2, 2, 1, 1];

  var S = {
    gen: 0, modus: 'ki', phase: 'menue', konfig: null,
    gegner: null, show: [null, null], mensch: [true, true], spielerFarbe: WEISS,
    zuege: [], analysen: [], ansicht: null, unten: WEISS,
    auswahl: -1, zielZuege: [], cursor: -1,
    beschaeftigt: false, kiDenkt: false,
    uhr: null, ende: null,
    combo: [0, 0], stat: null, neueErfolge: [],
    eroeffnung: '', remisGefragt: -99, warteschlange: [],
    showAufgabe: -1, showZaehler: 0, endZitat: null, pfeilTimer: 0, attract: 0
  };

  function $(id) { return doc.getElementById(id); }
  function jetzt() { return root.performance ? root.performance.now() : Date.now(); }
  function zufall(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function warte(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uciListe(bis) { return S.zuege.slice(0, bis === undefined ? S.zuege.length : bis).map(function (z) { return z.uci; }); }
  function thema() { return G.themaDaten(); }
  function position(farbe) { return farbe === S.unten ? 'unten' : 'oben'; }
  function farbName(c) { return c === WEISS ? 'Weiß' : 'Schwarz'; }
  function feldAus(x, z) {
    var f = Math.floor(x + 4), r = Math.floor(4 - z);
    if (f < 0 || f > 7 || r < 0 || r > 7) { return -1; }
    return r * 16 + f;
  }
  function protokoll(fehler) { if (root.console) { root.console.error(fehler); } }

  // ------------------------------------------------------------ Anzeige

  function kiFigur(c) {
    if (S.modus === 'show') { return S.show[c]; }
    if (S.modus === 'ki' && c !== S.spielerFarbe) { return S.gegner; }
    return null;
  }

  function seiteInfo(c) {
    var T = thema();
    if (!S.konfig) {
      return c === S.unten ? { avatar: '😎', name: 'Du', unter: 'Bereit für die Arena?', farbe: T.seite.akzent }
                           : { avatar: '❔', name: 'Gegner wählen', unter: 'im Menü', farbe: T.seite.akzent2 };
    }
    if (S.modus === 'ki') {
      if (c === S.spielerFarbe) { return { avatar: '😎', name: 'Du', unter: farbName(c), farbe: T.seite.akzent }; }
      var g = S.gegner;
      return { avatar: g.avatar, name: g.name, unter: 'Stufe ' + g.stufe + ' · ' + g.elo, farbe: g.farbe };
    }
    if (S.modus === 'show') {
      var s = S.show[c];
      return { avatar: s.avatar, name: s.name, unter: farbName(c) + ' · Stufe ' + s.stufe, farbe: s.farbe };
    }
    return { avatar: c === WEISS ? '♔' : '♚', name: farbName(c), unter: 'Spieler ' + (c + 1), farbe: c === WEISS ? '#f4f7fb' : '#a9b2c6' };
  }

  function anzeigeKern() { return S.ansicht === null ? K : KA; }

  function materialStand(kern, farbe) {
    var n = [0, 0, 0, 0, 0, 0, 0], material = 0;
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = kern.figur(sq);
      if (p && (p >> 3) === farbe) { n[p & 7]++; material += WERT[p & 7]; }
    }
    var fehlt = [];
    [DAME, TURM, LAEUFER, SPRINGER, BAUER].forEach(function (t) {
      for (var i = 0; i < START_ANZAHL[t] - n[t]; i++) { fehlt.push(t); }
    });
    return { fehlt: fehlt, material: material };
  }

  function formatUhr(ms) {
    ms = Math.max(0, ms);
    function zwei(n) { return n < 10 ? '0' + n : String(n); }
    if (ms >= 20000) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + zwei(s % 60); }
    var z = ms / 1000;
    return '0:' + zwei(Math.floor(z)) + '.' + Math.floor((z % 1) * 10);
  }

  function aktualisiereKarten(animiert) {
    var kern = anzeigeKern();
    var stand = [materialStand(kern, WEISS), materialStand(kern, SCHWARZ)];
    [WEISS, SCHWARZ].forEach(function (c) {
      var info = seiteInfo(c);
      var spielLaeuft = S.phase === 'spiel' && !S.ende;
      var amZug = spielLaeuft && K.seite() === c;
      var d = {
        avatar: info.avatar, name: info.name, unter: info.unter, farbe: info.farbe,
        amZug: amZug, denkt: amZug && S.kiDenkt,
        uhr: S.uhr ? formatUhr(S.uhr.rest[c]) : null,
        uhrLaeuft: S.uhr && S.uhr.laeuft === c && spielLaeuft,
        uhrKnapp: S.uhr && S.uhr.rest[c] < 20000,
        geschlagen: stand[c ^ 1].fehlt, geschlagenFarbe: c ^ 1,
        plus: stand[c].material - stand[c ^ 1].material, themaId: G.thema(), animiert: animiert
      };
      U.karte(position(c), d);
    });
  }

  function genauigkeit(farbe) {
    var summe = 0, n = 0;
    S.zuege.forEach(function (z) { if (z.farbe === farbe && z.genauigkeit !== null && z.genauigkeit !== undefined) { summe += z.genauigkeit; n++; } });
    return n ? summe / n : null;
  }

  function klassenZaehlen(farbe) {
    var k = {};
    S.zuege.forEach(function (z) { if (z.farbe === farbe && z.klasse) { k[z.klasse] = (k[z.klasse] || 0) + 1; } });
    return k;
  }

  function aktualisiereGenauigkeit() {
    var g = $('genauigkeit');
    if (!einst.bewertung || !S.zuege.length) { g.textContent = ''; return; }
    if (S.modus === 'ki') {
      var a = genauigkeit(S.spielerFarbe);
      g.textContent = a === null ? '' : 'Deine Genauigkeit: ' + Math.round(a) + ' %';
    } else {
      var w = genauigkeit(WEISS), s = genauigkeit(SCHWARZ);
      g.textContent = (w === null ? '' : 'W ' + Math.round(w) + ' %') + (s === null ? '' : ' · S ' + Math.round(s) + ' %');
    }
  }

  function aktualisiereZugliste() {
    var aktuell = S.ansicht === null ? S.zuege.length : S.ansicht;
    var liste = S.zuege.map(function (z) { return { san: z.san, klasse: einst.bewertung ? z.klasse : null, neu: z.neu }; });
    U.zugliste(liste, aktuell, 1, true, function (ply) { zeigeAnsicht(ply); });
    S.zuege.forEach(function (z) { z.neu = false; });
  }

  function aktuelleBewertung() {
    var ply = S.ansicht === null ? S.zuege.length : S.ansicht;
    for (var p = ply; p >= 0; p--) { if (S.analysen[p]) { return S.analysen[p].wert; } }
    return null;
  }

  function aktualisiereBalken() {
    U.balken(aktuelleBewertung(), S.unten === WEISS, einst.balken && !!S.konfig);
  }

  function hatMenschZug() { return S.zuege.some(function (z) { return S.mensch[z.farbe]; }); }

  function aktualisiereKnoepfe() {
    var laeuft = S.phase === 'spiel' && !S.ende;
    var mensch = laeuft && S.modus !== 'show';
    $('btn-hinweis').disabled = !kannZiehen();
    $('btn-zurueck').disabled = !(mensch && !S.beschaeftigt && hatMenschZug());
    $('btn-remis').disabled = !(mensch && S.zuege.length >= 2);
    $('btn-aufgeben').disabled = !mensch;
    $('btn-ansicht').querySelector('span').textContent = einst.ansicht === '3d' ? '2D' : '3D';
    var keineZuege = !S.zuege.length;
    ['nav-anfang', 'nav-zurueck', 'nav-vor', 'nav-ende'].forEach(function (id) { $(id).disabled = keineZuege; });
    $('ansicht-hinweis').hidden = S.ansicht === null;
  }

  function aktualisiereAnzeige(animiert) {
    aktualisiereKarten(animiert);
    aktualisiereZugliste();
    aktualisiereBalken();
    aktualisiereKnoepfe();
    aktualisiereGenauigkeit();
  }

  function eroeffnungAnzeigen() {
    var e = $('eroeffnung');
    var n = FS.eroeffnungen.name(uciListe());
    if (!S.zuege.length) { e.textContent = ''; S.eroeffnung = ''; return; }
    if (n && n.name !== S.eroeffnung) {
      S.eroeffnung = n.name;
      e.textContent = '📖 ';
      var b = U.el('b', null, n.name);
      e.appendChild(b);
      e.classList.remove('neu');
      void e.offsetWidth;
      e.classList.add('neu');
    }
  }

  function schwebeText(sq, text, farbe) {
    var p = G.proj(G.feldX(sq), 1.1, G.feldZ(sq), {});
    U.schwebe(p.x, p.y, text, farbe);
  }

  // ------------------------------------------------------------ Sprüche

  function sprechen(c, art, wahrscheinlichkeit) {
    if (S.modus === 'zwei' || c < 0) { return null; }
    if (wahrscheinlichkeit !== undefined && Math.random() > wahrscheinlichkeit) { return null; }
    var fig = kiFigur(c);
    if (!fig) { return null; }
    var text = C.spruch(fig, art);
    if (!text) { return null; }
    U.sprich(position(c), fig.name, text);
    KL.spiele('blase');
    return text;
  }

  var kalleZeit = -1e9;
  function kalle(art, wahrscheinlichkeit) {
    if (S.modus === 'ki') { return; }
    if (wahrscheinlichkeit !== undefined && Math.random() > wahrscheinlichkeit) { return; }
    var t = jetzt();
    if (t - kalleZeit < 2400 && art !== 'matt') { return; }
    var text = C.spruch(C.KALLE, art);
    if (!text) { return; }
    kalleZeit = t;
    U.toast('🎤', text, null, 'info');
  }

  // ------------------------------------------------------------ Erfolge

  function erfolg(id) {
    var e = FS.erfolge.freischalten(id);
    if (!e) { return; }
    S.neueErfolge.push(e);
    U.toast(e.symbol, 'Erfolg: ' + e.name, e.text);
    KL.spiele('erfolg');
    E.sterne(root.innerWidth / 2, 96, 26);
  }

  // ------------------------------------------------------------ Auswahl und Eingabe

  function kannZiehen() {
    return S.phase === 'spiel' && !S.ende && !S.beschaeftigt && S.ansicht === null &&
      S.mensch[K.seite()] && !U.obersteEbene() && !U.umwandlungOffen();
  }

  function istZiel(sq) {
    for (var i = 0; i < S.zielZuege.length; i++) { if (((S.zielZuege[i] >> 7) & 127) === sq) { return true; } }
    return false;
  }

  function auswaehlen(sq) {
    var vorher = S.auswahl;
    if (vorher >= 0 && vorher !== sq) { var fv = G.figurAuf(vorher); if (fv) { fv.hebeZiel = 0; } }
    S.auswahl = sq;
    S.zielZuege = K.legaleZuege().filter(function (m) { return (m & 127) === sq; });
    var m = G.markierung, gesehen = {};
    m.auswahl = sq;
    m.ziele = [];
    S.zielZuege.forEach(function (z) {
      var i = K.zugInfo(z);
      if (gesehen[i.nach]) { return; }
      gesehen[i.nach] = true;
      m.ziele.push({ sq: i.nach, schlag: i.schlag });
    });
    var f = G.figurAuf(sq);
    if (f) { f.hebeZiel = 0.12; }
    if (vorher !== sq) { KL.spiele('aufnehmen', KL.panFuer(sq)); }
  }

  function abwaehlen() {
    if (S.auswahl >= 0) { var f = G.figurAuf(S.auswahl); if (f) { f.hebeZiel = 0; } }
    S.auswahl = -1;
    S.zielZuege = [];
    var m = G.markierung;
    m.auswahl = -1; m.ziele = []; m.hover = -1;
  }

  function versucheZug(von, nach, figur, gezogen) {
    var kandidaten = S.zielZuege.filter(function (m) { return ((m >> 7) & 127) === nach; });
    if (!kandidaten.length) { KL.spiele('illegal'); return; }
    var f = figur || G.figurAuf(von);
    if (kandidaten.length > 1) {
      var gen = S.gen;
      S.beschaeftigt = true;
      if (f && gezogen) { G.bewege(f, von, { dauer: 0.15, art: 'gleiten', hoehe: 0.05 }); }
      U.waehleUmwandlung(K.seite(), G.thema()).then(function (typ) {
        S.beschaeftigt = false;
        if (gen !== S.gen) { return; }
        if (!typ) { abwaehlen(); aktualisiereKnoepfe(); return; }
        var m = kandidaten.filter(function (z) { return ((z >> 14) & 7) === typ; })[0];
        if (m) { zieh(m, {}); }
      });
      return;
    }
    zieh(kandidaten[0], { gezogen: gezogen, figur: f });
  }

  function punkt(e) {
    var r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  var zeiger = null;

  function zeigerRunter(e) {
    KL.entsperren();
    if (e.pointerType === 'mouse' && e.button !== 0) { return; }
    var p = punkt(e);
    if (S.ansicht !== null && (S.phase === 'spiel' || S.phase === 'ende')) { zurLive(); return; }
    if (!kannZiehen()) { return; }
    e.preventDefault();
    var seite = K.seite();
    var eigene = G.figurUnter(p.x, p.y, function (f) { return f.farbe === seite; });
    var fremde = G.figurUnter(p.x, p.y, function (f) { return f.farbe !== seite; });
    var feld = G.feldUnter(p.x, p.y);
    if (S.auswahl >= 0) {
      var ziel = -1;
      if (fremde && istZiel(fremde.sq) && (!eigene || eigene.sq === S.auswahl)) { ziel = fremde.sq; }
      else if (!eigene && feld >= 0 && istZiel(feld)) { ziel = feld; }
      if (ziel >= 0) { versucheZug(S.auswahl, ziel, null, false); return; }
    }
    var f = eigene;
    if (!f && feld >= 0) {
      var aufFeld = G.figurAuf(feld);
      if (aufFeld && aufFeld.farbe === seite) { f = aufFeld; }
    }
    if (f) {
      var warSchon = S.auswahl === f.sq;
      auswaehlen(f.sq);
      zeiger = { id: e.pointerId, f: f, x: p.x, y: p.y, gezogen: false, warSchon: warSchon };
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* egal */ }
      return;
    }
    if (S.auswahl >= 0) {
      if (feld >= 0 && (fremde || G.figurAuf(feld))) { KL.spiele('illegal'); } else { KL.spiele('abwahl'); }
      abwaehlen();
    }
  }

  function zeigerBewegt(e) {
    var p = punkt(e);
    if (e.pointerType === 'mouse' && G.ist3D() && S.phase !== 'menue') {
      G.parallax((p.x / cv.clientWidth - 0.5) * 2, (p.y / cv.clientHeight - 0.5) * 2);
    }
    if (zeiger && zeiger.id === e.pointerId) {
      if (!zeiger.gezogen && Math.abs(p.x - zeiger.x) + Math.abs(p.y - zeiger.y) > 7) {
        zeiger.gezogen = true;
        zeiger.f.gezogen = true;
        zeiger.f.zielX = zeiger.f.x;
        zeiger.f.zielZ = zeiger.f.z;
        cv.classList.add('greift');
      }
      if (zeiger.gezogen) {
        var bp = G.bodenpunkt(p.x, p.y, 0.5);
        if (bp) {
          zeiger.f.zielX = clamp(bp.x, -4.3, 4.3);
          zeiger.f.zielZ = clamp(bp.z, -4.3, 4.3);
          var ziel = feldAus(zeiger.f.zielX, zeiger.f.zielZ);
          G.markierung.hover = ziel >= 0 && istZiel(ziel) ? ziel : -1;
        }
      }
      return;
    }
    // Mauszeiger je nach Ziel
    if (!kannZiehen()) { cv.classList.remove('zeigt'); G.markierung.hover = -1; return; }
    var seite = K.seite();
    var eigene = G.figurUnter(p.x, p.y, function (f) { return f.farbe === seite; });
    var feld = G.feldUnter(p.x, p.y);
    var ziel2 = -1;
    if (S.auswahl >= 0) {
      var fremde = G.figurUnter(p.x, p.y, function (f) { return f.farbe !== seite; });
      if (fremde && istZiel(fremde.sq)) { ziel2 = fremde.sq; } else if (!eigene && feld >= 0 && istZiel(feld)) { ziel2 = feld; }
    }
    G.markierung.hover = e.pointerType === 'mouse' ? ziel2 : -1;
    cv.classList.toggle('zeigt', !!eigene || ziel2 >= 0);
  }

  function zeigerHoch(e) {
    if (!zeiger || zeiger.id !== e.pointerId) { return; }
    var z = zeiger;
    zeiger = null;
    cv.classList.remove('greift');
    try { cv.releasePointerCapture(e.pointerId); } catch (x) { /* egal */ }
    if (z.gezogen) {
      var ziel = feldAus(z.f.zielX, z.f.zielZ);
      z.f.gezogen = false;
      G.markierung.hover = -1;
      if (e.type !== 'pointercancel' && ziel >= 0 && ziel !== z.f.sq && istZiel(ziel) && kannZiehen()) {
        versucheZug(z.f.sq, ziel, z.f, true);
      } else {
        if (e.type !== 'pointercancel' && ziel >= 0 && ziel !== z.f.sq) { KL.spiele('illegal'); }
        G.bewege(z.f, z.f.sq, { dauer: 0.2, art: 'gleiten', hoehe: 0.05 });
      }
    } else if (z.warSchon) {
      abwaehlen();
      KL.spiele('abwahl');
    }
  }

  // Tastatursteuerung mit Cursor
  function cursorBewegen(dx, dy) {
    if (!kannZiehen()) { return; }
    if (S.cursor < 0) { S.cursor = S.auswahl >= 0 ? S.auswahl : (S.unten === WEISS ? 0x14 : 0x64); }
    else {
      var richtung = S.unten === WEISS ? 1 : -1;
      var f = (S.cursor & 7) + dx * richtung, r = (S.cursor >> 4) + dy * richtung;
      f = clamp(f, 0, 7); r = clamp(r, 0, 7);
      S.cursor = r * 16 + f;
    }
    G.markierung.cursor = S.cursor;
    KL.spiele('tick');
  }

  function cursorAktion() {
    if (!kannZiehen() || S.cursor < 0) { return; }
    var sq = S.cursor, f = G.figurAuf(sq);
    if (S.auswahl >= 0 && istZiel(sq)) { versucheZug(S.auswahl, sq, null, false); return; }
    if (f && f.farbe === K.seite()) {
      if (S.auswahl === sq) { abwaehlen(); } else { auswaehlen(sq); }
      return;
    }
    if (S.auswahl >= 0) { KL.spiele('illegal'); }
  }

  // ------------------------------------------------------------ Züge ausführen

  function istOpfer(info, farbe) {
    var typ = info.umw || (info.figur & 7);
    if (typ === KOENIG || WERT[typ] < 3) { return false; }
    var v = WERT[typ], gegner = farbe ^ 1;
    var angreifer = K.angreiferAuf(info.nach, gegner);
    if (!angreifer.length) { return false; }
    var gewonnen = info.schlag ? WERT[info.opfer & 7] : 0;
    if (gewonnen >= v - 1) { return false; }
    var minA = 99;
    angreifer.forEach(function (sq) {
      var t = K.figur(sq) & 7;
      var w = t === KOENIG ? 99 : WERT[t];
      if (w < minA) { minA = w; }
    });
    if (minA < 99 && v - minA >= 2) { return true; }
    // ungedeckt stehen lassen ist ebenfalls ein Opfer
    return !K.angegriffen(info.nach, farbe);
  }

  function gabelZiele(info, farbe) {
    var typ = info.umw || (info.figur & 7);
    if (typ === KOENIG) { return []; }
    var v = WERT[typ], ziele = [];
    K.angriffeVon(info.nach).forEach(function (sq) {
      var p = K.figur(sq);
      if (!p || (p >> 3) === farbe) { return; }
      var t = p & 7;
      if (t === KOENIG || WERT[t] > v || (WERT[t] >= 3 && !K.angegriffen(sq, farbe ^ 1))) { ziele.push(sq); }
    });
    if (ziele.length < 2) { return []; }
    var mitKoenig = ziele.some(function (sq) { return (K.figur(sq) & 7) === KOENIG; });
    // Gabeln, die man einfach gratis schlagen kann, zählen nicht
    if (!mitKoenig && K.angegriffen(info.nach, farbe ^ 1) && !K.angegriffen(info.nach, farbe)) { return []; }
    return ziele;
  }

  function zieh(m, opt) {
    opt = opt || {};
    if (S.ansicht !== null) { zurLive(true); }
    var gen = S.gen;
    var info = K.zugInfo(m), farbe = K.seite();
    var liste = uciListe();
    var z = {
      m: m, uci: K.uci(m), san: K.san(m, true), sanEn: K.san(m, false), farbe: farbe, info: info,
      buch: FS.eroeffnungen.istBuchzug(liste, K.uci(m)), klasse: null, genauigkeit: null, neu: true
    };
    abwaehlen();
    G.markierung.pfeil = null;
    clearTimeout(S.pfeilTimer);
    uhrStopp();
    if (!K.zieh(m)) { aktualisiereAnzeige(); return; }
    if (S.uhr) { S.uhr.rest[farbe] += S.uhr.inkr; }
    z.opferung = istOpfer(info, farbe);
    var st = K.status();
    z.schach = st.schach;
    z.schachVon = st.schach ? K.angreiferAuf(K.koenigsfeld(farbe ^ 1), farbe) : [];
    z.gabel = st.ende ? [] : gabelZiele(info, farbe);
    S.zuege.push(z);
    S.beschaeftigt = true;

    // Serien, Statistik, Erfolge
    if (info.schlag) { S.combo[farbe]++; } else { S.combo[farbe] = 0; }
    z.combo = S.combo[farbe];
    if (info.schlag && (info.opfer & 7) === DAME) { S.stat.dameVerloren[farbe ^ 1] = true; }
    if (S.mensch[farbe] && S.modus !== 'show') {
      if (info.ep) { erfolg('en_passant'); }
      if (info.umw === DAME) { erfolg('karriere'); }
      if (info.umw && info.umw !== DAME) { erfolg('bescheiden'); }
      if (z.schachVon.length >= 2) { erfolg('doppelschach'); }
      if (z.gabel.length >= 2) { erfolg('gabel'); }
      if (z.combo >= 3) { erfolg('combo'); }
      var ksq = K.koenigsfeld(farbe);
      if ((ksq >> 4) === (farbe === WEISS ? 7 : 0)) { erfolg('koenigsmarsch'); }
    }

    eroeffnungAnzeigen();
    aktualisiereAnzeige(true);
    analyseAnstossen();

    function weiter() {
      if (gen !== S.gen) { return; }
      S.beschaeftigt = false;
      if (st.ende) {
        partieEnde({ sieger: st.grund === 'matt' ? farbe : -1, grund: st.grund });
        return;
      }
      if (S.modus === 'show' && S.zuege.length >= 240) { partieEnde({ sieger: -1, grund: 'urteil' }); return; }
      naechsterZug();
    }
    animiere(z, st, opt).then(weiter, function (fehler) {
      protokoll(fehler);
      G.synchronisiere(K.figur, 0.2);
      weiter();
    });
  }

  function animiere(z, st, opt) {
    var info = z.info, farbe = z.farbe, T = thema();
    var f = opt.figur && G.figuren().indexOf(opt.figur) >= 0 && opt.figur.sq === info.von ? opt.figur : G.figurAuf(info.von);
    if (!f) {
      G.synchronisiere(K.figur, 0.25);
      nachEffekte(z, st, null);
      return warte(350);
    }
    f.hebeZiel = 0;
    var opferFeld = info.ep ? info.nach + (farbe === WEISS ? -16 : 16) : info.nach;
    var opfer = info.schlag ? G.figurAuf(opferFeld) : null;
    if (opfer === f) { opfer = null; }
    if (opfer) { opfer.weg = true; }
    var wert = info.schlag ? WERT[info.opfer & 7] : 0;
    var pan = KL.panFuer(info.nach);
    var x1 = G.feldX(info.nach), z1 = G.feldZ(info.nach);

    if (info.rochade) {
      var kurz = (info.nach & 7) === 6;
      var turmVon = kurz ? info.von + 3 : info.von - 4, turmNach = kurz ? info.von + 1 : info.von - 1;
      var turm = G.figurAuf(turmVon);
      KL.spiele('rochade');
      var pK = G.bewege(f, info.nach, opt.gezogen ? { dauer: 0.16, art: 'gleiten', hoehe: 0.05 } : { art: 'gleiten', dauer: 0.5, hoehe: 0.3, spur: true });
      var pT = turm ? warte(120).then(function () { return G.bewege(turm, turmNach, { art: 'springen', dauer: 0.55, hoehe: 1.4, spur: true }); }) : Promise.resolve();
      return Promise.all([pK, pT]).then(function () {
        KL.spiele('zug', pan, true);
        E.staub(x1, z1, 6);
        E.staub(G.feldX(turmNach), G.feldZ(turmNach), 8);
        E.schockwelle(G.feldX(turmNach), G.feldZ(turmNach), 1.1, T.seite.akzent, 0.45, 0.8);
        E.trauma(0.12);
        nachEffekte(z, st, f);
        return warte(140);
      });
    }

    var weite = Math.sqrt((x1 - f.x) * (x1 - f.x) + (z1 - f.z) * (z1 - f.z));
    var bopt = { spur: !!opfer || weite > 2.6 || f.typ === DAME };
    if (opt.gezogen) { bopt.dauer = 0.15; bopt.art = 'gleiten'; bopt.hoehe = 0.05; }
    else if (opfer) {
      bopt.dauer = clamp(0.26 + weite * 0.04, 0.3, 0.5);
      if (f.typ !== SPRINGER) { bopt.hoehe = 0.38 + wert * 0.035; }
      if (wert >= 3) { opfer.rotV += (Math.random() < 0.5 ? -1 : 1) * 5; }
    }
    var vonX = f.x, vonZ = f.z;
    return G.bewege(f, info.nach, bopt).then(function () {
      if (opfer && !info.ep) {
        var dx = x1 - vonX, dz = z1 - vonZ, l = Math.sqrt(dx * dx + dz * dz) || 1;
        E.zerbrich(opfer, { x: dx / l, z: dz / l }, wert);
        E.einschlag(x1, z1, wert, (opfer.farbe === WEISS ? T.weiss : T.schwarz).koerper);
        KL.spiele('schlag', wert, pan);
        E.trauma(0.2 + wert * 0.05);
        E.hitStop(30 + wert * 12);
        f.sy = 0.72; f.sv = 0;
        if (wert >= 9) {
          E.zeitlupe(0.3, 0.75);
          E.schirmBlitz(T.seite.akzent, 0.3);
          H.puls(T.seite.akzent2, 0.35);
        } else if (wert >= 5) { E.schirmBlitz('#ffffff', 0.12); }
        schwebeText(info.nach, '+' + wert, '#ffd54a');
      } else if (opfer) {
        opfer.geist = { t: 0 };
        KL.spiele('zug', pan);
        KL.spiele('geist');
        E.staub(x1, z1, 6);
        E.funken(G.feldX(opferFeld), 0.5, G.feldZ(opferFeld), 18, ['#ffffff', '#c8f7ff', T.seite.akzent], 2.5);
        schwebeText(opferFeld, '+1', '#ffd54a');
      } else {
        KL.spiele('zug', pan, f.typ >= TURM);
        E.staub(x1, z1, f.typ === SPRINGER ? 8 : 5);
        E.schockwelle(x1, z1, 0.75, T.seite.akzent, 0.35, 0.5);
        E.trauma(f.typ === SPRINGER ? 0.07 : 0.03);
      }
      if (info.umw) { umwandlungsEffekt(f, info); }
      nachEffekte(z, st, f);
      return warte(info.umw ? 650 : (opfer ? 220 : 90));
    });
  }

  function umwandlungsEffekt(f, info) {
    var T = thema();
    f.morph = { t: 0, dauer: 0.9, neu: info.umw };
    E.lichtsaeule(f.x, f.z, T.seite.akzent2, 1.6);
    KL.spiele('umwandlung');
    setTimeout(function () {
      E.funken(f.x, 0.8, f.z, 46, T.partikel.funken, 6.5);
      E.schockwelle(f.x, f.z, 2.2, T.seite.akzent2, 0.8, 1.4);
      E.trauma(0.22);
      E.schirmBlitz(T.seite.akzent2, 0.18);
    }, 430);
  }

  function nachEffekte(z, st, f) {
    var T = thema(), info = z.info, farbe = z.farbe, gegner = farbe ^ 1;
    var m = G.markierung;
    m.letzter = [info.von, info.nach];
    m.schach = st.schach ? K.koenigsfeld(gegner) : -1;
    var matt = st.ende && st.grund === 'matt';
    var wert = info.schlag ? WERT[info.opfer & 7] : 0;
    var einblendung = null;
    function vorschlag(text, farbe2, o, prio) {
      if (!einblendung || prio > einblendung.prio) { einblendung = { text: text, farbe: farbe2, opt: o || {}, prio: prio }; }
    }
    var NAMEN = ['', '', 'Springer!', 'Läufer!', 'Turm!', 'Dame!'];
    if (info.rochade) { vorschlag('Rochade', T.seite.akzent, { groesse: 'klein' }, 1); }
    if (z.combo >= 2) { vorschlag('Combo ×' + z.combo, T.seite.akzent2, { groesse: 'klein' }, 2); }
    if (info.umw) { vorschlag('Umwandlung', T.seite.akzent2, { unter: NAMEN[info.umw] }, 3); }
    if (info.ep) { vorschlag('En passant!', T.seite.akzent, { unter: 'im Vorbeigehen' }, 4); }
    if (wert >= 9) { vorschlag('Dame geschlagen!', T.mark.schlagZiel, null, 5); }

    var kalleArt = null;
    if (wert > 0 && Math.random() < 0.4) { kalleArt = 'schlag'; }
    if (info.rochade) { kalleArt = 'rochade'; }

    if (st.schach && !matt) {
      var ksq = K.koenigsfeld(gegner), kf = G.figurAuf(ksq);
      var angreifer = z.schachVon || [];
      var doppel = angreifer.length >= 2, abzug = angreifer.indexOf(info.nach) < 0 && !info.rochade;
      vorschlag(doppel ? 'Doppelschach!' : (abzug ? 'Abzugsschach!' : 'Schach!'), T.mark.schach, null, 6);
      KL.spiele('schach');
      var kx = G.feldX(ksq), kz = G.feldZ(ksq);
      E.lichtblitz(kx, kz, T.mark.schach, 1.5, 1.2, 0.8);
      E.schockwelle(kx, kz, 1.7, T.mark.schach, 0.6, 1.2);
      E.vignette(T.mark.schach, 0.3);
      E.trauma(0.16);
      angreifer.forEach(function (sq) {
        E.blitzbogen({ x: G.feldX(sq), y: 0.75, z: G.feldZ(sq) }, { x: kx, y: 0.75, z: kz }, T.mark.schach, 0.9);
      });
      if (kf) { kf.blitz = 1; kf.rotV += 6; }
      KL.spannung(0.8);
      setTimeout(function () { KL.spannung(0.25); }, 5000);
      kalleArt = doppel ? 'doppelschach' : 'schach';
    }
    if (z.gabel.length >= 2 && !matt) {
      vorschlag('Gabel!', T.seite.akzent, { unter: z.gabel.length + '-fach-Angriff' }, st.schach ? 6.5 : 4.5);
      KL.spiele('gabel');
      var gx = G.feldX(info.nach), gz = G.feldZ(info.nach);
      z.gabel.forEach(function (sq) {
        E.blitzbogen({ x: gx, y: 0.6, z: gz }, { x: G.feldX(sq), y: 0.6, z: G.feldZ(sq) }, T.seite.akzent, 1.3);
      });
      KL.spiele('blitz');
      kalleArt = 'gabel';
    }
    if (info.umw) { kalleArt = 'umwandlung'; }
    if (info.ep) { kalleArt = 'en_passant'; }
    if (wert >= 9) { kalleArt = 'dame_weg'; }
    if (st.schach && z.schachVon && z.schachVon.length >= 2) { kalleArt = 'doppelschach'; }

    if (einblendung && !matt) { U.callout(einblendung.text, einblendung.farbe, einblendung.opt); }
    if (matt) { return; }

    // Sprüche der Gegner
    if (S.modus === 'ki') {
      var ki = S.spielerFarbe ^ 1;
      if (farbe === ki) {
        if (info.umw) { sprechen(ki, 'umwandlung'); }
        else if (st.schach) { sprechen(ki, 'schach_gibt', 0.45); }
        else if (info.schlag) { sprechen(ki, 'schlaegt', 0.45); }
      } else {
        if (wert >= 9) { sprechen(ki, 'verliert_dame'); U.karteEffekt(position(ki), 'zittern'); }
        else if (st.schach) { sprechen(ki, 'schach_bekommt', 0.45); }
        else if (info.schlag) { sprechen(ki, 'verliert', 0.5); }
      }
    } else if (S.modus === 'show') {
      if (wert >= 9) { sprechen(gegner, 'verliert_dame', 0.8); }
      else if (info.umw) { sprechen(farbe, 'umwandlung', 0.8); }
      else if (st.schach) { sprechen(farbe, 'schach_gibt', 0.3); }
      else if (info.schlag) { sprechen(Math.random() < 0.5 ? farbe : gegner, Math.random() < 0.5 ? 'schlaegt' : 'verliert', 0.3); }
    }
    if (kalleArt) { kalle(kalleArt, kalleArt === 'schlag' || kalleArt === 'schach' || kalleArt === 'rochade' ? 0.6 : 1); }
  }

  // ------------------------------------------------------------ Ablauf

  function naechsterZug() {
    if (S.phase !== 'spiel' || S.ende) { return; }
    if (S.modus === 'show' && S.showAufgabe >= 0) {
      var verlierer = S.showAufgabe ^ 1;
      sprechen(verlierer, 'niederlage');
      partieEnde({ sieger: S.showAufgabe, grund: 'aufgabe' });
      return;
    }
    var seite = K.seite();
    if (S.modus === 'zwei' && einst.autoDrehen && S.unten !== seite) {
      S.unten = seite;
      G.blickVon(seite, 1.0);
    }
    uhrStart(seite);
    aktualisiereAnzeige();
    if (S.mensch[seite]) { S.kiDenkt = false; return; }
    kiZieht();
  }

  function kiZieht() {
    var gen = S.gen, seite = K.seite(), c = kiFigur(seite);
    if (!c) { return; }
    S.kiDenkt = true;
    aktualisiereKarten();
    var liste = uciListe();
    var buch = null;
    if (c.buch && Math.random() < (c.buchZufall || 1)) { buch = FS.eroeffnungen.buchzug(liste); }
    var opt = {};
    Object.keys(c.suche).forEach(function (k) { opt[k] = c.suche[k]; });
    if (S.uhr && opt.zeit) { opt.zeit = Math.max(150, Math.min(opt.zeit, S.uhr.rest[seite] / 25)); }
    var denk = c.denkzeit ? zufall(c.denkzeit[0], c.denkzeit[1]) : 600;
    if (S.modus === 'show') { denk += 650; }
    var t0 = jetzt();
    var denkSpruch = setTimeout(function () {
      if (gen === S.gen && S.kiDenkt && Math.random() < 0.3) { sprechen(seite, 'denkt'); }
    }, 1600);
    var anfrage = buch ? Promise.resolve({ zug: buch }) : FS.ki.zug(START, liste, opt);
    anfrage.then(function (r) {
      clearTimeout(denkSpruch);
      if (gen !== S.gen || S.ende || S.phase !== 'spiel') { return; }
      if (!r || !r.zug) { S.kiDenkt = false; return; }
      var rest = Math.max(0, denk - (jetzt() - t0));
      setTimeout(function () {
        wennFrei(function () {
          if (gen !== S.gen || S.ende || S.phase !== 'spiel') { return; }
          var m = K.zugAusUci(r.zug);
          S.kiDenkt = false;
          if (!m) { aktualisiereKarten(); return; }
          zieh(m, {});
        });
      }, rest);
    });
  }

  function wennFrei(fn) {
    if (!U.obersteEbene()) { fn(); } else { S.warteschlange.push(fn); }
  }

  // ------------------------------------------------------------ Analyse und Zugbewertung

  var A = { laeuft: false, token: 0 };

  function analyseZuruecksetzen() {
    A.token++;
    A.laeuft = false;
    FS.ki.abbrechenAnalyse();
  }

  function analyseAnstossen() {
    if (A.laeuft || !S.konfig) { return; }
    var p = 0;
    while (p <= S.zuege.length && S.analysen[p]) { p++; }
    if (p > S.zuege.length) { return; }
    var token = ++A.token, gen = S.gen;
    var liste = uciListe(p);
    A.laeuft = true;
    FS.ki.analysiere(START, liste, { zeit: 320, tiefe: 14 }).then(function (r) {
      if (token !== A.token) { return; }
      A.laeuft = false;
      if (gen !== S.gen || !r) { return; }
      if (S.zuege.length < p || uciListe(p).join(' ') !== liste.join(' ')) { analyseAnstossen(); return; }
      var weissWert = r.seite === WEISS ? r.wert : -r.wert;
      S.analysen[p] = { wert: weissWert, zug: r.zug, tiefe: r.tiefe };
      if (p > 0) { klassifiziere(p - 1); }
      stimmungNachBewertung(p, weissWert);
      aktualisiereBalken();
      aktualisiereZugliste();
      aktualisiereGenauigkeit();
      analyseAnstossen();
    });
  }

  function klassifiziere(i) {
    var z = S.zuege[i], vor = S.analysen[i], nach = S.analysen[i + 1];
    if (!z || !vor || !nach || z.klasse) { return; }
    var vz = z.farbe === WEISS ? 1 : -1;
    var wVor = U.gewinnProzent(vz * vor.wert), wNach = U.gewinnProzent(vz * nach.wert);
    var verlust = Math.max(0, wVor - wNach);
    z.verlust = verlust;
    z.genauigkeit = clamp(103.1668 * Math.exp(-0.04354 * verlust) - 3.1669, 0, 100);
    var k;
    if (z.buch && i < 24) { k = 'buch'; }
    else if (vor.zug === z.uci || verlust < 1) { k = 'bester'; }
    else if (verlust < 3) { k = 'exzellent'; }
    else if (verlust < 7) { k = 'gut'; }
    else if (verlust < 12) { k = 'ungenau'; }
    else if (verlust < 20) { k = 'fehler'; }
    else { k = 'patzer'; }
    if ((k === 'bester' || k === 'exzellent') && z.opferung && wNach >= 35 && wVor < 97) { k = 'brillant'; }
    z.klasse = k;
    reaktionAufKlasse(z, i);
  }

  function reaktionAufKlasse(z, i) {
    var aktuell = i >= S.zuege.length - 2;
    var mensch = S.mensch[z.farbe] && S.modus !== 'show';
    var K2 = U.KLASSEN[z.klasse];
    if (einst.bewertung && i === S.zuege.length - 1 && S.ansicht === null) {
      var zeigen = z.klasse === 'brillant' || z.klasse === 'patzer' || z.klasse === 'fehler' || z.klasse === 'ungenau' || (z.klasse === 'bester' && mensch);
      if (zeigen && G.figurAuf(z.info.nach)) { G.abzeichen(z.info.nach, K2.sym, K2.farbe, 3.2); }
    }
    if (!aktuell) { return; }
    if (z.klasse === 'brillant') {
      if (mensch) { erfolg('brillant'); }
      if (einst.bewertung) {
        KL.spiele('brillant');
        U.callout('Brillant!!', K2.farbe, { unter: 'Was für ein Zug!' });
        var p = G.proj(G.feldX(z.info.nach), 0.8, G.feldZ(z.info.nach), {});
        var r = cv.getBoundingClientRect();
        E.sterne(r.left + p.x, r.top + p.y, 30, ['#7ff6f0', '#ffffff', '#19c1bb', '#ffe066']);
      }
      if (S.modus === 'ki' && mensch) { sprechen(S.spielerFarbe ^ 1, 'spieler_brillant'); }
      kalle('brillant');
    } else if (z.klasse === 'patzer') {
      if (einst.bewertung) {
        KL.spiele('patzer');
        U.callout('Patzer??', K2.farbe, { groesse: 'klein' });
      }
      if (S.modus === 'ki' && mensch) { sprechen(S.spielerFarbe ^ 1, 'spieler_patzer', 0.85); }
      kalle('patzer');
    } else if (z.klasse === 'fehler' && einst.bewertung && mensch) {
      KL.spiele('fehler');
    }
  }

  function stimmungNachBewertung(p, weissWert) {
    if (p !== S.zuege.length) { return; }
    if (S.modus === 'ki') {
      var mensch = S.spielerFarbe, ki = mensch ^ 1;
      var fuerMensch = mensch === WEISS ? weissWert : -weissWert;
      if (fuerMensch < S.stat.tiefster[mensch]) { S.stat.tiefster[mensch] = fuerMensch; }
      if (S.phase !== 'spiel' || S.ende) { return; }
      if (-fuerMensch >= 300 && !S.stat.vorteil) { S.stat.vorteil = true; setTimeout(function () { sprechen(ki, 'ki_vorteil'); }, 900); }
      if (fuerMensch >= 300 && !S.stat.nachteil) { S.stat.nachteil = true; setTimeout(function () { sprechen(ki, 'ki_nachteil'); }, 900); }
    } else if (S.modus === 'show' && S.zuege.length > 30) {
      var gross = Math.abs(weissWert) >= 1500 && Math.abs(weissWert) < FS.kern.MATT_GRENZE;
      S.showZaehler = gross ? S.showZaehler + 1 : 0;
      if (S.showZaehler >= 6 && S.showAufgabe < 0) { S.showAufgabe = weissWert > 0 ? WEISS : SCHWARZ; }
    }
  }

  // ------------------------------------------------------------ Uhr

  function uhrAus(text) {
    if (!text || text === 'ohne') { return null; }
    var t = text.split('+'), basis = parseFloat(t[0]) * 60000, inkr = parseFloat(t[1] || '0') * 1000;
    return { basis: basis, inkr: inkr, rest: [basis, basis], laeuft: -1, letzt: jetzt() };
  }

  function pausiert() { return !!U.obersteEbene() || doc.hidden; }

  function uhrStart(seite) {
    if (!S.uhr) { return; }
    S.uhr.laeuft = seite;
    S.uhr.letzt = jetzt();
  }

  function uhrStopp() {
    if (!S.uhr) { return; }
    uhrTick();
    S.uhr.laeuft = -1;
  }

  function uhrTick() {
    var u = S.uhr;
    if (!u) { return; }
    var t = jetzt(), dt = t - u.letzt;
    u.letzt = t;
    if (u.laeuft < 0 || S.phase !== 'spiel' || S.ende || pausiert()) { return; }
    var s = u.laeuft, vorher = u.rest[s];
    u.rest[s] = Math.max(0, u.rest[s] - dt);
    if (S.mensch[s]) {
      if (u.rest[s] < 10000 && Math.floor(vorher / 1000) !== Math.floor(u.rest[s] / 1000)) { KL.spiele('tick', u.rest[s] < 5000); }
      if (vorher > 20000 && u.rest[s] <= 20000) { KL.spiele('zeitknapp'); kalle('zeitnot'); }
    }
    if (u.rest[s] <= 0) { zeitAbgelaufen(s); }
  }

  function kannMatt(farbe) {
    var leichte = 0;
    for (var sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = K.figur(sq);
      if (!p || (p >> 3) !== farbe) { continue; }
      var t = p & 7;
      if (t === BAUER || t === TURM || t === DAME) { return true; }
      if (t === SPRINGER || t === LAEUFER) { leichte++; }
    }
    return leichte >= 2;
  }

  function zeitAbgelaufen(s) {
    if (S.ende) { return; }
    var gegner = s ^ 1;
    partieEnde(kannMatt(gegner) ? { sieger: gegner, grund: 'zeit' } : { sieger: -1, grund: 'zeit_material' });
  }

  // ------------------------------------------------------------ Rücknahme, Ansicht, Tipp

  function zuruecknehmen() {
    if (S.modus === 'show' || S.phase !== 'spiel' || S.ende || S.beschaeftigt || !hatMenschZug()) { return; }
    if (U.umwandlungOffen()) { return; }
    if (S.ansicht !== null) { zurLive(true); }
    S.gen++;
    FS.ki.abbrechenKi();
    S.kiDenkt = false;
    uhrStopp();
    if (S.modus === 'ki') {
      while (S.zuege.length) {
        var z = S.zuege.pop();
        K.zurueck();
        if (z.farbe === S.spielerFarbe) { break; }
      }
    } else {
      S.zuege.pop();
      K.zurueck();
    }
    S.stat.zuruecknahmen++;
    if (S.stat.zuruecknahmen >= 10) { erfolg('zeitreise'); }
    S.analysen.length = Math.min(S.analysen.length, S.zuege.length + 1);
    analyseZuruecksetzen();
    abwaehlen();
    S.combo = [0, 0];
    G.abzeichen(-1);
    G.markierung.pfeil = null;
    G.synchronisiere(K.figur, 0.3);
    var letzter = S.zuege[S.zuege.length - 1];
    G.markierung.letzter = letzter ? [letzter.info.von, letzter.info.nach] : null;
    G.markierung.schach = K.imSchach() ? K.koenigsfeld(K.seite()) : -1;
    KL.spiele('wusch');
    S.eroeffnung = '';
    eroeffnungAnzeigen();
    if (S.modus === 'ki') { sprechen(S.spielerFarbe ^ 1, 'zuruecknehmen', 0.5); }
    analyseAnstossen();
    naechsterZug();
  }

  function zeigeAnsicht(ply) {
    if (S.phase !== 'spiel' && S.phase !== 'ende') { return; }
    if (S.beschaeftigt || !S.zuege.length) { return; }
    ply = clamp(ply, 0, S.zuege.length);
    if (ply === S.zuege.length) { zurLive(); return; }
    abwaehlen();
    S.ansicht = ply;
    KA.ladeFen(START);
    for (var i = 0; i < ply; i++) { KA.zieh(S.zuege[i].m); }
    G.figuren().forEach(function (f) { f.kipp = null; f.rot = 0; });
    G.synchronisiere(KA.figur, 0.22);
    G.abzeichen(-1);
    G.markierung.pfeil = null;
    G.markierung.letzter = ply > 0 ? [S.zuege[ply - 1].info.von, S.zuege[ply - 1].info.nach] : null;
    G.markierung.schach = KA.imSchach() ? KA.koenigsfeld(KA.seite()) : -1;
    KL.spiele('klick');
    aktualisiereAnzeige();
  }

  function zurLive(sofort) {
    if (S.ansicht === null) { return; }
    S.ansicht = null;
    G.synchronisiere(K.figur, sofort ? 0 : 0.22);
    var letzter = S.zuege[S.zuege.length - 1];
    G.markierung.letzter = letzter ? [letzter.info.von, letzter.info.nach] : null;
    G.markierung.schach = K.imSchach() ? K.koenigsfeld(K.seite()) : -1;
    aktualisiereAnzeige();
  }

  function blaettern(d) {
    var aktuell = S.ansicht === null ? S.zuege.length : S.ansicht;
    zeigeAnsicht(aktuell + d);
  }

  function tipp() {
    if (!kannZiehen()) { return; }
    var gen = S.gen, n = S.zuege.length;
    S.stat.tipps++;
    KL.spiele('blase');
    FS.ki.analysiere(START, uciListe(), { zeit: 700 }).then(function (r) {
      if (gen !== S.gen || n !== S.zuege.length || !r || !r.zug || S.ende) { return; }
      var m = K.zugAusUci(r.zug);
      if (!m) { return; }
      var info = K.zugInfo(m);
      G.markierung.pfeil = { von: info.von, nach: info.nach, farbe: thema().mark.hinweis };
      clearTimeout(S.pfeilTimer);
      S.pfeilTimer = setTimeout(function () { G.markierung.pfeil = null; }, 4500);
      U.toast('💡', 'Tipp: ' + K.san(m, true), null, 'info');
    });
  }

  function drehen() {
    if (S.phase === 'menue') { return; }
    S.unten ^= 1;
    G.blickVon(S.unten, 1.0);
    KL.spiele('wusch');
    U.schweige();
    aktualisiereAnzeige();
  }

  function ansichtWechseln() {
    einst.ansicht = einst.ansicht === '3d' ? '2d' : '3d';
    wendeEinstellungenAn();
    KL.spiele('wusch');
  }

  function tonWechseln() {
    einst.ton = !einst.ton;
    wendeEinstellungenAn();
    if (einst.ton) { KL.entsperren(); KL.spiele('klick'); }
  }

  // ------------------------------------------------------------ Remis und Aufgabe

  function remisAnbieten() {
    if (S.phase !== 'spiel' || S.ende || S.modus === 'show' || S.zuege.length < 2) { return; }
    if (S.modus === 'zwei') {
      U.frage('Remis vereinbaren?', 'Remis').then(function (ja) { if (ja) { partieEnde({ sieger: -1, grund: 'vereinbart' }); } });
      return;
    }
    if (S.zuege.length - S.remisGefragt < 10) {
      U.toast('🙅', 'Du hast gerade erst Remis angeboten.', null, 'info');
      return;
    }
    S.remisGefragt = S.zuege.length;
    var ki = S.spielerFarbe ^ 1, w = aktuelleBewertung();
    var kiWert = w === null ? 0 : (ki === WEISS ? w : -w);
    var annehmen = (S.zuege.length >= 20 && kiWert <= 40) || kiWert < -150;
    sprechen(ki, annehmen ? 'remis_ja' : 'remis_nein');
    if (annehmen) { setTimeout(function () { partieEnde({ sieger: -1, grund: 'vereinbart' }); }, 900); }
  }

  function aufgeben() {
    if (S.phase !== 'spiel' || S.ende || S.modus === 'show') { return; }
    var wer = S.modus === 'ki' ? S.spielerFarbe : K.seite();
    var text = S.modus === 'ki' ? 'Wirklich aufgeben?' : farbName(wer) + ' gibt auf?';
    U.frage(text, 'Aufgeben').then(function (ja) {
      if (ja && S.phase === 'spiel' && !S.ende) { partieEnde({ sieger: wer ^ 1, grund: 'aufgabe' }); }
    });
  }

  // ------------------------------------------------------------ Spielende

  function ergebnisFuerMensch(e) {
    if (S.modus !== 'ki') { return null; }
    if (e.sieger < 0) { return 'remis'; }
    return e.sieger === S.spielerFarbe ? 'sieg' : 'niederlage';
  }

  var GRUENDE = {
    matt: 'Schachmatt', patt: 'Patt – keine legalen Züge mehr', wiederholung: 'Dreifache Stellungswiederholung',
    fuenfzig: '50-Züge-Regel', material: 'Zu wenig Material zum Mattsetzen', vereinbart: 'Remis vereinbart',
    aufgabe: 'Aufgabe', zeit: 'Zeit abgelaufen', zeit_material: 'Zeit abgelaufen – aber zu wenig Material zum Mattsetzen',
    urteil: 'Kampfrichter-Entscheidung nach 120 Zügen'
  };

  function partieEnde(e) {
    if (S.ende) { return; }
    uhrStopp();
    S.ende = e;
    S.phase = 'ende';
    FS.ki.abbrechenKi();
    S.kiDenkt = false;
    abwaehlen();
    G.markierung.pfeil = null;
    G.markierung.cursor = -1;
    U.umwandlungAbbrechen();
    var gen = S.gen;
    endZitatWaehlen(e);
    aktualisiereAnzeige();
    finale(e).then(function () { if (gen === S.gen) { zeigeErgebnis(gen); } }, function (f) { protokoll(f); if (gen === S.gen) { zeigeErgebnis(gen); } });
  }

  function endZitatWaehlen(e) {
    var res = ergebnisFuerMensch(e), fig = null, art = null;
    if (S.modus === 'ki') {
      fig = S.gegner;
      art = res === 'sieg' ? 'niederlage' : (res === 'niederlage' ? 'sieg' : 'remis');
    } else if (S.modus === 'show') {
      if (e.sieger >= 0) { fig = S.show[e.sieger]; art = 'sieg'; } else { fig = S.show[WEISS]; art = 'remis'; }
    } else {
      fig = C.KALLE;
      art = e.sieger >= 0 ? 'matt' : 'remis';
      if (e.sieger >= 0 && e.grund !== 'matt') { art = 'schlag'; }
    }
    var text = C.spruch(fig, art);
    S.endZitat = text ? { avatar: fig.avatar, text: text, fig: fig } : null;
  }

  function jubeln(e) {
    var W = root.innerWidth, Hh = root.innerHeight;
    var res = ergebnisFuerMensch(e);
    var feiern = S.modus === 'ki' ? res === 'sieg' : e.sieger >= 0;
    if (feiern) {
      E.konfetti(200);
      E.kanone(0, Hh, -PI / 3, 70);
      E.kanone(W, Hh, -2 * PI / 3, 70);
      E.feuerwerk(9, 4);
      KL.spiele('sieg');
    } else if (res === 'niederlage') {
      E.konfetti(70, ['#5b6478', '#3d4456', '#8a93a8', '#2b3040']);
      KL.spiele('niederlage');
    }
    if (e.sieger >= 0) {
      U.karteEffekt(position(e.sieger), 'jubel');
      U.karteEffekt(position(e.sieger ^ 1), 'zittern');
    }
    if (S.endZitat && S.modus !== 'zwei') {
      var sprecher = S.modus === 'ki' ? S.spielerFarbe ^ 1 : (e.sieger >= 0 ? e.sieger : WEISS);
      U.sprich(position(sprecher), S.endZitat.fig.name, S.endZitat.text, 5000);
    } else if (S.endZitat) {
      U.toast('🎤', S.endZitat.text, null, 'info');
    }
  }

  function koenigKippen(farbe, zoom) {
    var T = thema(), ksq = K.koenigsfeld(farbe), kf = G.figurAuf(ksq);
    if (!kf) { return; }
    if (zoom) { G.kameraZu({ zx: kf.x * 0.5, zz: kf.z * 0.5, dist: G.DIST * 0.74 }, 1.5, 'inOut'); }
    setTimeout(function () {
      kf.kipp = {
        t: 0, dauer: 1.0, richtung: Math.random() < 0.5 ? -1 : 1, fertig: function () {
          E.staub(kf.x, kf.z, 16);
          E.schockwelle(kf.x, kf.z, 2.2, T.mark.schach, 0.8, 1.4);
          E.trauma(0.35);
          KL.spiele('zug', KL.panFuer(ksq), true);
        }
      };
    }, zoom ? 450 : 250);
  }

  function finale(e) {
    var T = thema();
    return new Promise(function (fertig) {
      if (e.grund === 'matt') {
        E.hitStop(170);
        E.trauma(0.65);
        E.schirmBlitz('#ffffff', 0.5);
        U.callout('Schachmatt!', T.mark.schach, { groesse: 'riesig' });
        KL.spiele('schlag', 9, 0);
        KL.spiele('schach');
        E.zeitlupe(0.3, 1.8);
        H.puls(T.mark.schach, 0.45);
        koenigKippen(e.sieger ^ 1, true);
        if (S.modus === 'show') { kalle('matt'); }
        setTimeout(function () { jubeln(e); }, 1300);
        setTimeout(fertig, 3500);
      } else if (e.grund === 'aufgabe' || e.grund === 'zeit') {
        var verlierer = e.sieger ^ 1;
        var wer = S.modus === 'ki' && verlierer === S.spielerFarbe ? 'Du gibst auf' : (S.modus === 'show' ? S.show[verlierer].name : farbName(verlierer)) + ' gibt auf';
        U.callout(e.grund === 'zeit' ? 'Zeit!' : 'Aufgegeben!', T.mark.schach, { groesse: 'riesig', unter: e.grund === 'zeit' ? 'Die Uhr ist abgelaufen' : wer });
        KL.spiele('schach');
        koenigKippen(e.sieger ^ 1, false);
        setTimeout(function () { jubeln(e); }, 900);
        setTimeout(fertig, 2800);
      } else {
        var unter = GRUENDE[e.grund] || '';
        U.callout(e.grund === 'patt' ? 'Patt!' : 'Remis!', T.seite.akzent2, { groesse: 'riesig', unter: e.grund === 'patt' ? 'Unentschieden' : unter });
        KL.spiele('remis');
        E.schockwelle(0, 0, 6, T.seite.akzent2, 1.2, 2);
        H.puls(T.seite.akzent2, 0.3);
        if (S.modus === 'show') { kalle('remis'); }
        setTimeout(function () { jubeln(e); }, 700);
        setTimeout(fertig, 2600);
      }
    });
  }

  function analyseFertig() {
    return S.zuege.every(function (z) { return !!z.klasse; });
  }

  function zeigeErgebnis(gen) {
    // kurz auf die letzten Analysen warten (höchstens 2,5 s)
    var start = jetzt();
    (function pruefe() {
      if (gen !== S.gen) { return; }
      if (!analyseFertig() && jetzt() - start < 2500 && S.konfig) { setTimeout(pruefe, 150); return; }
      ergebnisKarte();
    })();
  }

  function ergebnisKarte() {
    var e = S.ende, res = ergebnisFuerMensch(e);
    var zugAnzahl = Math.ceil(S.zuege.length / 2);
    var symbol, titel, sieg = false;
    if (S.modus === 'ki') {
      if (res === 'sieg') { symbol = '🏆'; titel = 'Sieg!'; sieg = true; }
      else if (res === 'niederlage') { symbol = '😵'; titel = 'Niederlage'; }
      else { symbol = '🤝'; titel = 'Remis'; }
    } else if (e.sieger >= 0) {
      symbol = '🏆';
      sieg = true;
      titel = (S.modus === 'show' ? S.show[e.sieger].name : farbName(e.sieger)) + ' gewinnt!';
    } else { symbol = '🤝'; titel = 'Remis'; }
    var grund = GRUENDE[e.grund] || '';
    if (e.grund === 'matt') { grund = 'Schachmatt nach ' + zugAnzahl + ' Zügen'; }
    if (e.grund === 'aufgabe') { grund = (S.modus === 'ki' && e.sieger !== S.spielerFarbe ? 'Du hast' : farbName(e.sieger ^ 1) + ' hat') + ' nach ' + zugAnzahl + ' Zügen aufgegeben'; }

    var seiten = [WEISS, SCHWARZ].map(function (c) {
      var info = seiteInfo(c);
      return { name: info.avatar + ' ' + info.name + (info.name !== farbName(c) ? ' (' + farbName(c) + ')' : ''), genauigkeit: einst.bewertung ? genauigkeit(c) : null, klassen: einst.bewertung ? klassenZaehlen(c) : {} };
    });
    if (S.modus === 'ki' && S.spielerFarbe === SCHWARZ) { seiten.reverse(); }

    var mensch = S.spielerFarbe;
    var letzter = S.zuege[S.zuege.length - 1];
    var kl = S.modus === 'ki' ? klassenZaehlen(mensch) : {};
    var neu = FS.erfolge.verbuche({
      modus: S.modus, gegner: S.gegner ? S.gegner.id : null, ergebnis: res, grund: e.grund,
      zuege: zugAnzahl,
      eigeneZuege: S.zuege.filter(function (z) { return z.farbe === mensch; }).length,
      analysiert: S.modus === 'ki' && S.zuege.filter(function (z) { return z.farbe === mensch; }).every(function (z) { return !!z.klasse; }),
      fehler: kl.fehler || 0, patzer: kl.patzer || 0,
      genauigkeit: S.modus === 'ki' ? genauigkeit(mensch) : null,
      tiefsterWert: S.stat.tiefster[mensch],
      dameVerloren: S.stat.dameVerloren[mensch],
      restzeit: S.uhr ? S.uhr.rest[mensch] : null,
      mattFigur: e.grund === 'matt' && letzter ? (letzter.info.umw || (letzter.info.figur & 7)) : 0,
      mattRochade: e.grund === 'matt' && letzter ? letzter.info.rochade : false,
      vollstaendig: S.modus === 'show' && e.grund !== 'urteil'
    });
    neu.forEach(function (x, i) {
      setTimeout(function () { U.toast(x.symbol, 'Erfolg: ' + x.name, x.text); KL.spiele('erfolg'); }, 600 + i * 700);
    });
    U.endeKarte({
      symbol: symbol, titel: titel, sieg: sieg, grund: grund,
      zitat: S.endZitat ? { avatar: S.endZitat.avatar, text: S.endZitat.text } : null,
      seiten: seiten, erfolge: S.neueErfolge.concat(neu),
      revanche: S.modus === 'show' ? 'Noch ein Showkampf!' : 'Revanche!'
    });
  }

  // ------------------------------------------------------------ PGN

  function pgn() {
    var d = new Date();
    function zwei(n) { return n < 10 ? '0' + n : String(n); }
    var namen = [seiteInfo(WEISS).name, seiteInfo(SCHWARZ).name];
    var res = '*';
    if (S.ende) { res = S.ende.sieger === WEISS ? '1-0' : (S.ende.sieger === SCHWARZ ? '0-1' : '1/2-1/2'); }
    var kopf = [
      '[Event "Funkenschach"]', '[Site "Funkenschach"]',
      '[Date "' + d.getFullYear() + '.' + zwei(d.getMonth() + 1) + '.' + zwei(d.getDate()) + '"]',
      '[Round "-"]', '[White "' + namen[0] + '"]', '[Black "' + namen[1] + '"]', '[Result "' + res + '"]'
    ];
    if (S.eroeffnung) { kopf.push('[Opening "' + S.eroeffnung.replace(/"/g, "'") + '"]'); }
    var teile = [];
    S.zuege.forEach(function (z, i) {
      if (i % 2 === 0) { teile.push((i / 2 + 1) + '.'); }
      teile.push(z.sanEn);
    });
    teile.push(res);
    var zeilen = [], zeile = '';
    teile.forEach(function (t) {
      if ((zeile + ' ' + t).length > 79) { zeilen.push(zeile); zeile = t; } else { zeile = zeile ? zeile + ' ' + t : t; }
    });
    if (zeile) { zeilen.push(zeile); }
    return kopf.join('\n') + '\n\n' + zeilen.join('\n') + '\n';
  }

  function pgnKopieren() {
    var text = pgn();
    function erfolgreich() { U.toast('📋', 'PGN kopiert!', 'Einfügen in jede Schach-App', 'info'); }
    function rueckfall() {
      var t = doc.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0';
      doc.body.appendChild(t);
      t.select();
      var ok = false;
      try { ok = doc.execCommand('copy'); } catch (x) { ok = false; }
      t.remove();
      if (ok) { erfolgreich(); } else { U.toast('⚠️', 'Kopieren nicht möglich', 'Der Browser hat den Zugriff verweigert.', 'info'); }
    }
    if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
      root.navigator.clipboard.writeText(text).then(erfolgreich, rueckfall);
    } else { rueckfall(); }
  }

  // ------------------------------------------------------------ Neue Partie und Intro

  function markierungenLeeren() {
    var m = G.markierung;
    m.letzter = null; m.auswahl = -1; m.ziele = []; m.schach = -1; m.hover = -1; m.cursor = -1; m.pfeil = null; m.pfeil2 = null;
    S.cursor = -1;
  }

  function konfigAusEinstellungen() {
    return {
      modus: einst.modus, gegner: einst.gegner, farbe: einst.farbe, uhr: einst.uhr,
      showWeiss: einst.showWeiss, showSchwarz: einst.showSchwarz
    };
  }

  function neuePartie(k) {
    partieVorbereiten(k);
    intro();
  }

  // Zustand für eine neue Partie herstellen (ohne Intro); farbeFest überschreibt „Zufall“
  function partieVorbereiten(k, farbeFest) {
    k = k || S.konfig || konfigAusEinstellungen();
    S.konfig = k;
    S.gen++;
    FS.ki.neuePartie();
    analyseZuruecksetzen();
    E.zurueckSetzen();
    U.schweige();
    U.verstecke('ende');
    U.verstecke('menue');
    U.umwandlungAbbrechen();
    attractStopp();
    S.modus = k.modus;
    S.gegner = null;
    if (k.modus === 'ki') {
      S.gegner = C.nachId(k.gegner);
      S.spielerFarbe = farbeFest === WEISS || farbeFest === SCHWARZ ? farbeFest :
        (k.farbe === 'schwarz' ? SCHWARZ : (k.farbe === 'weiss' ? WEISS : (Math.random() < 0.5 ? WEISS : SCHWARZ)));
      S.mensch = [S.spielerFarbe === WEISS, S.spielerFarbe === SCHWARZ];
      S.unten = S.spielerFarbe;
    } else if (k.modus === 'zwei') {
      S.mensch = [true, true];
      S.spielerFarbe = WEISS;
      S.unten = WEISS;
    } else {
      S.show = [C.nachId(k.showWeiss), C.nachId(k.showSchwarz)];
      S.mensch = [false, false];
      S.spielerFarbe = WEISS;
      S.unten = WEISS;
    }
    S.zuege = []; S.analysen = []; S.ansicht = null; S.ende = null;
    S.auswahl = -1; S.zielZuege = [];
    S.kiDenkt = false; S.beschaeftigt = false;
    S.combo = [0, 0]; S.neueErfolge = []; S.eroeffnung = ''; S.remisGefragt = -99;
    S.showAufgabe = -1; S.showZaehler = 0; S.endZitat = null; S.warteschlange = [];
    S.stat = { zuruecknahmen: 0, dameVerloren: [false, false], tiefster: [0, 0], tipps: 0, vorteil: false, nachteil: false };
    S.uhr = S.modus === 'show' ? null : uhrAus(k.uhr);
    K.ladeFen(START);
    markierungenLeeren();
    G.abzeichen(-1);
    $('eroeffnung').textContent = '';
  }

  // ------------------------------------------------------------ Partie über ein Neuladen retten

  // Schlanker JSON-Zustand der laufenden Partie (z. B. für die Aktualisierung als Webseite)
  function momentaufnahme() {
    if (!S.konfig || S.phase !== 'spiel' || S.ende) { return {}; }
    return {
      partie: {
        konfig: S.konfig, spielerFarbe: S.spielerFarbe,
        zuege: S.zuege.map(function (z) { return z.uci; }),
        uhr: S.uhr ? S.uhr.rest.slice() : null,
        stat: S.stat
      }
    };
  }

  // Partie stumm nachspielen und dort weitermachen, wo sie war
  function wiederherstellen(d) {
    var p = d && d.partie;
    if (!p || !p.konfig || !Array.isArray(p.zuege) || ['ki', 'zwei', 'show'].indexOf(p.konfig.modus) < 0) { return false; }
    partieVorbereiten(p.konfig, p.spielerFarbe);
    for (var i = 0; i < p.zuege.length; i++) {
      var m = K.zugAusUci(String(p.zuege[i]));
      if (!m) { break; }
      var info = K.zugInfo(m), farbe = K.seite(), liste = uciListe(), uci = K.uci(m);
      var z = {
        m: m, uci: uci, san: K.san(m, true), sanEn: K.san(m, false), farbe: farbe, info: info,
        buch: FS.eroeffnungen.istBuchzug(liste, uci), klasse: null, genauigkeit: null, neu: false
      };
      if (!K.zieh(m)) { break; }
      z.opferung = istOpfer(info, farbe);
      var st = K.status();
      z.schach = st.schach;
      z.schachVon = st.schach ? K.angreiferAuf(K.koenigsfeld(farbe ^ 1), farbe) : [];
      z.gabel = [];
      if (info.schlag) { S.combo[farbe]++; } else { S.combo[farbe] = 0; }
      z.combo = S.combo[farbe];
      S.zuege.push(z);
      if (st.ende) { break; }
    }
    if (S.uhr && Array.isArray(p.uhr) && p.uhr.length === 2) { S.uhr.rest = [Math.max(0, +p.uhr[0] || 0), Math.max(0, +p.uhr[1] || 0)]; }
    if (p.stat && typeof p.stat === 'object') {
      Object.keys(S.stat).forEach(function (n) { if (p.stat[n] !== undefined) { S.stat[n] = p.stat[n]; } });
    }
    if (S.modus === 'zwei' && einst.autoDrehen) { S.unten = K.seite(); }
    G.setzeStellung(K.figur);
    var letzter = S.zuege[S.zuege.length - 1];
    G.markierung.letzter = letzter ? [letzter.info.von, letzter.info.nach] : null;
    G.markierung.schach = K.imSchach() ? K.koenigsfeld(K.seite()) : -1;
    G.kameraZu({ dist: G.DIST, zx: 0, zy: 0, zz: 0 }, 0);
    G.blickVon(S.unten, 0);
    G.orbit(S.modus === 'show' ? 0.035 : 0);
    S.phase = 'spiel';
    eroeffnungAnzeigen();
    aktualisiereAnzeige();
    analyseAnstossen();
    var ende = K.status();
    if (ende.ende) { partieEnde({ sieger: ende.grund === 'matt' ? K.seite() ^ 1 : -1, grund: ende.grund }); }
    else { naechsterZug(); }
    return true;
  }

  function intro() {
    S.phase = 'intro';
    var gen = S.gen, T = thema();
    G.orbit(0);
    G.parallax(0, 0);
    var zielYaw = S.unten === SCHWARZ ? PI : 0;
    var endYaw = G.naheYaw(zielYaw);
    var pitch = einst.ansicht === '3d' ? G.PITCH_3D : G.PITCH_2D;
    G.kameraZu({ yaw: endYaw + PI * 0.75 }, 0);
    G.kameraZu({ pitch: 1.36 }, 0);
    G.kameraZu({ dist: G.DIST * 1.75 }, 0);
    G.kameraZu({ zx: 0, zy: 0, zz: 0 }, 0);
    G.kameraZu({ yaw: endYaw }, 2.2, 'inOut');
    G.kameraZu({ pitch: pitch }, 2.2, 'inOut');
    G.kameraZu({ dist: G.DIST }, 2.2, 'inOut');
    KL.spiele('intro');
    G.setzeStellung(K.figur);
    var figs = G.figuren().slice();
    var tiefe = function (f) { return S.unten === WEISS ? -f.z : f.z; };
    figs.sort(function (a, b) { return tiefe(b) - tiefe(a) + (Math.random() - 0.5) * 0.6; });
    figs.forEach(function (f, i) {
      f.alpha = 0;
      f.y = 7;
      setTimeout(function () {
        if (gen !== S.gen) { return; }
        f.alpha = 1;
        G.bewege(f, f.sq, { dauer: 0.5, hoehe: 7 / 4 }).then(function () {
          if (gen !== S.gen) { return; }
          E.staub(f.x, f.z, 4);
          if (i % 3 === 0) { KL.spiele('aufprall', KL.panFuer(f.sq)); }
          if (f.typ === KOENIG || f.typ === DAME) {
            E.schockwelle(f.x, f.z, 1.3, T.seite.akzent, 0.5, 0.9);
            E.trauma(0.1);
          }
        });
      }, 320 + i * 38);
    });
    aktualisiereAnzeige();
    setTimeout(function () {
      if (gen !== S.gen) { return; }
      var T2 = thema();
      E.schockwelle(0, 0, 6.5, T2.seite.akzent, 0.9, 2);
      var unter;
      if (S.modus === 'ki') { unter = 'Du spielst ' + farbName(S.spielerFarbe); }
      else if (S.modus === 'show') { unter = S.show[0].name + ' vs. ' + S.show[1].name; }
      else { unter = 'Weiß beginnt'; }
      U.callout('Los geht’s!', T2.seite.akzent, { unter: unter });
      if (S.modus === 'ki') { sprechen(S.spielerFarbe ^ 1, 'begruessung'); }
      else if (S.modus === 'show') {
        sprechen(SCHWARZ, 'begruessung');
        setTimeout(function () { if (gen === S.gen) { sprechen(WEISS, 'begruessung'); } }, 2200);
        kalle('start');
        G.orbit(0.035);
      } else { kalle('start'); }
      S.phase = 'spiel';
      analyseAnstossen();
      naechsterZug();
    }, 2300);
  }

  // ------------------------------------------------------------ Menü

  function attractStart() {
    G.orbit(0.09);
    attractStopp();
    S.attract = setInterval(function () {
      if (S.phase !== 'menue' || doc.hidden) { return; }
      var figs = G.figuren().filter(function (f) { return !f.anim && !f.kipp && !f.weg; });
      if (!figs.length) { return; }
      var f = figs[Math.floor(Math.random() * figs.length)];
      G.bewege(f, f.sq, { art: 'springen', dauer: 0.55, hoehe: 0.9 }).then(function () {
        if (S.phase !== 'menue') { return; }
        E.staub(f.x, f.z, 5);
        E.funken(f.x, 0.3, f.z, 10, thema().partikel.funken, 3);
      });
    }, 1500);
  }

  function attractStopp() { clearInterval(S.attract); S.attract = 0; }

  function menueAktualisieren() {
    U.menueModus(einst.modus);
    U.gegnerRaster(einst.gegner, function (id) {
      einst.gegner = id;
      FS.einstellungen.sichere(einst);
      KL.spiele('klick');
      menueAktualisieren();
    });
    U.segment('seg-farbe', einst.farbe, function (w) { einst.farbe = w; FS.einstellungen.sichere(einst); KL.spiele('klick'); });
    U.segment('seg-uhr', einst.uhr, function (w) { einst.uhr = w; FS.einstellungen.sichere(einst); KL.spiele('klick'); });
    U.themenSegment('seg-thema');
    U.segment('seg-thema', einst.thema, function (w) { einst.thema = w; wendeEinstellungenAn(); KL.spiele('klick'); });
    U.showAuswahl(einst.showWeiss, einst.showSchwarz, function (seite, id) {
      if (seite === 'weiss') { einst.showWeiss = id; } else { einst.showSchwarz = id; }
      FS.einstellungen.sichere(einst);
    });
    $('erfolge-zahl').textContent = FS.erfolge.anzahl() + '/' + FS.erfolge.alle().length;
    var weiter = $('menue-weiter');
    weiter.hidden = !(S.phase === 'spiel' || S.phase === 'intro' || S.phase === 'ende');
    weiter.textContent = S.phase === 'ende' ? '▶ Zurück zum Brett' : '▶ Partie fortsetzen';
  }

  function oeffneMenue() {
    U.umwandlungAbbrechen();
    U.schweige();
    abwaehlen();
    menueAktualisieren();
    U.verstecke('ende');
    U.zeige('menue');
  }

  function schliesseMenue() {
    if (S.phase === 'menue') { return; }
    U.verstecke('menue');
  }

  function zumMenue() {
    U.verstecke('ende');
    S.gen++;
    FS.ki.abbrechenKi();
    S.phase = 'menue';
    uhrStopp();
    G.kameraZu({ zx: 0, zz: 0 }, 1.0, 'inOut');
    G.kameraZu({ dist: G.DIST }, 1.0, 'inOut');
    attractStart();
    oeffneMenue();
  }

  // ------------------------------------------------------------ Einstellungen

  function wendeEinstellungenAn(sofort) {
    G.thema(einst.thema);
    H.thema(einst.thema);
    U.themaAnwenden(FS.themen[einst.thema]);
    var drei = einst.ansicht === '3d';
    if (G.ist3D() !== drei) {
      if (S.phase === 'intro') { G.setze3D(drei, 0.6); } else { G.setze3D(drei, sofort ? 0 : 0.8); }
      if (!drei) { G.parallax(0, 0); }
    }
    E.stufe(einst.effekte);
    E.wackelnAn(einst.wackeln);
    H.ruhig(FS.einstellungen.ruhigBevorzugt || einst.effekte === 'dezent');
    KL.ton(einst.ton);
    KL.musik(einst.musik);
    G.koordinaten(einst.koordinaten);
    $('btn-ton').textContent = einst.ton ? '🔊' : '🔇';
    U.segment('seg-thema', einst.thema, function (w) { einst.thema = w; wendeEinstellungenAn(); KL.spiele('klick'); });
    if ($('einst-thema').childElementCount) {
      U.segment('einst-thema', einst.thema, function (w) { einst.thema = w; wendeEinstellungenAn(); });
      U.segment('einst-ansicht', einst.ansicht, function (w) { einst.ansicht = w; wendeEinstellungenAn(); });
    }
    if (S.modus === 'zwei' && einst.autoDrehen && S.phase === 'spiel' && !S.ende && S.unten !== K.seite()) {
      S.unten = K.seite();
      G.blickVon(S.unten, 1.0);
    }
    FS.einstellungen.sichere(einst);
    aktualisiereAnzeige();
  }

  function oeffneEinstellungen() {
    U.themenSegment('einst-thema');
    U.segment('einst-thema', einst.thema, function (w) { einst.thema = w; wendeEinstellungenAn(); });
    U.segment('einst-ansicht', einst.ansicht, function (w) { einst.ansicht = w; wendeEinstellungenAn(); });
    U.segment('einst-effekte', einst.effekte, function (w) {
      einst.effekte = w;
      wendeEinstellungenAn();
      if (w === 'episch') {
        var T = thema();
        E.funken(0, 1.2, 0, 50, T.partikel.funken, 7);
        E.schockwelle(0, 0, 4, T.seite.akzent2, 0.8, 1.6);
        E.trauma(0.3);
        KL.spiele('knall');
      }
    });
    [['einst-wackeln', 'wackeln'], ['einst-ton', 'ton'], ['einst-musik', 'musik'], ['einst-balken', 'balken'],
      ['einst-bewertung', 'bewertung'], ['einst-koordinaten', 'koordinaten'], ['einst-autodrehen', 'autoDrehen']].forEach(function (x) {
      var i = $(x[0]);
      i.checked = !!einst[x[1]];
      i.onchange = function () {
        einst[x[1]] = i.checked;
        if (x[1] === 'musik' || x[1] === 'ton') { KL.entsperren(); }
        wendeEinstellungenAn();
      };
    });
    U.zeige('dlg-einstellungen');
  }

  // ------------------------------------------------------------ Verdrahtung

  function verdrahte() {
    cv.addEventListener('pointerdown', zeigerRunter);
    cv.addEventListener('pointermove', zeigerBewegt);
    cv.addEventListener('pointerup', zeigerHoch);
    cv.addEventListener('pointercancel', zeigerHoch);
    cv.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse') { G.parallax(0, 0); G.markierung.hover = -1; cv.classList.remove('zeigt'); }
    });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    doc.addEventListener('pointerdown', function () { KL.entsperren(); }, true);
    doc.addEventListener('keydown', tasten);

    $('btn-logo').addEventListener('click', oeffneMenue);
    $('btn-menue').addEventListener('click', oeffneMenue);
    $('btn-ton').addEventListener('click', tonWechseln);
    $('btn-erfolge').addEventListener('click', function () { U.erfolgeDialog(); });
    $('btn-einstellungen').addEventListener('click', oeffneEinstellungen);

    $('btn-hinweis').addEventListener('click', tipp);
    $('btn-zurueck').addEventListener('click', zuruecknehmen);
    $('btn-drehen').addEventListener('click', drehen);
    $('btn-ansicht').addEventListener('click', ansichtWechseln);
    $('btn-remis').addEventListener('click', remisAnbieten);
    $('btn-aufgeben').addEventListener('click', aufgeben);

    $('nav-anfang').addEventListener('click', function () { zeigeAnsicht(0); });
    $('nav-zurueck').addEventListener('click', function () { blaettern(-1); });
    $('nav-vor').addEventListener('click', function () { blaettern(1); });
    $('nav-ende').addEventListener('click', function () { zurLive(); });
    $('btn-live').addEventListener('click', function () { zurLive(); });

    Array.prototype.forEach.call(doc.querySelectorAll('#menue .tabs button'), function (b) {
      b.addEventListener('click', function () {
        einst.modus = b.getAttribute('data-modus');
        FS.einstellungen.sichere(einst);
        KL.spiele('klick');
        menueAktualisieren();
      });
    });
    $('btn-start').addEventListener('click', function () {
      KL.entsperren();
      neuePartie(konfigAusEinstellungen());
    });
    $('menue-weiter').addEventListener('click', schliesseMenue);
    $('menue-erfolge').addEventListener('click', function () { U.erfolgeDialog(); });
    $('menue-einstellungen').addEventListener('click', oeffneEinstellungen);

    $('btn-revanche').addEventListener('click', function () {
      var k = S.konfig;
      if (k && k.modus === 'ki' && k.farbe !== 'zufall') {
        k = JSON.parse(JSON.stringify(k));
        k.farbe = S.spielerFarbe === WEISS ? 'schwarz' : 'weiss';
      }
      neuePartie(k);
    });
    $('btn-ansehen').addEventListener('click', function () {
      U.verstecke('ende');
      G.kameraZu({ zx: 0, zz: 0 }, 0.9, 'inOut');
      G.kameraZu({ dist: G.DIST }, 0.9, 'inOut');
      U.toast('🔍', 'Klick auf einen Zug oder blättere mit ◀ ▶', null, 'info');
    });
    $('btn-pgn').addEventListener('click', pgnKopieren);
    $('btn-zum-menue').addEventListener('click', zumMenue);

    Array.prototype.forEach.call(doc.querySelectorAll('[data-schliesst]'), function (b) {
      b.addEventListener('click', function () { U.verstecke(b.closest('.ebene').id); });
    });
    ['dlg-einstellungen', 'dlg-erfolge'].forEach(function (id) {
      $(id).addEventListener('click', function (e) { if (e.target === $(id)) { U.verstecke(id); } });
    });
    $('btn-reset').addEventListener('click', function () {
      U.frage('Alle Erfolge und Statistiken löschen?', 'Löschen').then(function (ja) {
        if (!ja) { return; }
        FS.erfolge.zuruecksetzen();
        U.toast('🧹', 'Fortschritt gelöscht', null, 'info');
        menueAktualisieren();
      });
    });

    doc.addEventListener('visibilitychange', function () { if (S.uhr) { S.uhr.letzt = jetzt(); } });

    var ebeneVorher = null;
    setInterval(function () {
      uhrTick();
      if (S.uhr && S.phase === 'spiel') { aktualisiereKarten(); }
      // Knöpfe neu bewerten, sobald ein Dialog auf- oder zugeht (egal auf welchem Weg)
      var ebene = U.obersteEbene();
      if (ebene !== ebeneVorher) { ebeneVorher = ebene; aktualisiereKnoepfe(); }
      if (S.warteschlange.length && !U.obersteEbene()) {
        var q = S.warteschlange;
        S.warteschlange = [];
        q.forEach(function (fn) { fn(); });
      }
    }, 100);
  }

  function tasten(e) {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { return; }
    if (e.ctrlKey || e.metaKey || e.altKey) { return; }
    KL.entsperren();
    var ebene = U.obersteEbene();
    if (e.key === 'Escape') {
      if (U.umwandlungOffen()) { U.umwandlungAbbrechen(); return; }
      if (ebene === 'dlg-frage') { if (U.frage.abbrechen) { U.frage.abbrechen(); } return; }
      if (ebene === 'dlg-einstellungen' || ebene === 'dlg-erfolge') { U.verstecke(ebene); return; }
      if (ebene === 'menue') { schliesseMenue(); return; }
      if (ebene === 'ende') { return; }
      if (S.auswahl >= 0 || S.cursor >= 0) { abwaehlen(); S.cursor = -1; G.markierung.cursor = -1; return; }
      oeffneMenue();
      return;
    }
    if (ebene || U.umwandlungOffen()) { return; }
    var k = e.key;
    var behandelt = true;
    if (k === 'u' || k === 'U' || k === 'Backspace') { zuruecknehmen(); }
    else if (k === 'h' || k === 'H') { tipp(); }
    else if (k === 'f' || k === 'F') { drehen(); }
    else if (k === 'v' || k === 'V') { ansichtWechseln(); }
    else if (k === 'm' || k === 'M') { tonWechseln(); }
    else if (k === 'n' || k === 'N') { oeffneMenue(); }
    else if (k === 'PageUp') { blaettern(-1); }
    else if (k === 'PageDown') { blaettern(1); }
    else if (k === 'Home') { zeigeAnsicht(0); }
    else if (k === 'End') { zurLive(); }
    else if (k === 'ArrowUp') { cursorBewegen(0, 1); }
    else if (k === 'ArrowDown') { cursorBewegen(0, -1); }
    else if (k === 'ArrowLeft') { cursorBewegen(-1, 0); }
    else if (k === 'ArrowRight') { cursorBewegen(1, 0); }
    else if (k === 'Enter' || k === ' ') { if (S.cursor >= 0) { cursorAktion(); } else { behandelt = false; } }
    else { behandelt = false; }
    if (behandelt) { e.preventDefault(); }
  }

  // ------------------------------------------------------------ Start

  function start(daten) {
    G = FS.grafik; E = FS.effekte; U = FS.ui; K = FS.kern; KL = FS.klang; C = FS.charaktere; H = FS.hintergrund;
    KA = FS.baueKern({ ttBits: 10 });
    START = K.START_FEN;
    cv = $('brett');
    einst = FS.einstellungen.lade();
    if (!FS.themen[einst.thema]) { einst.thema = 'neon'; }
    G.thema(einst.thema);
    G.start(cv);
    E.init($('fx'));
    H.start($('hintergrund'));
    FS.ki.start();
    E.knall(function () { KL.spiele('knall'); });
    K.ladeFen(START);
    G.setzeStellung(K.figur);
    verdrahte();
    wendeEinstellungenAn(true);
    S.phase = 'menue';
    attractStart();
    oeffneMenue();
    aktualisiereAnzeige();
    try { wiederherstellen(daten); } catch (f) { protokoll(f); zumMenue(); }
  }

  FS.spiel = {
    zustand: S, neuePartie: neuePartie, zieh: function (uci) { var m = K.zugAusUci(uci); if (m) { zieh(m, {}); } return !!m; },
    pgn: pgn,
    momentaufnahme: momentaufnahme,
    wiederherstellen: wiederherstellen
  };

  // Als veröffentlichte Webseite bleibt eine laufende Partie über Aktualisierungen erhalten
  function hochfahren() {
    var hot = root.claude && root.claude.hot;
    if (hot && typeof hot.snapshot === 'function') { hot.snapshot(momentaufnahme); }
    if (hot && typeof hot.ready === 'function') { hot.ready(start); } else { start((hot && hot.data) || {}); }
  }
  if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', hochfahren); } else { hochfahren(); }
})(typeof window !== 'undefined' ? window : globalThis);
