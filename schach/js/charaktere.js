/*
 * Gegner mit Persönlichkeit: Spielstärke, Eröffnungsbuch und Sprüche für
 * jede Lebenslage. Dazu Kommentator Kalle für Showkämpfe und Partien zu zweit.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};

  var GEGNER = [
    {
      id: 'bernd', figur: 1, name: 'Bauer Bernd', avatar: '🚜', farbe: '#7cc66a', stufe: 1, elo: '≈ 400',
      text: 'Spielt seit gestern. Verwechselt gern mal Läufer und Springer.',
      suche: { einzeln: true, tiefe: 1, rauschen: 230, zufall: 0.18 }, buch: false, denkzeit: [500, 1100],
      sprueche: {
        begruessung: ['Moin! Ich hab extra die Gummistiefel ausgezogen.', 'Schach? Ich dachte, wir spielen Mühle … na gut!', 'Meine Kühe sagen, ich bin richtig gut. Die Kühe!'],
        schlaegt: ['Hoppla, die nehm ich mit!', 'Ab in den Stall damit!', 'Ernte eingefahren!'],
        verliert: ['Ach du grüne Neune!', 'Die war eh nicht so wichtig … oder?', 'Mist, Mist, Misthaufen!'],
        verliert_dame: ['MEINE DAME! Die hat doch immer die Kühe gemolken!', 'Ohne Dame ist das wie ein Trecker ohne Diesel …'],
        schach_gibt: ['Schach! Hab ich das richtig gemacht?', 'Achtung, der Bauer kommt!'],
        schach_bekommt: ['Huch! Wo kam der denn her?', 'Mein König hat Angst vor Gewitter …'],
        spieler_patzer: ['Ha! Sogar ich hab das gesehen!', 'Da hast du dich wohl verpflügt!'],
        spieler_brillant: ['Was war DAS denn? Zauberei?', 'Das muss ich meinen Hühnern erzählen!'],
        ki_vorteil: ['Läuft wie geschmiert! Wie mein Trecker.', 'Ich glaub, ich steh gut! Glaub ich.'],
        ki_nachteil: ['Das wird eine schlechte Ernte …', 'Ich hätte doch Mühle spielen sollen.'],
        sieg: ['Gewonnen?! Das glaubt mir im Dorf keiner!', 'Juhu! Heute Abend gibt’s Extra-Kartoffeln!'],
        niederlage: ['Gut gespielt! Ich geh dann mal die Schweine füttern.', 'Nächstes Mal bring ich meinen Hahn als Berater mit.'],
        remis: ['Unentschieden? Dann teilen wir uns den Kuchen!'],
        zuruecknehmen: ['Klar, nimm zurück! Mach ich auch ständig.'],
        remis_ja: ['Remis? Gerne, die Kühe warten eh.'],
        remis_nein: ['Nee, ich hab grad so einen Lauf!'],
        umwandlung: ['Aus Bauer wird Dame – genau wie in meinem Traum!'],
        denkt: ['Hmm … wo war noch mal der Springer?', 'Ene, mene, muh …']
      }
    },
    {
      id: 'lisa', figur: 3, name: 'Lisa Läufer', avatar: '👟', farbe: '#f59e0b', stufe: 2, elo: '≈ 800',
      text: 'Immer in Bewegung, liebt Diagonalen und schnelle Angriffe.',
      suche: { einzeln: true, tiefe: 2, rauschen: 85, zufall: 0.04 }, buch: true, buchZufall: 1, denkzeit: [450, 900],
      sprueche: {
        begruessung: ['Ready? Ich bin schon warmgelaufen!', 'Diagonal ist die schnellste Strecke. Merk dir das!', 'Auf die Plätze, fertig, Schach!'],
        schlaegt: ['Überholt!', 'Zack, weg damit – Bestzeit!', 'Die hab ich im Sprint erwischt!'],
        verliert: ['Autsch, Seitenstechen!', 'Okay, das war ein Fehlstart.', 'Hey, das war meine Lieblingsfigur!'],
        verliert_dame: ['Meine Dame?! Das gibt eine Disqualifikation!'],
        schach_gibt: ['Schach! Lauf, König, lauf!', 'Endspurt für deinen König!'],
        schach_bekommt: ['Puh, kurz Luft holen …', 'Netter Konter!'],
        spieler_patzer: ['Gestolpert? Passiert den Besten!', 'Danke für die Vorlage!'],
        spieler_brillant: ['Wow, das war Weltrekord-Niveau!', 'Respekt, das war ein Sprint ins Ziel!'],
        ki_vorteil: ['Ich hab schon eine Runde Vorsprung!', 'Läuft bei mir!'],
        ki_nachteil: ['Zweite Luft, ich brauch die zweite Luft!', 'Okay, jetzt wird’s ein Marathon.'],
        sieg: ['Erste im Ziel! Wer will ein Autogramm?', 'Gold für mich! Gutes Rennen!'],
        niederlage: ['Silber ist auch schön … sagt man.', 'Revanche! Gleich morgen früh, 6 Uhr!'],
        remis: ['Fotofinish! Unentschieden.'],
        zuruecknehmen: ['Fehlstart? Okay, noch mal von vorn.'],
        remis_ja: ['Deal. Ab unter die Dusche!'],
        remis_nein: ['Aufhören? Niemals! Ich lauf das zu Ende!'],
        umwandlung: ['Vom Bauern zur Dame – was für eine Karriere!'],
        denkt: ['Kurz dehnen …', 'Taktik checken, Puls checken …']
      }
    },
    {
      id: 'rudi', figur: 2, name: 'Ritter Rudi', avatar: '🐴', farbe: '#60a5fa', stufe: 3, elo: '≈ 1200',
      text: 'Edel, mutig und ein bisschen altmodisch. Springt gern um die Ecke.',
      suche: { einzeln: true, tiefe: 3, rauschen: 32 }, buch: true, buchZufall: 1, denkzeit: [600, 1100],
      sprueche: {
        begruessung: ['Seid gegrüßt, edler Recke! Auf zum Turnier!', 'Mein Ross scharrt schon mit den Hufen!', 'Für Ehre und Königreich – en garde!'],
        schlaegt: ['Hah! Gefallen im ehrenvollen Kampfe!', 'Mein Ross hat gesprochen!', 'Ein Treffer, ein klarer Treffer!'],
        verliert: ['Beim Barte meines Vaters!', 'Ein schmerzlicher Verlust für das Königreich.', 'Ein Hinterhalt! Wie unritterlich!'],
        verliert_dame: ['Die Königin! Schickt nach dem Medicus!'],
        schach_gibt: ['Schach, edler Herr! Euer König möge sich vorsehen!', 'Hütet Euch – mein Springer springt um die Ecke!'],
        schach_bekommt: ['Zu den Waffen! Der König ist in Gefahr!', 'Ein kühner Vorstoß, das muss man Euch lassen.'],
        spieler_patzer: ['Ein Fehltritt, edler Recke? Ich nehme dankend an!', 'Euer Pferd scheint gestolpert zu sein.'],
        spieler_brillant: ['Bei allen Burgen! Welch meisterlicher Zug!', 'Ein Zug, würdig der Tafelrunde!'],
        ki_vorteil: ['Die Schlacht neigt sich zu meinen Gunsten!', 'Mein Banner weht hoch über dem Feld!'],
        ki_nachteil: ['Rückzug! Äh … taktische Neuordnung!', 'Die Lage ist ernst, aber nicht hoffnungslos.'],
        sieg: ['Der Sieg ist mein! Ein Festmahl für alle!', 'Ehre dem Sieger – also mir!'],
        niederlage: ['Ich beuge mein Knie vor Euch. Ein großer Sieg!', 'Ihr habt gekämpft wie ein wahrer Ritter.'],
        remis: ['Ein ehrenvolles Unentschieden. Wir teilen das Brot.'],
        zuruecknehmen: ['Nehmt zurück – ein Ritter ist großmütig.'],
        remis_ja: ['So sei es – Friede im Königreich!'],
        remis_nein: ['Niemals! Ein Ritter kämpft bis zum Schluss!'],
        umwandlung: ['Ein einfacher Knappe wird zur Königin! Welch ein Märchen!'],
        denkt: ['Hmm, L-förmig … immer L-förmig …']
      }
    },
    {
      id: 'theo', figur: 4, name: 'Theo Turm', avatar: '🏰', farbe: '#a78bfa', stufe: 4, elo: '≈ 1500',
      text: 'Wortkarg und felsenfest. Wer seine Mauer knacken will, braucht Geduld.',
      suche: { zeit: 450, tiefe: 5 }, buch: true, buchZufall: 0.7, denkzeit: [500, 900],
      sprueche: {
        begruessung: ['Ich steh hier. Ich wank nicht.', 'Mauern hoch. Spiel beginnt.', 'Ruhig bleiben. Solide bleiben.'],
        schlaegt: ['Eingemauert.', 'Gerade Linien. Klare Sache.', 'Das war absehbar.'],
        verliert: ['Ein Riss in der Mauer.', 'Hm. Notiert.', 'Kleiner Baufehler.'],
        verliert_dame: ['… Das tut weh. Sogar mir.'],
        schach_gibt: ['Schach. Von der Grundlinie aus.', 'Schach.'],
        schach_bekommt: ['Kein Problem.', 'Bleib ruhig, König.'],
        spieler_patzer: ['Das war nicht stabil.', 'Da fehlt ein Fundament.'],
        spieler_brillant: ['… Beeindruckend.', 'Sauber konstruiert.'],
        ki_vorteil: ['Die Festung steht.', 'Stein auf Stein.'],
        ki_nachteil: ['Die Mauern bröckeln.', 'Ich brauche Mörtel.'],
        sieg: ['Die Festung hält. Gutes Spiel.', 'Gewonnen. Wie geplant.'],
        niederlage: ['Mauer eingerissen. Respekt.', 'Gut gebaut, dein Angriff.'],
        remis: ['Unentschieden. Akzeptabel.'],
        zuruecknehmen: ['Rückbau genehmigt.'],
        remis_ja: ['Einverstanden.'],
        remis_nein: ['Nein. Noch steht die Mauer.'],
        umwandlung: ['Beförderung genehmigt.'],
        denkt: ['…', 'Statik prüfen …']
      }
    },
    {
      id: 'dagmar', figur: 5, name: 'Dame Dagmar', avatar: '👑', farbe: '#f472b6', stufe: 5, elo: '≈ 1800',
      text: 'Elegant, scharfzüngig und gefährlich. Unterschätzt sie nicht.',
      suche: { zeit: 1100 }, buch: true, buchZufall: 0.5, denkzeit: [400, 700],
      sprueche: {
        begruessung: ['Ach, ein neuer Herausforderer. Wie entzückend.', 'Ich hoffe, Sie haben heute nichts mehr vor. Es wird kurz.', 'Willkommen an meinem Hof. Verbeugen ist freiwillig. Noch.'],
        schlaegt: ['Danke, sehr aufmerksam.', 'Wie unvorsichtig von Ihnen.', 'Das nehme ich mir, wenn’s recht ist.'],
        verliert: ['Wie … unerwartet.', 'Ein Opfer. Selbstverständlich geplant.', 'Das war nur eine Leihgabe.'],
        verliert_dame: ['Sie haben MICH geschlagen? Das wird ein Nachspiel haben!'],
        schach_gibt: ['Schach, meine Liebe, Schach.', 'Ihr König sieht etwas blass aus.'],
        schach_bekommt: ['Wie frech!', 'Ein Schach? Wie putzig.'],
        spieler_patzer: ['Oh je. Das war wohl nichts.', 'Ich tue einfach so, als hätte ich das nicht gesehen. Nein, doch nicht.'],
        spieler_brillant: ['Na sieh mal einer an. Talent!', 'Hm. Nicht schlecht. Für den Anfang.'],
        ki_vorteil: ['Alles verläuft nach Plan. Meinem Plan.', 'Sie dürfen gern schon mal aufgeben.'],
        ki_nachteil: ['Nur eine vorübergehende Laune des Schicksals.', 'Ich lasse Sie ein bisschen gewinnen. Aus Mitleid.'],
        sieg: ['Wie erwartet. Tee?', 'Ein Sieg mit Stil. Wie immer.'],
        niederlage: ['Ich … gratuliere. Das sage ich nicht oft.', 'Beachtlich. Wirklich beachtlich.'],
        remis: ['Remis. Nun ja, man kann nicht jeden Tag glänzen.'],
        zuruecknehmen: ['Zurücknehmen? Wie bürgerlich. Bitte sehr.'],
        remis_ja: ['Na gut. Ich bin heute gnädig.'],
        remis_nein: ['Remis? Mit Ihnen? Nein danke.'],
        umwandlung: ['Noch eine Dame. Von mir kann es nie genug geben.'],
        denkt: ['Einen Moment, ich wähle die eleganteste Variante.']
      }
    },
    {
      id: 'robo', figur: 6, name: 'Schachomat 3000', avatar: '🤖', farbe: '#22d3ee', stufe: 6, elo: '≈ 2100',
      text: 'Rechnet Millionen Stellungen pro Sekunde. Hat noch nie gelächelt.',
      suche: { zeit: 2600 }, buch: true, buchZufall: 0.3, denkzeit: [300, 500],
      sprueche: {
        begruessung: ['SYSTEM BEREIT. SIEGWAHRSCHEINLICHKEIT: 99,7 %.', 'BIEP. LADE 10.000 ERÖFFNUNGEN … FERTIG.', 'HALLO MENSCH. ICH KOMME IN FRIEDEN. UND ZUM GEWINNEN.'],
        schlaegt: ['MATERIAL +1. BIEP.', 'FIGUR GELÖSCHT.', 'VOR 14 ZÜGEN BERECHNET.'],
        verliert: ['FEHLER 404: FIGUR NICHT GEFUNDEN.', 'UNERWARTETE EINGABE.', 'BERECHNUNG WIRD NEU GESTARTET …'],
        verliert_dame: ['KRITISCHER SYSTEMFEHLER! DAME.EXE REAGIERT NICHT.'],
        schach_gibt: ['SCHACH. WIDERSTAND IST ZWECKLOS.', 'KÖNIG IM ZIELFERNROHR.'],
        schach_bekommt: ['WARNUNG: KÖNIG BEDROHT.', 'AUSWEICHPROTOKOLL AKTIVIERT.'],
        spieler_patzer: ['MENSCHLICHER FEHLER ERKANNT.', 'DANKE FÜR DIE DATEN.'],
        spieler_brillant: ['… DAS WAR NICHT IN MEINER DATENBANK.', 'BEEINDRUCKEND. FÜR EIN KOHLENSTOFFWESEN.'],
        ki_vorteil: ['BEWERTUNG: SEHR GUT. FÜR MICH.', 'SIMULATION ZEIGT: SIE VERLIEREN.'],
        ki_nachteil: ['ÜBERHITZUNG … LÜFTER AUF MAXIMUM.', 'DAS IST STATISTISCH UNWAHRSCHEINLICH.'],
        sieg: ['SPIEL BEENDET. MENSCH 0 – MASCHINE 1.', 'SIEG. ERGEBNIS WIRD IN DER CLOUD GESPEICHERT.'],
        niederlage: ['UNMÖGLICH … NEUSTART ERFORDERLICH … GRATULIERE.', 'SIE HABEN DIE MASCHINE BESIEGT. RESPEKT.EXE'],
        remis: ['REMIS. LOGISCH AKZEPTABEL.'],
        zuruecknehmen: ['STRG+Z ERKANNT. ERLAUBT.'],
        remis_ja: ['ANGEBOT ANGENOMMEN. BIEP.'],
        remis_nein: ['ANGEBOT ABGELEHNT. ICH STEHE BESSER.'],
        umwandlung: ['UPGRADE INSTALLIERT: BAUER → DAME.'],
        denkt: ['BERECHNE 1.000.000 STELLUNGEN …', 'RECHENKERNE GLÜHEN …']
      }
    }
  ];

  var KALLE = {
    id: 'kalle', name: 'Kommentator Kalle', avatar: '🎤', farbe: '#facc15',
    sprueche: {
      start: ['Herzlich willkommen zum Duell des Jahres!', 'Die Arena tobt! Los geht’s!', 'Die Figuren stehen, die Spannung steigt!'],
      schlag: ['Und da fällt eine Figur!', 'Kawumm! Das hat gesessen!', 'Schlagabtausch auf dem Brett!'],
      dame_weg: ['DIE DAME IST GEFALLEN! Unglaublich!', 'Was für ein Paukenschlag – die Dame ist weg!'],
      schach: ['Schach! Der König muss laufen!', 'Schach! Spannung pur!'],
      doppelschach: ['DOPPELSCHACH! Da hilft nur noch Weglaufen!'],
      gabel: ['Eine Gabel! Da muss etwas fallen!', 'Doppelangriff! Wie gemein!'],
      rochade: ['Rochade – der König bringt sich in Sicherheit.', 'König in den Bunker, sehr vernünftig!'],
      umwandlung: ['Umwandlung! Aus klein wird ganz groß!'],
      en_passant: ['EN PASSANT! Die geheimnisvollste Regel des Schachs!', 'En passant – im Vorbeigehen geschnappt!'],
      brillant: ['Brillant!! Schach von einem anderen Stern!', 'Was für ein Geniestreich!'],
      patzer: ['Oh nein, das war ein Patzer!', 'Autsch! Das wird bestraft!'],
      matt: ['SCHACHMATT! Was für ein Finale!', 'Aus und vorbei – Schachmatt!'],
      remis: ['Remis! Beide teilen sich die Punkte.'],
      zeitnot: ['Die Uhr tickt gnadenlos!']
    }
  };

  function zufallsSpruch(figur, art) {
    var liste = figur && figur.sprueche && figur.sprueche[art];
    if (!liste || !liste.length) { return null; }
    return liste[Math.floor(Math.random() * liste.length)];
  }

  FS.charaktere = {
    GEGNER: GEGNER,
    KALLE: KALLE,
    nachId: function (id) {
      for (var i = 0; i < GEGNER.length; i++) { if (GEGNER[i].id === id) { return GEGNER[i]; } }
      return GEGNER[0];
    },
    spruch: zufallsSpruch
  };
})(typeof window !== 'undefined' ? window : globalThis);
