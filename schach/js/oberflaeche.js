/*
 * Oberfläche: DOM-Bausteine rund um das Brett – Spielerkarten, Sprechblasen,
 * Zugliste, Bewertungsbalken, große Einblendungen, Meldungen und Dialoge.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var doc = root.document;

  function $(id) { return doc.getElementById(id); }
  function el(tag, klasse, text) {
    var e = doc.createElement(tag);
    if (klasse) { e.className = klasse; }
    if (text !== undefined && text !== null) { e.textContent = text; }
    return e;
  }
  function hexA(hex, a) { return FS.grafik.P.hexA(hex, a); }

  var KLASSEN = {
    brillant: { sym: '!!', name: 'Brillant', farbe: '#19c1bb' },
    bester: { sym: '★', name: 'Bester Zug', farbe: '#5db63a' },
    exzellent: { sym: '!', name: 'Exzellent', farbe: '#78b94d' },
    gut: { sym: '✓', name: 'Gut', farbe: '#8a9f6b' },
    buch: { sym: '📖', name: 'Buchzug', farbe: '#a5845c' },
    ungenau: { sym: '?!', name: 'Ungenau', farbe: '#f3c330' },
    fehler: { sym: '?', name: 'Fehler', farbe: '#f0882a' },
    patzer: { sym: '??', name: 'Patzer', farbe: '#e8312c' }
  };
  var KLASSEN_REIHE = ['brillant', 'bester', 'exzellent', 'gut', 'buch', 'ungenau', 'fehler', 'patzer'];

  // ------------------------------------------------------------ Thema

  function themaAnwenden(T) {
    var s = doc.documentElement.style;
    s.setProperty('--oben', T.seite.oben);
    s.setProperty('--unten', T.seite.unten);
    s.setProperty('--akzent', T.seite.akzent);
    s.setProperty('--akzent2', T.seite.akzent2);
    s.setProperty('--text', T.seite.text);
    s.setProperty('--panel', hexA(T.seite.oben, 0.62));
    s.setProperty('--panel-fest', hexA(T.seite.oben, 0.95));
    var meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) { meta.setAttribute('content', T.seite.oben); }
  }

  // ------------------------------------------------------------ Ebenen

  var letzterFokus = null;
  function zeige(id) {
    var e = $(id);
    if (e.classList.contains('sichtbar')) { return; }
    letzterFokus = doc.activeElement;
    e.classList.add('sichtbar');
    setTimeout(function () {
      var f = e.querySelector('.gross-knopf, button:not([hidden]):not(:disabled)');
      if (f && e.classList.contains('sichtbar')) { try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); } }
    }, 60);
  }
  function verstecke(id) {
    var e = $(id);
    if (!e.classList.contains('sichtbar')) { return; }
    e.classList.remove('sichtbar');
    if (letzterFokus && letzterFokus.focus && doc.body.contains(letzterFokus)) { try { letzterFokus.focus({ preventScroll: true }); } catch (x) { /* egal */ } }
  }
  function sichtbar(id) { return $(id).classList.contains('sichtbar'); }
  function obersteEbene() {
    var ids = ['dlg-frage', 'dlg-einstellungen', 'dlg-erfolge', 'ende', 'menue'];
    for (var i = 0; i < ids.length; i++) { if (sichtbar(ids[i])) { return ids[i]; } }
    return null;
  }

  // ------------------------------------------------------------ Einblendungen

  function callout(text, farbe, opt) {
    opt = opt || {};
    var box = $('callouts');
    Array.prototype.forEach.call(box.children, function (c) { c.style.animation = 'none'; c.style.opacity = '0'; c.style.transition = 'opacity .15s'; setTimeout(function () { c.remove(); }, 160); });
    var c = el('div', 'callout' + (opt.groesse ? ' ' + opt.groesse : ''), text);
    c.style.setProperty('--c', farbe || 'var(--akzent)');
    if (opt.unter) { c.appendChild(el('span', 'unter', opt.unter)); }
    box.appendChild(c);
    // Zu breite Schriftzüge (z. B. „UMWANDLUNG“ auf schmalem Brett) passend verkleinern
    var platz = box.clientWidth * 0.88;
    if (platz > 0 && c.offsetWidth > platz) {
      c.style.fontSize = (parseFloat(getComputedStyle(c).fontSize) * platz / c.offsetWidth).toFixed(1) + 'px';
    }
    var dauer = opt.groesse === 'riesig' ? 2700 : (opt.groesse === 'klein' ? 1400 : 1800);
    setTimeout(function () { c.remove(); }, dauer);
  }

  function schwebe(x, y, text, farbe) {
    var s = el('div', 'schwebe', text);
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    s.style.setProperty('--c', farbe || '#fff');
    $('schwebend').appendChild(s);
    setTimeout(function () { s.remove(); }, 1500);
  }

  function toast(symbol, titel, text, art) {
    var t = el('div', 'toast' + (art ? ' ' + art : ''));
    t.appendChild(el('span', 't-symbol', symbol));
    var inhalt = el('div', null, titel);
    if (text) { inhalt.appendChild(el('small', null, text)); }
    t.appendChild(inhalt);
    $('toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, art === 'info' ? 2900 : 4300);
    return t;
  }

  var blasenTimer = {};
  function sprich(position, sprecher, text, dauer) {
    var karte = $(position === 'oben' ? 'karte-oben' : 'karte-unten');
    var b = karte.querySelector('.sprechblase');
    b.textContent = '';
    if (sprecher) { b.appendChild(el('span', 'sprecher', sprecher)); }
    b.appendChild(doc.createTextNode(text));
    b.classList.remove('sichtbar');
    void b.offsetWidth;
    b.classList.add('sichtbar');
    clearTimeout(blasenTimer[position]);
    blasenTimer[position] = setTimeout(function () { b.classList.remove('sichtbar'); }, dauer || Math.min(6000, 2300 + text.length * 45));
  }
  function schweige() {
    ['oben', 'unten'].forEach(function (p) {
      clearTimeout(blasenTimer[p]);
      $(p === 'oben' ? 'karte-oben' : 'karte-unten').querySelector('.sprechblase').classList.remove('sichtbar');
    });
  }

  // ------------------------------------------------------------ Spielerkarten

  // Avatar: Figur aus dem echten Modell, sonst Liniensymbol, sonst Zeichen
  function avatarSetzen(a, d, farbeIdx, themaId) {
    var schl = d.figur ? 'f' + d.figur + ':' + farbeIdx + ':' + themaId : (d.symbol ? 's' + d.symbol : 't' + d.avatar);
    if (a.getAttribute('data-avatar') === schl) { return; }
    a.setAttribute('data-avatar', schl);
    a.textContent = '';
    a.classList.toggle('mit-figur', !!d.figur);
    if (d.figur) {
      var img = el('img');
      img.alt = '';
      img.src = FS.figuren.bildUrl(d.figur, farbeIdx, themaId);
      a.appendChild(img);
    } else if (d.symbol && FS.symbole) {
      a.innerHTML = FS.symbole.svg(d.symbol);
    } else { a.textContent = d.avatar || ''; }
  }

  var geschlagenStand = { oben: '', unten: '' };
  function karte(position, d) {
    var k = $(position === 'oben' ? 'karte-oben' : 'karte-unten');
    k.style.setProperty('--karten-farbe', d.farbe || 'var(--akzent)');
    avatarSetzen(k.querySelector('.avatar'), d, d.figurFarbe || 0, d.themaId);
    k.querySelector('.karten-name').textContent = d.name;
    k.querySelector('.karten-unter').textContent = d.unter || '';
    k.classList.toggle('am-zug', !!d.amZug);
    k.classList.toggle('denkend', !!d.denkt);
    var uhr = k.querySelector('.uhr');
    if (d.uhr === null || d.uhr === undefined) { uhr.hidden = true; } else {
      uhr.hidden = false;
      uhr.textContent = d.uhr;
      uhr.classList.toggle('laeuft', !!d.uhrLaeuft);
      uhr.classList.toggle('knapp', !!d.uhrKnapp);
    }
    var schluessel = d.geschlagen.join(',') + '|' + d.geschlagenFarbe + '|' + d.plus + '|' + d.themaId;
    if (geschlagenStand[position] !== schluessel) {
      var alt = geschlagenStand[position].split('|')[0];
      var altAnzahl = alt ? alt.split(',').length : 0;
      geschlagenStand[position] = schluessel;
      var g = k.querySelector('.geschlagen');
      g.textContent = '';
      d.geschlagen.forEach(function (typ, i) {
        var img = el('img');
        img.alt = '';
        img.src = FS.figuren.bildUrl(typ, d.geschlagenFarbe, d.themaId);
        if (i >= altAnzahl && d.animiert) { img.className = 'neu'; }
        g.appendChild(img);
      });
      if (d.plus > 0) { g.appendChild(el('span', 'plus', '+' + d.plus)); }
    }
  }
  function karteEffekt(position, art) {
    var k = $(position === 'oben' ? 'karte-oben' : 'karte-unten');
    k.classList.remove('jubel', 'zittern');
    void k.offsetWidth;
    k.classList.add(art);
    setTimeout(function () { k.classList.remove(art); }, 1900);
  }

  // ------------------------------------------------------------ Zugliste

  // Bewertungszeichen; der Buchzug bekommt ein Liniensymbol statt Emoji
  function klassenZeichen(kl) {
    var i = el('i', 'klasse k-' + kl);
    if (kl === 'buch' && FS.symbole) { i.innerHTML = FS.symbole.svg('buch'); } else { i.textContent = KLASSEN[kl].sym; }
    return i;
  }

  function zugliste(zuege, aktuell, ersteNummer, weissBeginnt, klick) {
    var ol = $('zugliste');
    ol.textContent = '';
    if (!zuege.length) {
      var leer = el('li');
      leer.appendChild(el('span', 'leer', 'Noch keine Züge – viel Glück!'));
      ol.appendChild(leer);
      return;
    }
    var li = null, nr = ersteNummer;
    var versatz = weissBeginnt ? 0 : 1;
    var aktuellerKnopf = null;
    for (var i = 0; i < zuege.length; i++) {
      var p = i + versatz;
      if (p % 2 === 0 || !li) {
        li = el('li');
        li.appendChild(el('span', 'nr', (nr + Math.floor(p / 2)) + '.'));
        if (p % 2 === 1) { li.appendChild(el('span')); }
        ol.appendChild(li);
      }
      var z = zuege[i];
      var b = el('button', 'zug' + (i === aktuell - 1 ? ' aktuell' : '') + (z.neu ? ' neu' : ''));
      b.type = 'button';
      b.appendChild(el('span', null, z.san));
      if (z.klasse && KLASSEN[z.klasse]) {
        var kl = klassenZeichen(z.klasse);
        kl.title = KLASSEN[z.klasse].name;
        b.appendChild(kl);
      }
      b.title = 'Stellung nach ' + z.san + ' ansehen';
      (function (index) { b.addEventListener('click', function () { klick(index + 1); }); })(i);
      li.appendChild(b);
      if (i === aktuell - 1) { aktuellerKnopf = b; }
      z.neu = false;
    }
    var ziel = aktuellerKnopf || ol.lastChild;
    if (ziel && ziel.scrollIntoView) {
      var ol2 = ol;
      // nur innerhalb der Liste scrollen, nicht die Seite
      var oben = ziel.offsetTop - ol2.offsetTop, links = ziel.offsetLeft - ol2.offsetLeft;
      if (ol2.scrollHeight > ol2.clientHeight) { ol2.scrollTop = Math.max(0, oben - ol2.clientHeight + ziel.offsetHeight + 8); }
      if (ol2.scrollWidth > ol2.clientWidth) { ol2.scrollLeft = Math.max(0, links - ol2.clientWidth + ziel.offsetWidth + 8); }
    }
  }

  // ------------------------------------------------------------ Bewertungsbalken

  function gewinnProzent(cp) { return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1); }

  function balken(wert, weissUnten, an) {
    var b = $('balken');
    b.hidden = !an;
    if (!an) { return; }
    b.classList.toggle('umgedreht', !weissUnten);
    var MATT = FS.kern.MATT, GRENZE = FS.kern.MATT_GRENZE;
    var anteil, text;
    if (wert === null || wert === undefined) { anteil = 50; text = ''; }
    else if (Math.abs(wert) >= GRENZE) {
      anteil = wert > 0 ? 100 : 0;
      var zuege = Math.ceil((MATT - Math.abs(wert)) / 2);
      text = zuege > 0 ? 'M' + zuege : '#';
    } else {
      anteil = gewinnProzent(wert);
      text = (Math.abs(wert) / 100).toFixed(Math.abs(wert) >= 1000 ? 0 : 1);
    }
    b.querySelector('.balken-weiss').style.height = Math.max(0, Math.min(100, anteil)) + '%';
    b.querySelector('.balken-wert').textContent = text;
    b.classList.toggle('schwarz-vorn', wert !== null && wert !== undefined && wert < 0);
    b.title = wert === null || wert === undefined ? 'Bewertung' : 'Bewertung: ' + (wert > 0 ? '+' : (wert < 0 ? '−' : '')) + text;
  }

  // ------------------------------------------------------------ Umwandlung

  var umwandlungAbbruch = null;
  function waehleUmwandlung(farbe, themaId) {
    var box = $('umwandlung'), wahl = box.querySelector('.umwandlung-wahl');
    wahl.textContent = '';
    return new Promise(function (fertig) {
      function ende(typ) {
        box.hidden = true;
        umwandlungAbbruch = null;
        fertig(typ);
      }
      [5, 4, 3, 2].forEach(function (typ) {
        var b = el('button');
        b.type = 'button';
        b.title = ['', '', 'Springer', 'Läufer', 'Turm', 'Dame'][typ];
        var img = el('img');
        img.alt = b.title;
        img.src = FS.figuren.bildUrl(typ, farbe, themaId);
        b.appendChild(img);
        b.addEventListener('click', function () { ende(typ); });
        wahl.appendChild(b);
      });
      box.hidden = false;
      umwandlungAbbruch = function () { ende(null); };
      setTimeout(function () { var f = wahl.querySelector('button'); if (f) { f.focus(); } }, 30);
    });
  }
  function umwandlungOffen() { return !!umwandlungAbbruch; }
  function umwandlungAbbrechen() { if (umwandlungAbbruch) { umwandlungAbbruch(); } }

  // ------------------------------------------------------------ Rückfrage

  function frage(text, ja) {
    $('frage-text').textContent = text;
    $('frage-ja').textContent = ja || 'Ja';
    zeige('dlg-frage');
    return new Promise(function (fertig) {
      function aus(wert) {
        $('frage-ja').onclick = null; $('frage-nein').onclick = null;
        verstecke('dlg-frage');
        fertig(wert);
      }
      $('frage-ja').onclick = function () { aus(true); };
      $('frage-nein').onclick = function () { aus(false); };
      frage.abbrechen = function () { aus(false); };
    });
  }

  // ------------------------------------------------------------ Segmente

  function segment(id, wert, aenderung) {
    var s = $(id);
    function markiere(w) {
      Array.prototype.forEach.call(s.querySelectorAll('button'), function (b) {
        b.classList.toggle('aktiv', b.getAttribute('data-wert') === w);
        b.setAttribute('aria-pressed', b.getAttribute('data-wert') === w ? 'true' : 'false');
      });
    }
    markiere(wert);
    if (!s.dataset.verdrahtet) {
      s.dataset.verdrahtet = '1';
      s.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b || !s.contains(b)) { return; }
        var w = b.getAttribute('data-wert');
        markiere(w);
        if (s._aenderung) { s._aenderung(w); }
      });
    }
    s._aenderung = aenderung;
    return markiere;
  }

  function themenSegment(id) {
    var s = $(id);
    if (s.childElementCount) { return; }
    FS.themenReihenfolge.forEach(function (tid) {
      var T = FS.themen[tid];
      var b = el('button');
      b.type = 'button';
      b.setAttribute('data-wert', tid);
      b.title = T.beschreibung;
      var punkt = el('span', 'farbpunkt');
      punkt.style.background = T.seite.akzent;
      punkt.style.color = T.seite.akzent;
      b.appendChild(punkt);
      b.appendChild(doc.createTextNode(T.name));
      s.appendChild(b);
    });
  }

  // ------------------------------------------------------------ Menü

  function sterne(n) { var s = ''; for (var i = 1; i <= 6; i++) { s += i <= n ? '★' : '☆'; } return s; }

  function gegnerRaster(gewaehlt, wahl) {
    var r = $('gegner-raster');
    r.textContent = '';
    FS.charaktere.GEGNER.forEach(function (g) {
      var b = el('button', 'gegner' + (g.id === gewaehlt ? ' aktiv' : ''));
      b.type = 'button';
      b.style.setProperty('--g', g.farbe);
      b.setAttribute('aria-pressed', g.id === gewaehlt ? 'true' : 'false');
      b.setAttribute('data-id', g.id);
      b.title = g.name + ': ' + g.text;
      var kopf = el('div', 'g-kopf');
      var ga = el('span', 'g-avatar');
      avatarSetzen(ga, g, 0, FS.grafik && FS.grafik.thema ? FS.grafik.thema() : 'holz');
      kopf.appendChild(ga);
      var nk = el('div');
      nk.appendChild(el('div', 'g-name', g.name));
      nk.appendChild(el('div', 'g-sterne', sterne(g.stufe)));
      kopf.appendChild(nk);
      b.appendChild(kopf);
      b.appendChild(el('div', 'g-text', g.text));
      var bil = FS.erfolge.gegnerBilanz(g.id);
      b.appendChild(el('div', 'g-bilanz', g.elo + ' · ' + bil.s + ' S / ' + bil.r + ' R / ' + bil.n + ' N'));
      if (FS.erfolge.erreicht('besiegt_' + g.id)) {
        var bes = el('span', 'g-besiegt', '✅');
        bes.title = 'Schon besiegt';
        b.appendChild(bes);
      }
      b.addEventListener('click', function () { wahl(g.id); });
      r.appendChild(b);
    });
  }

  function showAuswahl(weiss, schwarz, aenderung) {
    ['show-weiss', 'show-schwarz'].forEach(function (id, k) {
      var s = $(id);
      if (!s.childElementCount) {
        FS.charaktere.GEGNER.forEach(function (g) {
          var o = el('option', null, g.name);
          o.value = g.id;
          s.appendChild(o);
        });
        s.addEventListener('change', function () { aenderung(k === 0 ? 'weiss' : 'schwarz', s.value); });
      }
      s.value = k === 0 ? weiss : schwarz;
    });
  }

  function menueModus(modus) {
    Array.prototype.forEach.call(doc.querySelectorAll('#menue .tabs button'), function (b) {
      var an = b.getAttribute('data-modus') === modus;
      b.classList.toggle('aktiv', an);
      b.setAttribute('aria-selected', an ? 'true' : 'false');
    });
    Array.prototype.forEach.call(doc.querySelectorAll('#menue .modus-inhalt'), function (m) {
      m.classList.toggle('aktiv', m.getAttribute('data-fuer') === modus);
    });
    $('zeile-uhr').hidden = modus === 'show';
    $('btn-start').textContent = modus === 'show' ? 'Showkampf starten' : 'Los geht’s';
  }

  // ------------------------------------------------------------ Spielende

  function endeKarte(d) {
    var k = $('ende');
    k.querySelector('.ende-symbol').textContent = d.symbol;
    var t = k.querySelector('.ende-titel');
    t.textContent = d.titel;
    t.classList.toggle('sieg', !!d.sieg);
    k.querySelector('.ende-grund').textContent = d.grund;
    var z = k.querySelector('.ende-zitat');
    if (d.zitat) {
      z.hidden = false;
      avatarSetzen(z.querySelector('.avatar'), d.zitat, 0, FS.grafik && FS.grafik.thema ? FS.grafik.thema() : 'holz');
      z.querySelector('q').textContent = d.zitat.text;
    } else { z.hidden = true; }
    var w = k.querySelector('.ende-werte');
    w.textContent = '';
    d.seiten.forEach(function (s) {
      var box = el('div', 'wert-box');
      box.appendChild(el('div', 'wer', s.name));
      var gross = el('div', 'gross');
      if (s.genauigkeit === null) { gross.textContent = '–'; } else {
        gross.textContent = Math.round(s.genauigkeit);
        gross.appendChild(el('small', null, ' %'));
      }
      box.appendChild(gross);
      var unter = el('div', 'wer', s.genauigkeit === null ? 'keine Analyse' : 'Genauigkeit');
      box.appendChild(unter);
      var liste = el('div', 'klassen-liste');
      KLASSEN_REIHE.forEach(function (kl) {
        if (!s.klassen[kl]) { return; }
        var sp = el('span');
        sp.appendChild(klassenZeichen(kl));
        sp.appendChild(doc.createTextNode('×' + s.klassen[kl]));
        sp.title = KLASSEN[kl].name;
        liste.appendChild(sp);
      });
      box.appendChild(liste);
      w.appendChild(box);
    });
    var er = k.querySelector('.ende-erfolge');
    er.textContent = '';
    d.erfolge.forEach(function (e, i) {
      var m = el('span', 'erfolg-mini', e.symbol + ' ' + e.name);
      m.style.animationDelay = (0.4 + i * 0.15) + 's';
      m.title = e.text;
      er.appendChild(m);
    });
    $('btn-revanche').textContent = d.revanche || 'Revanche';
    zeige('ende');
  }

  // ------------------------------------------------------------ Erfolge-Dialog

  function erfolgeDialog() {
    var st = FS.erfolge.statistik();
    var s = $('statistik');
    s.textContent = '';
    var siege = 0;
    Object.keys(st.gegner).forEach(function (id) { siege += st.gegner[id].s; });
    [[st.partien, 'Partien'], [siege, 'Siege gegen die KI'], [FS.erfolge.anzahl() + ' / ' + FS.erfolge.alle().length, 'Erfolge'],
      [st.besteGenauigkeit ? st.besteGenauigkeit + ' %' : '–', 'Beste Genauigkeit']].forEach(function (x) {
      var d = el('div', 'stat');
      d.appendChild(el('b', null, String(x[0])));
      d.appendChild(el('span', null, x[1]));
      s.appendChild(d);
    });
    var r = $('erfolge-raster');
    r.textContent = '';
    FS.erfolge.alle().forEach(function (e) {
      var hat = FS.erfolge.erreicht(e.id);
      var d = el('div', 'erfolg' + (hat ? '' : ' gesperrt'));
      var sy = el('div', 'e-symbol', hat ? e.symbol : '');
      if (!hat) {
        if (FS.symbole) { sy.innerHTML = FS.symbole.svg('schloss'); } else { sy.textContent = '🔒'; }
      }
      d.appendChild(sy);
      var t = el('div');
      t.appendChild(el('div', 'e-name', e.name));
      t.appendChild(el('div', 'e-text', e.text));
      d.appendChild(t);
      r.appendChild(d);
    });
    zeige('dlg-erfolge');
  }

  FS.ui = {
    $: $, el: el, KLASSEN: KLASSEN, KLASSEN_REIHE: KLASSEN_REIHE,
    themaAnwenden: themaAnwenden,
    zeige: zeige, verstecke: verstecke, sichtbar: sichtbar, obersteEbene: obersteEbene,
    callout: callout, schwebe: schwebe, toast: toast, sprich: sprich, schweige: schweige,
    karte: karte, karteEffekt: karteEffekt,
    zugliste: zugliste, balken: balken, gewinnProzent: gewinnProzent,
    waehleUmwandlung: waehleUmwandlung, umwandlungOffen: umwandlungOffen, umwandlungAbbrechen: umwandlungAbbrechen,
    frage: frage,
    segment: segment, themenSegment: themenSegment,
    gegnerRaster: gegnerRaster, showAuswahl: showAuswahl, menueModus: menueModus,
    endeKarte: endeKarte, erfolgeDialog: erfolgeDialog
  };
})(typeof window !== 'undefined' ? window : globalThis);
