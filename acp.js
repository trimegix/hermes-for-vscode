// Client ACP (JSON-RPC, une ligne par message) : un seul « hermes acp » pour tous les onglets.
const { spawn } = require('child_process');
const { t } = require('./langue');

class Acp {
  constructor(commande, options) {
    this.attente = new Map();
    this.sessions = new Map(); // id → { maj(update), demande(methode, params) }
    this.orphelines = new Map(); // mises à jour arrivées avant que l'onglet connaisse son id
    this.suivant = 0;
    this.finis = new Set();
    let erreurs = '';
    this.proc = spawn(commande, ['acp'], { ...options, stdio: 'pipe' });
    for (const f of this.proc.stdio) f.on('error', () => {});
    this.proc.stdout.setEncoding('utf8');
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (d) => { erreurs = (erreurs + d).slice(-2000); });
    let reste = '';
    this.proc.stdout.on('data', (d) => {
      const lignes = (reste + d).split('\n');
      reste = lignes.pop();
      for (const ligne of lignes) {
        let m;
        try { m = JSON.parse(ligne); } catch { continue; }
        this.lire(m);
      }
    });
    const fin = (texte) => {
      if (this.mort) return;
      this.mort = true;
      const e = new Error(texte);
      for (const { ko } of this.attente.values()) ko(e);
      this.attente.clear();
      for (const f of this.finis) f(e);
    };
    this.proc.on('error', (e) => fin(t("Hermes n'a pas démarré : {0}", e.message)));
    this.proc.on('close', (code) => fin(t("Hermes s'est arrêté{0}. {1}", code ? ` (code ${code})` : '', erreurs.trim().split('\n').filter((l) => !/\[(INFO|DEBUG)\]/.test(l)).pop() || '').trim()));
    this.pret = this.demander('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } },
      clientInfo: { name: 'hermes-onglets', version: '1' },
    });
    this.pret.catch(() => {});
  }

  ecrire(m) { if (!this.mort) this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); }

  demander(method, params) {
    if (this.mort) return Promise.reject(new Error(t('Hermes est arrêté')));
    const id = ++this.suivant;
    return new Promise((ok, ko) => {
      this.attente.set(id, { ok, ko });
      this.ecrire({ id, method, params });
    });
  }

  lire(m) {
    if (!m.method) {
      const a = this.attente.get(m.id);
      this.attente.delete(m.id);
      if (!a) return;
      if (m.error) a.ko(new Error(detail(m.error)));
      else a.ok(m.result);
      return;
    }
    const id = m.params?.sessionId;
    const session = this.sessions.get(id);
    if (m.method === 'session/update') {
      if (session) session.maj(m.params.update);
      else if (session === undefined) this.orphelines.set(id, [...(this.orphelines.get(id) || []), m.params.update]);
    } else if (m.id !== undefined) {
      const reponse = session?.demande(m.method, m.params);
      if (reponse) reponse.then((result) => this.ecrire({ id: m.id, result }));
      else if (m.method === 'session/request_permission') this.ecrire({ id: m.id, result: { outcome: { outcome: 'cancelled' } } });
      else this.ecrire({ id: m.id, error: { code: -32601, message: 'Method not found' } });
    }
  }

  suivre(id, session) {
    this.sessions.set(id, session);
    for (const u of this.orphelines.get(id) || []) session.maj(u);
    this.orphelines.delete(id);
  }

  quitter(id, session) { if (this.sessions.get(id) === session) this.sessions.set(id, null); }

  arreter() { this.proc.stdin.end(); }
}

function detail(e) {
  const d = typeof e.data === 'string' ? e.data : e.data?.details || e.data?.message || '';
  return [e.message, d].filter(Boolean).join(' : ');
}

module.exports = { Acp };
