# Tickets GC – application mobile d'envoi de dépenses

Application web installable (PWA) sur Android et iPhone. Elle sert à saisir une dépense et à photographier son ticket ou sa garantie, puis l'envoie automatiquement à l'application de bureau **Gestion de comptes** (dossier `ApplicationBancaire`).

- **Aucun compte Apple, aucun Mac, aucune boutique d'applications.** Un seul code pour les deux plateformes.
- **Mises à jour automatiques** : on publie le site, les téléphones prennent la nouvelle version.
- **Saisies conservées sur le téléphone** (IndexedDB) tant qu'elles ne sont pas envoyées, avec renvoi automatique au retour du réseau.
- **Aucun secret dans le téléphone ni sur le site.** Le téléphone ne connaît que le code d'appairage, qui sert à signer les envois.

La notice pour les utilisateurs du téléphone se trouve dans [aide.html](aide.html). Elle est aussi accessible depuis l'application.
La notice de mise en service, à lire sur l'ordinateur, est [mise-en-service.html](mise-en-service.html). Gestion de comptes l'ouvre par *Mobile… → Paramètres → Notice de mise en service…*. Elle fournit aussi le script Google à copier.

**Plusieurs foyers indépendants.** Seul ce site est commun. Chaque installation de Gestion de comptes a sa boîte Gmail, son service Apps Script (`/exec`) et son code d'appairage. Le site ne stocke rien et ne voit pas passer les dépenses.

## Fonctionnement

```
Téléphone (PWA sur GitHub Pages)
   │  POST https://script.google.com/…/exec   (données + photos, signées HMAC-SHA256 avec le code d'appairage)
   ▼
Google Apps Script (dans le compte Gmail dédié) : vérifie la signature, envoie le mail
   │  Sujet « [GestionComptes-Mobile] <téléphone> – n dépense(s) »
   │  Pièces jointes : GC-mobile_<horodatage>.txt + photos GC_<id>_<n>.jpg
   ▼
Boîte Gmail dédiée ──IMAP──► Gestion de comptes (bouton « Mobile… »)
   - vérifie de nouveau la signature et l'empreinte de chaque photo ;
   - place les dépenses dans « Dépenses reçues », à valider dans un compte ;
   - inscrit chaque réception dans l'historique (expéditeur, téléphone, montant, date) ;
   - supprime définitivement TOUS les mails relevés, y compris ceux d'autres expéditeurs.
```

Un mail qui n'est pas au format, ou dont la signature est fausse, est inscrit « IGNORÉE » ou « REFUSÉE » dans l'historique, puis supprimé.

## Mise en service (à faire une seule fois)

### 1. Compte Gmail dédié

1. Créez un compte Gmail **uniquement pour cet usage**, par exemple `tickets.famille.xxx@gmail.com`. Tous ses mails seront supprimés à chaque relevé.
2. Activez la **validation en deux étapes** : Compte Google → Sécurité.
3. Créez un **mot de passe d'application** : Compte Google → Sécurité → Mots de passe des applications, nom « Gestion de comptes ». Notez les 16 lettres.
4. IMAP est actif par défaut sur Gmail. Sinon : Gmail → ⚙ → Voir tous les paramètres → Transfert et POP/IMAP → Activer IMAP.

### 2. Gestion de comptes (ordinateur)

La base doit être en **version 7** (script `database\mettre_a_jour_base.ps1`).

1. Ouvrez le bouton **Mobile…**, onglet **Paramètres**.
2. Renseignez :
   - serveur `imap.gmail.com`, port `993` ;
   - l'adresse Gmail dédiée ;
   - le mot de passe d'application. Il est chiffré par Windows (DPAPI) et ne quitte pas l'ordinateur.
3. Cliquez sur **Générer** pour créer le code d'appairage, puis **Copier**.
4. Cliquez sur **Tester**, puis **Enregistrer**.

### 3. Service d'envoi (Google Apps Script)

1. Connecté au compte Gmail dédié, ouvrez https://script.google.com, puis **Nouveau projet**. Nommez-le « Tickets GC ».
2. Remplacez le contenu de `Code.gs` par celui de [apps-script/Code.gs](apps-script/Code.gs), puis enregistrez. Le bouton « Copier le script » de [mise-en-service.html](mise-en-service.html) le copie directement. Le fichier est aussi livré dans le package d'installation de Gestion de comptes (`TicketsGC\Code.gs`).
3. Ouvrez **Paramètres du projet** (roue dentée), puis **Propriétés du script**, et ajoutez :
   - `CODE_APPAIRAGE` = le code copié à l'étape 2 ;
   - `DESTINATAIRE` (facultatif) : par défaut, les mails partent vers le compte lui-même, ce qui est le cas normal.
4. Dans l'éditeur, choisissez la fonction `autoriser` puis **Exécuter**. Acceptez les autorisations : envoi de mails en votre nom.
   - Google affiche « Application non validée » : cliquez sur **Paramètres avancés**, puis **Accéder à Tickets GC**.
   - C'est normal pour un script personnel.
5. **Déployer → Nouveau déploiement**, type **Application Web**, avec ces réglages :
   - Exécuter en tant que : **Moi**.
   - Qui a accès : **Tout le monde**. L'adresse n'accepte que des envois signés avec le code d'appairage.
6. Copiez l'**URL de l'application Web**. Elle se termine par `/exec`.

Après une modification de `Code.gs` : **Gérer les déploiements → ✏️ → Version : Nouvelle version → Déployer**. L'adresse `/exec` ne change pas.

Changer le code d'appairage demande de le modifier à trois endroits : dans Gestion de comptes, dans la propriété `CODE_APPAIRAGE`, et dans chaque téléphone.

### 4. Publication du site (GitHub Pages)

1. Créez un compte sur https://github.com, puis un dépôt **public** nommé par exemple `tickets-gc`. GitHub Pages gratuit exige un dépôt public : le code est visible, mais il ne contient aucun secret.
2. Envoyez-y le contenu de ce dossier :
   ```
   git remote add origin https://github.com/<compte>/tickets-gc.git
   git push -u origin main
   ```
3. Sur GitHub, ouvrez **Settings → Pages**, choisissez **Source : Deploy from a branch**, puis la **branche `main`** et le dossier **`/ (root)`**.
4. Après une à deux minutes, le site est disponible à `https://<compte>.github.io/tickets-gc/`.

Ensuite, collez l'URL `/exec` dans Gestion de comptes (*Mobile… → Paramètres → Adresse du service*) et enregistrez. Chaque téléphone suit [aide.html](aide.html). Pour l'installer, le bouton **QR code du téléphone…** affiche un QR code qui contient le code d'appairage et l'URL :
- sur Android, l'appareil photo ouvre le site déjà réglé ;
- sur un téléphone où l'application est installée : *⚙ → Scanner le QR code de l'ordinateur*.

### Lien de configuration (QR code)

```
https://<compte>.github.io/tickets-gc/#config&code=K7QM-3XPA-9RTB-HC4W&service=<URL /exec encodée>
```

- Le fragment (`#…`) n'est jamais transmis au serveur. L'application le lit puis l'efface de l'adresse.
- Le lien est produit par `ConfigurationTelephone.Lien` (C#) et lu par `js/configuration.js`. Un vecteur de test commun vérifie que les deux côtés restent d'accord.
- Le bouton « Scanner » ouvre un viseur en direct (caméra, `getUserMedia`) qui lit le QR code tout seul. Le lien « ou choisir une photo du QR code » sert de secours.
- Le QR code est décodé dans le téléphone. Le décodeur du navigateur (BarcodeDetector) est utilisé s'il existe. Sinon, c'est `js/vendor/jsQR.js` (jsQR 1.4.0, licence Apache-2.0), chargé seulement au moment du scan.

## Publier une nouvelle version

1. Augmentez **en même temps** `VERSION` dans `sw.js` et `VERSION_APP` dans `js/app.js`, par exemple `1.0.1`.
2. Lancez les tests (ci-dessous), puis faites `git commit` et `git push`.
3. Les téléphones chargent la nouvelle version à la prochaine ouverture avec du réseau.

Le format des données (`version: 1` dans l'enveloppe) est partagé avec `GestionComptes.Core/Mobile/FormatMobile.cs`. Toute modification doit être faite des deux côtés.

## Tests

| Commande | Contrôle |
|---|---|
| `node --test tests/` | format et signature (comparés à C#), service Apps Script simulé |
| `node outils/essai_navigateur.mjs <photo.jpg> <dossier_captures> [qr.png]` | Edge sans fenêtre, en téléphone simulé. Contrôle les réglages, la saisie hors connexion avec photo et l'envoi automatique au retour du réseau (intercepté avant Google). Contrôle aussi les erreurs, le renvoi et l'historique. Contrôle enfin le scan d'un QR code produit par Gestion de comptes et le lien de configuration. Produit des captures d'écran. |

## Limites

- Gmail gratuit : environ **100 mails par jour** envoyés par le script, et 25 Mo par mail. L'application regroupe au plus 20 dépenses et 12 Mo par envoi.
- Photos réduites à 1800 px (environ 100 à 400 Ko). Elles restent sur le téléphone après l'envoi (renvoi possible) jusqu'à « Effacer l'historique », leur suppression par « Sélectionner » ou 30 jours.
- Envoi refusé ou impossible : dépense marquée en erreur (encadrée en rouge, motif affiché) jusqu'au prochain envoi réussi. Renvoi d'une dépense envoyée : même identifiant, donc reconnu comme doublon par Gestion de comptes s'il était déjà arrivé.
- iPhone : installation uniquement depuis **Safari**. Les données de l'application installée sont séparées de celles de Safari.
