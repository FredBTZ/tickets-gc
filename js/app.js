// Tickets GC : saisie des dépenses + photos, conservation sur le téléphone, envoi au service Google (Apps Script)
// qui les transmet par mail à la boîte relevée par Gestion de comptes.
import { normaliserCode, normaliserMontant, sha256Hex, signer, construireEnveloppe, nomFichierDonnees, horodatageLocal } from './format.js';
import { lister, obtenir, enregistrer, supprimer, demanderPersistance } from './stockage.js';
import { compresser, enBase64 } from './photos.js';

export const VERSION_APP = '1.0.0';            // à augmenter avec VERSION dans sw.js à chaque publication
const JOURS_CONSERVATION_ENVOYEES = 30;
const MAX_DEPENSES_PAR_ENVOI = 20;
const MAX_OCTETS_PAR_ENVOI = 12 * 1024 * 1024;  // photos (avant base64) par requête
const DUREES_PAR_DEFAUT = { TICKET: [1, 'ANNEE'], GARANTIE: [2, 'ANNEE'] };
const LIBELLES_MODE = { CARTE_BANCAIRE: 'Carte', ESPECES: 'Espèces', CHEQUE: 'Chèque', VIREMENT: 'Virement', PRELEVEMENT: 'Prélèvement', AUTRE: 'Autre' };

const $ = id => document.getElementById(id);
const euros = m => Number(m).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const dateFr = iso => iso.split('-').reverse().join('/');
const aujourdhui = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const nouvelId = () => crypto.randomUUID?.() ??
  ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

// ------------------------------------------------------------------ Réglages
const reglages = {
  get appareil() { return localStorage.getItem('gc.appareil') ?? ''; },
  get code() { return localStorage.getItem('gc.code') ?? ''; },
  get url() { return localStorage.getItem('gc.url') ?? ''; },
  get complets() { return this.appareil && normaliserCode(this.code) && /^https:\/\//.test(this.url); },
  enregistrer(appareil, code, url) {
    localStorage.setItem('gc.appareil', appareil); localStorage.setItem('gc.code', code); localStorage.setItem('gc.url', url);
  },
};

// ------------------------------------------------------------------ Navigation
let vueCourante = 'liste';
let saisie = null;   // dépense en cours d'édition : {id, existante, pieces:[{..., blob, url}]}

function afficher(vue) {
  vueCourante = vue;
  for (const v of ['liste', 'saisie', 'reglages']) $('vue-' + v).hidden = v !== vue;
  $('retour').hidden = vue === 'liste';
  $('ouvrir-reglages').hidden = vue !== 'liste';
  $('titre').textContent = { liste: 'Tickets GC', saisie: saisie?.existante ? 'Modifier la dépense' : 'Nouvelle dépense', reglages: 'Réglages' }[vue];
  window.scrollTo(0, 0);
  if (vue === 'liste') rafraichirListe();
}

function bandeau(texte) {
  $('bandeau').textContent = texte ?? '';
  $('bandeau').hidden = !texte;
}

function etatEnvoi(texte, classe = '') {
  $('etat-envoi').textContent = texte;
  $('etat-envoi').className = 'etat ' + classe;
}

// ------------------------------------------------------------------ Liste
async function rafraichirListe() {
  const toutes = await lister();
  const attente = toutes.filter(d => d.statut === 'a_envoyer');
  const envoyees = toutes.filter(d => d.statut === 'envoyee');
  remplir($('liste-attente'), attente, true);
  remplir($('liste-envoyees'), envoyees, false);
  $('vide-attente').hidden = attente.length > 0;
  $('vide-envoyees').hidden = envoyees.length > 0;
  $('titre-attente').textContent = attente.length ? `À envoyer (${attente.length})` : 'À envoyer';
  $('envoyer').hidden = attente.length === 0;
  if (!reglages.complets) bandeau('Commencez par les réglages (⚙ en haut à droite) : nom du téléphone, code d\'appairage et adresse du service d\'envoi.');
  else if (!$('bandeau').dataset.miseAJour) bandeau(null);
  const libelles = [...new Set(toutes.map(d => d.libelle))].slice(0, 50);
  $('libelles').replaceChildren(...libelles.map(l => Object.assign(document.createElement('option'), { value: l })));
}

function remplir(ul, depenses, modifiables) {
  ul.replaceChildren(...depenses.map(d => {
    const li = $('modele-depense').content.firstElementChild.cloneNode(true);
    li.querySelector('.libelle').textContent = d.libelle;
    li.querySelector('.montant').textContent = euros(d.montant);
    const photos = d.pieces.length ? ` · ${d.pieces.length} photo(s)` : '';
    const envoi = d.envoyee_le ? ` · envoyée le ${new Date(d.envoyee_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : '';
    li.querySelector('.details').textContent = `${dateFr(d.date)} · ${LIBELLES_MODE[d.mode] ?? d.mode}${photos}${envoi}`;
    if (modifiables) { li.classList.add('cliquable'); li.addEventListener('click', () => ouvrirSaisie(d.id)); }
    return li;
  }));
}

// ------------------------------------------------------------------ Saisie
async function ouvrirSaisie(id) {
  libererVignettes();
  const existante = id ? await obtenir(id) : null;
  saisie = {
    id: existante?.id ?? nouvelId(), existante: !!existante,
    pieces: (existante?.pieces ?? []).map(p => ({ ...p, url: URL.createObjectURL(p.blob) })),
  };
  $('date').value = existante?.date ?? aujourdhui();
  $('libelle').value = existante?.libelle ?? '';
  $('montant').value = existante ? existante.montant.replace('.', ',') : '';
  $('mode').value = existante?.mode ?? localStorage.getItem('gc.dernierMode') ?? 'CARTE_BANCAIRE';
  $('commentaire').value = existante?.commentaire ?? '';
  $('supprimer').hidden = !existante;
  $('erreur-saisie').hidden = true;
  $('enregistrer').textContent = navigator.onLine ? 'Enregistrer et envoyer' : 'Enregistrer (envoi au retour du réseau)';
  afficherPhotos();
  afficher('saisie');
  if (!existante) $('libelle').focus();
}

function libererVignettes() { saisie?.pieces.forEach(p => URL.revokeObjectURL(p.url)); }

function afficherPhotos() {
  $('liste-photos').replaceChildren(...saisie.pieces.map((p, i) => {
    const li = $('modele-photo').content.firstElementChild.cloneNode(true);
    li.querySelector('img').src = p.url;
    const type = li.querySelector('.type'), valeur = li.querySelector('.duree-valeur'), unite = li.querySelector('.duree-unite');
    type.value = p.type; valeur.value = p.duree_valeur; unite.value = p.duree_unite;
    li.querySelector('.description').value = p.description ?? '';
    type.addEventListener('change', () => {
      p.type = type.value;
      [p.duree_valeur, p.duree_unite] = DUREES_PAR_DEFAUT[p.type];
      valeur.value = p.duree_valeur; unite.value = p.duree_unite;
    });
    valeur.addEventListener('change', () => { p.duree_valeur = Number(valeur.value); });
    unite.addEventListener('change', () => { p.duree_unite = unite.value; });
    li.querySelector('.description').addEventListener('input', e => { p.description = e.target.value; });
    li.querySelector('.retirer').addEventListener('click', () => {
      URL.revokeObjectURL(p.url); saisie.pieces.splice(i, 1); afficherPhotos();
    });
    return li;
  }));
}

async function ajouterPhotos(fichiers) {
  for (const f of fichiers) {
    if (saisie.pieces.length >= 10) { erreurSaisie('10 photos au maximum par dépense.'); break; }
    try {
      const blob = await compresser(f);
      const [duree_valeur, duree_unite] = DUREES_PAR_DEFAUT.TICKET;
      saisie.pieces.push({ type: 'TICKET', duree_valeur, duree_unite, description: '', blob, url: URL.createObjectURL(blob) });
    } catch (e) { erreurSaisie(e.message); }
  }
  afficherPhotos();
}

function erreurSaisie(texte) {
  $('erreur-saisie').textContent = texte;
  $('erreur-saisie').hidden = !texte;
  if (texte) $('erreur-saisie').scrollIntoView({ block: 'center' });
}

async function enregistrerSaisie(evenement) {
  evenement.preventDefault();
  const libelle = $('libelle').value.trim();
  const montant = normaliserMontant($('montant').value);
  const date = $('date').value;
  if (!date) return erreurSaisie('La date est obligatoire.');
  if (!libelle) return erreurSaisie('Le libellé est obligatoire.');
  if (!montant) return erreurSaisie('Montant invalide (exemple : 12,50).');
  for (const p of saisie.pieces)
    if (!(p.duree_valeur >= 1 && p.duree_valeur <= 999)) return erreurSaisie('Durée de conservation : de 1 à 999.');

  const prefixe = saisie.id.replace(/-/g, '').slice(0, 8);
  const pieces = [];
  for (const [i, p] of saisie.pieces.entries())
    pieces.push({
      fichier: `GC_${prefixe}_${i + 1}.jpg`, type: p.type, duree_valeur: p.duree_valeur, duree_unite: p.duree_unite,
      description: (p.description ?? '').trim().slice(0, 300) || null, sha256: await sha256Hex(await p.blob.arrayBuffer()), blob: p.blob,
    });
  const existante = saisie.existante ? await obtenir(saisie.id) : null;
  await enregistrer({
    id: saisie.id, date, libelle, montant, mode: $('mode').value, commentaire: $('commentaire').value.trim() || null, pieces,
    statut: 'a_envoyer', cree_le: existante?.cree_le ?? new Date().toISOString(), envoyee_le: null,
  });
  localStorage.setItem('gc.dernierMode', $('mode').value);
  libererVignettes();
  saisie = null;
  afficher('liste');
  etatEnvoi('Dépense enregistrée sur le téléphone.', 'attente');
  envoyerEnAttente();
}

async function supprimerSaisie() {
  if (!confirm('Supprimer cette dépense et ses photos du téléphone ?')) return;
  await supprimer(saisie.id);
  libererVignettes();
  saisie = null;
  afficher('liste');
}

// ------------------------------------------------------------------ Envoi
let envoiEnCours = false;

/** Envoie toutes les dépenses en attente, par lots ; sans réseau elles restent sur le téléphone. */
async function envoyerEnAttente() {
  if (envoiEnCours) return;
  const attente = (await lister()).filter(d => d.statut === 'a_envoyer').reverse();
  if (!attente.length) return;
  if (!reglages.complets) { etatEnvoi(`${attente.length} dépense(s) en attente : complétez les réglages pour les envoyer.`, 'erreur'); return; }
  if (!navigator.onLine) { etatEnvoi(`${attente.length} dépense(s) en attente : envoi automatique au retour du réseau.`, 'attente'); return; }

  envoiEnCours = true;
  $('envoyer').disabled = true;
  let envoyees = 0;
  try {
    for (const lot of decouper(attente)) {
      etatEnvoi(`Envoi en cours… (${envoyees + lot.length}/${attente.length})`, 'attente');
      await envoyerLot(lot);
      envoyees += lot.length;
    }
    etatEnvoi(`✓ ${envoyees} dépense(s) envoyée(s).`, 'ok');
  } catch (e) {
    const reste = attente.length - envoyees;
    etatEnvoi(`${reste} dépense(s) non envoyée(s) : ${e.message} Elles restent sur le téléphone ; nouvel essai automatique plus tard.`, 'erreur');
  } finally {
    envoiEnCours = false;
    $('envoyer').disabled = false;
    if (vueCourante === 'liste') rafraichirListe();
  }
}

function decouper(depenses) {
  const lots = [];
  let lot = [], taille = 0;
  for (const d of depenses) {
    const t = d.pieces.reduce((s, p) => s + (p.blob?.size ?? 0), 0);
    if (lot.length && (lot.length >= MAX_DEPENSES_PAR_ENVOI || taille + t > MAX_OCTETS_PAR_ENVOI)) { lots.push(lot); lot = []; taille = 0; }
    lot.push(d); taille += t;
  }
  if (lot.length) lots.push(lot);
  return lots;
}

async function envoyerLot(lot) {
  const idEnvoi = nouvelId();
  const enveloppe = await construireEnveloppe({ idEnvoi, appareil: reglages.appareil, creeLe: horodatageLocal(), depenses: lot }, reglages.code);
  const photos = [];
  for (const d of lot) for (const p of d.pieces) photos.push({ nom: p.fichier, base64: await enBase64(p.blob) });
  const reponse = await appelerService({ action: 'envoyer', fichierDonnees: nomFichierDonnees(idEnvoi), enveloppe, photos });
  if (!reponse.ok) throw new Error(reponse.erreur || 'Refus du service d\'envoi.');

  const maintenant = new Date().toISOString();
  for (const d of lot)   // photos supprimées du téléphone une fois envoyées (elles sont dans le mail)
    await enregistrer({ ...d, statut: 'envoyee', envoyee_le: maintenant, pieces: d.pieces.map(({ blob, ...reste }) => reste) });
}

/** POST en text/plain (requête « simple » : pas de pré-vérification CORS, compatible Apps Script). */
async function appelerService(corps) {
  let reponse;
  try {
    reponse = await fetch(reglages.url, { method: 'POST', body: JSON.stringify(corps), redirect: 'follow' });
  } catch {
    throw new Error('Service d\'envoi injoignable (réseau ?).');
  }
  if (!reponse.ok) throw new Error(`Service d'envoi en erreur (HTTP ${reponse.status}).`);
  try { return await reponse.json(); }
  catch { throw new Error('Réponse inattendue du service d\'envoi : vérifiez son adresse dans les réglages.'); }
}

async function purgerAnciennesEnvoyees() {
  const limite = Date.now() - JOURS_CONSERVATION_ENVOYEES * 86400000;
  for (const d of await lister())
    if (d.statut === 'envoyee' && Date.parse(d.envoyee_le) < limite) await supprimer(d.id);
}

// ------------------------------------------------------------------ Réglages (vue)
function ouvrirReglages() {
  $('appareil').value = reglages.appareil;
  $('code').value = reglages.code;
  $('url').value = reglages.url;
  $('erreur-reglages').hidden = true;
  afficher('reglages');
}

function lireReglages() {
  const appareil = $('appareil').value.trim();
  const code = normaliserCode($('code').value);
  const url = $('url').value.trim();
  if (!appareil) throw new Error('Indiquez un nom pour ce téléphone.');
  if (!code) throw new Error('Code d\'appairage invalide : 16 caractères, tel qu\'affiché dans Gestion de comptes.');
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url))
    throw new Error('Adresse du service invalide : elle doit commencer par https://script.google.com/macros/s/ et finir par /exec.');
  return { appareil, code: code.match(/.{4}/g).join('-'), url };
}

function erreurReglages(texte, ok = false) {
  $('erreur-reglages').textContent = texte;
  $('erreur-reglages').className = ok ? 'etat ok' : 'erreur';
  $('erreur-reglages').hidden = !texte;
}

async function tester() {
  try {
    const r = lireReglages();
    erreurReglages('Test en cours…', true);
    const horodatage = new Date().toISOString();
    reglages.enregistrer(r.appareil, r.code, r.url);
    const reponse = await appelerService({ action: 'tester', horodatage, signature: await signer('test:' + horodatage, r.code) });
    if (!reponse.ok) throw new Error(reponse.erreur || 'Refus du service.');
    erreurReglages(`✓ Service joignable et code correct. Les mails partiront vers ${reponse.destinataire}.`, true);
  } catch (e) { erreurReglages(e.message); }
}

// ------------------------------------------------------------------ Mises à jour (service worker)
function installerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let premiereInstallation = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => reg.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (premiereInstallation) { premiereInstallation = false; return; }
    if (vueCourante === 'liste') location.reload();
    else { $('bandeau').dataset.miseAJour = '1'; bandeau('Nouvelle version installée : elle sera active au prochain retour à la liste.'); }
  });
}

// ------------------------------------------------------------------ Démarrage
function demarrer() {
  $('version').textContent = 'version ' + VERSION_APP;
  $('nouvelle').addEventListener('click', () => ouvrirSaisie(null));
  $('envoyer').addEventListener('click', envoyerEnAttente);
  $('ouvrir-reglages').addEventListener('click', ouvrirReglages);
  $('retour').addEventListener('click', () => {
    if ($('bandeau').dataset.miseAJour) { location.reload(); return; }
    libererVignettes(); saisie = null; afficher('liste');
  });
  $('vue-saisie').addEventListener('submit', enregistrerSaisie);
  $('supprimer').addEventListener('click', supprimerSaisie);
  for (const id of ['photo-camera', 'photo-galerie'])
    $(id).addEventListener('change', async e => { await ajouterPhotos([...e.target.files]); e.target.value = ''; });
  $('vue-reglages').addEventListener('submit', e => {
    e.preventDefault();
    try { const r = lireReglages(); reglages.enregistrer(r.appareil, r.code, r.url); afficher('liste'); envoyerEnAttente(); }
    catch (err) { erreurReglages(err.message); }
  });
  $('tester').addEventListener('click', tester);
  window.addEventListener('online', envoyerEnAttente);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') envoyerEnAttente(); });

  installerServiceWorker();
  demanderPersistance();
  purgerAnciennesEnvoyees().then(() => { afficher('liste'); envoyerEnAttente(); });
}

demarrer();
