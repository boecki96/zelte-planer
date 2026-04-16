# Leitstand Online – einfache Version

Diese Version ist bewusst einfach gehalten:
- läuft direkt als statische Website
- speichert Daten lokal im Browser (LocalStorage)
- mobil nutzbar auf dem iPhone
- Adresssuche über Nominatim/OpenStreetMap direkt im Browser
- Karte mit Leaflet/OpenStreetMap

## Lokal testen

```bash
npm install
npm start
```

Dann im Browser `http://localhost:3000` öffnen.

## Render Deploy

1. Repository bei GitHub anlegen und alle Dateien hochladen.
2. Bei Render `New +` → `Static Site` wählen.
3. Repo verbinden.
4. Build Command leer lassen.
5. Publish Directory: `public`
6. Deploy klicken.

## Hinweise
- Daten liegen nur lokal im Browser des jeweiligen Geräts.
- Für gemeinsame Nutzung auf mehreren Geräten braucht die nächste Version ein Backend / Datenbank.
