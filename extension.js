const vscode = require('vscode');
const { hermes, epinglees } = require('./hermes');
const { lireSessions } = require('./sessions');
const { t } = require('./langue');
const { Terminal } = require('./terminal');
const { Conversation, arreterHermes } = require('./conversation');

const VUES = { 'hermesOnglets.session': Conversation, 'hermesOnglets.terminal': Terminal };

function activate(contexte) {
  const ouverts = new Set();
  const suivre = (Vue, panneau, etat) => {
    const onglet = new Vue(outils, panneau, etat || {});
    ouverts.add(onglet);
    panneau.onDidDispose(() => ouverts.delete(onglet));
  };
  const ouvrir = (vue, etat) => {
    // Colonne explicite : avec « active », VS Code évite les groupes verrouillés.
    const colonne = vscode.window.tabGroups.activeTabGroup.viewColumn;
    suivre(VUES[vue], vscode.window.createWebviewPanel(vue, etat?.titre || 'Hermes', colonne,
      { retainContextWhenHidden: true, enableFindWidget: vue === 'hermesOnglets.session' }), etat);
  };
  const nouvelle = () => ouvrir('hermesOnglets.session');

  async function reprendre() {
    const choix = Promise.all([hermes('sessions', 'list', '--limit', '60'), epinglees().catch(() => new Set())])
      .then(([texte, pins]) => lireSessions(texte)
        .map((s) => ({
          label: (pins.has(s.id) ? '$(bookmark) ' : '') + s.titre,
          description: [s.dossier, s.actif].filter(Boolean).join(' · '),
          session: s,
          pin: pins.has(s.id),
        }))
        .sort((a, b) => b.pin - a.pin));
    try {
      const pris = await vscode.window.showQuickPick(choix, {
        placeHolder: t('Reprendre une session Hermes'),
        matchOnDescription: true,
      });
      if (!pris) return;
      const deja = [...ouverts].find((o) => o instanceof Conversation && o.session === pris.session.id);
      if (deja) deja.panneau.reveal();
      else ouvrir('hermesOnglets.session', { session: pris.session.id, titre: pris.session.titre });
    } catch (e) {
      vscode.window.showErrorMessage(t('Hermes : historique indisponible ({0})', e.message));
    }
  }
  const outils = { contexte, nouvelle, reprendre };

  contexte.subscriptions.push(
    vscode.commands.registerCommand('hermesOnglets.nouvelle', nouvelle),
    vscode.commands.registerCommand('hermesOnglets.reprendre', reprendre),
    vscode.commands.registerCommand('hermesOnglets.terminal', () => ouvrir('hermesOnglets.terminal')),
    // Après un rechargement de la fenêtre, chaque onglet reprend sa session.
    ...Object.entries(VUES).map(([vue, Vue]) => vscode.window.registerWebviewPanelSerializer(vue, {
      async deserializeWebviewPanel(panneau, etat) { suivre(Vue, panneau, etat); },
    })),
  );
}

module.exports = { activate, deactivate: arreterHermes };
