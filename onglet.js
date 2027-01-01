// Ce que les deux vues partagent : panneau, barre du haut, nom, signet.
const vscode = require('vscode');
const crypto = require('crypto');
const { hermes, epinglees } = require('./hermes');
const { t, langue, dictionnaire } = require('./langue');

const ICONES = {
  renommer: 'M4 16l.8-3.600L13.300 3.900a1.600 1.600 0 0 1 2.300 0l.5.5a1.600 1.600 0 0 1 0 2.300L7.600 15.200zM11.800 5.400l2.800 2.800',
  epingler: 'M5.500 3.500h9v13L10 13l-4.500 3.500z',
  historique: 'M3.500 4v3.500H7M3.800 7.500A6.700 6.700 0 1 1 3.300 10M10 6.500V10l2.500 1.500',
  nouvelle: 'M10 4v12M4 10h12',
};
const bouton = (id, nom, plus = '') => `<button id="${id}" aria-label="${t(nom)}" title="${t(nom)}" ${plus}><svg viewBox="0 0 20 20"><path d="${ICONES[id]}"/></svg></button>`;

class Onglet {
  constructor(outils, panneau, { session = '', titre = 'Hermes' } = {}) {
    Object.assign(this, { outils, panneau, session, titre, signal: '', epinglee: false });
    const { extensionUri } = outils.contexte;
    this.racine = vscode.Uri.joinPath(extensionUri, 'media');
    this.signaler('');
    panneau.title = titre;
    panneau.webview.options = { enableScripts: true, localResourceRoots: [this.racine] };
    panneau.webview.onDidReceiveMessage((m) => this.recevoir(m));
    panneau.onDidChangeViewState(() => { if (panneau.active) { if (this.signal === 'fini') this.signaler(''); this.envoyer({ type: 'focus' }); } });
    panneau.onDidDispose(() => { this.ferme = true; this.arreter(); });
    panneau.webview.html = this.page();
  }

  envoyer(m) { if (!this.ferme) this.panneau.webview.postMessage(m); }

  /** Pastille du logo, comme Claude Code : 'travail' (cercle vide), 'attente' (bleue), 'fini' et pas encore vu (dorée), ou rien. */
  signaler(signal) {
    if (this.ferme) return;
    this.signal = signal;
    this.panneau.iconPath = vscode.Uri.joinPath(this.outils.contexte.extensionUri, 'resources', `hermes${signal && `-${signal}`}.svg`);
  }

  /** Après un changement d'activité ; « fini » reste affiché jusqu'à ce que l'onglet soit regardé. */
  signalerActivite(attend, occupe) {
    const vientDeFinir = this.travaillait && !occupe;
    this.travaillait = occupe;
    if (attend) this.signaler('attente');
    else if (occupe) this.signaler('travail');
    else if (vientDeFinir) this.signaler(this.panneau.active ? '' : 'fini');
    else if (this.signal !== 'fini') this.signaler('');
  }

  etat() {
    this.envoyer({ type: 'etat', titre: this.titre, session: this.session, epinglee: this.epinglee });
  }

  afficherTitre() {
    if (this.ferme) return;
    this.panneau.title = this.titre;
    this.etat();
  }

  /** Titre annoncé par Hermes ; l'ancien nom revient quelques secondes après un renommage. */
  recevoirTitre(sujet) {
    if (sujet && sujet !== this.ancienTitre) { this.titre = sujet; this.ancienTitre = undefined; }
    this.afficherTitre();
  }

  recevoir(m) {
    switch (m.type) {
      case 'copier': vscode.env.clipboard.writeText(m.texte); break;
      case 'lien':
        if (/^(https?|mailto):/i.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
        break;
      case 'historique': this.outils.reprendre(); break;
      case 'nouvelle': this.outils.nouvelle(); break;
      case 'epingler': this.epingler(); break;
      case 'renommer': this.renommer(m.titre); break;
    }
  }

  async changerSession(id) {
    if (id !== this.session) {
      this.session = id;
      this.ancienTitre = undefined;
      this.epinglee = false;
      this.etat();
    }
    const pins = await epinglees().catch(() => new Set());
    if (this.session === id) { this.epinglee = pins.has(id); this.etat(); }
  }

  async renommer(saisi) {
    const titre = String(saisi).replace(/\s+/g, ' ').trim();
    const { session: id, titre: avant } = this;
    if (!id || !titre || titre === avant) return;
    this.titre = titre;
    this.ancienTitre = avant;
    this.afficherTitre();
    try {
      await hermes('sessions', 'rename', '--', id, titre);
    } catch (e) {
      if (this.session === id && this.titre === titre) {
        this.titre = avant;
        this.ancienTitre = undefined;
        this.afficherTitre();
      }
      vscode.window.showErrorMessage(t('Hermes : session non renommée ({0})', e.message));
    }
  }

  async epingler() {
    const id = this.session;
    const voulu = !this.epinglee;
    this.epinglee = voulu;
    this.etat();
    try {
      await hermes('sessions', voulu ? 'pin' : 'unpin', id);
    } catch (e) {
      if (this.session === id) { this.epinglee = !voulu; this.etat(); }
      vscode.window.showErrorMessage(t('Hermes : signet non enregistré ({0})', e.message));
    }
  }

  gabarit({ styles, scripts, corps, reglages = {} }) {
    const { webview } = this.panneau;
    const nonce = crypto.randomBytes(16).toString('hex');
    const uri = (f) => webview.asWebviewUri(vscode.Uri.joinPath(this.racine, f));
    const json = JSON.stringify({ ...reglages, textes: dictionnaire() }).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    return `<!DOCTYPE html>
<html lang="${langue()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; img-src data: blob:; script-src 'nonce-${nonce}'">
${['entete.css', ...styles].map((f) => `<link rel="stylesheet" href="${uri(f)}">`).join('\n')}</head>
<body data-reglages="${json}">
<header><div id="nom"><span id="titre">Hermes</span>
<input id="saisie-titre" aria-label="${t('Nom de la session')}" maxlength="100" spellcheck="false" hidden>
${bouton('renommer', 'Renommer cette session', 'disabled')}</div>
${bouton('epingler', 'Mettre un signet à cette session', 'disabled aria-pressed="false"')}
${bouton('historique', 'Historique des sessions')}
${bouton('nouvelle', 'Nouvelle session')}
</header>
${corps.replace(/(aria-label|title|placeholder)="([^"]+)"/g, (_, a, v) => `${a}="${t(v)}"`)}
${['entete.js', ...scripts].map((f) => `<script nonce="${nonce}" src="${uri(f)}"></script>`).join('\n')}
</body></html>`;
  }
}

module.exports = { Onglet };
