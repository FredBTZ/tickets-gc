# Tickets GC – contexte pour Claude

PWA (HTML/CSS/JS modules, sans build) d'envoi de dépenses vers l'appli de bureau `..\ApplicationBancaire` (réception : `src/GestionComptes.Core/Mobile/`).
L'utilisateur échange en français et souhaite qu'on lui explique ce qui est fait. Architecture et mise en service : `README.md` (lire par section).

## Fichiers
- `js/app.js` (vues, envoi par lots, réglages localStorage `gc.*`) · `js/format.js` (enveloppe signée, partagée avec `FormatMobile.cs`) · `js/stockage.js` (IndexedDB) · `js/photos.js`
- `js/configuration.js` (lien/QR `#config&code=…&service=…`, partagé avec `Mobile/ConfigurationTelephone.cs`) · `js/qr.js` (décodage : BarcodeDetector sinon `js/vendor/jsQR.js`, tiers, ne pas modifier)
- `sw.js` (cache hors ligne : liste FICHIERS à tenir à jour) · `manifest.webmanifest` · `aide.html` (notice téléphone) · `mise-en-service.html` (notice ordinateur, bouton « Copier le script ») · `apps-script/Code.gs` (service d'envoi Google, aussi copié dans le package de l'appli de bureau)

## Règles
- Toute modification publiée : augmenter `VERSION` (sw.js) **et** `VERSION_APP` (app.js) ensemble ; nouveau fichier → l'ajouter à FICHIERS.
- Format `GestionComptes-Mobile` v1 : changer JS, `Code.gs` et `FormatMobile.cs` ensemble ; test croisé de signature des deux côtés.
- Aucun secret dans ce dépôt (public sur GitHub Pages). Le code d'appairage n'est que dans les téléphones, la propriété du script et l'appli de bureau.
- Push GitHub / redéploiement Apps Script : seulement à la demande de l'utilisateur.
- CSS : `[hidden]` doit rester prioritaire (`display:none !important`).

## Commandes
- `node --test tests/` · `node outils/essai_navigateur.mjs <photo.jpg> <dossier_captures> [qr.png]` (Edge headless, mobile simulé, envoi intercepté ; qr.png produit côté C# par le test `ConfigurationTelephoneTests` avec `GC_QR_SORTIE=<chemin>`)
