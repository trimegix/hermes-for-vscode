// Interface en français ou en anglais. Le texte français sert de clé ; {0} est remplacé.
const vscode = require('vscode');
const EN = require('./media/en.json');

function anglais() {
  const choix = vscode.workspace.getConfiguration('hermesOnglets').get('langue');
  return choix === 'en' || (choix !== 'fr' && !/^fr\b/i.test(vscode.env.language || ''));
}
const t = (texte, ...valeurs) => valeurs.reduce((s, v, i) => s.replace(`{${i}}`, () => v), (anglais() && EN[texte]) || texte);

module.exports = { t, langue: () => (anglais() ? 'en' : 'fr'), dictionnaire: () => (anglais() ? EN : {}) };
