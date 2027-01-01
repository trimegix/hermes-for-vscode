/* global Entete, Terminal, FitAddon, WebglAddon, WebLinksAddon */
(() => {
  const $ = (id) => document.getElementById(id);
  const entete = Entete(() => term.focus());
  const { envoyer } = entete;
  const reglages = JSON.parse(document.body.dataset.reglages);

  const theme = () => {
    const css = getComputedStyle(document.documentElement);
    const v = (...noms) => noms.map((n) => css.getPropertyValue(`--vscode-${n}`).trim()).find(Boolean);
    const t = {
      background: v('terminal-background', 'editor-background'),
      foreground: v('terminal-foreground', 'editor-foreground'),
      cursor: v('terminalCursor-foreground', 'terminal-foreground', 'editor-foreground'),
      selectionBackground: v('terminal-selectionBackground', 'editor-selectionBackground'),
    };
    for (const c of ['Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White']) {
      t[c.toLowerCase()] = v(`terminal-ansi${c}`);
      t[`bright${c}`] = v(`terminal-ansiBright${c}`);
    }
    return t;
  };

  const term = new Terminal({
    fontFamily: reglages.police || getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-font-family') || 'monospace',
    fontSize: reglages.taille,
    theme: theme(),
    scrollback: 5000,
    allowProposedApi: true,
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon((_, url) => envoyer('lien', { url })));
  term.options.linkHandler = { activate: (_, url) => envoyer('lien', { url }) };
  term.open($('terminal'));
  try {
    const gl = new WebglAddon.WebglAddon();
    gl.onContextLoss(() => gl.dispose());
    term.loadAddon(gl);
  } catch { /* rendu DOM */ }

  new MutationObserver(() => { term.options.theme = theme(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });

  // OSC 1 : titre court prévu par Hermes pour les onglets. OSC 52 : copie.
  term.parser.registerOscHandler(1, (d) => { envoyer('titre', { texte: d }); return true; });
  term.parser.registerOscHandler(52, (d) => {
    const b64 = d.slice(d.indexOf(';') + 1);
    if (b64 && b64 !== '?') {
      try {
        envoyer('copier', { texte: new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))) });
      } catch { /* contenu illisible */ }
    }
    return true;
  });

  term.attachCustomKeyEventHandler((e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const touche = e.key.toLowerCase();
    if (e.key === 'Enter' && e.shiftKey && !ctrl && !e.altKey) {
      if (e.type === 'keydown') envoyer('saisie', { texte: '\x1b[13;2u' });
      e.preventDefault();
      return false;
    }
    if (ctrl && !e.altKey && touche === 'c' && term.hasSelection()) {
      if (e.type === 'keydown') { envoyer('copier', { texte: term.getSelection() }); term.clearSelection(); }
      e.preventDefault();
      return false;
    }
    // Laissés à VS Code : coller, palette, fichiers, changement d'onglet.
    if (ctrl && !e.altKey && (touche === 'v' || touche === 'p' || e.key === 'Tab' || /^Page|^[1-9]$/.test(e.key))) return false;
    if (e.key === 'F1' || (e.altKey && e.shiftKey && touche === 'h')) return false;
    return true;
  });
  term.onData((texte) => envoyer('saisie', { texte }));
  term.onBinary((binaire) => envoyer('saisie', { binaire }));
  term.onResize(({ cols, rows }) => envoyer('taille', { cols, rows }));

  // Images collées ou déposées ; le texte suit le chemin normal du terminal.
  const joindre = async (fichiers) => {
    const images = await Promise.all(fichiers.map(async (f) => (
      { mime: f.type, octets: new Uint8Array(await f.arrayBuffer()) })));
    envoyer('images', { images });
    term.focus();
  };
  const imagesDe = (transfert) => [...(transfert?.files || [])].filter((f) => f.type.startsWith('image/'));
  window.addEventListener('paste', (e) => {
    const images = imagesDe(e.clipboardData);
    // Word et Excel joignent une image au texte copié : le texte l'emporte.
    if (!images.length || e.clipboardData.getData('text/plain')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    joindre(images);
  }, true);
  window.addEventListener('dragover', (e) => e.preventDefault(), true);
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const images = imagesDe(e.dataTransfer);
    if (images.length) joindre(images);
  }, true);

  const ajuster = () => { if ($('terminal').clientHeight > 20) fit.fit(); };
  new ResizeObserver(ajuster).observe($('terminal'));

  window.addEventListener('message', ({ data: m }) => {
    if (m.type === 'sortie') term.write(new Uint8Array(m.octets));
    else if (m.type === 'focus') { if (!entete.edite()) term.focus(); }
    else if (m.type === 'fin') term.write(`\r\n\x1b[33m${m.texte}\x1b[0m\r\n`);
  });
  document.fonts.ready.then(() => {
    ajuster();
    term.focus();
    envoyer('pret', { cols: term.cols, rows: term.rows });
  });
})();
