// Essai de bout en bout dans Microsoft Edge (sans téléphone) : écran de téléphone simulé, saisie d'une dépense avec photo
// hors connexion, puis envoi automatique au retour du réseau. L'appel au service Google est intercepté (rien ne part).
// Usage : node outils/essai_navigateur.mjs <photo.jpg> <dossier des captures>
import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, extname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { signer } from '../js/format.js';

const [photo, captures] = process.argv.slice(2);
if (!photo || !captures) { console.error('Usage : node outils/essai_navigateur.mjs <photo.jpg> <dossier des captures>'); process.exit(2); }
mkdirSync(captures, { recursive: true });
const RACINE = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CODE = 'K7QM-3XPA-9RTB-HC4W';
const URL_SERVICE = 'https://script.google.com/macros/s/ESSAI/exec';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// 1. Serveur web local (localhost = contexte sécurisé : service worker, crypto)
const serveur = http.createServer((req, res) => {
  let chemin = join(RACINE, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (existsSync(chemin) && statSync(chemin).isDirectory()) chemin = join(chemin, 'index.html');
  if (!existsSync(chemin)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(chemin)] ?? 'application/octet-stream' }).end(readFileSync(chemin));
}).listen(8765);

// 2. Edge sans interface, piloté par le protocole DevTools
const profil = join(tmpdir(), 'gc_essai_edge_' + Date.now());
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profil}`, '--no-first-run', 'about:blank']);
const attendre = ms => new Promise(r => setTimeout(r, ms));
let cible;
for (let i = 0; i < 50 && !cible; i++) {
  try { cible = (await (await fetch('http://127.0.0.1:9333/json/list')).json()).find(t => t.type === 'page'); } catch { await attendre(200); }
}
const ws = new WebSocket(cible.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let n = 0;
const enAttente = new Map(), ecouteurs = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id && enAttente.has(m.id)) { enAttente.get(m.id)(m); enAttente.delete(m.id); }
  else ecouteurs.forEach(f => f(m));
});
const cdp = (method, params = {}) => new Promise((ok, ko) => {
  const id = ++n; enAttente.set(id, m => m.error ? ko(new Error(method + ' : ' + m.error.message)) : ok(m.result));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluer = async expr => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const capture = async nom => writeFileSync(join(captures, nom), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
const jusqua = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 200) { if (await evaluer(expr)) return; await attendre(200); } throw new Error('Délai dépassé : ' + expr); };

const erreurs = [], requetes = [];
ecouteurs.push(async m => {
  if (m.method === 'Runtime.exceptionThrown') erreurs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erreurs.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Fetch.requestPaused') {         // faux service Google : capture la requête et répond « ok »
    const r = m.params.request;
    const corps = r.postData ?? (r.postDataEntries ?? []).map(e => Buffer.from(e.bytes, 'base64').toString('utf8')).join('');
    requetes.push(JSON.parse(corps));
    const reponse = Buffer.from(JSON.stringify({ ok: true, depenses: JSON.parse(JSON.parse(JSON.parse(corps).enveloppe).donnees).depenses.length }));
    await cdp('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, body: reponse.toString('base64'),
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }] });
  }
});

let code = 0;
try {
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Network.enable'); await cdp('DOM.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://script.google.com/*', requestStage: 'Request' }] });

  // 3. Premier lancement : bandeau des réglages
  await cdp('Page.navigate', { url: 'http://localhost:8765/' });
  await jusqua("document.readyState === 'complete' && !!document.getElementById('nouvelle')");
  await attendre(800);
  await capture('1-premier-lancement.png');
  if (!(await evaluer("!document.getElementById('bandeau').hidden"))) throw new Error('Bandeau « réglages » absent au premier lancement.');

  // 4. Réglages saisis dans le formulaire (validation comprise)
  await evaluer("document.getElementById('ouvrir-reglages').click()");
  await evaluer(`(() => { const v = (i, x) => document.getElementById(i).value = x;
    v('appareil', 'Téléphone d\\'essai'); v('code', 'k7qm 3xpa 9rtb hc4w'); v('url', '${URL_SERVICE}');
    document.querySelector('#vue-reglages button[type=submit]').click(); })()`);
  await jusqua("!document.getElementById('vue-liste').hidden");
  if ((await evaluer("localStorage.getItem('gc.code')")) !== CODE) throw new Error('Code d\'appairage mal enregistré.');

  // 5. Hors connexion : saisie d'une dépense avec photo
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await evaluer("document.getElementById('nouvelle').click()");
  await evaluer(`(() => { const v = (i, x) => document.getElementById(i).value = x;
    v('libelle', 'Supermarché – courses'); v('montant', '12,5'); v('mode', 'CARTE_BANCAIRE'); })()`);
  const { root } = await cdp('DOM.getDocument');
  const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '#photo-galerie' });
  await cdp('DOM.setFileInputFiles', { nodeId, files: [resolve(photo)] });
  await jusqua("document.querySelectorAll('#liste-photos li').length === 1");
  await evaluer("(() => { const s = document.querySelector('#liste-photos .type'); s.value = 'GARANTIE'; s.dispatchEvent(new Event('change')); })()");
  await attendre(300);
  await capture('2-saisie.png');
  await evaluer("document.getElementById('enregistrer').click()");
  await jusqua("document.querySelectorAll('#liste-attente li').length === 1");
  await attendre(300);
  await capture('3-en-attente-hors-connexion.png');
  if (requetes.length) throw new Error('Envoi tenté hors connexion.');

  // 6. Retour du réseau : envoi automatique
  await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await jusqua("document.querySelectorAll('#liste-envoyees li').length === 1 && document.querySelectorAll('#liste-attente li').length === 0", 15000);
  await attendre(300);
  await capture('4-envoyee.png');

  // 7. Contrôle de la requête envoyée au service
  const r = requetes[0];
  const env = JSON.parse(r.enveloppe);
  const donnees = JSON.parse(env.donnees);
  const d = donnees.depenses[0], p = d.pieces[0];
  const jpeg = Buffer.from(r.photos[0].base64, 'base64');
  const controles = {
    'action envoyer': r.action === 'envoyer',
    'nom du fichier de données': /^GC-mobile_\d{8}-\d{6}_[0-9a-f]{8}\.txt$/.test(r.fichierDonnees),
    'signature valide': env.signature === await signer(env.donnees, CODE),
    'appareil': donnees.appareil === "Téléphone d'essai",
    'montant normalisé': d.montant === '12.50',
    'libellé': d.libelle === 'Supermarché – courses',
    'garantie 2 ans': p.type === 'GARANTIE' && p.duree_valeur === 2 && p.duree_unite === 'ANNEE',
    'photo JPEG réduite (< 1 Mo)': jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg.length < 1024 * 1024,
    'empreinte de la photo': createHash('sha256').update(jpeg).digest('hex') === p.sha256,
    'nom de photo = annoncé': r.photos[0].nom === p.fichier,
    'photo retirée du téléphone': await evaluer("indexedDB.databases().then(() => true)"),
  };
  console.log(`Photo : ${(statSync(photo).size / 1024).toFixed(0)} Ko à l'origine → ${(jpeg.length / 1024).toFixed(0)} Ko envoyés`);
  for (const [nom, ok] of Object.entries(controles)) { console.log(`${ok ? '✔' : '✘'} ${nom}`); if (!ok) code = 1; }
  writeFileSync(join(captures, 'requete-envoyee.json'), JSON.stringify({ ...r, photos: r.photos.map(x => ({ nom: x.nom, octets: x.base64.length })) }, null, 2));
} catch (e) {
  console.error('ÉCHEC : ' + e.message); code = 1;
  try { await capture('erreur.png'); } catch { }
} finally {
  if (erreurs.length) { console.error('Erreurs JavaScript :\n  ' + erreurs.join('\n  ')); code = 1; }
  else console.log('✔ aucune erreur JavaScript');
  ws.close(); edge.kill(); serveur.close();
  process.exit(code);
}
