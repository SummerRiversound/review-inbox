# Review-Posteingang

Der Review-Posteingang listet die GitHub-Pull-Requests, die auf dein Review warten, deine eigenen offenen Pull Requests mit dem, was jeder als Nächstes braucht, und die Issues, die dir zugewiesen sind oder dich erwähnen. Jede Review-Anfrage hat eine kurze Zusammenfassung, sodass du entscheiden kannst, was du zuerst reviewst, ohne GitHub zu öffnen.

## Was du siehst

- **Das Panel des Posteingangs.** Du öffnest es über den Explorer oder die Seitenleiste. Der Tab Zu reviewen gruppiert Anfragen an dich, an deine Teams und Entwürfe; der Tab Meine Arbeit enthält deine Pull Requests, deine Issues und Stellen, die in den letzten 30 Tagen auf deine Arbeit verwiesen haben. Jede Zeile zeigt die Herkunft, den Titel, eine Zeile Zusammenfassung und die bisherige Wartezeit, ab 3 Tagen in Warnfarbe und ab 14 Tagen in Gefahrenfarbe. Jede Gruppe lässt sich über ihre Kopfzeile einklappen. Ein Klick auf eine Zeile öffnet ihre Zusammenfassung, den Grund, die Auswirkungen mit markierten Risiken und die zugehörigen Schaltflächen. Deine Pull Requests sind danach gruppiert, wer gerade dran ist: du, bereit zum Mergen, die Reviewer, Entwürfe. Jeder beginnt mit seinem nächsten Schritt und zeigt seine Fakten als kleine Chips: gezählte Freigaben, offene Threads, CI und der Branch; geöffnet listet er jeden Reviewer und die Bedingungen der Merge-Regel, erfüllt oder nicht. Das Regler-Symbol oben wählt, was die Zeilen zeigen: Knapp, Ausführlich oder einzeln Zusammenfassung, Grund und Auswirkung, CI und Threads sowie Autor und Größe.
- **Auto-Review auf einen Blick.** Eine Zeile über den Tabs zeigt, ob das Auto-Review an ist, mit welchem Reviewer, wie viele Reviews es heute gestartet hat im Verhältnis zum Tageslimit und was es gerade tut. Ein Klick darauf zeigt alle Optionen, mit denen es läuft, und eine Schaltfläche zu den Einstellungen; auch das Zahnrad neben Aktualisieren öffnet sie.
- **Schaltflächen, die Arbeit an deinen Agenten übergeben.** Mit Claude reviewen, Kommentare umsetzen, CI reparieren, Konflikt lösen und Daran arbeiten legen eine Anfrage in das Eingabefeld des fokussierten Agenten. Gesendet wird erst, wenn du sendest.
- **Eine Zahl in der Seitenleiste.** Die Zeile Review-Posteingang zählt die Anfragen, die auf dich warten, gefärbt nach der ältesten Wartezeit, und öffnet den Posteingang auf einem eigenen Bildschirm.
- **Ein Review-Schreibtisch auf eigenem Bildschirm.** In einem breiten Fenster behält der Bildschirm des Posteingangs die zwei Tabs des Panels und zeigt drei Spalten: die Abschnitte des Tabs mit ihren Zahlen, alle Zeilen des Tabs nach Abschnitt gruppiert und die gewählte Zeile vollständig. Jeder Abschnitt lässt sich über seine Kopfzeile einklappen; ein Klick auf einen Abschnitt links springt in der Liste dorthin und klappt ihn auf, falls er eingeklappt ist. Ein Suchfeld durchsucht beide Tabs. In einem schmaleren Fenster öffnet sich die Zeile anstelle der Liste; auf einem Telefon ist der Bildschirm die einklappbare Liste des Panels.
- **Review-Stand an deinen Workspaces.** Ein Workspace, dessen Branch einer deiner offenen Pull Requests ist, zeigt in seiner Zeile in der Seitenleiste ein Badge, wenn Änderungen angefordert wurden, wenn der PR genehmigt wurde oder wenn seit deinem letzten Commit Reviews eingegangen sind. Jeder Agent in diesem Workspace erhält über seinem Eingabefeld eine Schaltfläche, die diese Reviews mit ihrer ersten Zeile auflistet; Diese Reviews umsetzen legt die Anfrage in das Eingabefeld dieses Agenten.
- **Hinweise auf neue Anfragen.** Jede neue Review-Anfrage wird einmal angekündigt: ab Paseo 0.18 als Benachrichtigung des Geräts, davor als Toast in der App. Ein Klick auf die Benachrichtigung des Geräts öffnet den Posteingang bei dieser Anfrage, aufgeklappt und kurz hervorgehoben. Entwürfe werden angekündigt, sobald sie bereit sind.

## So funktioniert es

1. Alle 10 Minuten oder wenn du auf Aktualisieren klickst, liest das Plugin deine Listen mit dem Befehl `gh` auf dem Rechner des Daemons von GitHub.
2. Für jede Review-Anfrage schreibt Claude Sonnet über den Befehl `claude` eine dreiteilige Zusammenfassung. Wird dein Review erneut angefragt, nennt sie auch, was sich seit deinem letzten Review geändert hat.
3. Das Auto-Review, sofern du es einschaltest, reviewt direkt an dich gerichtete Anfragen nacheinander, nachdem sich ihr letzter Commit für die eingestellte Wartezeit nicht mehr geändert hat, bis zu einem Tageslimit. Ein Paseo-Hintergrund-Agent mit dem von dir gewählten Provider und Modell liest den Diff sowie Beschreibung, Kommentare und Checks des Pull Requests; danach speichert das Plugin seine Befunde als ausstehendes Review auf GitHub. Ein ausstehendes Review ist nur für dich sichtbar, bis du es von GitHub aus abschickst, es sei denn, du stellst ein, dass fertige Reviews als Kommentar oder mit ihrem Urteil veröffentlicht werden. Ein Pull Request, der während des Reviews neue Commits bekam, bleibt ausstehend; sind Reviews zum Veröffentlichen eingestellt, wird dieses ausstehende Review durch ein Review des neuen Heads ersetzt, sobald sich dessen Commits beruhigt haben. Ist der zweite Reviewer an, wird ein Review mit Befunden vor dem Speichern am Code geprüft. Entwürfe, Team-Anfragen, von Bots geöffnete Pull Requests und Commits, die du schon reviewt hast, werden übersprungen.

## Einrichtung

- GitHub CLI (`gh`), installiert auf dem Rechner, auf dem der Paseo-Daemon läuft, und angemeldet mit Zugriff auf die Repositorys, die du reviewst.
- Claude Code, installiert und angemeldet auf demselben Rechner, als Befehl `claude`, für die Zusammenfassungen. Ohne es zeigen die Zeilen nur ihre Titel.
- Paseo 0.17.5 oder neuer. Auf macOS getestet.
- Einstellungen: Suchbereich (GitHub-Suchfilter wie `org:my-org`), Review-Bereich (weitere Filter nur für die Review-Anfragen, etwa `-label:wip`), das `gh`-Konto, mit dem gelesen wird, Auto-Review an oder aus, Provider und Modell des Reviewers, Reviews pro Tag, die Wartezeit nach dem letzten Commit, Skills, die der Reviewer lädt, was aus einem fertigen Review wird (ausstehend lassen, als Kommentar veröffentlichen oder mit seinem Urteil veröffentlichen), der zweite Reviewer, deine eigenen Hinweise an den Reviewer und die Namen der vier Schweregrade. Das Auto-Review ist standardmäßig aus, und fertige Reviews bleiben standardmäßig ausstehend.

## Daten und Berechtigungen

- GitHub wird mit deiner `gh`-Anmeldung gelesen und beschrieben. Geschrieben wird nur durch das Auto-Review: sein ausstehendes Review und, wenn du es so einstellst, dessen Veröffentlichung als Kommentar, Genehmigung oder Änderungsanforderung unter deinem Namen.
- Zusammenfassungen senden Repository, Titel, Größe, Pfade der geänderten Dateien und Beschreibung jedes Pull Requests über Claude Code mit deinem Claude-Konto an Anthropic, ohne Werkzeuge, ohne deine Einstellungen, Skills oder MCP-Server von Claude Code und ohne gespeicherte Sitzung. Sie werden diesem Konto in Rechnung gestellt.
- Ein Auto-Review läuft als Claude-Hintergrund-Agent des von dir gewählten Modells in einem Ordner mit dem Diff, der Beschreibung, den Kommentaren, den Checks und einer Kopie jedes Skills, den du aufgelistet hast. Dieser Inhalt geht an Anthropic. Der Agent startet mit nur Read, Grep und Glob, die jeden Pfad außerhalb dieses Ordners ablehnen, ohne MCP-Server außer dem Antwort-Werkzeug des Plugins, ohne deine Einstellungsdateien, Hooks oder Plugins von Claude Code und im Modus Always Ask; er kann daher diesen Ordner lesen und sonst nichts, und jede andere Berechtigungsanfrage wird abgelehnt. Ein Lauf endet nach 30 Minuten. Er wird deinem Claude-Konto in Rechnung gestellt. Das Auto-Review lehnt andere Provider ab, da sich deren Werkzeuge nicht vor dem Start auf den Ordner beschränken lassen.
- Listen, Zusammenfassungen und der Status des Auto-Reviews werden auf dem Rechner des Daemons gespeichert, unter `plugin-data/review-inbox/` im Paseo-Home des Daemons (standardmäßig `~/.paseo`). Der Ordner jedes Laufs wird entfernt, wenn sein Review endet.
- Zusammenfassungen und Reviews folgen der Spracheinstellung von Claude Code, danach der Locale des Rechners.

## Sprachen

Das Panel, der Schreibtisch, die Badges und die Einstellungen folgen der Sprache der App: English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch und Français.

## Einschränkungen

- Gespeicherte Suchen und GitHub-Benachrichtigungen werden noch nicht angezeigt.
- Listen sind höchstens 10 Minuten alt, solange du nicht aktualisierst.
- Das Auto-Review startet jeweils nur ein Review.
