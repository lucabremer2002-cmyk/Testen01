/*
 * Farbthemen: Brett, Figuren, Markierungen, Partikel und Hintergrund.
 * Jedes Thema bringt eigene Effektfarben mit (Funken, Splitter, Glut …).
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  FS.themen = {
    neon: {
      name: 'Neon',
      beschreibung: 'Synthwave-Arena mit leuchtenden Kanten',
      seite: { oben: '#060818', unten: '#1b0a33', akzent: '#22d3ee', akzent2: '#e879f9', text: '#e6f6ff' },
      brett: {
        hell: '#1f2a5c', dunkel: '#0c1234', rahmen: '#080b20', rahmenRand: '#0f1438',
        kante: '#22d3ee', kante2: '#e879f9', linie: 'rgba(56,225,255,0.55)', koordinaten: '#8be9ff',
        spiegelung: 0.26, seite: '#0a0e28', muster: 'neon'
      },
      weiss: { koerper: '#e9fcff', kontur: '#04202c', leuchten: '#22d3ee', leuchtStaerke: 0.95, glanz: 0.55 },
      schwarz: { koerper: '#3b0f4d', kontur: '#f472d0', leuchten: '#e879f9', leuchtStaerke: 1, glanz: 0.45 },
      mark: {
        auswahl: '#22d3ee', ziel: '#7df9ff', schlagZiel: '#ff4fd8', letzter: 'rgba(232,121,249,0.32)',
        schach: '#ff2d55', hinweis: '#fde047', cursor: '#fde047'
      },
      partikel: { funken: ['#22d3ee', '#e879f9', '#ffffff', '#a78bfa', '#7df9ff'], rauch: '#5b3aa8', staub: '#7dd3fc', glut: '#ff4fd8' },
      umgebung: 'neon'
    },
    holz: {
      name: 'Holz',
      beschreibung: 'Klassisches Turnierbrett mit warmem Licht',
      seite: { oben: '#1a110b', unten: '#2f1e13', akzent: '#f5b94a', akzent2: '#e07a3a', text: '#fbeedd' },
      brett: {
        hell: '#e9cb9b', dunkel: '#9d6337', rahmen: '#4a2a16', rahmenRand: '#2e190c',
        kante: '#d8b06a', kante2: '#8a5a2b', linie: 'rgba(60,30,10,0.35)', koordinaten: '#f3dcb0',
        spiegelung: 0.1, seite: '#2a170b', muster: 'holz'
      },
      weiss: { koerper: '#f6e7c8', kontur: '#3a2212', leuchten: null, leuchtStaerke: 0, glanz: 0.35 },
      schwarz: { koerper: '#3d2414', kontur: '#120904', leuchten: null, leuchtStaerke: 0, glanz: 0.4 },
      mark: {
        auswahl: '#ffd166', ziel: '#ffe8a3', schlagZiel: '#ff7a45', letzter: 'rgba(255,209,102,0.38)',
        schach: '#ff3b30', hinweis: '#7cf29a', cursor: '#7cf29a'
      },
      partikel: { funken: ['#ffd166', '#ffb347', '#fff3c4', '#e07a3a'], rauch: '#6b4a32', staub: '#d9b98a', glut: '#ffb347' },
      umgebung: 'holz'
    },
    eis: {
      name: 'Eis',
      beschreibung: 'Gefrorener Palast unter Polarlicht',
      seite: { oben: '#04111f', unten: '#0d2f4f', akzent: '#7dd3fc', akzent2: '#a7f3d0', text: '#effaff' },
      brett: {
        hell: '#e3f3ff', dunkel: '#6f9ccc', rahmen: '#9db8d4', rahmenRand: '#5d7c9c',
        kante: '#e0f7ff', kante2: '#7dd3fc', linie: 'rgba(255,255,255,0.6)', koordinaten: '#0d2f4f',
        spiegelung: 0.32, seite: '#47627f', muster: 'eis'
      },
      weiss: { koerper: '#f8fdff', kontur: '#16385c', leuchten: '#bfe9ff', leuchtStaerke: 0.55, glanz: 0.7 },
      schwarz: { koerper: '#1b3a63', kontur: '#a6dcff', leuchten: '#60a5fa', leuchtStaerke: 0.6, glanz: 0.6 },
      mark: {
        auswahl: '#0ea5e9', ziel: '#0284c7', schlagZiel: '#f43f5e', letzter: 'rgba(56,189,248,0.35)',
        schach: '#ff1f4b', hinweis: '#22c55e', cursor: '#f59e0b'
      },
      partikel: { funken: ['#ffffff', '#bfe9ff', '#7dd3fc', '#e0f2fe'], rauch: '#cfe8ff', staub: '#ffffff', glut: '#7dd3fc' },
      umgebung: 'eis'
    },
    lava: {
      name: 'Lava',
      beschreibung: 'Obsidian und glühendes Magma',
      seite: { oben: '#0f0505', unten: '#2b0b04', akzent: '#ff8a1f', akzent2: '#ff3d00', text: '#fff1e6' },
      brett: {
        hell: '#4a3a33', dunkel: '#1e1715', rahmen: '#140d0b', rahmenRand: '#0a0605',
        kante: '#ff7a1a', kante2: '#ff2e00', linie: 'rgba(255,120,30,0.75)', koordinaten: '#ffb37a',
        spiegelung: 0.14, seite: '#120a08', muster: 'lava'
      },
      weiss: { koerper: '#ffd98f', kontur: '#4a1800', leuchten: '#ff9a1f', leuchtStaerke: 0.8, glanz: 0.5 },
      schwarz: { koerper: '#231c1c', kontur: '#ff5a1f', leuchten: '#ff3d00', leuchtStaerke: 0.85, glanz: 0.5 },
      mark: {
        auswahl: '#ffb020', ziel: '#ffd27a', schlagZiel: '#ff2e00', letzter: 'rgba(255,138,31,0.3)',
        schach: '#ff1a1a', hinweis: '#7cf29a', cursor: '#7cf29a'
      },
      partikel: { funken: ['#ffb020', '#ff6a00', '#ffe08a', '#ff3d00'], rauch: '#3a2a26', staub: '#8a5a40', glut: '#ff6a00' },
      umgebung: 'lava'
    }
  };

  FS.themenReihenfolge = ['neon', 'holz', 'eis', 'lava'];
})(typeof window !== 'undefined' ? window : globalThis);
