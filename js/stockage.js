// Dépenses gardées sur le téléphone (IndexedDB, photos comprises) jusqu'à leur envoi.
// Dépense : {id, date, libelle, montant, mode, commentaire, pieces:[{fichier, type, duree_valeur, duree_unite, description, sha256, blob}],
//            statut:'a_envoyer'|'envoyee', cree_le, envoyee_le, erreur:{message, le}|null}
// Les photos sont gardées après l'envoi (renvoi possible) jusqu'à l'effacement de l'historique (en entier ou par sélection) ou 30 jours.

const NOM_BASE = 'tickets-gc';
const MAGASIN = 'depenses';
let ouverture = null;

function ouvrir() {
  ouverture ??= new Promise((resoudre, rejeter) => {
    const req = indexedDB.open(NOM_BASE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(MAGASIN, { keyPath: 'id' });
    req.onsuccess = () => resoudre(req.result);
    req.onerror = () => rejeter(req.error);
  });
  return ouverture;
}

async function transaction(mode, action) {
  const base = await ouvrir();
  return new Promise((resoudre, rejeter) => {
    const tx = base.transaction(MAGASIN, mode);
    const req = action(tx.objectStore(MAGASIN));
    tx.oncomplete = () => resoudre(req?.result);
    tx.onerror = () => rejeter(tx.error);
    tx.onabort = () => rejeter(tx.error ?? new Error('Enregistrement interrompu (mémoire du téléphone pleine ?).'));
  });
}

export async function lister() {
  const liste = await transaction('readonly', m => m.getAll());
  return liste.sort((a, b) => (b.date + b.cree_le).localeCompare(a.date + a.cree_le));
}

export const obtenir = id => transaction('readonly', m => m.get(id));
export const enregistrer = depense => transaction('readwrite', m => m.put(depense));
export const supprimer = id => transaction('readwrite', m => m.delete(id));

/** Demande au navigateur de ne pas effacer les données en cas de manque de place (si possible). */
export async function demanderPersistance() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); }
  catch { /* sans conséquence */ }
}
