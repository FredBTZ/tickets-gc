// Format des envois vers Gestion de comptes (équivalent de FormatMobile.cs côté desktop).
// Enveloppe : {"format":"GestionComptes-Mobile","version":1,"donnees":"<JSON en texte>","signature":"<base64>"}
// signature = HMAC-SHA256(clé = code d'appairage normalisé (UTF-8), message = donnees (UTF-8)).
// Module sans dépendance au DOM : utilisable dans le navigateur et sous Node (tests).

export const NOM_FORMAT = 'GestionComptes-Mobile';
export const VERSION_FORMAT = 1;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const encodeur = new TextEncoder();

/** Majuscules, sans espaces ni tirets ; null si invalide (16 caractères de l'alphabet). */
export function normaliserCode(code) {
  const n = String(code ?? '').replace(/[\s-]/g, '').toUpperCase();
  return n.length === 16 && [...n].every(c => ALPHABET.includes(c)) ? n : null;
}

/** "12,5" / "12.50" / "1 250,00 €" → "12.50" ; null si invalide ou ≤ 0. */
export function normaliserMontant(texte) {
  const t = String(texte ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return null;
  const valeur = Number(t);
  return valeur > 0 ? valeur.toFixed(2) : null;
}

function base64(octets) {
  let s = '';
  for (const o of new Uint8Array(octets)) s += String.fromCharCode(o);
  return btoa(s);
}

export async function sha256Hex(arrayBuffer) {
  const h = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return [...new Uint8Array(h)].map(o => o.toString(16).padStart(2, '0')).join('');
}

export async function signer(donnees, code) {
  const n = normaliserCode(code);
  if (!n) throw new Error("Code d'appairage invalide.");
  const cle = await crypto.subtle.importKey('raw', encodeur.encode(n), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64(await crypto.subtle.sign('HMAC', cle, encodeur.encode(donnees)));
}

/**
 * Construit le fichier de données signé pour une liste de dépenses.
 * depenses : [{id, date:'aaaa-mm-jj', libelle, montant:'12.50', mode, commentaire, pieces:[{fichier, type, duree_valeur, duree_unite, description, sha256}]}]
 */
export async function construireEnveloppe({ idEnvoi, appareil, creeLe, depenses }, code) {
  const donnees = JSON.stringify({
    envoi: idEnvoi,
    appareil,
    cree_le: creeLe,
    depenses: depenses.map(d => ({
      id: d.id, date: d.date, libelle: d.libelle, montant: d.montant, mode: d.mode, commentaire: d.commentaire || null,
      pieces: (d.pieces || []).map(p => ({
        fichier: p.fichier, type: p.type, duree_valeur: p.duree_valeur, duree_unite: p.duree_unite,
        description: p.description || null, sha256: p.sha256,
      })),
    })),
  });
  const signature = await signer(donnees, code);
  return JSON.stringify({ format: NOM_FORMAT, version: VERSION_FORMAT, donnees, signature });
}

/** Nom du fichier de données joint au mail : reconnu par le desktop (préfixe GC-mobile_). */
export function nomFichierDonnees(idEnvoi, date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `GC-mobile_${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}_${idEnvoi.slice(0, 8)}.txt`;
}

/** Date/heure locale ISO 8601 avec décalage (ex. 2026-12-21T15:04:05+01:00). */
export function horodatageLocal(date = new Date()) {
  const p = n => String(Math.abs(n)).padStart(2, '0');
  const dec = -date.getTimezoneOffset();
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}` +
         `${dec >= 0 ? '+' : '-'}${p(Math.trunc(dec / 60))}:${p(dec % 60)}`;
}
