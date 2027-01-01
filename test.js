// node test.js : lecture de la liste, des titres et relais du terminal, sans VS Code.
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const os = require('os'); const path = require('path');
const Module = require('module');
const charger = Module._load;
Module._load = (n, ...r) => (n === 'vscode' ? { env: { language: 'fr' }, workspace: { getConfiguration: () => ({ get: () => 'auto' }) } } : charger(n, ...r));
const { lireSessions, lireTitre } = require('./sessions');

const ex = [
  'Title                        Workspace          Last Active   ID',
  '─'.repeat(80),
  'Un titre un peu long coupé   projet             2m ago        local-0575abcdef',
  'Salut                        code               yesterday     20261215_101010_ab12',
  '  … more not shown (use --limit 10 to see more)'].join('\n');
assert.deepStrictEqual(lireSessions(ex), [
  { id: 'local-0575abcdef', titre: 'Un titre un peu long coupé', dossier: 'projet', actif: '2m ago' },
  { id: '20261215_101010_ab12', titre: 'Salut', dossier: 'code', actif: 'yesterday' }]);
assert.deepStrictEqual(lireSessions('No sessions found.'), []);
assert.deepStrictEqual(lireTitre('✓'), { marque: '', sujet: '' });
assert.deepStrictEqual(lireTitre('✓ Salut'), { marque: '', sujet: 'Salut' });
assert.deepStrictEqual(lireTitre('⏳ Salut · a'), { marque: '⏳', sujet: 'Salut · a' });
assert.deepStrictEqual(lireTitre('Hermes'), { marque: '', sujet: '' });

const { enregistrer } = require('./images');
const fs = require('fs');

// Chaque texte traduit doit encore exister dans le code.
const code = fs.readdirSync(__dirname).filter((f) => f.endsWith('.js') && f !== 'test.js')
  .concat('media/conversation.js', 'media/entete.js', 'media/conversation.html').map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
for (const cle of Object.keys(require('./media/en.json'))) assert(code.includes(cle), `traduction inutilisée : ${cle}`);

const relais = (cmd) => {
  const p = spawn('python3', [path.join(__dirname, 'relais.py'), 'sh', '-c', cmd], { stdio: Array(5).fill('pipe') });
  p.sortie = ''; p.stdout.on('data', (d) => { p.sortie += d; });
  for (const f of p.stdio) f.on('error', () => {});
  p.fin = new Promise((ok) => p.on('close', ok));
  return p;
};
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-images-'));
  const image = (mime, n) => enregistrer({ mime, octets: new Uint8Array(n) }, tmp);
  const chemin = await image('image/png', 3);
  assert.match(chemin, /collage-[\d-]+-[0-9a-f]{12}\.png$/);
  assert.strictEqual(fs.statSync(chemin).size, 3);
  await assert.rejects(image('image/svg+xml', 3), /format/);
  await assert.rejects(image('constructor', 3), /format/);
  await assert.rejects(image('image/png', 0), /vide/);
  await assert.rejects(image('image/png', 21 * 1024 * 1024), /20 Mo/);
  fs.rmSync(tmp, { recursive: true });
  const a = relais('read x; stty size; echo "recu $x"; exit 7');
  a.stdio[3].write('{"cols":91,"rows":27}\n'); setTimeout(() => a.stdin.write('été\n'), 400);
  assert.strictEqual(await a.fin, 7);
  assert.match(a.sortie, /27 91/); assert.match(a.sortie, /recu été/);
  // Onglet fermé : l'enfant reçoit SIGHUP et le relais s'arrête.
  const b = relais('trap "exit 0" HUP; while :; do sleep 0.1; done');
  setTimeout(() => b.stdin.end(), 400);
  assert.strictEqual(await b.fin, 0);
  const hermes = path.join(os.homedir(), '.local/bin/hermes');
  if (!fs.existsSync(hermes)) { console.log('OK (Hermes absent : liste réelle non testée)'); return; }
  const reel = execFileSync(hermes, ['sessions', 'list', '--limit', '60'], { encoding: 'utf8' });
  const attendu = reel.split('\n').filter((l) => l.trim() && !/^(Title|─|\s*…)/.test(l)).length;
  assert.strictEqual(lireSessions(reel).length, attendu);
  console.log(`OK, ${attendu} sessions réelles lues`);
})().catch((e) => { console.error(e); process.exit(1); });
