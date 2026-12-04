# Entwässerungsberechnung – Überflutungsnachweis DIN 1986-100 (14.9)

Browser-App ohne Build-Schritt (HTML/CSS/JS). Enthält:

- Gl. (19) Innendruck in Regenwasserleitungen bei Überlastung (Druckverlauf, Reibungsgefälle R nach Prandtl-Colebrook oder manuell)
- Gl. (20)/(21) Überflutungsnachweis, zurückzuhaltende Regenwassermenge
- Gl. (22) Regenrückhalteraum bei Einleitungsbeschränkung (einfaches Verfahren nach DWA-A 117)
- Blockregen-Abflusssimulation: anfallendes, abfließendes und zurückzuhaltendes Volumen über die Zeit (PNG-Export)
- Regenspenden r(D,T) werden vom Anwender eingegeben (KOSTRA-DWD-2010, obere Bereichsgrenze), Import/Export als JSON, Einfügen aus Excel

## Hosting über GitHub Pages
1. Neues Repository anlegen, `index.html`, `style.css`, `app.js` ins Hauptverzeichnis hochladen.
2. Settings → Pages → Source: *Deploy from a branch* → Branch `main`, Ordner `/ (root)`.
3. Aufruf unter `https://<benutzer>.github.io/<repository>/`.

Hinweis: Die Schaltfläche „Platzhalter-Werte“ erzeugt eine Modellkurve und keine KOSTRA-Werte. Nicht für Nachweise verwenden.
