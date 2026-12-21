// Tests du module de format : node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliserCode, normaliserMontant, signer, construireEnveloppe, nomFichierDonnees, horodatageLocal } from '../js/format.js';

// Vecteur partagé avec le test C# FormatMobileTests.Signature_identique_au_javascript
export const VECTEUR = { code: 'k7qm-3xpa 9rtb-hc4w', donnees: '{"libelle":"Café – Noël","montant":"12.50"}' };

test('normalisation du code', () => {
  assert.equal(normaliserCode('k7qm-3xpa 9rtb-hc4w'), 'K7QM3XPA9RTBHC4W');
  assert.equal(normaliserCode('K7QM-3XPA-9RTB-HC4'), null);   // trop court
  assert.equal(normaliserCode('O7QM-3XPA-9RTB-HC4W'), null);  // O exclu
});

test('normalisation du montant', () => {
  assert.equal(normaliserMontant('12,5'), '12.50');
  assert.equal(normaliserMontant('1 250,00 €'), '1250.00');
  assert.equal(normaliserMontant('0'), null);
  assert.equal(normaliserMontant('12,345'), null);
  assert.equal(normaliserMontant('abc'), null);
});

test('signature de référence (affichée pour le test C#)', async () => {
  const s = await signer(VECTEUR.donnees, VECTEUR.code);
  console.log('SIGNATURE_REFERENCE=' + s);
  assert.match(s, /^[A-Za-z0-9+/]{43}=$/);
});

test('enveloppe complète', async () => {
  const env = JSON.parse(await construireEnveloppe({
    idEnvoi: '11111111-2222-3333-4444-555555555555', appareil: 'Téléphone de test', creeLe: '2026-12-21T15:00:00+01:00',
    depenses: [{ id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', date: '2026-12-21', libelle: 'Courses', montant: '12.50', mode: 'CARTE_BANCAIRE',
                 pieces: [{ fichier: 'GC_aaaaaaaa_1.jpg', type: 'TICKET', duree_valeur: 1, duree_unite: 'ANNEE', sha256: 'a'.repeat(64) }] }],
  }, VECTEUR.code));
  assert.equal(env.format, 'GestionComptes-Mobile');
  assert.equal(env.signature, await signer(env.donnees, VECTEUR.code));
  assert.equal(JSON.parse(env.donnees).depenses[0].pieces[0].fichier, 'GC_aaaaaaaa_1.jpg');
});

test('nom de fichier et horodatage', () => {
  const d = new Date(2026, 11, 21, 9, 5, 7);
  assert.equal(nomFichierDonnees('abcdef12-0000', d), 'GC-mobile_20261221-090507_abcdef12.txt');
  assert.match(horodatageLocal(d), /^2026-12-21T09:05:07[+-]\d{2}:\d{2}$/);
});
