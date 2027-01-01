/* global Entete, markdownit */
(() => {
  const $ = (id) => document.getElementById(id);
  const champ = $('texte');
  const fil = $('fil');
  const messages = $('messages');
  const entete = Entete(() => champ.focus());
  const { envoyer, memoriser, memoire, t: tr } = entete;
  const el = (nom, classe = '', texte = '') => Object.assign(document.createElement(nom), { className: classe, textContent: texte });
  const COPIE = 'M7 7h9v9H7zM4 13V4h9';
  const icone = (titre, trace, action) => {
    const b = el('button', 'icone');
    b.type = 'button'; b.title = titre; b.setAttribute('aria-label', titre);
    b.innerHTML = `<svg viewBox="0 0 20 20"><path d="${trace}"/></svg>`;
    b.addEventListener('click', action);
    return b;
  };

  // --- Texte mis en forme : pas de HTML brut, liens javascript: refusés par markdown-it.
  const md = markdownit({ html: false, linkify: true, breaks: true });
  md.linkify.set({ fuzzyLink: false });
  md.renderer.rules.image = (t, i) => md.utils.escapeHtml(t[i].content || 'image'); // jamais de téléchargement
  md.renderer.rules.table_open = () => '<div class="tableau"><table>';
  md.renderer.rules.table_close = () => '</table></div>';
  const ecrireMd = (cible, texte) => {
    cible.innerHTML = md.render(texte);
    for (const pre of cible.querySelectorAll('pre')) {
      const code = pre.textContent;
      pre.append(icone(tr('Copier le code'), COPIE, () => envoyer('copier', { texte: code })));
    }
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    e.preventDefault();
    const url = a.getAttribute('href');
    if (/^(https?|mailto):/i.test(url)) envoyer('lien', { url });
    else if (!url.startsWith('#')) envoyer('fichier', { chemin: url });
  }, true);

  // --- Défilement : suit la réponse sauf si on est remonté.
  let suivre = true;
  const descendre = (force) => { if (force) suivre = true; if (suivre) fil.scrollTop = fil.scrollHeight; $('bas').hidden = suivre; };
  fil.addEventListener('scroll', () => { suivre = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 40; $('bas').hidden = suivre; });
  new ResizeObserver(() => descendre()).observe(fil);
  $('bas').addEventListener('click', () => descendre(true));
  const ajouter = (n) => { messages.append(n); descendre(); return n; };

  // --- Fil de la discussion
  let bloc; // texte en cours : { genre, id, texte, corps }
  let dernier = ''; // réponse complète, pour le bouton Copier
  let sale = false;
  let plan;
  const outils = new Map();
  const bulles = new Map();
  const dessiner = () => { sale = false; if (bloc) { ecrireMd(bloc.corps, bloc.texte); descendre(); } };
  const clore = () => { if (bloc) dessiner(); bloc = undefined; };
  const texteDe = (c) => (c?.type === 'text' ? c.text : '');

  const couler = (genre, u) => {
    const t = texteDe(u.content);
    if (!t) return;
    if (!bloc || bloc.genre !== genre || (u.messageId && bloc.id && u.messageId !== bloc.id)) {
      if (!t.trim()) return;
      clore();
      let corps;
      if (genre === 'pensee') {
        const d = ajouter(el('details', 'pensee'));
        d.append(el('summary', '', tr('Réflexion')), corps = el('div', 'md'));
      } else corps = ajouter(el('div', 'md'));
      bloc = { genre, id: u.messageId, texte: '', corps };
    }
    bloc.texte = (bloc.texte + t).replace(/^\s+/, '');
    if (genre === 'reponse') dernier = bloc.texte;
    if (!sale) { sale = true; requestAnimationFrame(dessiner); }
  };

  const bulle = (texte, vues = [], absentes = 0) => {
    clore();
    const b = el('div', 'moi');
    if (vues.length || absentes) {
      const z = el('div', 'vues');
      for (const src of vues) z.append(Object.assign(new Image(), { src, alt: tr('Image jointe'), onload: () => descendre() }));
      for (let i = 0; i < absentes; i++) z.append(el('span', 'puce', 'Image'));
      b.append(z);
    }
    if (texte) b.append(el('div', '', texte));
    return ajouter(b);
  };
  const relire = (u) => {
    const brut = texteDe(u.content);
    const n = (brut.match(/\[Image attached at: [^\]\n]*\]/g) || []).length;
    const texte = n ? brut.replace(/\[Image attached at: [^\]\n]*\]|^\[screenshot\]$/gm, '').trim() : brut;
    if (texte || n) bulle(texte, [], n);
  };

  const diff = ({ path, oldText, newText }) => {
    const a = (oldText || '').split('\n'); const b = (newText || '').split('\n');
    let d = 0; while (d < a.length && d < b.length && a[d] === b[d]) d++;
    let f = 0; while (f < a.length - d && f < b.length - d && a[a.length - 1 - f] === b[b.length - 1 - f]) f++;
    const z = el('div'); const pre = el('pre', 'diff');
    const lignes = (t, signe, classe) => t.forEach((l) => pre.append(el('div', classe, `${signe} ${l}`)));
    lignes(a.slice(Math.max(0, d - 2), d), ' ', '');
    if (oldText) lignes(a.slice(d, a.length - f), '-', 'moins');
    lignes(b.slice(d, b.length - f), '+', 'plus');
    lignes(b.slice(b.length - f, b.length - f + 2), ' ', '');
    z.append(el('div', 'note', path), pre);
    return z;
  };
  const detailler = (zone, contenu) => {
    zone.replaceChildren(...contenu.map((c) => {
      if (c.type === 'diff') return diff(c);
      const d = el('div', 'md'); ecrireMd(d, texteDe(c.content)); return d;
    }));
  };
  const outil = (u) => {
    let o = outils.get(u.toolCallId);
    if (!o) {
      if (u.sessionUpdate === 'tool_call_update' && !u.title) return;
      clore();
      const d = ajouter(el('details', 'outil'));
      const s = el('summary'); const nom = el('span'); s.append(nom);
      const entree = el('div'); const sortie = el('div'); const detail = el('div', 'detail'); detail.append(entree, sortie);
      d.append(s, detail);
      outils.set(u.toolCallId, o = { d, nom, entree, sortie });
    }
    if (u.title) { o.nom.textContent = u.title; o.nom.title = u.title; }
    if (u.content) detailler(u.sessionUpdate === 'tool_call' ? o.entree : o.sortie, u.content);
    if (u.status) { o.d.classList.toggle('fait', u.status === 'completed'); o.d.classList.toggle('rate', u.status === 'failed'); }
    descendre();
  };
  const majPlan = ({ entries }) => {
    if (!plan?.isConnected) { clore(); plan = ajouter(el('div', 'plan')); }
    plan.replaceChildren(...entries.map((e) => el('div', e.status, `${{ completed: '✓', in_progress: '▸' }[e.status] || '○'} ${e.content}`)));
    descendre();
  };

  // --- Autorisations et questions
  const cartes = new Map();
  const carte = (m) => {
    clore();
    const c = ajouter(el('div', 'carte'));
    cartes.set(m.id, c);
    c.append(el('div', 'question', m.titre));
    const repondre = (valeur) => envoyer('reponse', { id: m.id, valeur });
    const bouton = (texte, action, principal) => {
      const b = el('button', principal ? 'principal' : '', texte); b.type = 'button'; b.addEventListener('click', action); return b;
    };
    const choix = el('div', 'choix');
    if (m.question) {
      const pris = new Set();
      for (const x of m.choix) {
        const b = bouton(x, () => {
          if (!m.multiple) { repondre(x); return; }
          if (!pris.delete(x)) pris.add(x);
          b.setAttribute('aria-pressed', String(pris.has(x)));
        });
        if (m.multiple) b.setAttribute('aria-pressed', 'false');
        choix.append(b);
      }
      const libre = el('textarea'); libre.rows = 2; libre.placeholder = m.choix.length ? tr('Ou une autre réponse') : tr('Ta réponse');
      const valider = () => { const t = libre.value.trim(); if (m.multiple) { if (pris.size || t) repondre([...pris, ...(t ? [t] : [])]); } else if (t) repondre(t); };
      libre.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); valider(); } });
      const fin = el('div', 'choix'); fin.append(bouton(tr('Répondre'), valider, true), bouton(tr('Passer'), () => repondre(null)));
      if (m.choix.length) c.append(choix);
      c.append(libre, fin);
      libre.focus();
    } else {
      const textes = m.contenu.filter((x) => x.type === 'diff' || texteDe(x.content).trim() !== m.titre.trim());
      if (textes.length) { const d = el('div', 'detail'); detailler(d, textes); c.append(d); }
      const noms = { 'Allow once': tr('Autoriser une fois'), 'Allow for session': tr('Autoriser pour la session'), 'Allow always': tr('Toujours autoriser'), Deny: tr('Refuser'), Skip: tr('Passer') };
      m.options.forEach((o, i) => choix.append(bouton(noms[o.name] || o.name, () => repondre(o.optionId), i === 0)));
      c.append(choix);
    }
    descendre(true);
  };

  // --- Zone de saisie
  let jointes = []; let occupe = false; let commandes = []; let choisi = 0; let numero = 0;
  const ajuster = () => {
    champ.style.height = 'auto'; champ.style.height = `${champ.scrollHeight}px`;
    const vide = !champ.value.trim() && !jointes.length;
    const stop = occupe && vide;
    $('envoyer').classList.toggle('stop', stop);
    $('envoyer').disabled = vide && !occupe;
    $('envoyer').title = stop ? tr('Arrêter (Échap)') : tr('Envoyer');
    $('envoyer').setAttribute('aria-label', $('envoyer').title);
  };
  const montrerJointes = () => {
    $('jointes').replaceChildren(...jointes.map((j) => {
      const d = el('div'); const x = el('button', '', '×'); x.type = 'button'; x.title = tr('Retirer cette image'); x.setAttribute('aria-label', x.title);
      x.addEventListener('click', () => { jointes = jointes.filter((y) => y !== j); montrerJointes(); champ.focus(); });
      d.append(Object.assign(new Image(), { src: j.src, alt: j.nom }), x); return d;
    }));
    ajuster();
  };
  const joindre = async (fichiers) => {
    for (const f of fichiers) {
      const octets = new Uint8Array(await f.arrayBuffer());
      const src = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
      jointes.push({ mime: f.type, octets, src, nom: f.name });
    }
    montrerJointes(); champ.focus();
  };
  const imagesDe = (t) => [...(t?.files || [])].filter((f) => f.type.startsWith('image/'));
  window.addEventListener('paste', (e) => {
    const images = imagesDe(e.clipboardData);
    // Word et Excel joignent une image au texte copié : le texte l'emporte.
    if (!images.length || e.clipboardData.getData('text/plain')) return;
    e.preventDefault(); joindre(images);
  }, true);
  window.addEventListener('dragover', (e) => e.preventDefault(), true);
  window.addEventListener('drop', (e) => { const i = imagesDe(e.dataTransfer); if (i.length || e.dataTransfer.files.length) e.preventDefault(); if (i.length) joindre(i); }, true);
  $('joindre').addEventListener('click', () => $('fichiers').click());
  $('fichiers').addEventListener('change', () => { joindre([...$('fichiers').files]); $('fichiers').value = ''; });

  const proposees = () => { const m = champ.value.match(/^\/(\S*)$/); return m ? commandes.filter((c) => c.name.startsWith(m[1].toLowerCase())) : []; };
  const prendre = (c) => { champ.value = `/${c.name}${c.input ? ' ' : ''}`; $('menu').hidden = true; champ.focus(); ajuster(); };
  const montrerMenu = () => {
    const l = proposees(); choisi = Math.max(0, Math.min(choisi, l.length - 1));
    $('menu').hidden = !l.length;
    $('menu').replaceChildren(...l.map((c, i) => {
      const d = el('div'); d.setAttribute('role', 'option'); d.setAttribute('aria-selected', String(i === choisi));
      d.append(el('b', '', `/${c.name}`), el('span', '', c.description)); d.addEventListener('mousedown', (e) => { e.preventDefault(); prendre(c); }); return d;
    }));
    $('menu').children[choisi]?.scrollIntoView({ block: 'nearest' });
  };
  $('commandes').addEventListener('click', () => { if (!champ.value) champ.value = '/'; champ.focus(); montrerMenu(); ajuster(); });

  const poster = () => {
    const texte = champ.value.trim();
    if (!texte && !jointes.length) { if (occupe) envoyer('stop'); return; }
    const id = `m${Date.now()}-${numero++}`;
    bulles.set(id, { texte, jointes });
    envoyer('envoi', { id, texte, images: jointes.map(({ mime, octets }) => ({ mime, octets })) });
    champ.value = ''; jointes = []; $('menu').hidden = true; memoriser({ brouillon: '' }); montrerJointes();
    descendre(true);
  };
  $('saisie').addEventListener('submit', (e) => { e.preventDefault(); poster(); });
  champ.addEventListener('input', () => { choisi = 0; montrerMenu(); ajuster(); memoriser({ brouillon: champ.value }); });
  champ.addEventListener('blur', () => { $('menu').hidden = true; });
  champ.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const l = $('menu').hidden ? [] : proposees();
    if (l.length && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); choisi = (choisi + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length; montrerMenu(); return; }
    if (l.length && (e.key === 'Tab' || (e.key === 'Enter' && champ.value !== `/${l[choisi].name}`))) { e.preventDefault(); prendre(l[choisi]); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); poster(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (!$('menu').hidden) $('menu').hidden = true;
    else if (occupe) envoyer('stop');
  });

  // --- Messages de l'extension
  let debut = 0; let pret = false;
  const MOTS = ['Réfléchit', 'Cogite', 'Explore', 'Déploie ses ailes', 'Lace ses sandales', 'Prend son envol', 'Porte le message', 'Survole le sujet',
    'Consulte les dieux', 'Descend de l’Olympe', 'Relie les points', 'Mijote', 'Démêle', 'Peaufine', 'Cherche la voie', 'File comme le vent'].map(tr);
  const sobre = matchMedia('(prefers-reduced-motion: reduce)');
  let mot = ''; let frappe; let change = 0;
  // Le nouveau mot remplace l'ancien lettre par lettre.
  const ecrireMot = (texte) => {
    if (texte === mot) return;
    const avant = $('mot').textContent; mot = texte;
    clearInterval(frappe);
    if (sobre.matches) { $('mot').textContent = texte; return; }
    let i = 0;
    frappe = setInterval(() => {
      i++;
      $('mot').textContent = texte.slice(0, i) + avant.slice(i);
      if (i >= Math.max(texte.length, avant.length)) clearInterval(frappe);
    }, 30);
  };
  const battre = () => {
    const s = Math.round((Date.now() - debut) / 1000);
    const attend = cartes.size > 0;
    $('travail').hidden = pret && !occupe;
    $('travail').classList.toggle('calme', attend);
    $('duree').textContent = pret && occupe && !attend ? (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`) : '';
    if (!pret) ecrireMot(tr('Ouverture de la session…'));
    else if (attend) ecrireMot(tr('Attend ta réponse'));
    else if (occupe && (Date.now() > change || !mot.endsWith('…') || mot === tr('Ouverture de la session…'))) {
      change = Date.now() + 6000;
      const autres = MOTS.filter((m) => `${m}…` !== mot);
      ecrireMot(`${autres[Math.floor(Math.random() * autres.length)]}…`);
    }
  };
  setInterval(() => { if (occupe) battre(); }, 1000);

  const recevoir = {
    vider() { clore(); messages.replaceChildren(); outils.clear(); cartes.clear(); plan = undefined; },
    maj({ maj: u }) {
      switch (u.sessionUpdate) {
        case 'agent_message_chunk': couler('reponse', u); break;
        case 'agent_thought_chunk': couler('pensee', u); break;
        case 'user_message_chunk': relire(u); break;
        case 'tool_call': case 'tool_call_update': outil(u); break;
        case 'plan': majPlan(u); break;
        case 'available_commands_update': commandes = u.availableCommands; break;
      }
    },
    activite(m) {
      if (m.occupe && !occupe) debut = Date.now();
      if (m.pret && !pret) { clore(); descendre(true); }
      occupe = m.occupe; pret = m.pret;
      $('attente').replaceChildren(...m.file.map((x) => {
        const d = el('div'); d.append(el('span', '', `${tr('En attente : ')}${x.texte || 'image'}${x.texte && x.images ? ' (+ image)' : ''}`), icone(tr('Retirer de la file'), 'M5 5l10 10M15 5L5 15', () => envoyer('retirer', { id: x.id }))); return d;
      }));
      battre(); ajuster(); descendre();
    },
    parti({ id }) { const b = bulles.get(id); bulles.delete(id); dernier = ''; if (b) bulle(b.texte, b.jointes.map((j) => j.src)); descendre(true); },
    refus({ id }) { // rendu à la zone de saisie
      const b = bulles.get(id); bulles.delete(id);
      if (b) { champ.value = [b.texte, champ.value].filter(Boolean).join('\n'); jointes = [...b.jointes, ...jointes]; memoriser({ brouillon: champ.value }); montrerJointes(); champ.focus(); }
    },
    fini({ raison }) {
      clore();
      if (raison === 'cancelled') ajouter(el('div', 'note', tr('Arrêté.')));
      const texte = dernier;
      const p = el('div', 'pied');
      p.append(texte ? icone(tr('Copier la réponse'), COPIE, () => envoyer('copier', { texte })) : el('span'), el('time', '', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
      ajouter(p);
    },
    demande: carte,
    demandeFermee({ id }) { cartes.get(id)?.remove(); cartes.delete(id); battre(); champ.focus(); },
    reglages({ reglages }) {
      const b = (r) => { const x = el('button', '', r.texte); x.type = 'button'; x.title = r.titre; x.addEventListener('click', () => envoyer('reglage', { id: r.id })); return x; };
      const mode = reglages.filter((r) => r.id === 'edit_approval_policy');
      $('droite').replaceChildren(...mode.map(b));
      $('gauche').replaceChildren(...reglages.filter((r) => !mode.includes(r)).map(b));
    },
    note({ texte, erreur }) { clore(); ajouter(el('div', `note${erreur ? ' erreur' : ''}`, texte)); },
    panne({ texte }) {
      clore(); $('travail').hidden = true;
      const c = ajouter(el('div', 'carte')); const b = el('button', 'principal', tr('Relancer')); const z = el('div', 'choix');
      b.type = 'button'; b.addEventListener('click', () => envoyer('relancer')); z.append(b); c.append(el('div', 'question', texte), z);
    },
    focus() { if (!entete.edite() && !document.activeElement?.closest('.carte')) champ.focus(); },
  };
  window.addEventListener('message', ({ data: m }) => recevoir[m.type]?.(m));

  champ.value = memoire().brouillon || '';
  ajuster(); battre(); champ.focus();
  envoyer('pret');
})();
