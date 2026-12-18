JUU'S READING JOURNAL — QUELLCODE

Diese Dateien stammen aus der veröffentlichten Version mit Lese- und
Schreibtracker. Persönliche Lese- oder Schreibeinträge sind nicht enthalten.

DATEIEN
index.html     Oberfläche und Formulare
style.css      Design, Dark/Light Mode und mobile Layouts
app.js         Lesetracker, Statistiken, Einstellungen, Backup
writing.js     Schreibtracker, Projekte und Schreibstatistiken

LOKAL STARTEN
1. ZIP entpacken und alle vier Dateien gemeinsam in einem Ordner lassen.
2. Auf dem Computer in diesem Ordner ein Terminal öffnen.
3. python3 -m http.server 8000 ausführen (Python 3 erforderlich).
4. Im Browser http://localhost:8000 öffnen.
Alternativ können die vier Dateien gemeinsam auf einen eigenen statischen
Webhost hochgeladen werden. Die App braucht keine externe API und kein
ChatGPT-Login, wenn sie außerhalb von ChatGPT Sites betrieben wird.

DATEN ÜBERNEHMEN
Auf der bisherigen Website unter Backup & Export → Alle Einträge sichern
(JSON) ein Backup herunterladen. In der lokal oder anderswo betriebenen App
unter Backup & Export → Backup importieren die JSON-Datei auswählen.
Einträge werden in diesem Browser gespeichert; sie werden nicht automatisch
zwischen verschiedenen Domains, Browsern oder Geräten synchronisiert.

Die separate HTML-Einzeldatei enthält dieselbe Oberfläche und Logik in einer
Datei. Sie lässt sich auf einem Computer direkt öffnen; manche Browser
beschränken dort den lokalen Speicher. Zuverlässiger ist ein lokaler
Webserver oder statisches Webhosting. Auf iPhones kann die Dateien-Vorschau
JavaScript unter Umständen nicht ausführen.

Regelmäßig JSON-Backups erstellen, insbesondere vor einem Browserwechsel.
