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

/**
 * Viseur en direct : caméra arrière dans l'élément <video>, QR code cherché plusieurs fois par seconde, sans photo à prendre.
 * surTexte(texte) est appelé à chaque QR code vu ; s'il renvoie true, le viseur s'arrête. Renvoie la fonction d'arrêt.
 */
export async function demarrerViseur(video, surTexte) {
  if (!navigator.mediaDevices?.getUserMedia) {
    const e = new Error('Viseur indisponible dans ce navigateur.'); e.name = 'NotSupportedError'; throw e;
  }
  const flux = await navigator.mediaDevices.getUserMedia(
    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  let actif = true;
  const arreter = () => { actif = false; flux.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try {
    video.muted = true; video.setAttribute('playsinline', '');
    video.srcObject = flux;
    await video.play();
    let detecteur = null;
    if ('BarcodeDetector' in self) {
      try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detecteur = new BarcodeDetector({ formats: ['qr_code'] }); }
      catch { /* jsQR */ }
    }
    const jsQR = detecteur ? null : await chargerJsQr();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      while (actif) {
        let texte = null;
        try {
          if (video.readyState >= 2 && video.videoWidth) {
            if (detecteur) texte = (await detecteur.detect(video))[0]?.rawValue ?? null;
            else {
              const echelle = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
              canvas.width = Math.round(video.videoWidth * echelle);
              canvas.height = Math.round(video.videoHeight * echelle);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              texte = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height,
                           { inversionAttempts: 'dontInvert' })?.data ?? null;
            }
          }
        } catch { /* image pas encore prête */ }
        if (texte && actif && surTexte(texte) === true) { arreter(); return; }
        await new Promise(r => setTimeout(r, 200));
      }
    })();
  } catch (e) { arreter(); throw e; }
  return arreter;
}
