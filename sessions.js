// Lit le tableau affiché par « hermes sessions list ».
// Les colonnes sont alignées sur l'en-tête ; l'identifiant est le dernier mot.
function lireSessions(texte) {
  const lignes = texte.split(/\r?\n/);
  const i = lignes.findIndex((l) => /^Title\s.*\sLast Active\s+ID\s*$/.test(l));
  if (i < 0) return [];
  const colDossier = lignes[i].indexOf('Workspace');
  const sessions = [];
  for (const ligne of lignes.slice(i + 1)) {
    const m = ligne.match(/^(.*\S)\s{2,}(\S.*?)\s+(\S+)\s*$/);
    if (!m || /^[─\s]+$/.test(ligne) || /^\s*…/.test(ligne)) continue;
    const id = m[3];
    if (!/^[\w.:-]{6,}$/.test(id)) continue;
    const avant = ligne.slice(0, ligne.lastIndexOf(id)).trimEnd();
    // Découpe par blancs, plus tolérante que les positions (caractères larges).
    const morceaux = avant.split(/\s{2,}/);
    const actif = morceaux.pop() || '';
    const dossier = morceaux.length > 1 && colDossier > 0 ? morceaux.pop() : '';
    sessions.push({ id, titre: morceaux.join(' ').trim() || 'Sans titre', dossier, actif });
  }
  return sessions;
}
// « ⏳ Sujet » → la marque n'est gardée que si Hermes travaille (⏳) ou attend (⚠).
function lireTitre(texte) {
  const m = texte.trim().match(/^([✓⏳⚠])\uFE0F?\s*(.*)$/u);
  if (!m) return { marque: '', sujet: '' };
  return { marque: m[1] === '✓' ? '' : m[1], sujet: m[2].trim() };
}
module.exports = { lireSessions, lireTitre };
