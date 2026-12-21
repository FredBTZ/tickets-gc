/**
 * Tickets GC – service d'envoi (Google Apps Script), installé dans le compte Gmail DÉDIÉ.
 * Reçoit les dépenses du téléphone, vérifie leur signature (code d'appairage) et les envoie par mail
 * à la boîte relevée par Gestion de comptes. Aucun mot de passe : le script agit au nom du compte.
 *
 * Propriétés du script (Paramètres du projet → Propriétés du script) :
 *   CODE_APPAIRAGE : le code affiché dans Gestion de comptes (bouton « Mobile… » → Paramètres)   [obligatoire]
 *   DESTINATAIRE   : adresse qui reçoit les mails (par défaut : l'adresse de ce compte)            [facultatif]
 *
 * Déploiement : Déployer → Nouveau déploiement → Application Web ; Exécuter en tant que « Moi » ;
 * Accès « Tout le monde ». Après une modification : Gérer les déploiements → crayon → Nouvelle version
 * (l'adresse /exec ne change pas).
 */
var NOM_FORMAT = 'GestionComptes-Mobile';
var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function doGet() {
  return repondre({ ok: true, service: 'Tickets GC', version: 1 });
}

function doPost(e) {
  try {
    var requete = JSON.parse(e.postData.contents);
    var code = normaliserCode(PropertiesService.getScriptProperties().getProperty('CODE_APPAIRAGE'));
    if (!code) throw new Error("Service non configuré : propriété CODE_APPAIRAGE absente ou invalide.");

    if (requete.action === 'tester') {
      verifierSignature('test:' + requete.horodatage, requete.signature, code);
      return repondre({ ok: true, destinataire: destinataire(), quota: MailApp.getRemainingDailyQuota() });
    }
    if (requete.action !== 'envoyer') throw new Error('Action inconnue.');

    var enveloppe = JSON.parse(requete.enveloppe);
    if (enveloppe.format !== NOM_FORMAT) throw new Error('Format inconnu.');
    verifierSignature(enveloppe.donnees, enveloppe.signature, code);
    if (!/^GC-mobile_[A-Za-z0-9_\-]{1,80}\.txt$/.test(requete.fichierDonnees)) throw new Error('Nom de fichier de données invalide.');
    var donnees = JSON.parse(enveloppe.donnees);

    var pieces = [Utilities.newBlob(requete.enveloppe, 'text/plain', requete.fichierDonnees)];
    (requete.photos || []).forEach(function (p) {
      if (!/^[A-Za-z0-9_.\-]{1,120}\.(jpg|jpeg|png)$/i.test(p.nom)) throw new Error('Nom de photo invalide : ' + p.nom);
      pieces.push(Utilities.newBlob(Utilities.base64Decode(p.base64), /\.png$/i.test(p.nom) ? 'image/png' : 'image/jpeg', p.nom));
    });

    var lignes = donnees.depenses.map(function (d) {
      return d.date.split('-').reverse().join('/') + ' – ' + d.libelle + ' – ' + d.montant.replace('.', ',') + ' €' +
             (d.pieces && d.pieces.length ? ' (' + d.pieces.length + ' photo(s))' : '');
    });
    MailApp.sendEmail({
      to: destinataire(),
      subject: '[' + NOM_FORMAT + '] ' + donnees.appareil + ' – ' + donnees.depenses.length + ' dépense(s)',
      body: 'Envoi automatique de l\'application Tickets GC (ne pas répondre).\n' +
            'Ce mail est relevé puis supprimé par Gestion de comptes.\n\n' + lignes.join('\n'),
      name: 'Tickets GC – ' + donnees.appareil,
      attachments: pieces,
    });
    return repondre({ ok: true, depenses: donnees.depenses.length });
  } catch (err) {
    return repondre({ ok: false, erreur: String(err && err.message || err) });
  }
}

function verifierSignature(message, signature, code) {
  var attendue = Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(message), code, Utilities.Charset.UTF_8));
  if (attendue !== signature)
    throw new Error("Signature invalide : le code d'appairage du téléphone ne correspond pas à celui du service.");
}

function normaliserCode(code) {
  var n = String(code || '').replace(/[\s-]/g, '').toUpperCase();
  if (n.length !== 16) return null;
  for (var i = 0; i < n.length; i++) if (ALPHABET.indexOf(n.charAt(i)) < 0) return null;
  return n;
}

function destinataire() {
  return PropertiesService.getScriptProperties().getProperty('DESTINATAIRE') || Session.getEffectiveUser().getEmail();
}

function repondre(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

/** À exécuter une fois depuis l'éditeur (bouton Exécuter) : déclenche l'autorisation d'envoyer des mails. */
function autoriser() {
  Logger.log('Mails restants aujourd\'hui : ' + MailApp.getRemainingDailyQuota() + ' ; destinataire : ' + destinataire());
}
