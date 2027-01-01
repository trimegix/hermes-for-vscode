// Vue conversation : bulles, outils et zone de saisie, par-dessus « hermes acp ».
const vscode = require('vscode');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { Onglet } = require('./onglet');
const { Acp } = require('./acp');
const { commande, dossier, environnement } = require('./hermes');
const { verifier } = require('./images');
const { t } = require('./langue');

const MODES = { ask: 'Demander avant de modifier', workspace_session: 'Accepter les modifications', session: 'Ne pas demander' };
const REGLAGES = { edit_approval_policy: 'Modification de fichiers', model: 'Modèle', reasoning_effort: 'Effort de réflexion', service_tier: 'Vitesse' };
let partage;

function client() {
  if (!partage || partage.mort) partage = new Acp(commande(), { cwd: dossier(), env: environnement() });
  return partage;
}

class Conversation extends Onglet {
  page() {
    return this.gabarit({
      styles: ['conversation.css'],
      scripts: ['markdown-it.min.js', 'conversation.js'],
      corps: fs.readFileSync(path.join(__dirname, 'media', 'conversation.html'), 'utf8'),
    });
  }

  recevoir(m) {
    switch (m.type) {
      // Reçu aussi quand VS Code recrée la page : on recharge alors l'historique.
      case 'pret': this.etat(); this.demarrer(); break;
      case 'envoi': this.recevoirEnvoi(m); break;
      case 'retirer': this.retirer(m.id); break;
      case 'stop': this.stop(); break;
      case 'reponse': this.repondre(m.id, m.valeur); break;
      case 'reglage': this.regler(m.id); break;
      case 'fichier': this.ouvrirFichier(m.chemin); break;
      case 'relancer': this.demarrer(); break;
      default: super.recevoir(m);
    }
  }

  async demarrer() {
    const essai = this.essai = {};
    this.arreter();
    this.attentes = new Map();
    this.file = this.file || [];
    this.occupe = false;
    this.pret = false;
    this.envoyer({ type: 'vider' });
    this.activite();
    const acp = client();
    const perime = () => this.essai !== essai || this.ferme;
    const fin = (e) => { if (!perime()) this.panne(e); };
    acp.finis.add(fin);
    this.acp = acp;
    this.detacher = () => { acp.finis.delete(fin); if (this.session) acp.quitter(this.session, this.ecoute); };
    this.ecoute = { maj: (u) => this.maj(u), demande: (methode, p) => this.demande(methode, p) };
    try {
      await acp.pret;
      if (perime()) return;
      const params = { cwd: dossier(), mcpServers: [] };
      let r;
      if (this.session) {
        acp.suivre(this.session, this.ecoute);
        r = await acp.demander('session/load', { ...params, sessionId: this.session })
          .catch((e) => { if (/not_found/.test(e.message)) return null; throw e; });
        if (!r && !perime()) { this.envoyer({ type: 'note', texte: t('Session introuvable : nouvelle session.') }); acp.quitter(this.session, this.ecoute); }
      }
      if (perime()) return;
      if (!r) {
        r = await acp.demander('session/new', params);
        if (perime()) return;
        this.changerSession(r.sessionId);
        acp.suivre(r.sessionId, this.ecoute);
      } else this.changerSession(this.session);
      this.reglages(r.configOptions);
      this.pret = true;
      this.activite();
      this.suivante();
    } catch (e) { fin(e); }
  }

  panne(e) {
    this.occupe = false;
    this.pret = false;
    this.attentes.clear();
    this.activite();
    this.envoyer({ type: 'panne', texte: e.message });
  }

  arreter() {
    for (const { annuler } of this.attentes?.values() || []) annuler();
    this.attentes?.clear();
    this.detacher?.();
    this.detacher = undefined;
  }

  activite() {
    this.signalerActivite(this.attentes.size > 0, this.occupe || (this.pret && this.file.length > 0));
    this.envoyer({ type: 'activite', occupe: this.occupe, pret: this.pret, file: this.file.map(({ id, texte, images }) => ({ id, texte, images: images.length })) });
    this.afficherTitre();
  }

  maj(u) {
    switch (u.sessionUpdate) {
      case 'session_info_update': if (u.title) this.recevoirTitre(u.title); break;
      case 'config_option_update': this.reglages(u.configOptions); break;
      default:
        // Hermes ferme ainsi une question déjà réglée ailleurs (Telegram, délai dépassé).
        if (u.sessionUpdate === 'tool_call_update' && /^(completed|failed)$/.test(u.status)) {
          for (const a of [...this.attentes.values()]) if (a.outil === u.toolCallId) a.annuler();
        }
        this.envoyer({ type: 'maj', maj: u });
    }
  }

  reglages(options) {
    if (!options) return;
    this.options = options;
    const nom = (id) => {
      const o = options.find((x) => x.id === id);
      const v = o?.options.find((x) => x.value === o.currentValue);
      const court = { reasoning_effort: 'Effort : ', service_tier: 'Vitesse : ' }[id] || '';
      return o && { id, titre: t(REGLAGES[id]), texte: t(court) + (t(MODES[o.currentValue] || '') || (v?.name || o.currentValue).split(' · ').pop()) };
    };
    this.envoyer({ type: 'reglages', reglages: Object.keys(REGLAGES).map(nom).filter(Boolean) });
  }

  async regler(id) {
    const o = this.options?.find((x) => x.id === id);
    if (!o) return;
    const pris = await vscode.window.showQuickPick(o.options.map((x) => {
      const [fournisseur, nom] = id === 'model' && x.name.includes(' · ') ? x.name.split(' · ') : ['', t(MODES[x.value] || x.name)];
      return { label: (x.value === o.currentValue ? '$(check) ' : '') + nom, description: fournisseur, valeur: x.value };
    }), { placeHolder: t(REGLAGES[id] || o.name), matchOnDescription: true });
    if (!pris || pris.valeur === o.currentValue) return;
    try {
      const r = await this.acp.demander('session/set_config_option', { sessionId: this.session, configId: id, value: pris.valeur });
      this.reglages(r?.configOptions);
    } catch (e) {
      vscode.window.showErrorMessage(t('Hermes : réglage non appliqué ({0})', e.message));
    }
  }

  recevoirEnvoi({ id, texte, images }) {
    try {
      images.forEach(verifier);
    } catch (e) {
      vscode.window.showErrorMessage(t('Hermes : message non envoyé, {0}', e.message));
      this.envoyer({ type: 'refus', id });
      return;
    }
    this.file.push({ id, texte, images });
    this.suivante();
    this.activite();
  }

  retirer(id) {
    const m = this.file.find((x) => x.id === id);
    if (!m) return;
    this.file = this.file.filter((x) => x !== m);
    this.envoyer({ type: 'refus', id });
    this.activite();
  }

  async suivante() {
    if (!this.pret || this.occupe || !this.file.length) return;
    const { id, texte, images } = this.file.shift();
    const essai = this.essai;
    this.occupe = true;
    this.envoyer({ type: 'parti', id });
    this.activite();
    const prompt = images.map((i) => ({ type: 'image', mimeType: i.mime, data: Buffer.from(i.octets).toString('base64') }));
    if (texte) prompt.unshift({ type: 'text', text: texte });
    let raison;
    try {
      raison = (await this.acp.demander('session/prompt', { sessionId: this.session, prompt })).stopReason;
    } catch (e) {
      if (this.essai !== essai || this.ferme || this.acp.mort) return;
      this.envoyer({ type: 'note', texte: t('Erreur : {0}', e.message), erreur: true });
    }
    if (this.essai !== essai || this.ferme) return;
    this.occupe = false;
    this.envoyer({ type: 'fini', raison });
    // Ces commandes changent l'historique : on le relit.
    if (/^\/(undo|reset|clear)\b/.test(texte)) { this.demarrer(); return; }
    this.activite();
    this.suivante();
  }

  stop() {
    if (!this.occupe) return;
    for (const a of [...this.attentes.values()]) a.annuler();
    this.acp.ecrire({ method: 'session/cancel', params: { sessionId: this.session } });
  }

  /** Autorisation ou question : la promesse se résout quand la réponse est donnée dans l'onglet. */
  demande(methode, p) {
    const id = `d${Date.now()}-${Math.random()}`;
    const poser = (carte, traduire, annule, outil) => new Promise((ok) => {
      const regler = (r) => {
        this.attentes.delete(id);
        this.envoyer({ type: 'demandeFermee', id });
        this.activite();
        ok(r);
      };
      this.attentes.set(id, { outil, repondre: (v) => regler(traduire(v)), annuler: () => regler(annule) });
      this.envoyer({ type: 'demande', id, ...carte });
      this.activite();
    });
    if (methode === 'session/request_permission') {
      return poser({ titre: (p.toolCall?.title || t('Autoriser cette action ?')).replace(/^Approve edit: /, t('Modifier ce fichier ? ')), contenu: p.toolCall?.content || [], options: p.options },
        (v) => ({ outcome: { outcome: 'selected', optionId: v } }), { outcome: { outcome: 'cancelled' } }, p.toolCall?.toolCallId);
    }
    if (methode === 'elicitation/create') {
      const champ = p.requestedSchema?.properties?.answer || {};
      const choix = champ.enum || champ.items?.enum || [];
      return poser({ question: true, titre: p.message, choix, multiple: champ.type === 'array' },
        (v) => (v === null ? { action: 'decline' } : { action: 'accept', content: { answer: v } }), { action: 'cancel' });
    }
    return undefined;
  }

  repondre(id, valeur) { this.attentes.get(id)?.repondre(valeur); }

  async ouvrirFichier(lien) {
    try {
      const m = decodeURIComponent(lien).replace(/^file:\/\//, '').match(/^(.*?)(?:#L(\d+).*|:(\d+)(?::\d+)?)?$/);
      const chemin = path.resolve(dossier(), m[1].replace(/^~(?=\/)/, os.homedir()));
      const ligne = Number(m[2] || m[3] || 0);
      const selection = ligne ? new vscode.Range(ligne - 1, 0, ligne - 1, 0) : undefined;
      await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(chemin), { selection, viewColumn: vscode.ViewColumn.Beside });
    } catch (e) {
      vscode.window.showErrorMessage(t('Hermes : fichier non ouvert ({0})', e.message));
    }
  }
}

module.exports = { Conversation, arreterHermes: () => partage?.arreter() };
