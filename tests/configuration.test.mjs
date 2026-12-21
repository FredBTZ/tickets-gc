import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireFragment, lireContenuQr } from '../js/configuration.js';

// Lien produit par Gestion de comptes (ConfigurationTelephone.Lien, test C# Lien_identique_au_javascript)
const LIEN = 'https://fredbtz.github.io/tickets-gc/#config&code=K7QM-3XPA-9RTB-HC4W' +
             '&service=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2FAKfyEssai_123-abc%2Fexec';

test('lien de Gestion de comptes : code et service lus', () => {
  assert.deepEqual(lireContenuQr(LIEN), { code: 'K7QM-3XPA-9RTB-HC4W', service: 'https://script.google.com/macros/s/AKfyEssai_123-abc/exec' });
});

test('fragment sans configuration : ignoré', () => {
  assert.equal(lireFragment(''), null);
  assert.equal(lireFragment('#aide'), null);
});

test('code ou service invalides : refusés avec un message', () => {
  assert.throws(() => lireFragment('#config&code=ABC&service=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2Fx%2Fexec'), /code d'appairage/);
  assert.throws(() => lireFragment('#config&code=K7QM-3XPA-9RTB-HC4W&service=https%3A%2F%2Fpirate.example%2Fexec'), /adresse du service/);
  assert.throws(() => lireFragment('#config&code=K7QM-3XPA-9RTB-HC4W'), /adresse du service/);
});

test('QR code étranger refusé', () => {
  assert.throws(() => lireContenuQr('https://exemple.fr/promo'), /ne vient pas de Gestion de comptes/);
  assert.throws(() => lireContenuQr('WIFI:S:maison;T:WPA;P:secret;;'), /ne vient pas de Gestion de comptes/);
});
