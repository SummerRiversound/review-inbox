# Review-Posteingang

Mit dem Review-Posteingang reviewst du GitHub-Pull-Requests neben deinen Agenten in Paseo. Claude fasst jeden zusammen, und mit eingeschaltetem Auto-Review prüft es jede Anfrage für dich und behält das Ergebnis als dein ausstehendes Review, bis du es postest. Deine eigenen Pull Requests, danach geordnet, was jeder als Nächstes braucht, und die Issues, die dir zugewiesen sind oder dich erwähnen, stehen im selben Panel.

![Das Panel des Posteingangs neben einem Agenten: Review-Anfragen nach Angefragtem gruppiert, eine davon geöffnet mit Zusammenfassung, Grund, Auswirkung, den Befunden des Auto-Reviews und Review posten](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/panel.png)

## Was er kann

| | |
| --- | --- |
| **Zusammenfassungen** | Jede Review-Anfrage bekommt eine von Claude geschriebene Zusammenfassung mit dem Grund und den Auswirkungen, Risiken sind markiert. Bei einer erneuten Anfrage steht dort, was sich seit deinem letzten Review geändert hat. |
| **Meine Arbeit** | Deine Pull Requests, gruppiert danach, wer gerade dran ist (du, bereit zum Mergen, die Reviewer, Entwürfe), jeder beginnt mit seinem nächsten Schritt. Danach die Issues, die dir zugewiesen sind oder dich erwähnen. |
| **Arbeit an einen Agenten geben** | Mit Claude reviewen, Kommentare umsetzen, CI reparieren, Konflikt lösen und deine eigenen Schaltflächen legen eine Anfrage in das Eingabefeld eines Agenten; ein nächster Schritt geht an einen Agenten im Ordner dieses Repositorys. Nichts wird gesendet, bevor du es sendest, außer bei den Agenten, die du pro Pull Request startest. |
| **Mehrere auf einmal bearbeiten** | Aktionen für alle führt für jede bereite Review-Anfrage eine Anfrage aus. Auswählen oder ein langer Druck auf eine Zeile wählt die gewünschten Zeilen, und ein Abschnitt auf dem Schreibtisch wählt alle seine Zeilen. Kopieren legt Titel, Autor, Link und Zusammenfassung der gewählten Zeilen in die Zwischenablage. Auf dem Review-Schreibtisch kannst du auch Pro Pull Request wählen: Jeder bekommt einen eigenen Agenten in einem neuen Worktree mit dem ausgecheckten Pull Request, und alle starten sofort. |
| **Auto-Review** | Standardmäßig aus. Reviewt die direkt an dich gerichteten Anfragen nacheinander und speichert seine Befunde als ausstehendes Review, das nur du siehst, bis du es postest. |
| **Ausführungsanfragen** | Kann Lesen allein eine Änderung nicht bestätigen, bittet ein Reviewer mit Nur-Lesen-Zugriff darum, die nötigen Prüfungen auszuführen, statt zu raten. Die Anfrage steht unter Berechtigungsanfragen oben in Zu reviewen, mit dem Pull Request, seinem Commit und Autor (als Außerhalb des Teams markiert, wenn er das ist). Erlauben setzt dieses Review mit allen Werkzeugen für diesen Commit fort; Ablehnen setzt es nur lesend fort. |
| **Review-Schreibtisch** | Der eigene Bildschirm des Posteingangs: Abschnitte, Zeilen und die geöffnete Zeile nebeneinander, mit einem Suchfeld. Auf einem Telefon ist er die Liste des Panels. |
| **Deine Workspaces** | Ein Workspace an einem deiner Pull Requests zeigt ein Badge, wenn Reviews eingehen, und sein Agent bekommt Diese Reviews umsetzen. |
| **Stöbern und Hinweise** | Gespeicherte GitHub-Suchen und deine Benachrichtigungen; ein Hinweis für jede neue Anfrage, jedes neue Review und jede Erwähnung; eine Zahl in der Seitenleiste. |

![Der Review-Schreibtisch: links die Abschnitte, in der Mitte die Zeilen von Zu reviewen, rechts die geöffnete Anfrage](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/desk.png)

![Meine Arbeit auf dem Schreibtisch: meine Pull Requests mit ihrem nächsten Schritt und ihren Checks, dann die mir zugewiesenen oder mich erwähnenden Issues](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/my-work.png)

![Ein Workspace an einem Pull Request mit angeforderten Änderungen: die Reviews über dem Eingabefeld und Diese Reviews umsetzen](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/workspace.png)

## So funktioniert es

1. Alle 10 Minuten oder wenn du auf Aktualisieren klickst, liest das Plugin deine Listen, gespeicherten Suchen und Benachrichtigungen mit dem Befehl `gh` auf dem Rechner des Daemons.
2. Claude Sonnet schreibt die Zusammenfassung jeder Review-Anfrage über den Befehl `claude` auf demselben Rechner.
3. Ist das Auto-Review an, reviewt ein Paseo-Hintergrund-Agent mit Claude oder Codex eine Anfrage, sobald sich ihr letzter Commit beruhigt hat, bis zu einem Tageslimit. Er liest den Diff, das Repository an diesem Commit sowie Text und Checks des Pull Requests, folgt einem eingebauten Review-Leitfaden (deine Skills und Hinweise haben Vorrang) und genehmigt nie, solange einer seiner eigenen Befunde ein Blocker ist. Eine 👀-Reaktion von dir markiert den Pull Request, solange das Review läuft, damit deine anderen Rechner ihn liegen lassen.
4. Schaltflächen füllen nur das Eingabefeld eines Agenten. Auf GitHub wird nur geschrieben, wo die Tabelle unter Daten und Berechtigungen es sagt.

## Einrichtung

- GitHub CLI (`gh`), angemeldet auf dem Rechner, auf dem der Paseo-Daemon läuft, mit Zugriff auf die Repositorys, die du reviewst.
- Claude Code, angemeldet auf demselben Rechner, als Befehl `claude`, für die Zusammenfassungen. Ohne es zeigen die Zeilen nur ihre Titel.
- Paseo 0.17.5 oder neuer. Auf macOS getestet.

| Einstellung | Standard |
| --- | --- |
| Suchbereich und Review-Bereich | Leer: GitHub-Suchfilter wie `org:my-org`, `-label:wip` |
| Auto-Review | Aus; Reviews pro Tag, Auto-Review-Zeiten, Wartezeit nach dem letzten Commit, Zeitlimit für ein Review, Modell des Reviewers, Skills und deine Hinweise stehen darunter |
| Reviewer je Blickwinkel | Aus; an, bekommt ein PR mit mehr als 50 Dateien oder 2.000 geänderten Zeilen drei weitere Reviewer, die je nur eine Art Fehler suchen (Nutzersicht; Sicherheit und Berechtigungen; Grenzfälle und Fehlerfälle), und eine zweite Prüfung prüft alle ihre Funde |
| Was aus einem fertigen Review wird | Bleibt ausstehend; oder als Kommentar veröffentlicht, oder mit seinem Urteil |
| Werkzeuge für ein von dir gestartetes Review | Nur lesen; oder Alle Werkzeuge |
| Direkte GitHub-Aktionen | Aus |
| Repository-Ordner | Automatisch: das Paseo-Projekt, dessen Git-Remote das Repository nennt |
| Aktualisierung | Alle 10 Minuten |

Die Einstellungen öffnen sich mit einem Abschnitt Prüfung, wenn eine Einstellung Reviews aufhält, etwa Reviews, die am Zuglimit stoppen, mit einer Schaltfläche, sie zu ändern. Außerdem schlägt er vor, einen Repository-Ordner zu aktualisieren, der zu alt ist, als dass ein Review mit allen Werkzeugen seine Pakete ausleihen könnte, mit dem Befehl, der dort auszuführen ist, und einer Schaltfläche Claude überlassen, die die Anfrage in das Eingabefeld eines Agenten schreibt, damit du sie abschickst; das Plugin ändert deinen Ordner nie selbst.

![Die Einstellungen: Prüfung, Review-Posteingang, Auto-Review und Karten und Agents](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/settings.png)

## Daten und Berechtigungen

| Was | Wohin es geht |
| --- | --- |
| Deine Listen, Suchen und Benachrichtigungen | Werden mit deiner `gh`-Anmeldung von GitHub gelesen. |
| Schreibzugriffe auf GitHub | Nur unter deinem Namen: das ausstehende Review des Auto-Reviews (und, wenn du es einstellst, sein Posten als Kommentar, Genehmigung oder Änderungsanforderung); Posten und Verwerfen in einer Review-Zeile, jeweils in der Zeile bestätigt; mit Direkte GitHub-Aktionen an Genehmigen, Bereit zur Prüfung, Branch aktualisieren, Fehlgeschlagene CI neu starten und Mir zuweisen; Erledigt und Abbestellen an einer Benachrichtigung; die 👀-Reaktion, solange ein Review läuft. Direkt gemergt wird nie. |
| Zusammenfassungen | Repository, Titel, Größe, Pfade der geänderten Dateien und Beschreibung jedes Pull Requests gehen über Claude Code an Anthropic, auf Rechnung deines Claude-Kontos, ohne Werkzeuge, Einstellungen, Skills oder MCP-Server. |
| Dein Review-Stil | Ist das Auto-Review an, gehen einmal pro Woche bis zu 60 deiner eigenen Review-Kommentare (insgesamt 12.000 Zeichen) auf dieselbe Weise an Anthropic. |
| Auto-Review | Ein Ordner mit dem Diff, Text und Kommentaren des Pull Requests, den Checks, den Logs fehlgeschlagener CI (die letzten 64 KB, bis zu 5 Jobs) sowie den Regeldateien und Skills, die du aufgelistet hast, geht an den Provider des Modells des Reviewers, dort auf deine Rechnung. |
| Auf dem Daemon-Rechner gespeichert | Listen, Zusammenfassungen, Notizen, Zurückstellungen, ausgeblendete Zeilen und der Status des Auto-Reviews, unter `plugin-data/review-inbox/` im Paseo-Home (`~/.paseo`). Deine Kartenschaltflächen werden dort aus `actions.json` gelesen; das Plugin schreibt sie nie. |
| Deine Agenten | Bekommen vier Werkzeuge: zwei lesen und ändern die Einstellungen des Auto-Reviews, wie es der Einstellungsbildschirm täte, und zwei listen Ausführungsanfragen und erlauben oder lehnen sie nach Pull Request und Commit ab. Ein Erlauben ist deine eigene Bestätigung, daher nutzt ein Agent es nur, wenn du darum bittest oder nach einer Regel, die du eingerichtet hast; das Plugin erlaubt nie von selbst. |

**Reviews nur lesend.** Ein Review, das von selbst startet, ist immer nur lesend. Auf Claude bekommt der Agent nur Read, Grep und Glob innerhalb seines Ordners, die zwei eigenen Werkzeuge des Plugins, keine deiner Einstellungsdateien, Hooks oder Plugins, und jede andere Berechtigungsanfrage wird abgelehnt. Auf Codex läuft er in einer schreibgeschützten Sandbox ohne Netzwerk, ohne Websuche und ohne Paseo-Werkzeuge, kann aber andere Dateien lesen und behält die ChatGPT-Apps, mit denen deine Codex-Anmeldung verbunden ist.

**Ein Review, das du startest.** Automatisches Review starten, Erneut versuchen und Erneut reviewen fragen zuerst nach und nennen den Pull Request und seinen Commit. Mit Alle Werkzeuge läuft nur dieses Review als gewöhnlicher Agent von dir, mit deinen eigenen Werkzeugen, Einstellungen, Skills und MCP-Servern, sodass er Tests und Befehle ausführen kann, und der Text eines Pull Requests kann versuchen, sie zu lenken. Er beantwortet keine Berechtigungsanfragen und kann daher nur tun, was deine Einstellungen ohnehin erlauben. Eine Ausführungsanfrage zu erlauben gibt diesem einen Review für diesen Commit auf dieselbe Weise alle Werkzeuge. Bevor es startet, bereitet das Plugin die Python- (uv) und Node-Abhängigkeiten (npm) des Pull Requests im Ordner des Reviews vor: aus dem Cache von uv oder als Copy-on-Write-Klon des `node_modules` deines Repository-Ordners, wenn seine Lockfile übereinstimmt, und installiert nur, was dann noch fehlt.

## Sprachen

Das Panel, der Schreibtisch und die Einstellungen gibt es in English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch und Français. Zusammenfassungen und Reviews folgen der Einstellung Sprache.

## Einschränkungen

- Listen sind höchstens ein Aktualisierungsintervall alt, solange du nicht aktualisierst.
- Das Auto-Review startet jeweils nur ein Review.
- Ein Workspace gilt nur über den Branch, den er ausgecheckt hat, als an einem Pull Request arbeitend.
