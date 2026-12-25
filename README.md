# Juu’s Reading Journal – Multi-User

Eine selbst gehostete Variante der Vorlage unter `Juu_Reading_Journal_Quellcode/` mit PostgreSQL, Benutzerkonten, optionalem Google-, Microsoft- und Facebook-Login sowie JSON-Import und -Export im v1-Format der Vorlage.

> **Stand:** Erste Implementierung. Vor öffentlichem Betrieb insbesondere echte Provider-Logins, dein Traefik-Setup, Backup-Wiederherstellung und eine unabhängige Sicherheitsprüfung durchführen. Die sozialen Logins benötigen eigene Anbieter-Konfigurationen und wurden nicht mit echten Anbieterkonten getestet.

## Architektur

Die App liefert das vorhandene HTML/CSS/JavaScript und eine API aus. Lese- und Schreibeinträge und Jahresziele sind in PostgreSQL pro Konto gespeichert. Schreibvorgänge verwenden getrennte Versionszähler, damit parallele Änderungen nicht unbemerkt überschrieben werden. Bei einem Konflikt zunächst das angebotene JSON-Backup sichern und anschließend neu laden.

Der lokale Login speichert Passwörter mit scrypt und verwendet serverseitige Sitzungen. Für Google und Microsoft wird der Authorization-Code-Flow mit PKCE verwendet, für Facebook dessen Login-Flow. Die Identität wird über den jeweiligen Anbieter-Userinfo-Endpunkt serverseitig abgerufen. Es werden keine Social-Access-Tokens oder Journalinhalte an den Browser bzw. Anbieter weitergegeben. Der Anbieter erhält die für den Login technisch nötigen Anfragen und die angeforderten Berechtigungen.

## Deployment hinter Traefik

Voraussetzungen: Docker Compose, ein vorhandenes Docker-Netzwerk für Traefik, DNS für die Domain und eine funktionierende HTTPS-Konfiguration in Traefik.

1. `.env.example` nach `.env` kopieren. Sichere Datenbank-Zugangsdaten setzen und sicherstellen, dass `POSTGRES_PASSWORD` zum Passwort in `DATABASE_URL` passt. Sonderzeichen im URL-Passwort URL-kodieren.
2. `APP_VERSION` auf das gewünschte veröffentlichte Image setzen (zum Beispiel `v0.6.0`), außerdem `DOMAIN`, `PUBLIC_URL`, `TRAEFIK_NETWORK` und gegebenenfalls `TRAEFIK_ENTRYPOINT` anpassen. `PUBLIC_URL` ist der externe Ursprung ohne Pfad oder abschließenden Slash.
3. Optional nur die IP bzw. das dedizierte Netz des vertrauenswürdigen Proxys unter `TRUSTED_PROXY` eintragen. Ohne diese Einstellung werden Forwarded-Header nicht für die Client-IP berücksichtigt; das Rate-Limit gilt dann für die Proxy-Adresse insgesamt. Niemals pauschal allen Proxys vertrauen.
4. `docker compose pull app` und `docker compose up -d` ausführen. Migrationen laufen beim App-Start. Die Datenbank ist nicht über einen Host-Port veröffentlicht.
5. In Traefik muss der angegebene HTTPS-Entrypoint vorhanden sein und ein Zertifikat bereitgestellt werden. Falls dein Setup einen expliziten Zertifikatsresolver pro Router benötigt, ergänze das entsprechende Router-Label in einer lokalen Compose-Override-Datei.

Die App läuft im Container als nicht privilegierter Benutzer. Das Docker-Volume ist **kein Backup**. Erstelle regelmäßig externe, verschlüsselte PostgreSQL-Backups und teste deren Wiederherstellung. Ein JSON-Export pro Benutzer ersetzt weder Konten- noch Datenbank-Backups.

### Veröffentlichte Container-Versionen

GitHub Actions testet Änderungen und veröffentlicht bei Pushes auf `main` das Image `ghcr.io/lwlp24/ao3-journal:main`. Ein Versionstag wie `v0.1.0` baut die versionierten Image-Tags sowie `latest` und erstellt nach erfolgreichem Build automatisch ein GitHub-Release. Für öffentliche Deployments muss das GHCR-Paket in den Package-Einstellungen auf **Public** gestellt sein.

### Lokaler Test ohne Traefik

Für einen lokalen Test kann die ignorierte `.env` `COMPOSE_FILE=compose.yml:compose.local.yml` setzen. Das lokale Overlay baut das Image aus dem lokalen Quellcode, veröffentlicht die App ausschließlich unter `http://localhost:3000` und benötigt kein bestehendes Traefik-Netzwerk. Der Google-Redirect lautet dann `http://localhost:3000/auth/google/callback`.

Optional legen `LOCAL_ADMIN_USERNAME`, `LOCAL_ADMIN_EMAIL` und `LOCAL_ADMIN_PASSWORD` beim ersten Start einmalig ein lokales Konto an. Die E-Mail muss in `ADMIN_EMAILS` stehen. Das Bootstrap-Verfahren ist nur mit einer lokalen HTTP-URL erlaubt und ändert niemals ein bestehendes Konto oder Passwort. Das Passwort steht als Klartext in `.env` und der Containerumgebung: nur für den lokalen Test verwenden und den Zugriff auf die Datei beschränken.

Ohne SMTP lassen sich keine lokalen Konten per E-Mail bestätigen. Ein neues Google-Konto mit einer von Google verlässlich bestätigten Gmail- oder Workspace-Adresse kann sich auch ohne SMTP registrieren, sofern die Registrierung oder die Adresse freigegeben ist. Google kann außerdem nach lokaler Anmeldung unter **Einstellungen → Anmeldung verknüpfen** mit dem Testkonto verbunden werden. Vor dem Deployment auf einem Server die lokale `COMPOSE_FILE`- und `LOCAL_ADMIN_*`-Konfiguration entfernen und die Traefik-Werte setzen.

### Ersten lokalen Benutzer anlegen

Nach dem Start mit einem mindestens 12 Zeichen langen Passwort; das Passwort wird nicht als Kommandozeilenargument übergeben:

```bash
IFS= read -r -s -p 'Passwort: ' JOURNAL_PASSWORD
printf '\n'
printf '%s\n' "$JOURNAL_PASSWORD" | docker compose exec -T app npm run user:create -- mein-benutzername admin@example.com
unset JOURNAL_PASSWORD
```

Der Benutzername akzeptiert Buchstaben, Ziffern und `._@+-`; er wird kleingeschrieben. Für ein Admin-Konto zusätzlich eine E-Mail-Adresse als zweites Argument angeben (oder die E-Mail als Benutzernamen verwenden). Die CLI bestätigt diese Adresse administrativ. Passwortwiederherstellung per E-Mail ist noch nicht implementiert.

### Registrierung und Administration

`ALLOW_REGISTRATION=false` schließt die allgemeine Selbstregistrierung. `ALLOWED_EMAILS` enthält kommagetrennte E-Mail-Adressen, die sich trotzdem registrieren dürfen. Bereits vorhandene, aktive Konten können sich weiterhin anmelden. `ADMIN_EMAILS` enthält kommagetrennte Adressen, deren Konten auf die Administration zugreifen dürfen; sie dürfen sich ebenfalls bei geschlossener Registrierung anmelden.

Für lokale Selbstregistrierung und für Social-Registrierungen ohne verlässlich vom Anbieter bestätigte E-Mail wird eine Bestätigungs-E-Mail benötigt. Dafür `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` und `SMTP_FROM` konfigurieren. Bei `SMTP_SECURE=false` wird STARTTLS vorausgesetzt. Ein Administrator kann lokale Konten unabhängig vom Mailversand per CLI oder im Admin-Panel anlegen.

Bei Google entfällt die zusätzliche E-Mail-Bestätigung, wenn Google die Adresse als bestätigt meldet und für sie maßgeblich ist (Gmail oder Google Workspace). Bei anderen Google-Adressen sowie bei Microsoft und Facebook muss der Besitz der vom Anbieter gemeldeten Adresse weiterhin im selben Browser bestätigt werden. Meldet der Anbieter keine verwendbare E-Mail-Adresse, ist eine neue Registrierung über diesen Anbieter nicht möglich; die Verknüpfung mit einem bestehenden Konto bleibt möglich. Ein bestehendes Konto mit derselben E-Mail wird **nicht** automatisch verknüpft; hierfür zuerst mit dem bestehenden Konto anmelden und den Anbieter in den Einstellungen verknüpfen.

Ein per CLI mit bestätigter E-Mail angelegter lokaler Benutzer wird Administrator, wenn seine Adresse in `ADMIN_EMAILS` steht. Ein Administrator kann über **Einstellungen → Administration** lokale Benutzer mit einem frei gewählten Benutzernamen erstellen und Konten sperren oder wieder aktivieren. Bei älteren über das Panel angelegten Konten ist die E-Mail-Adresse der Benutzername. Bei einer Sperre werden bestehende Sitzungen gelöscht. Das eigene Konto kann nicht gesperrt werden. Die Adresslisten selbst bleiben bewusst in der Serverkonfiguration; Änderungen erfordern eine Neuerstellung des App-Containers.

Für ein bereits vorhandenes lokales Konto ohne bestätigte E-Mail kann ein vertrauenswürdiger Serveradministrator die Adresse ausdrücklich zuweisen:

```bash
docker compose exec -T app npm run user:set-email -- MEIN_BENUTZERNAME admin@example.com
```

Diese CLI-Bestätigung setzt voraus, dass der Serveradministrator den Adressinhaber selbst geprüft hat. Die E-Mail muss zusätzlich in `ADMIN_EMAILS` stehen; das Ändern der Liste erfordert die Neuerstellung des Containers.

### Jahreszeiten (Entwicklungsversion)

Unter **Einstellungen → Administration öffnen → Jahreszeiten** wählen Admins die interaktive Szene für die Übersicht. **Aus** ist die Voreinstellung. War der Weihnachtsmodus beim Update aktiv, bleibt **Winter** ausgewählt. Die Einstellung wird in PostgreSQL gespeichert und gilt für alle Konten beim nächsten Laden des Journals.

**Automatisch** verwendet das lokale Datum des Geräts und die meteorologischen Jahreszeiten der Nordhalbkugel. Der Wechsel erfolgt am 1. März, 1. Juni, 1. September und 1. Dezember, auch bei geöffnetem Journal. Das im Journal ausgewählte Lesejahr spielt dabei keine Rolle.

- **Frühling:** Den Schmetterling über die Wiese ziehen oder auf eine freie Stelle tippen, um Blumen wachsen zu lassen.
- **Sommer:** Das Segelboot ziehen oder auf das Wasser tippen. Das Boot folgt dem Ziel und kleine Fische springen aus dem Wasser.
- **Herbst:** Den Drachen ziehen und loslassen. Windböen bewegen Blätter, Drachen und Schleifen.
- **Winter:** Durch den Schnee ziehen, um mehrere Kugeln zu rollen und links zum Schneemann zu stapeln. Nach der vierten Kugel beginnt der Bau von vorn.

Mit Tab lässt sich die Szene auswählen. Die Pfeiltasten bewegen Schmetterling, Boot und Drachen. Die Leertaste löst die jeweilige Aktion aus und stapelt im Winter eine Kugel. Die Szenen berücksichtigen die Einstellung „Bewegung reduzieren“ des Geräts.

## Externe Anmeldung

Ein Anbieter wird nur angezeigt, wenn beide zugehörigen Zugangsdaten gesetzt sind. Den bestehenden lokalen Account anmelden und den gewünschten Anbieter in **Einstellungen → Anmeldung verknüpfen** zuordnen. Eine automatische Zusammenführung nach E-Mail findet nicht statt.

Neue Benutzerkonten über externe Anbieter benötigen eine bestätigte E-Mail-Adresse und entweder `ALLOW_REGISTRATION=true` oder eine Adresse in `ALLOWED_EMAILS` bzw. `ADMIN_EMAILS`. Bestehende aktive Konten mit zuvor verknüpftem Anbieter können sich unabhängig davon anmelden. Ein Wechsel von Anbieter-Apps oder deren Benutzer-IDs kann bestehende Verknüpfungen unbrauchbar machen; daher einen lokalen Zugang behalten.

| Anbieter | Variablen | Redirect-URL |
|---|---|---|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://DOMAIN/auth/google/callback` |
| Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | `https://DOMAIN/auth/microsoft/callback` |
| Facebook | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `https://DOMAIN/auth/facebook/callback` |

`DOMAIN` in den URLs durch die tatsächliche Domain ersetzen. Beim Microsoft-App-Register die gewünschten Kontotypen (privat und/oder Organisation) freigeben. Bei Facebook die Einrichtung, den Live-Modus sowie die aktuell notwendigen Berechtigungen/Freigaben im Meta-Dashboard prüfen. Facebook Login ist kein allgemeiner Instagram-Login. Secrets gehören nicht in Git; Umgebungsvariablen sind für entsprechend berechtigte Server-/Docker-Administratoren einsehbar.

## Datenmigration

In der bisherigen Anwendung über „Alle Einträge sichern (JSON)“ exportieren und nach der Anmeldung unter „Backup importieren“ importieren. Auch ältere Backups ohne Schreibdaten werden akzeptiert. Einträge mit derselben ID werden je Eintragstyp und Benutzer übersprungen; bestehende Ziele werden nicht überschrieben. Das bisherige Importverhalten übernimmt das im Backup enthaltene Theme nicht. Der Import ist transaktional und verändert die lokalen Browserdaten der Vorlage nicht.

Der Export enthält `version`, `exportedAt`, `entries`, `goals`, `theme`, `customTropes`, `customFandoms`, `customShips` und `writing` in der bestehenden v1-Struktur, ohne Konto- oder Providerdaten. Der Export enthält alle Jahre des angemeldeten Benutzers.

Für Lese- und Schreibeinträge kann zusätzlich ein Enddatum angegeben werden; bei Leseeinträgen außerdem das Format „Gelesen“ oder „Podfic“. Ältere Backups bleiben lesbar. Bei Schreibeinträgen mit Zeitraum verteilt die Statistik die Gesamtwortzahl gleichmäßig auf die eingeschlossenen Kalendertage. Schreibtage, Tagesdurchschnitt, Tageshöchstwert und Monatsdiagramm sind für solche Einträge daher Näherungswerte, keine tägliche Messung.

Leseeinträge können als pausiert markiert werden. Schreibsessions haben optional den Status „In Arbeit“ oder „Abgeschlossen“; bestehende Einträge erhalten keinen automatisch geratenen Status. Die farbigen Punkte ergänzen den ausgeschriebenen Status. Ältere App-Versionen kennen diese neuen Statuswerte nicht; vor einem Downgrade ein Backup erstellen und die Kompatibilität beachten.

Im Leseformular kann ein AO3-Link gespeichert werden. AO3-Metadaten wie Titel, Autor:in und Wortzahl werden manuell eingetragen.

Die Bereiche „Fandoms“ und „Ships“ sind bei neuen Leseeinträgen aufgeklappt. Du kannst jeweils einen Namen suchen, auswählen oder selbst hinzufügen. Beim Speichern werden eigene Namen als persönliche Vorschläge übernommen. Alle Jahre eines Kontos teilen sich die Vorschläge, bei Fandoms auch Lese- und Schreibeinträge. Bereits vorhandene Einträge und ältere Backups füllen die Listen automatisch. Die Vorschläge bleiben beim Ändern oder Löschen eines Eintrags erhalten.

Der Bereich „Tropes“ ist bei neuen Leseeinträgen zunächst eingeklappt. Eine eingebaute Vorschlagsliste steht allen Konten zur Verfügung; eigene Tropes werden kontobezogen gespeichert und in JSON-Backups übernommen. Die Tropes erscheinen als Badges bei den Einträgen und lassen sich in der Leseliste per Mehrfachauswahl filtern (Treffer enthalten mindestens einen der ausgewählten Tropes). Wrapped zeigt die sechs häufigsten Tropes des gewählten Jahres mit Namen und Anzahl der Einträge.

Statische Dateien tragen die jeweilige App-Version in ihrer URL, damit Browser nach einem Update kein altes JavaScript oder Stylesheet weiterverwenden. Die Versionsnummer wird außerdem am Seitenende angezeigt.

## Entwicklung und Tests

Node.js 22 oder neuer und eine PostgreSQL-Datenbank:

```bash
npm ci
DATABASE_URL=postgresql://... npm run migrate
DATABASE_URL=postgresql://... PUBLIC_URL=http://localhost:3000 npm start
npm test
```

Für den PostgreSQL-Integrationstest eine **separate Testdatenbank** zuerst migrieren und `TEST_DATABASE_URL` setzen. Der Test legt darin temporäre Benutzer an und löscht sie anschließend. Der Test belegt nicht, dass die Anmeldung bei echten externen Anbietern funktioniert.

```bash
DATABASE_URL=postgresql://... npm run migrate
TEST_DATABASE_URL=postgresql://... npm test
```

Der SMTP-Integrationstest verwendet einen lokalen TLS-Testserver und wird nur mit `TEST_SMTP_CERT` und `TEST_SMTP_KEY` zusätzlich ausgeführt. Das Testzertifikat muss für `127.0.0.1` gültig sein. Er prüft den Bestätigungsablauf ohne einen externen Mailanbieter; die tatsächliche SMTP-Konfiguration muss beim Deployment separat getestet werden.

Für lokalen HTTP-Betrieb akzeptiert `PUBLIC_URL` nur `localhost` oder `127.0.0.1`; außerhalb davon ist HTTPS erforderlich. `PUBLIC_URL` muss exakt zum im Browser verwendeten Origin passen.
