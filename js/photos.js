// Réduction des photos avant stockage et envoi : 1800 px au plus, JPEG qualité 0,82 (≈ 200 à 500 Ko, ticket lisible).
// L'orientation de l'appareil photo (EXIF) est appliquée par le navigateur lors du dessin de l'image.

const COTE_MAX = 1800;
const QUALITE = 0.82;

function chargerImage(fichier) {
  return new Promise((resoudre, rejeter) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resoudre(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rejeter(new Error("Image illisible (format non pris en charge ?).")); };
    img.src = url;
  });
}

export async function compresser(fichier) {
  const img = await chargerImage(fichier);
  const echelle = Math.min(1, COTE_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * echelle);
  canvas.height = Math.round(img.naturalHeight * echelle);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';                      // fond blanc pour les PNG transparents
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', QUALITE));
  if (!blob) throw new Error("Impossible de préparer la photo.");
  return blob;
}

export function enBase64(blob) {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(String(lecteur.result).split(',')[1]);
    lecteur.onerror = () => rejeter(lecteur.error);
    lecteur.readAsDataURL(blob);
  });
}
