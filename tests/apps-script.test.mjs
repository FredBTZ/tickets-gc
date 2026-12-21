// Test du script Google (apps-script/Code.gs) sous Node, avec des imitations des services Apps Script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHmac } from 'node:crypto';
import { construireEnveloppe, signer } from '../js/format.js';

const CODE = 'K7QM-3XPA-9RTB-HC4W';

function chargerScript(proprietes) {
  const mails = [];
  const contexte = {
    Utilities: {
      Charset: { UTF_8: 'utf8' },
      computeHmacSha256Signature: (valeur, cle) => [...createHmac('sha256', Buffer.from(cle, 'utf8')).update(Buffer.from(valeur, 'utf8')).digest()].map(o => (o > 127 ? o - 256 : o)),
      base64Encode: octets => Buffer.from(octets.map(o => (o < 0 ? o + 256 : o))).toString('base64'),
      base64Decode: texte => [...Buffer.from(texte, 'base64')],
      newBlob: (contenu, type, nom) => ({ contenu, type, nom }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: n => proprietes[n] ?? null }) },
    MailApp: { sendEmail: m => mails.push(m), getRemainingDailyQuota: () => 99 },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'boite.dediee@gmail.com' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) },
    Logger: { log: () => {} },
  };
  vm.createContext(contexte);
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), contexte);
  return { post: corps => contexte.doPost({ postData: { contents: JSON.stringify(corps) } }), mails };
}

const depense = { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', date: '2026-12-21', libelle: 'Café – Noël', montant: '12.50', mode: 'CARTE_BANCAIRE',
                  pieces: [{ fichier: 'GC_aaaaaaaa_1.jpg', type: 'TICKET', duree_valeur: 1, duree_unite: 'ANNEE', sha256: 'a'.repeat(64) }] };

async function requeteEnvoi(code = CODE) {
  const enveloppe = await construireEnveloppe({ idEnvoi: '11111111-2222-3333-4444-555555555555', appareil: 'Téléphone de test',
                                                creeLe: '2026-12-21T15:00:00+01:00', depenses: [depense] }, code);
  return { action: 'envoyer', fichierDonnees: 'GC-mobile_20261221-150000_11111111.txt', enveloppe,
           photos: [{ nom: 'GC_aaaaaaaa_1.jpg', base64: Buffer.from([0xff, 0xd8, 0xff, 1, 2]).toString('base64') }] };
}

test('envoi signé : un mail avec le fichier de données et la photo', async () => {
  const s = chargerScript({ CODE_APPAIRAGE: 'k7qm3xpa9rtbhc4w' });
  const requete = await requeteEnvoi();
  assert.deepEqual(s.post(requete), { ok: true, depenses: 1 });
  const m = s.mails[0];
  assert.equal(m.to, 'boite.dediee@gmail.com');
  assert.equal(m.subject, '[GestionComptes-Mobile] Téléphone de test – 1 dépense(s)');
  assert.match(m.body, /21\/12\/2026 – Café – Noël – 12,50 € \(1 photo\(s\)\)/);
  assert.deepEqual(Array.from(m.attachments, a => [a.nom, a.type]), [['GC-mobile_20261221-150000_11111111.txt', 'text/plain'], ['GC_aaaaaaaa_1.jpg', 'image/jpeg']]);
  assert.equal(m.attachments[0].contenu, requete.enveloppe);   // fichier transmis tel quel au desktop
});

test('mauvais code ou données modifiées : refus, aucun mail', async () => {
  const s = chargerScript({ CODE_APPAIRAGE: CODE });
  const r1 = s.post(await requeteEnvoi('AAAA-BBBB-CCCC-DDDD'));
  assert.equal(r1.ok, false);
  assert.match(r1.erreur, /Signature invalide/);
  const requete = await requeteEnvoi();
  requete.enveloppe = requete.enveloppe.replace('12.50', '99.50');
  assert.equal(s.post(requete).ok, false);
  assert.equal(s.mails.length, 0);
});

test('noms de fichiers dangereux refusés', async () => {
  const s = chargerScript({ CODE_APPAIRAGE: CODE });
  const requete = await requeteEnvoi();
  requete.photos[0].nom = '../virus.exe';
  assert.match(s.post(requete).erreur, /Nom de photo invalide/);
  assert.equal(s.mails.length, 0);
});

test('test de configuration et service non configuré', async () => {
  const horodatage = '2026-12-21T15:00:00Z';
  const signature = await signer('test:' + horodatage, CODE);
  assert.deepEqual(chargerScript({ CODE_APPAIRAGE: CODE, DESTINATAIRE: 'autre@exemple.fr' }).post({ action: 'tester', horodatage, signature }),
                   { ok: true, destinataire: 'autre@exemple.fr', quota: 99 });
  assert.match(chargerScript({}).post({ action: 'tester', horodatage, signature }).erreur, /non configuré/);
});
