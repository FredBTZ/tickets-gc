// Configuration du téléphone transmise par Gestion de comptes (QR code ou lien).
// Contenu : <adresse du site>#config&code=XXXX-XXXX-XXXX-XXXX&service=<adresse /exec encodée>
// Le fragment (après #) n'est jamais envoyé au serveur du site. Module sans DOM : testé sous Node.
import { normaliserCode } from './format.js';

export const MOTIF_SERVICE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

/** Fragment « #config&code=…&service=… » → {code, service} ; null si ce n'est pas une configuration. Lève une erreur si elle est invalide. */
export function lireFragment(fragment) {
  const texte = String(fragment ?? '').replace(/^#/, '');
  const parametres = new URLSearchParams(texte);
  if (!parametres.has('config')) return null;
  const code = normaliserCode(parametres.get('code'));
  const service = (parametres.get('service') ?? '').trim();
  if (!code) throw new Error('QR code incomplet : code d\'appairage absent ou invalide.');
  if (!MOTIF_SERVICE.test(service)) throw new Error('QR code incomplet : adresse du service d\'envoi absente ou invalide. Renseignez-la dans Gestion de comptes (Mobile… → Paramètres).');
  return { code: code.match(/.{4}/g).join('-'), service };
}

/** Texte lu dans un QR code (lien complet) → {code, service}. */
export function lireContenuQr(texte) {
  const t = String(texte ?? '').trim();
  const diese = t.indexOf('#');
  const resultat = diese >= 0 ? lireFragment(t.slice(diese)) : null;
  if (!resultat) throw new Error('Ce QR code ne vient pas de Gestion de comptes (Mobile… → Paramètres → QR code du téléphone).');
  return resultat;
}
