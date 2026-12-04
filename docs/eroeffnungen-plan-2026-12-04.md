# Eröffnungen lernen – Befund, Plan und Umsetzungs-Prompt (4. Dezember 2026)

Stand: Rookie 0.15.0. Geprüft wurden `/learn/openings`, `/learn/openings/course`, das Repertoire-Training und der Editor, jeweils mobil (393 px) und am Desktop (1280 px).

## 1. Befund: Was sich klobig anfühlt

| #   | Stelle                | Problem                                                                                                                                                                                                                                                    | Wirkung                                                                              |
| --- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| B1  | Hub `/learn/openings` | Kurse und Repertoire sind zwei getrennte Welten. Das Repertoire steht leer mit „Bearbeiten“ da, obwohl es aus den Kursen gefüllt wird. 14 gleich gewichtete Karten ergeben mobil 2.500 px Scrollen. Es gibt weder „Weitermachen“ noch „Heute fällig“ oben. | Unklar, wo man anfängt und was „Repertoire“ ist                                      |
| B2  | Kursseite             | Es gibt vier Wege: „Lernen starten“ (=Ansehen), das Buch-Icon (=Ansehen), „Üben“ und „Quiz“. Pläne, Fehler und Fallen liegen als gleichrangige Karten darunter.                                                                                            | Zu viele Entscheidungen, kein klarer nächster Schritt                                |
| B3  | Ansehen (Study)       | Man klickt 15-mal „Weiter“. Die Erklärung steht nur oben in der Leiste, das Panel unter dem Brett zeigt nur eine Punktreihe ohne Bedeutung.                                                                                                                | Passiv. Die eigene Lern-Analyse sagt: „Varianten lesen bringt unter 1000 kaum etwas“ |
| B4  | Üben (Practise)       | Der Einstieg ist kalt (Grundstellung, „Dein Zug – was spielst du?“ steht doppelt als Kicker und als Titel), das Panel ist leer. Bei einem Fehler wartet man auf Stockfish, bevor eine Erklärung kommt.                                                     | Fühlt sich wie ein Test an, bevor man etwas gelernt hat                              |
| B5  | Repertoire-Training   | Man springt mitten in eine Variante: ohne Namen, mit nur einem sichtbaren Gegnerzug. Bei Verzweigungen nimmt das Training immer `mine[0]`. Die Wiederholung läuft in Minuten statt Tagen. Es gibt kein Ende und keine Zusammenfassung.                     | Raten statt Erinnern, keine Erfolgsmomente                                           |
| B6  | Editor                | Kein Variantenbaum, keine Kommentare (obwohl im PLAN vorgesehen). Löschen läuft über `confirm()`. Das Panel ist meist leer.                                                                                                                                | Für Anfänger unbrauchbar                                                             |
| B7  | Fortschritt           | „Gelernt“ heißt: einmal durchgespielt. Die beste Quote zählt für immer, Sterne nehmen nie ab.                                                                                                                                                              | Unehrlich. Vergessenes sieht gelernt aus                                             |
| B8  | Eigene Partien        | Rookie kennt die Eröffnung jeder Partie, sagt aber nie: „Hier bist du von deinem Repertoire abgewichen.“                                                                                                                                                   | Kein Transfer vom Üben ins Spielen                                                   |
| B9  | Kleinkram             | Variantennamen werden abgeschnitten („Against the Philidor (2…“).                                                                                                                                                                                          | Wirkt unfertig                                                                       |

## 2. Lernmethoden, auf die sich der Plan stützt

- **Abrufübung / Testing-Effekt** (Roediger & Karpicke 2006): Selbst einen Zug finden prägt sich stärker ein als ihn ansehen. Das steht schon in `srs.ts`.
- **Verteiltes Wiederholen** (Cepeda u. a. 2006), in Rookie mit FSRS. Nach der Lernphase wird in **Tagen** wiederholt, nicht in Minuten.
- **Ausgearbeitete Beispiele mit Ausblenden der Hilfe** (Renkl & Atkinson 2003): zeigen → mit Hilfe nachspielen → frei spielen.
- **Chunking** (Chase & Simon 1973; Chessables MoveTrainer arbeitet genauso): Varianten in Häppchen von höchstens 4–5 eigenen Zügen lernen.
- **Selbsterklärung** (Chi u. a. 1994): An Schlüsselzügen kurz fragen „Warum dieser Zug?“, mit drei Antworten zur Auswahl.
- **Verschachteltes Üben** (Rohrer & Taylor 2007): Die Wiederholung mischt Varianten und Kurse.
- **Sofortiges, konkretes Feedback mit Korrekturzwang**: Bei einem Fehler kommt sofort der richtige Zug mit Grund, dann spielt man ihn selbst nach. Die Variante kommt am Ende der Sitzung noch einmal.
- **Transfer** (Prinzip von Chessbook): Die eigenen Partien werden gegen das Repertoire geprüft, und die erste Abweichung wird zur Übung.
- **Für Spieler unter 1200**: Prinzipien vor Theorie, kurze Varianten von 8–10 Zügen, Fallen. Lange Theorie bleibt optional.

## 3. Zielbild: ein klarer Weg statt vier Modi

### 3.1 Hub „Eröffnungen“

1. **Oben eine Karte „Heute“** mit einem Knopf:
   - Sind Wiederholungen fällig: „8 Züge wiederholen · ca. 3 Min.“
   - Sonst der nächste Schritt im aktiven Kurs: „Weiter: Italienisch · Zweispringerspiel, Häppchen 2 von 3“.
   - Ohne Kurs: eine Empfehlung passend zum Niveau, mit einem Satz dazu, warum.
2. **Mein Repertoire**: zwei kompakte Karten für Weiß und Schwarz (Schwarz getrennt gegen 1.e4 und 1.d4) mit den gewählten Kursen und einem Festigkeitsbalken (sitzt / wackelig / neu). Damit ist das Repertoire das _Ergebnis_ der Kurse. Den Editor gibt es weiter, aber nur als zweitrangigen Link „Eigene Züge“.
3. **Aus deinen Partien** (sobald Daten da sind): bis zu drei Abweichungen wie „Italienisch: in 3 von 5 Partien bei Zug 4 abgewichen“, jeweils mit „Stelle üben“.
4. **Kurse**: ein Umschalter „Weiß | gegen 1.e4 | gegen 1.d4“ statt dreier langer Listen. Die Karten sind kompakter, Namen dürfen zwei Zeilen haben, „Hier anfangen“ richtet sich nach dem Niveau.

### 3.2 Kursseite

- Kopf mit Name, Mini-Brett, einem Satz und Fortschrittsring.
- **Ein Primärknopf „Weiter lernen“**, der zum nächsten offenen Häppchen springt.
- **Varianten als Pfad**, angelehnt an `CoachPath`: jede Variante eine Station, darin die Häppchen, mit Status (neu / im Lernen / sitzt / wackelig).
- Ideen, Pläne, typische Fehler und Fallen sind einklappbar oder liegen als Tabs „Ideen · Pläne · Fallen“ unter dem Pfad. Fallen bleiben Lernstationen, laufen aber im selben Lernablauf.

### 3.3 Lern-Sitzung (ersetzt Ansehen, Üben und Quiz)

Jedes Häppchen hat höchstens 4–5 eigene Züge und läuft in drei Stufen:

1. **Zeigen**: Die Züge werden vorgespielt, mit Pfeil und Kommentar in _einer_ Coach-Karte am Brett. Pfeil und Text erscheinen gleichzeitig. Gegnerzüge laufen automatisch, eigene Züge per „Weiter“ oder Antippen.
2. **Mit Hilfe**: Man spielt das Häppchen selbst. Das Startfeld ist dezent markiert, nach 2 Fehlversuchen erscheint der Pfeil.
3. **Frei**: Man spielt ohne Hilfe aus dem Gedächtnis. Bei einem Fehler kommt sofort der richtige Zug mit Pfeil und dem Kurskommentar als Grund. Ist der Zug laut Stockfish auch spielbar, erscheint das als Zusatz, _ohne zu blockieren_. Danach spielt man den Zug selbst nach, und das Häppchen kommt am Ende noch einmal.

Dazu kommen:

- **„Warum?“-Frage** einmal pro Häppchen an einem Schlüsselzug: richtige Kursnotiz gegen zwei Notizen anderer Züge desselben Kurses. Sie ist kurz und überspringbar.
- **„Kenne ich schon“**: springt direkt zu Stufe 3. Wer dort fehlerfrei ist, hat das Häppchen gelernt.
- **Ende des Häppchens**: kurze Bilanz („4 von 5 ohne Hilfe“), dann „Nächstes Häppchen“ oder „Pause – morgen wiederholen“.
- **Fortschrittsleiste** oben mit beschrifteten Segmenten pro Häppchen. Sie ersetzt die bedeutungslose Punktreihe.

### 3.4 Wiederholen

- Eine Sitzung umfasst höchstens 10 Karten, etwa 3 Minuten, gemischt über alle Kurse. Am Ende steht eine Zusammenfassung.
- **Jede Karte hat Kontext**: Variantenname sichtbar, die letzten 2–4 Züge werden schnell vorgespielt, dann ist man selbst am Zug.
- **Automatische Bewertung**: richtig und zügig = `good`, richtig nach mehr als 10 s oder mit Hilfe = `hard`, falsch = `again`. Nach einem Fehler wird sofort korrigiert, und die Karte kommt am Ende der Sitzung noch einmal (zählt nicht doppelt).
- Nach der Lernphase wird `repertoire` in Tagen geplant. Bestehende Karten bleiben gültig.
- Bei Verzweigungen werden alle Gegnerantworten fair abgefragt. Bevorzugt wird die Antwort, die zur fälligsten eigenen Karte führt, nicht `mine[0]` oder ein Zufallszug.

### 3.5 Ehrlicher Fortschritt

Jede Variante hat einen Status: **neu → im Lernen → sitzt** (alle Karten mit Intervall ≥ 7 Tage und letzte Abfrage richtig) **→ wackelig** (fällig, überfällig oder zuletzt falsch). Der Status wird aus FSRS abgeleitet. Sterne und Fortschrittsbalken zeigen die _aktuelle_ Festigkeit, nicht mehr die beste Quote. `courseProgress` bleibt zur Migration erhalten.

### 3.6 Abweichungen in eigenen Partien

- Für jede importierte oder gespielte Partie wird das Repertoire der passenden Farbe Zug für Zug verfolgt, bis die erste Stelle kommt, an der es nicht mehr passt:
  - **Eigene Abweichung**: „Du hast 4.d3 gespielt, dein Repertoire sagt 4.c3.“ Mit „Stelle üben“ wird die Karte sofort fällig.
  - **Neue Gegnerantwort**: „Dein Gegner spielte 3…Le7, das steht nicht in deinem Repertoire.“ Mit „Antwort ergänzen“ wird der Stockfish-Vorschlag (Tiefe 12) als eigener Zug mit Hinweis „von Stockfish vorgeschlagen“ übernommen.
- Anzeigen dazu gibt es in der Partieanalyse (kleiner Hinweis an der Zugliste) und im Hub unter „Aus deinen Partien“.

### 3.7 Editor (niedrigere Priorität)

Eingerückter Variantenbaum, Kommentar pro Zug, Löschen mit „Rückgängig“-Toast statt `confirm()` und ein leerer Zustand mit Anleitung.

## 4. Gestaltung

- Die bestehende Pastell-Sprache bleibt: Bricolage Grotesque, IBM Plex Mono, `--c-learn`, drückbare Buttons, Labels ohne Großbuchstaben. Es kommt **keine** neue Ästhetik dazu.
- Mobil zuerst (393 px). Pro Bildschirm gibt es genau einen Primärknopf, im Dock unten. Kein Panel bleibt leer, und Kicker und Titel doppeln sich nicht.
- Die Coach-Karte sitzt direkt am Brett: Wer spricht (Du / Gegner / Fehler), Zug in Figurenschrift, ein bis zwei Sätze.
- Mikro-Interaktionen: Ein richtiger Zug pulsiert kurz grün, ein falscher zeigt kurz Rot und dann den Pfeil. `prefers-reduced-motion` wird respektiert.
- Barrierefreiheit: Touch-Ziele ≥ 44 px, Kontrast nach WCAG AA in Hell und Dunkel, Züge werden für Screenreader angesagt, alles ist per Tastatur bedienbar (←/→/Leertaste).
- Texte auf Deutsch und Englisch, in Du-Form, kurz und konkret. Beide Wörterbücher haben dieselben Schlüssel (dafür gibt es einen Test).

## 5. Abnahmekriterien

- Neue Nutzer kommen vom Hub mit **höchstens 2 Taps** zum ersten Zug einer Lern-Sitzung.
- Auf jedem Bildschirm des Ablaufs gibt es genau einen Primärknopf und kein leeres Panel.
- Eine Wiederholungssitzung endet mit einer Zusammenfassung. Jede Karte zeigt Variantenname und Vorzüge.
- Der Status „sitzt“ fällt nach Überfälligkeit oder einem Fehler auf „wackelig“ zurück (Unit-Test).
- Die Abweichungserkennung findet bei Testpartien die richtige erste Abweichung, eigene und gegnerische (Unit-Test).
- Bestehende Daten (`repertoire`, `reviewCards`, `courseProgress`) gehen nicht verloren. Sync und Merge funktionieren weiter (Tests in `sync/`).
- `npm run check`, `npm run lint`, `npm run test:unit -- --run` und `npm run test:e2e` laufen grün. `e2e/openings.e2e.ts` ist auf den neuen Ablauf umgeschrieben.
- Screenshots vorher und nachher, mobil und Desktop, hell und dunkel, sind durchgesehen.

## 6. Umsetzungs-Prompt

Dieser Prompt ist für eine neue Claude-Code-Sitzung auf `gitmaximilian/rookie-chess` geschrieben. Er erledigt alles von der Prüfung bis zum Live-Gang.

```text
Du arbeitest an Rookie (SvelteKit 5 PWA, Repo gitmaximilian/rookie-chess, live unter https://rookie.maximilianauer.at, jeder Push auf main wird über Cloudflare Pages automatisch deployt). Auftrag: Das Eröffnungs-Lernen soll intuitiv werden, gut kommentiert und nach Lernforschung aufgebaut. Heute fühlt es sich klobig an. Du arbeitest selbstständig bis zum Live-Gang.

## 0. Vorbereitung
- Lies zuerst docs/eroeffnungen-plan-2026-12-04.md. Er liegt auf dem Branch claude/wonderful-hopper-6u3z5q; falls er auf deinem Branch fehlt: `git fetch origin claude/wonderful-hopper-6u3z5q && git checkout FETCH_HEAD -- docs/eroeffnungen-plan-2026-12-04.md`. Der Plan enthält Befund B1–B9, Lernmethoden, Zielbild und Abnahmekriterien. Er ist die Grundlage, aber kein Dogma: Wenn du beim Bauen etwas Besseres findest, nimm es und begründe es im Plan-Dokument.
- Lies den betroffenen Code vollständig: src/routes/learn/openings/+page.svelte, src/routes/learn/openings/course/+page.svelte, src/lib/openings/* (courses.ts, depth.ts, repertoire.ts, progress.ts, feedback.ts), src/lib/training/srs.ts, src/lib/training/stars.ts, src/lib/ui/CommentBar.svelte, Dock.svelte, CoachPath.svelte, MiniBoard.svelte, src/lib/db/db.ts, src/lib/sync/*, src/lib/training/plan.ts (Tagesplan-Link ?train=due), die Eröffnungs-Teile in i18n/en.ts und de.ts sowie e2e/openings.e2e.ts.
- Lade diese Skills und arbeite danach: frontend-design:frontend-design, design-skills:interaction-design, design-skills:ux-writing, design-skills:design-critique, design:accessibility-review, engineering:testing-strategy.
- `npm ci`, dann Dev-Server starten. Mache mit Playwright Vorher-Screenshots (393×852 mobil mit Touch und 1280×860, jeweils hell und dunkel, Sprache de und en) von: /learn/openings, Kursseite Italienisch, Ansehen, Üben, Quiz, Repertoire-Training, Editor. Setze localStorage `rookie:onboarded=1` und `rookie:installDismissed=9999999999999`. Prüfe den Befund aus dem Plan an den echten Bildern und ergänze, was fehlt.
- Lege eine Task-Liste an und arbeite sie ab.

## 1. Umsetzen (Reihenfolge = Priorität, nach jedem Schritt Tests grün und committen)
1. **Lernkern als reine, getestete Logik** (neue Module unter src/lib/openings/, mit *.spec.ts):
   - Häppchen: Variante → Häppchen mit höchstens 4–5 eigenen Zügen, an natürlichen Grenzen; Fallen genauso.
   - Status je Variante aus FSRS: neu / im Lernen / sitzt / wackelig. Fällt nach Überfälligkeit oder Fehler zurück.
   - Wiederholungs-Warteschlange: gemischt über alle Kurse, höchstens 10 Karten, mit Kontext (Variantenname, die 2–4 Vorzüge). Bei Verzweigungen eine faire Wahl, nie fest `mine[0]`.
   - Automatische Bewertung: zügig richtig = good, langsam oder mit Hilfe = hard, falsch = again. Die Karte kommt am Ende der Sitzung noch einmal.
   - `repertoire` nach der Lernphase in Tagen planen (siehe DAY_KINDS in srs.ts). Bestehende Karten und courseProgress migrieren verlustfrei. Sync und Merge bleiben korrekt; ändere bei Bedarf das Dexie-Schema mit Versionssprung.
   - Abweichungsfinder: Partie (UCI-Züge + eigene Farbe) gegen das Repertoire. Ergebnis ist die erste eigene Abweichung oder die erste neue Gegnerantwort, mit Zugnummer.
2. **Lern-Sitzung** auf der Kursseite. Sie ersetzt Ansehen, Üben und Quiz durch einen einzigen Ablauf je Häppchen: Zeigen (Pfeil + Kommentar gleichzeitig) → mit Hilfe (Startfeld markiert, Pfeil nach 2 Fehlern) → frei. Bei einem Fehler kommt sofort der richtige Zug mit Kursnotiz. Stockfish ergänzt nur und blockiert nie. Danach spielt man den Zug selbst nach. Eine überspringbare „Warum?“-Frage pro Häppchen (richtige Kursnotiz gegen zwei Notizen anderer Züge desselben Kurses). Dazu „Kenne ich schon“ → direkt frei, eine Bilanz am Ende des Häppchens und eine beschriftete Segment-Fortschrittsleiste. Genau eine Coach-Karte am Brett, ohne Doppelung von Kicker und Titel und ohne leeres Panel. Am Desktop steht die Karte in der Seitenspalte, mobil am Brett. Tastatur: ←/→/Leertaste.
3. **Kursseite neu**: Kopf mit Fortschrittsring, ein Primärknopf „Weiter lernen“, Varianten als Pfad (angelehnt an CoachPath) mit Häppchen-Status. Ideen, Pläne, typische Fehler und Fallen sekundär darunter (einklappbar oder als Tabs). Namen nie abschneiden.
4. **Hub /learn/openings neu**: oben die Karte „Heute“ mit einem Knopf (fällige Wiederholungen mit Minuten → sonst nächstes Häppchen → sonst Empfehlung nach Niveau mit einem Satz Begründung). Darunter „Mein Repertoire“ (Weiß / Schwarz gegen e4 / Schwarz gegen d4 mit Festigkeitsbalken) und „Aus deinen Partien“ (höchstens 3 Abweichungen mit „Stelle üben“). Die Kurse mit einem Umschalter „Weiß | gegen 1.e4 | gegen 1.d4“. Der Editor wird zum Zweitlink „Eigene Züge“. Der Link ?train=due aus dem Tagesplan muss weiter funktionieren und führt in die neue Wiederholung.
5. **Wiederholungs-Sitzung**: Kontext vorspielen, Variantenname sichtbar, Zusammenfassung am Ende (richtig, wackelig, nächste Fälligkeit).
6. **Abweichungen in Partien**: Hinweis in der Partieanalyse (/analysis) an der Zugliste. „Stelle üben“ macht die Karte sofort fällig. „Antwort ergänzen“ übernimmt den Stockfish-Zug (Tiefe 12) mit Vermerk ins Repertoire.
7. **Editor** (wenn Zeit bleibt): Variantenbaum, Kommentar pro Zug, Löschen mit Rückgängig-Toast statt confirm().

Gestaltungsregeln: Die bestehende Pastell-Sprache bleibt (Bricolage Grotesque, IBM Plex Mono, CSS-Variablen aus app.css, --c-learn, drückbare Buttons, Labels ohne Großbuchstaben). Keine neue Ästhetik und keine neuen Abhängigkeiten ohne Grund. Mobil zuerst, ein Primärknopf pro Bildschirm im Dock, Touch-Ziele ≥ 44 px, WCAG-AA-Kontrast in Hell und Dunkel, prefers-reduced-motion respektieren, Züge für Screenreader ansagen. Jeder Text kommt in de.ts und en.ts (gleiche Schlüssel; der i18n-Test prüft das). Kurz, Du-Form, konkret, ohne Fachjargon für Anfänger. Kommentiere den Code so wie im bestehenden Code (kurze deutsche Kommentare zum Warum, nicht zum Was).

## 2. Prüfen
- Unit-Tests für alles aus Schritt 1, außerdem `npm run check`, `npm run lint` und `npm run test:unit -- --run`. Schreibe e2e/openings.e2e.ts auf den neuen Ablauf um (Lernen mit Fehler und Korrektur, Wiederholung mit Zusammenfassung, Hub-Karte „Heute“, Abweichung aus einer importierten oder gespielten Partie). Danach `npm run test:e2e --  --trace off`, alles grün. Tests werden nie übersprungen oder abgeschwächt.
- Nachher-Screenshots im selben Raster wie vorher. Sieh sie dir selbst an und führe eine design-critique und eine accessibility-review gegen die Abnahmekriterien im Plan durch (u. a. höchstens 2 Taps vom Hub zum ersten Zug, kein leeres Panel). Behebe die Funde und wiederhole das, bis nichts Wichtiges mehr offen ist.
- Spiele einmal als neuer Nutzer und einmal mit vorhandenen alten Daten (vorher mit dem alten Stand courseProgress und repertoire anlegen) durch und prüfe die Migration.

## 3. Bis live
- Version in package.json auf 0.16.0. Im README die Live-Zeile anpassen, einen Abschnitt „What's new in 0.16.0“ auf Englisch im bestehenden Stil schreiben und den Feature-Eintrag „Opening courses“ aktualisieren. Ersetze die README-Screenshots nur, wenn sich dort gezeigte Seiten geändert haben. Ergänze das Plan-Dokument um „Umgesetzt / Abweichungen vom Plan“.
- Commit-Nachricht im Stil des Repos: „Rookie 0.16.0: …“ mit Spiegelstrichen auf Deutsch. Push auf deinen Arbeits-Branch.
- Ich erlaube dir ausdrücklich, einen Pull Request nach main zu erstellen und ihn zu mergen, sobald alle Prüfungen lokal grün sind (eine CI gibt es nicht). Ist main inzwischen weiter, merge main in deinen Branch, prüfe erneut und merge dann.
- Warte nach dem Merge auf den Cloudflare-Deploy. Prüfe dann live auf https://rookie.maximilianauer.at: Die neue Version wird ausgeliefert (__APP_VERSION__ bzw. Über-Seite zeigt 0.16.0; der Service Worker kann cachen, deshalb einen frischen Browser-Kontext nehmen). Prüfe /learn/openings und eine Lern-Sitzung mobil, mache einen Live-Screenshot und schau ihn dir an. Wenn live etwas kaputt ist: sofort beheben, erneut deployen, erneut prüfen.
- Melde am Ende kurz auf Deutsch: was jetzt anders ist (mit Bildern vorher/nachher), welche Tests laufen, den Link zum PR, den Live-Link und was bewusst offen geblieben ist.
```

## 7. Umgesetzt / Abweichungen vom Plan (Rookie 0.16.0)

### Umgesetzt

- **Lernkern** als reine, getestete Module unter `src/lib/openings/`: `chunks.ts` (Häppchen mit höchstens 5 eigenen Zügen, Grenzen bevorzugt nach der Rochade, nicht mitten in einem Schlagabtausch), `status.ts` (neu / im Lernen / sitzt / wackelig aus FSRS), `queue.ts` (gemischte Warteschlange, höchstens 10 Karten, Kontext, automatische Bewertung), `deviation.ts` (erste Abweichung einer Partie), `why.ts` („Warum?“-Frage), `today.ts` („Heute“), `learn.ts` (Datenbank-Anbindung, Übernahme alter Daten). Jedes Modul hat eine `*.spec.ts`.
- **Lern-Sitzung** (`LearnSession.svelte`): Zeigen → mit Hilfe → Warum? → frei → Bilanz, mit „Kenne ich schon“, Tastatur und genau einer Coach-Karte (`CoachCard.svelte`).
- **Kursseite** mit Fortschrittsring, „Weiter lernen“, Varianten als Weg mit Status und Häppchen, Ideen/Pläne/Fallen als Tabs.
- **Hub** mit „Heute“, „Mein Repertoire“, „Aus deinen Partien“, Kurs-Umschalter und „Eigene Züge“. `?train=due` startet die neue Wiederholung, `?review=<Karten>` übt eine bestimmte Stelle (Link aus der Partieanalyse).
- **Wiederholung** (`ReviewSession.svelte`) mit Kontext, Variantenname, Wiederholung falscher Karten am Ende und Bilanz.
- **Partieanalyse**: Hinweis auf die erste Abweichung über der Zugliste, mit „Stelle üben“ bzw. „Antwort ergänzen“ (Stockfish, Tiefe 12, mit Notiz).
- **Editor** als eigene Seite `/learn/openings/edit`: Variantenbaum des ganzen Repertoires (aktueller Weg markiert), Notiz je eigenem Zug, Löschen mit Rückgängig statt `confirm()`, Bedienknöpfe 44 px hoch.

### Abweichungen und Gründe

- **Karten je Zug statt je Häppchen.** FSRS-Karten bleiben pro eigenem Zug (`rep:<Knoten>`); Häppchen und Varianten leiten ihren Status nur daraus ab. So bleiben Sync, Merge und alte Karten unverändert gültig – ein Dexie-Versionssprung war nicht nötig. Die faire Wahl an Verzweigungen ergibt sich von selbst: jede Abzweigung ist eine eigene Karte mit eigenem Kontext, statt dass das Training an einer Stelle `mine[0]` nimmt.
- **Lernphase in der Sitzung, Wiederholung in Tagen.** `repertoire` steht jetzt in `DAY_KINDS`. Die kurzen Lernschritte (Zeigen, Hilfe, frei, Wiederholung eines verpatzten Häppchens) passieren innerhalb der Sitzung; nur das Ergebnis des freien Durchgangs wird bewertet. Weil ts-fsrs bei „again“ ohne Kurzzeitplanung keinen Relearning-Zustand setzt, speichert die Karte den letzten Abruf (`data.last`) – daraus kommt „wackelig“.
- **„Warum?“ kommt nach der Hilfe-Runde**, nicht nach dem freien Durchgang: Die Begründung ist dann noch frisch (Selbsterklärung), und der freie Abruf danach testet das Gedächtnis ohne Unterbrechung.
- **Fallen „vermeiden“** werden nur gezeigt und mit einer Warum-Frage zum Fehlerzug abgeschlossen; nachgespielt wird der Fehler nicht (man soll ihn sich ja nicht einprägen). Gelernte Fallen stehen in der Einstellung `trapsLearned`.
- **`courseProgress` wird weiter geschrieben**, sobald eine ganze Variante gelernt ist. Tagesplan, Sterne und ältere Geräte lesen es weiter; die neuen Seiten nutzen den Kartenstatus.
- **Alte Daten:** `migrateLegacy()` bewertet die eigenen Züge aller früher gelernten Varianten einmal als „good“ zum Lerndatum (nie bewertete Karten aus 0.15 wären sonst alle sofort fällig gewesen). Bereits geübte Karten bleiben unberührt; zweimal ausführen ändert nichts.
- **Editor-Züge sind sofort wiederholbar** (Vermerk `editor: true`), auch wenn sie mit einem Kurszug zusammenfallen. Kurszüge erscheinen erst in der Wiederholung, wenn ihr Häppchen gelernt ist.
- **„Antwort ergänzen“** legt den Stockfish-Zug als neue, sofort fällige Karte an; die Notiz „von Stockfish vorgeschlagen“ steht im Editor und lässt sich ändern.
- **Empfehlung:** zuerst Weiß, dann gegen 1.e4, dann gegen 1.d4 – jeweils der anspruchsvollste Kurs, der zur Stufe aus `levelFor()` passt. Auf der Seite gibt es nur noch ein „Hier starten“ (vorher drei).
- **Häppchen-Schnitt:** Statt fester 4er-Blöcke teilt `splitOwn` gleichmäßig und verschiebt die Grenze um höchstens einen Zug, wenn danach eine Rochade folgt oder ein Schlagabtausch zerrissen würde.

### Zusätzliche Funde beim Bauen

- Im alten „Ansehen“ zeigte der Pfeil schon den nächsten Zug, während die Karte noch den vorigen erklärte – jetzt zeigen Pfeil und Text immer denselben Zug.
- Die alte Kursseite hatte mehrere rote Primärknöpfe (einen pro Variante plus „Los geht's“); jetzt gibt es einen.
- `MiniBoard` lud die Brett-Grafik vor `chessground.base.css`, wodurch die Felder auf vier Riesenfelder skaliert wurden; `board.css` setzt die Größe jetzt mit höherer Spezifität.
- Im Editor lasen Zugliste und Speichern einen abgeleiteten Wert, der erst im nächsten Takt nachzog – der letzte Zug wurde nicht gespeichert. Gespeichert wird jetzt direkt aus der Partie, nacheinander.

### Bewusst offen

- Die WebKit-Projekte der e2e-Konfiguration (`iphone`, `mac-safari`) laufen in der Bau-Umgebung nicht (kein WebKit installiert); die Tests liefen dort mit Chromium in Desktop- und iPhone-Größe.
- Abweichungen werden nur ab der Grundstellung gesucht (keine Partien mit eigener Startstellung).
- Kein eigener Abschnitt „typische Fehler“ je Variante: die Kurse enthalten dafür noch keine Daten; die Warum-Frage und die Korrektur mit Kursnotiz übernehmen das vorerst.
