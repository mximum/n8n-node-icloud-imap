# iCloud Mail für n8n · Release Notes 0.3.4

**Wartungsupdate von 0.3.3 auf 0.3.4** · Stand 14. Dezember 2026
[Deutsche Anleitung](README.md) · [English guide](README.en.md) · [Paket auf npm](https://www.npmjs.com/package/n8n-nodes-icloud-imap)

## Das Wichtigste für bestehende Workflows

Wer regelmäßig Ordner abfragt, profitiert besonders von diesem Update. Bisher konnte ein kurzer Verbindungsabbruch eine ganze Abfrage beenden. Jetzt baut der Node bei reinen Leseaktionen einmal eine neue Verbindung auf und setzt die Arbeit an der unterbrochenen Stelle fort. Große Quoted-Printable-Inhalte benötigen beim Decodieren weniger temporären Speicher.

**Beim Update innerhalb derselben Installationsart kannst du deine Workflows, Zugangsdaten und Checkpoints weiterverwenden.** Die Node-Typen, Parameter, Ausgabefelder und das Speicherformat bleiben gleich. Es gibt keine neuen Pflichtfelder und keine neue Umgebungsvariable. Die automatische Wiederholung ist für geeignete Leseaktionen direkt aktiv.

| Bereich | 0.3.3 | 0.3.4 |
| --- | --- | --- |
| Kurzzeitiger Ausfall beim Lesen | Fehler an n8n weitergereicht | Ein weiterer Versuch pro Eingangselement nach einer Sekunde |
| Abbruch nach Teilen einer Trefferliste | Abfrage endet beim Fehler | Fortsetzung mit der ersten unvollständig gelesenen UID, sofern der Ordner dieselbe UIDVALIDITY hat |
| Verschieben und als gelesen markieren | Keine automatische Wiederholung durch den Node | Unverändert |
| Quoted-Printable | Zwischenstring und JavaScript-Zahlenarray | Ein auf die Eingabelänge begrenzter Bytepuffer |
| n8n-Schnittstellen | `n8n-workflow` 2.16.0 | Typprüfungen mit 2.50.9 und 3.5.3 bei jedem CI-Build |
| Dokumentation | Deutsch | Deutsch und Englisch, beide Anleitungen im Paket |

## 1. Verhalten bei Verbindungsverlust

### Wann versucht es der Node erneut?

| Aktion oder Fehler | Verhalten |
| --- | --- |
| **List Mailboxes** | Ordnerliste einmal über eine neue Verbindung abrufen |
| **Get Message** | Dieselbe UID im selben Ordner noch einmal lesen |
| **Get Many Messages** vor Abschluss der Suche | Suche mit denselben aufgelösten Filtern und demselben Limit wiederholen |
| **Get Many Messages** nach erfolgreicher Suche | Vorhandene UID-Liste und bereits abgeschlossene Ergebnisse behalten |
| **Mark as Read** eingeschaltet | Kein automatischer zweiter Versuch für das gesamte Eingangselement |
| **Move Message** | Keine automatische Wiederholung, auch bei verlorener Bestätigung |
| Anmeldung abgelehnt, Zertifikat ungültig, Eingabefehler, MIME- oder Anhangsspeicherfehler | Fehler an n8n weitergeben |
| Zweiter Verbindungsfehler | Normale n8n-Fehlerbehandlung anwenden |

Auslöser sind beispielsweise ein Timeout beim IMAP-Verbindungsaufbau, eine ausbleibende Serverbegrüßung oder ein Verbindungsabbruch mit `ECONNRESET`. Der Node schließt die betroffene Verbindung, wartet eine Sekunde und verbindet sich neu. Die Zeit für Verbindungsaufbau, Anmeldung und erneutes Lesen kommt zur Wartezeit hinzu. Eine abgebrochene Ausführung kann die Wartezeit unterbrechen.

Das gilt für die Aktionen im Workflow. Der Credential-Test, die Ordnerauswahl im Editor und die Wiederverbindungslogik des Triggers haben eigene Abläufe. Der bisherige Ersatzweg bei fehlender IMAP-SEARCH-Antwort bleibt erhalten. Der Node gibt bei einer fehlgeschlagenen gefilterten Suche keine ungefilterten Nachrichten aus.

### Beispiel für eine unterbrochene Suche

Eine Suche mit Limit 3 liefert die UIDs `6`, `4` und `2`. UID 6 wurde mit Anhang verarbeitet. Während UID 4 geladen wird, bricht die Verbindung ab. Inzwischen trifft UID 7 ein.

1. Der Node verbindet sich erneut und prüft die UIDVALIDITY des Ordners.
2. Er behält das Ergebnis von UID 6 einschließlich der bereits gespeicherten Binärdaten.
3. Er liest UID 4 erneut und fährt mit UID 2 fort.
4. Die Ausgabe bleibt bei `6, 4, 2`. UID 7 kann in der nächsten Suche erscheinen.

Die Trefferliste gilt nur für das aktuelle Eingangselement im laufenden Prozess. Sie ist kein persistenter Checkpoint. Wechselt die UIDVALIDITY nach der Auswahl des Ordners, stoppt der Node die Abfrage. Eine frühere UID könnte inzwischen zu einer anderen Nachricht gehören. Wurde eine Mail zwischenzeitlich aus dem Ordner entfernt, überspringt **Get Many** sie wie bisher. **Get Message** meldet eine fehlende UID als Fehler.

### Doppelte Aktionen vermeiden

Eine verlorene Bestätigung lässt offen, ob der Server eine Änderung schon ausgeführt hat. Prüfe bei einem fehlgeschlagenen Move den Quell- und Zielordner, bevor du den Vorgang erneut startest.

**Retry On Fail** in n8n, manuell neu gestartete Ausführungen und der Erfolgsmodus des Triggers können Arbeit auf einer anderen Ebene wiederholen. Prüfe diese Einstellungen vor allem bei Workflows mit Schreibzugriffen. Bei **Continue On Fail** können vor dem endgültigen Fehler bereits gelesene Nachrichten zusammen mit einem Fehler-Item vorliegen. Trenne Fehler-Items vor nachfolgenden Aktionen. Für eine eigene Duplikaterkennung lässt sich `messageKey` zusammen mit einer Kontokennung verwenden. Nach einem Ordnerwechsel kann sich der Schlüssel ändern.

## 2. Speicherbedarf bei großen Nachrichten

Bei Quoted-Printable steht zum Beispiel `=C3=BC` für die UTF-8-Bytes des Buchstabens „ü“. Der Decoder entfernt weiche Zeilenumbrüche und übersetzt Hexadezimalfolgen direkt in einem Bytepuffer. Eingabedaten bleiben unverändert. Unterstriche werden nur bei Q-codierten Headern als Leerzeichen interpretiert. Unvollständige Escape-Folgen bleiben wie bisher erhalten.

### Lokale Vergleichsmessung

| Messwert, jeweils Median aus fünf Prozessen | 0.3.3 | 0.3.4 |
| --- | ---: | ---: |
| Zeit je Decodierung | 152,0 ms | 23,6 ms |
| Differenz des residenten Prozessspeichers direkt vor und nach dem Aufruf | 24,08 MiB | 4,28 MiB |

Gemessen wurde unter Windows mit Node.js 24.22.3. Pro Durchlauf decodierte ein frischer Node-Prozess nach einer Speicherbereinigung 4 MiB synthetischen Quoted-Printable-Text mit ASCII, Hex-Escapes und weichen Zeilenumbrüchen. Die SHA-256-Prüfsumme der Ausgabe war in allen Durchläufen identisch. Bei weiteren 20.000 künstlichen Eingaben in jeweils zwei Modi stimmten alle 40.000 Ausgaben bytegenau mit 0.3.3 überein.

Die Speicherwerte sind Momentaufnahmen des Prozesses. Die Speicherbereinigung kann sie beeinflussen. Sie messen weder den Spitzenbedarf noch den gesamten n8n-Workflow. Netzwerk, Anhangsspeicher und nachgelagerte Schritte waren von der Messung ausgeschlossen. Ein separater Regressionstest decodiert 16 MiB unter einem V8-Old-Space-Limit von 96 MiB. Dieses Limit umfasst nur einen Teil des Prozessspeichers.

Das Standardlimit für eine vollständige Nachricht bleibt bei 25 MB. Wer ausschließlich Header benötigt, kann weiterhin **Headers Only** aktivieren.

## 3. n8n-Kompatibilität

| Referenzstand | Geprüfte Schnittstellen | Prüfumfang |
| --- | --- | --- |
| [n8n 2.50.10](https://github.com/n8n-io/n8n/blob/n8n%402.50.10/packages/workflow/package.json) | `n8n-workflow@2.50.9` | Automatische TypeScript-Prüfung beider Nodes und der Credential |
| [n8n 2.50.11](https://github.com/n8n-io/n8n/blob/n8n%402.50.11/packages/workflow/package.json) | `n8n-workflow@2.50.10` | Zusätzliche lokale Typprüfung am 14. Dezember 2026 |
| [n8n 3.5.8](https://github.com/n8n-io/n8n/blob/n8n%403.5.8/packages/workflow/package.json) | `n8n-workflow@3.5.3` | TypeScript-Prüfung und Build |

Die Versionsnummer von `n8n-workflow` kann von der zugehörigen n8n-Version abweichen. Für die automatische Prüfung sind 2.50.9 und 3.5.3 im Lockfile festgelegt. Die neueren 2.x-Typen und zwei ihrer Abhängigkeiten waren beim Build noch keine 24 Stunden alt. Die Mindestalter-Prüfung von pnpm bleibt aktiv. Zwei Tests kontrollieren zusätzlich, welche Typdatei der Compiler tatsächlich lädt. Die bestehende GitHub Action ruft `pnpm run check` auf und prüft dadurch bei Pull Requests und Änderungen an `main` beide Stände. Mit `pnpm run check:compat` lassen sich die Typprüfungen einzeln vom Testlauf ausführen.

Die Laufzeit verwendet weiterhin ausschließlich mitgelieferte Dateien und eingebaute Node.js-Module. Das Paket benötigt Node.js ab 22. Beachte zusätzlich die Vorgaben deiner n8n-Version. Die Prüfungen decken die genannten Schnittstellen ab. Ein vollständiger Betrieb unter jeder 2.x- oder 3.x-Version wurde nicht getestet.

### Einschränkung beim optionalen Erfolgsmodus

**Resume After Successful Workflow** benötigt das Abschlusssignal der n8n-Ausführung. Bei Workflows mit `engineType: v2` lehnt n8n das Warten auf dieses Signal in den geprüften Ständen ab. Siehe die Implementierungen in [2.50.11](https://github.com/n8n-io/n8n/blob/n8n%402.50.11/packages/cli/src/workflows/triggers/engine-v2-active-triggers.ts) und [3.5.8](https://github.com/n8n-io/n8n/blob/n8n%403.5.8/packages/cli/src/workflows/triggers/engine-v2-active-triggers.ts).

Die Wahl der Workflow-Engine ist unabhängig von der n8n-Hauptversion. Für neue Workflows mit Engine v2 bleibt der Standardmodus die passende Wahl. Bei funktionierendem Erfolgsmodus besteht durch dieses Paketupdate kein Anlass, den Modus zu wechseln. Die Modi speichern ihren Fortschritt getrennt. Prüfe deshalb vor einer bewussten Umstellung die zuletzt verarbeitete Nachricht.

Der Trigger verwendet weiterhin IMAP IDLE und die regelmäßige Nachkontrolle, standardmäßig alle 60 Sekunden. Seine Wiederverbindung wartet bei wiederholten Abbrüchen zwischen einer und 60 Sekunden. Im Erfolgsmodus startet die Wartezeit nach einem fehlgeschlagenen Workflow standardmäßig bei 30 Sekunden. Diese Zeiten sind vom neuen zweiten Leseversuch unabhängig.

## 4. Update von 0.3.3

### Vorbereitungen

1. Notiere die installierte Version, die Installationsart und den letzten bestätigten Stand.
2. Pausiere betroffene Workflows und warte laufende Ausführungen ab. Sichere n8n-Daten und Workflows. Sichere im Erfolgsmodus auch das Checkpoint-Verzeichnis.
3. Behalte Workflow-ID, Trigger-ID, Credential-ID, IMAP-Benutzername und Quellordner bei. Ein neu angelegter Trigger kann mit einem eigenen Stand beginnen.

### Installation über Community Nodes

Sobald 0.3.4 auf npm verfügbar ist, öffne **Instance settings → Community nodes**, suche `n8n-nodes-icloud-imap` und prüfe die angebotene Zielversion. Wähle **Update**, wenn die gewünschte Version angeboten wird. Kontrolliere danach die installierte Versionsnummer. Ein GitHub-Build allein macht das Update noch nicht über die n8n-Oberfläche verfügbar. [n8n-Anleitung zur Paketverwaltung](https://docs.n8n.io/integrations/community-nodes/installation-and-management/gui-installation/)

### Installation als Custom-Node ohne npm auf dem Server

1. Entpacke das Custom-Paket außerhalb des n8n-Ladeverzeichnisses. Stoppe n8n vor dem Austausch.
2. Sichere die bisherige Kopie von `icloud-imap` außerhalb des Ladeverzeichnisses. Ersetze den gesamten Ordner durch die neue kompilierte Version. Kopiere keine zweite Version daneben.
3. In einer typischen Docker-Installation muss der Container den Ordner unter `/home/node/.n8n/custom/icloud-imap/` sehen. Verwende auf dem Host das dazugehörige eingebundene Verzeichnis. Der n8n-Benutzer benötigt Leserechte an den Dateien und Zugriff auf die Verzeichnisse.
4. Starte n8n wieder. Lade niemals das Custom-Paket und die npm-Variante gleichzeitig. Ein Wechsel der Installationsart ist separat im [Migrationsabschnitt](README.md#von-einer-custom-installation-zum-npm-paket-wechseln) beschrieben.

### Checkpoints und Funktionstest

Im Standardmodus bleibt der Fortschritt in den statischen Workflow-Daten. Der Erfolgsmodus nutzt weiterhin `ICLOUD_IMAP_CHECKPOINT_DIR` oder standardmäßig `.n8n/icloud-imap-checkpoints` unter `N8N_USER_FOLDER` beziehungsweise dem Home-Verzeichnis des Dienstbenutzers. Im üblichen Docker-Container ist das `/home/node/.n8n/icloud-imap-checkpoints`. Das Verzeichnis muss persistent und beschreibbar bleiben. **Lösche für dieses Update keine Checkpoints.**

- Prüfe mit **List Mailboxes**, ob die erwarteten Ordner erscheinen.
- Lies in einem Testordner wenige Mails mit **Headers Only** und deaktiviertem **Mark as Read**. Kontrolliere UID, UIDVALIDITY, Reihenfolge und Gelesen-Status.
- Aktiviere einen einzigen produktiven Listener und schicke eine unkritische Testmail. Prüfe, dass sie einmal verarbeitet wird. Bei aktivierten Diagnosedaten zeigt `triggerInfo.version` den Wert `0.3.4`.
- Prüfe im Erfolgsmodus, ob der Stand nach erfolgreicher Ausführung fortgeschrieben wird. Teste eine Verschiebung nur mit einer dafür vorgesehenen Nachricht.

### Rückkehr zu 0.3.3

Pausiere die betroffenen Workflows. Deinstalliere bei der Community-Variante das Paket über die Paketverwaltung und installiere gezielt `n8n-nodes-icloud-imap@0.3.3`. Spiele bei der Custom-Variante stattdessen die gesicherte Runtime zurück. Prüfe den bestätigten Fortschritt vor der Reaktivierung. Das Checkpoint-Format ist unverändert. Ein älterer Stand kann zu Wiederholungen führen. Ein Rollback des Codes macht bereits verschobene Mails oder gesetzte Gelesen-Markierungen nicht rückgängig.

## 5. Qualitätssicherung

Lokal liefen **133 Tests** erfolgreich, ohne übersprungene Tests. Die 15 neuen Tests decken unter anderem den Abbruch einer laufenden TLS-Verbindung, UIDVALIDITY-Wechsel, Filter, den Umgang mit Binärdaten, die Begrenzung auf einen zweiten Versuch, das Speicherverhalten und die beiden Typauflösungen ab. Frühere Tests prüfen weiterhin unter anderem IMAP-Antworten, sichere Verschiebungen, Checkpoints und doppelte Trigger-Auslösungen.

Geprüft wurden synthetische Nachrichten und lokale TLS-Testserver. Es gab keinen Zugriff auf ein echtes iCloud-Postfach und keinen vollständigen Test in einer laufenden n8n-Instanz. Die Regressionstests ersetzen kein unabhängiges Sicherheitsaudit. Das Paket bleibt ein experimenteller, unverifizierter Community-Node für selbst gehostetes n8n.

[Probleme melden](https://github.com/mximum/n8n-node-icloud-imap/issues) · [Lizenz](LICENSE)
