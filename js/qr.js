// Lecture d'un QR code sur une photo (photo de l'écran de l'ordinateur).
// Décodeur du navigateur (BarcodeDetector, Android) s'il existe, sinon jsQR (Apache 2.0, js/vendor), chargé à la demande.

let chargementJsQr = null;
function chargerJsQr() {
  chargementJsQr ??= new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/jsQR.js';
    s.onload = () => ok(self.jsQR);
    s.onerror = () => { chargementJsQr = null; ko(new Error('Lecteur de QR code indisponible (réseau ?).')); };
    document.head.appendChild(s);
  });
  return chargementJsQr;
}

function imageReduite(bitmap, cote) {
  const echelle = Math.min(1, cote / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * echelle);
  canvas.height = Math.round(bitmap.height * echelle);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { canvas, donnees: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

/** Texte du QR code contenu dans le fichier image ; erreur explicite si aucun n'est lisible. */
export async function lireQrCode(fichier) {
  const bitmap = await createImageBitmap(fichier);
  try {
    if ('BarcodeDetector' in self) {
      try {
        const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap);
        if (codes.length) return codes[0].rawValue;
      } catch { /* format non pris en charge : jsQR */ }
    }
    const jsQR = await chargerJsQr();
    for (const cote of [1200, 800, 1600]) {   // plusieurs tailles : photo d'écran parfois floue ou très grande
      const { donnees } = imageReduite(bitmap, cote);
      const r = jsQR(donnees.data, donnees.width, donnees.height, { inversionAttempts: 'attemptBoth' });
      if (r?.data) return r.data;
    }
  } finally { bitmap.close?.(); }
  throw new Error('QR code illisible : cadrez le QR code seul, de face, sans reflet, puis réessayez.');
}
