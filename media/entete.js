/* global acquireVsCodeApi */
// Barre du haut : nom, signet, historique, nouvelle session.
// eslint-disable-next-line no-unused-vars
function Entete(rendreFocus) {
  const vs = acquireVsCodeApi();
  const envoyer = (type, x = {}) => vs.postMessage({ type, ...x });
  const $ = (id) => document.getElementById(id);
  const { textes } = JSON.parse(document.body.dataset.reglages);
  const t = (texte) => textes[texte] || texte;
  const memoriser = (x) => vs.setState({ ...vs.getState(), ...x });

  for (const id of ['epingler', 'historique', 'nouvelle']) {
    $(id).addEventListener('click', () => { envoyer(id); rendreFocus(); });
  }

  // Renommer : Entrée ou clic ailleurs valide, Échap annule.
  const champ = $('saisie-titre');
  const editer = (ouvert) => {
    champ.hidden = !ouvert;
    $('titre').hidden = ouvert;
    $('renommer').hidden = ouvert;
  };
  const finir = (valider) => {
    if (champ.hidden) return;
    const titre = champ.value.trim();
    editer(false);
    if (valider && titre && titre !== $('titre').textContent) envoyer('renommer', { titre });
  };
  const commencer = () => {
    if ($('renommer').disabled) return;
    champ.value = $('titre').textContent;
    editer(true);
    champ.focus();
    champ.select();
  };
  $('renommer').addEventListener('click', commencer);
  $('titre').addEventListener('dblclick', commencer);
  champ.addEventListener('blur', () => finir(true));
  champ.addEventListener('keydown', (e) => {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    e.stopPropagation();
    finir(e.key === 'Enter');
    rendreFocus();
  });

  window.addEventListener('message', ({ data: m }) => {
    if (m.type !== 'etat') return;
    $('titre').textContent = m.titre;
    $('epingler').disabled = !m.session;
    $('renommer').disabled = !m.session;
    $('epingler').setAttribute('aria-pressed', String(m.epinglee));
    $('epingler').title = t(m.epinglee ? 'Retirer le signet de cette session' : 'Mettre un signet à cette session');
    memoriser({ session: m.session, titre: m.titre });
  });
  return { t, envoyer, memoriser, memoire: () => vs.getState() || {}, edite: () => !champ.hidden };
}
