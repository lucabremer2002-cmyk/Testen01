/*
 * KI-Worker als eigene Datei – für Webserver, die keine Blob-Worker erlauben.
 * Lädt Engine und Rechenfunktion aus den Nachbardateien; die Größe der
 * Transpositionstabelle kommt als ?tt=… in der Adresse.
 */
'use strict';
importScripts('kern.js', 'ki.js');

var ttBits = parseInt((/[?&]tt=(\d+)/.exec(self.location.search) || [])[1], 10) || 18;
var K = self.FS.baueKern({ ttBits: ttBits });

self.onmessage = function (e) {
  var d = e.data;
  if (d.art === 'leeren') { K.ttLeeren(); return; }
  self.postMessage(self.FS.ki.rechne(K, d));
};

self.postMessage({ bereit: true });
