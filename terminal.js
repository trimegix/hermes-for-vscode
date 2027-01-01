// Vue terminal : hermes --tui dans xterm.js.
const vscode = require('vscode');
const path = require('path');
const { spawn } = require('child_process');
const { Onglet } = require('./onglet');
const { commande, dossier, environnement } = require('./hermes');
const { lireTitre } = require('./sessions');
const { enregistrer } = require('./images');
const { t } = require('./langue');

class Terminal extends Onglet {
  page() {
    const conf = vscode.workspace.getConfiguration('terminal.integrated');
    return this.gabarit({
      reglages: { police: conf.get('fontFamily') || '', taille: conf.get('fontSize') || 14 },
      styles: ['xterm.css', 'terminal.css'],
      scripts: ['xterm.js', 'addon-fit.js', 'addon-webgl.js', 'addon-web-links.js', 'terminal.js'],
      corps: '<div id="terminal"></div>',
    });
  }

  recevoir(m) {
    switch (m.type) {
      // Reçu aussi quand VS Code recrée la page (onglet déplacé dans une autre fenêtre).
      case 'pret': this.etat(); this.lancer(m); break;
      case 'saisie':
        if (this.proc?.stdin.writable) {
          this.proc.stdin.write(m.binaire !== undefined ? Buffer.from(m.binaire, 'latin1') : m.texte);
        }
        break;
      case 'taille': this.tailler(m); break;
      case 'titre': {
        const { sujet, marque } = lireTitre(m.texte);
        this.signalerActivite(marque === '⚠', marque !== '');
        this.recevoirTitre(sujet);
        break;
      }
      case 'images': this.joindre(m.images); break;
      default: super.recevoir(m);
    }
  }

  /** Colle le chemin de chaque image : Hermes le remplace par [[ Image N ]]. */
  async joindre(images) {
    const proc = this.proc;
    try {
      for (const image of images) {
        const chemin = await enregistrer(image);
        if (this.proc !== proc || !proc?.stdin.writable) throw new Error(t('Hermes est arrêté'));
        proc.stdin.write(`\x1b[200~${chemin}\x1b[201~`);
      }
    } catch (e) {
      vscode.window.showErrorMessage(t('Hermes : image non jointe ({0})', e.message));
    }
  }

  tailler({ cols, rows }) {
    if (this.proc?.stdio[3].writable) this.proc.stdio[3].write(`${JSON.stringify({ cols, rows })}\n`);
  }

  lancer(taille) {
    this.arreter();
    const args = [path.join(this.outils.contexte.extensionPath, 'relais.py'), commande(), '--tui'];
    if (this.session) args.push('--resume', this.session);
    const proc = spawn('python3', args, {
      cwd: dossier(), env: { ...environnement(), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'vscode' }, stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe'],
    });
    this.proc = proc;
    for (const f of proc.stdio) f.on('error', () => {}); // tube fermé à l'arrêt
    this.tailler(taille);
    const sortie = (octets) => {
      if (this.proc === proc) this.envoyer({ type: 'sortie', octets: new Uint8Array(octets) });
    };
    proc.stdout.on('data', sortie);
    proc.stderr.on('data', sortie);
    let reste = '';
    proc.stdio[4].on('data', (d) => {
      const lignes = (reste + d).split('\n');
      reste = lignes.pop();
      if (this.proc === proc) for (const l of lignes) this.changerSession(JSON.parse(l).session);
    });
    const fin = (texte) => {
      if (this.proc !== proc) return;
      this.proc = undefined;
      if (texte) this.envoyer({ type: 'fin', texte });
      else if (!this.ferme) this.panneau.dispose(); // sortie normale (/quit)
    };
    proc.on('error', (e) => fin(t("Hermes n'a pas démarré : {0}", e.message)));
    proc.on('close', (code) => fin(code ? t("Hermes s'est arrêté (code {0}).", code) : ''));
  }

  arreter() {
    const proc = this.proc;
    this.proc = undefined;
    proc?.stdin.end(); // le relais prévient alors Hermes et l'attend
  }
}

module.exports = { Terminal };
