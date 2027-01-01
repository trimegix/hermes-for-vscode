const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { t } = require('./langue');

const MAX = 20 * 1024 * 1024; // limite de Hermes
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const DOSSIER = path.join(os.homedir(), 'captures');

/** Refuse un format ou un poids que Hermes n'accepte pas ; rend l'extension. */
function verifier({ mime, octets }) {
  const ext = Object.hasOwn(EXTENSIONS, mime) && EXTENSIONS[mime];
  if (!ext) throw new Error(t('format non pris en charge (PNG, JPEG, GIF ou WebP)'));
  if (!octets.length) throw new Error(t('image vide'));
  if (octets.length > MAX) throw new Error(t('image de plus de 20 Mo'));
  return ext;
}

/** Enregistre une image collée dans le terminal et rend son chemin. */
async function enregistrer(image, dossier = DOSSIER) {
  const ext = verifier(image);
  await fs.mkdir(dossier, { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const chemin = path.join(dossier, `collage-${date}-${crypto.randomBytes(6).toString('hex')}.${ext}`);
  await fs.writeFile(chemin, Buffer.from(image.octets), { mode: 0o600, flag: 'wx' });
  return chemin;
}

module.exports = { enregistrer, verifier };
