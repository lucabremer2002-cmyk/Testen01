/*
 * Symbole: schlichte Liniensymbole als SVG statt Emoji – überall gleiche
 * Strichstärke, scharf in jeder Auflösung, Farbe über currentColor.
 * Elemente mit data-symbol="name" bekommen ihr Symbol beim Start vorangestellt.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  // Zahnrad mit acht Zähnen (Pfad wird einmal berechnet)
  function zahnrad() {
    var n = 8, ra = 9.6, ri = 7.3, d = '', k;
    function pt(r, w) { return (12 + r * Math.cos(w)).toFixed(2) + ' ' + (12 + r * Math.sin(w)).toFixed(2); }
    for (k = 0; k < n; k++) {
      var m = k / n * Math.PI * 2;
      d += (k === 0 ? 'M' : 'L') + pt(ri, m - 0.29) + 'L' + pt(ra, m - 0.17) + 'L' + pt(ra, m + 0.17) + 'L' + pt(ri, m + 0.29);
      d += 'A' + ri + ' ' + ri + ' 0 0 1 ' + pt(ri, m + Math.PI * 2 / n - 0.29);
    }
    return '<path d="' + d + 'Z"/><circle cx="12" cy="12" r="3"/>';
  }

  var PFADE = {
    'ton-an': '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.6 9a4.2 4.2 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/>',
    'ton-aus': '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    pokal: '<path d="M8 4.5h8V10a4 4 0 0 1-8 0z"/><path d="M8 6.5H5.5A2.5 2.5 0 0 0 8 10.6M16 6.5h2.5a2.5 2.5 0 0 1-2.5 4.1"/><path d="M12 14v3.5M8.5 20.5h7M10 17.5h4"/>',
    zahnrad: zahnrad(),
    menue: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    tipp: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
    zurueck: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    drehen: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/>',
    wuerfel: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    flach: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
    remis: '<path d="M12 4v16M8 20h8M5 7.5h14"/><path d="M5 7.5l-2.6 6a2.6 2.6 0 0 0 5.2 0zM19 7.5l-2.6 6a2.6 2.6 0 0 0 5.2 0z"/>',
    flagge: '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.2 4 2.2 4h-11"/>',
    anfang: '<path d="M6.5 5.5v13M18 6l-7 6 7 6"/>',
    links: '<path d="M15 6l-6 6 6 6"/>',
    rechts: '<path d="M9 6l6 6-6 6"/>',
    ende: '<path d="M17.5 5.5v13M6 6l7 6-7 6"/>',
    schliessen: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    buch: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
    lupe: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
    kopieren: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
    weiter: '<path d="M8 5.5v13l10-6.5z"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/><path d="M10 10h4v4h-4z"/>',
    personen: '<circle cx="9" cy="8" r="3.3"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.6 14.1A5 5 0 0 1 21.6 19"/>',
    buehne: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M8.5 21h7M12 17v4"/><path d="M10 8.3v5.4l4.6-2.7z"/>',
    zufall: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.6" cy="8.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.15" fill="currentColor" stroke="none"/>',
    nutzer: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    uhr: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 2M9.5 3h5"/>',
    schloss: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5"/>'
  };

  // Springerkopf aus demselben Umriss wie das 3D-Modell (für das Logo)
  function springer() {
    if (!FS.modelle || !FS.modelle.springerUmriss) { return ''; }
    var pk = FS.modelle.springerUmriss(), y0 = 1.0, sk = 17.6 / 0.89, d = '';
    pk.forEach(function (p, i) { d += (i ? 'L' : 'M') + (12.6 + p[0] * sk).toFixed(2) + ' ' + (1.6 + (y0 - p[1]) * sk).toFixed(2); });
    return '<path d="' + d + 'Z" fill="currentColor" stroke="none"/><rect x="5.2" y="19.9" width="14" height="2.7" rx="1.3" fill="currentColor" stroke="none"/>';
  }

  function svg(name, klasse) {
    if (name === 'springer' && !PFADE.springer) { PFADE.springer = springer(); }
    if (!PFADE[name]) { return ''; }
    return '<svg class="sym' + (klasse ? ' ' + klasse : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + PFADE[name] + '</svg>';
  }

  function einsetzen(wurzel) {
    var liste = (wurzel || root.document).querySelectorAll('[data-symbol]');
    Array.prototype.forEach.call(liste, function (el) {
      var name = el.getAttribute('data-symbol');
      if (name === 'springer' && !PFADE.springer) { PFADE.springer = springer(); }
      if (!PFADE[name] || el.getAttribute('data-symbol-ist') === name) { return; }
      var alt = el.querySelector('svg.sym');
      if (alt && alt.parentNode === el) { el.removeChild(alt); }
      el.insertAdjacentHTML('afterbegin', svg(name));
      el.setAttribute('data-symbol-ist', name);
    });
  }

  function setze(el, name) {
    if (!el) { return; }
    el.setAttribute('data-symbol', name);
    einsetzen(el.parentNode || root.document);
  }

  FS.symbole = { svg: svg, einsetzen: einsetzen, setze: setze, namen: Object.keys(PFADE) };

  if (root.document) {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () { einsetzen(); });
    } else { einsetzen(); }
  }
})(typeof window !== 'undefined' ? window : globalThis);
