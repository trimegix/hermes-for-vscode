// Appels à la commande hermes, communs aux deux vues.
const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const commande = () => vscode.workspace.getConfiguration('hermesOnglets').get('commande')
  || path.join(os.homedir(), '.local', 'bin', 'hermes');
const dossier = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || os.homedir();

function hermes(...args) {
  return new Promise((ok, ko) => {
    execFile(commande(), args, { cwd: dossier(), timeout: 30000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => (err ? ko(new Error(stderr.trim() || stdout.trim() || err.message)) : ok(stdout)));
  });
}

async function epinglees() {
  return new Set((await hermes('sessions', 'pinned', '--json').then(JSON.parse)).map((s) => s.id));
}

function environnement() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!/^(VSCODE_|ELECTRON_|NODE_OPTIONS$)/.test(k)) env[k] = v;
  }
  return env;
}

module.exports = { commande, dossier, hermes, epinglees, environnement };
