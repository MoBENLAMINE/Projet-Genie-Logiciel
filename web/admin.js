// Validation des garages par l'administrateur (écran 11 de la maquette 2027), branché sur /admin/garages.
// La page n'est visible que pour un compte « administrateur » ; le contrôle réel est fait par l'API.
// Les documents et le motif de refus de la maquette ne sont pas affichés : l'API ne les stocke pas.
'use strict';

const STATUTS_ADMIN = { en_attente: 'En attente', valide: 'Validés', refuse: 'Refusés' };
const LIBELLES_STATUT_ADMIN = { en_attente: ['En attente de validation', 'ambre'], valide: ['Validé', ''], refuse: ['Refusé', 'rouge'] };

let garagesAdmin = [];
let statutAdmin = 'en_attente';
let garageAdmin = null; // identifiant du garage affiché dans la fiche

async function vueAdmin() {
  const vue = nouvelleVue();
  if (!session) { location.replace(lienConnexion()); return; }
  if (session.role !== 'administrateur') {
    vueCourante(el('div', { className: 'page' }, etatVide('Espace réservé à l’administrateur', 'Ce compte n’a pas accès à la validation des garages.', bouton('Trouver un garage', { href: '#/recherche' }))), { titre: 'Garages à valider' });
    return;
  }
  vueCourante(chargement('Chargement des garages…'), { titre: 'Garages à valider', page: 'admin' });
  try {
    garagesAdmin = await api('/admin/garages');
  } catch (err) {
    if (estPerimee(vue)) return;
    if (err.statut === 401) { session = null; location.replace(lienConnexion()); return; }
    vueCourante(el('div', { className: 'page' }, alerte(err.message)), { titre: 'Garages à valider' });
    return;
  }
  if (estPerimee(vue)) return;
  dessinerAdmin();
}

function dessinerAdmin() {
  const compte = (statut) => garagesAdmin.filter((g) => g.statut === statut).length;
  const liste = garagesAdmin.filter((g) => g.statut === statutAdmin);
  if (!liste.some((g) => g.id === garageAdmin)) garageAdmin = liste[0] ? liste[0].id : null;
  const choisi = liste.find((g) => g.id === garageAdmin);

  const onglets = el('div', { className: 'admin-onglets', role: 'group', 'aria-label': 'Filtrer par statut' },
    Object.entries(STATUTS_ADMIN).map(([cle, nom]) => el('button', {
      type: 'button',
      className: cle === statutAdmin ? 'btn plein' : 'btn clair',
      'aria-pressed': cle === statutAdmin ? 'true' : 'false',
      onclick: () => { statutAdmin = cle; garageAdmin = null; dessinerAdmin(); },
    }, `${nom} (${compte(cle)})`)));

  const colonne = liste.length === 0
    ? etatVide('Aucun garage ici', 'Rien à traiter dans cette liste pour le moment.')
    : el('ul', { className: 'admin-liste', 'aria-label': 'Garages' }, liste.map((g) => el('li', {},
      el('button', {
        type: 'button',
        className: g.id === garageAdmin ? 'admin-carte active' : 'admin-carte',
        'aria-current': g.id === garageAdmin ? 'true' : null,
        onclick: () => { garageAdmin = g.id; dessinerAdmin(); },
      }, el('b', {}, g.nom), el('span', { className: 'petit gris' }, `${g.ville} · ${g.email_garagiste}`)))));

  const fiche = choisi
    ? ficheAdmin(choisi)
    : etatVide('Choisissez un garage', 'Sélectionnez un garage dans la liste pour voir sa fiche.');

  vueCourante(el('div', { className: 'page admin' },
    el('div', { className: 'admin-entete' }, el('h1', {}, 'Garages à valider'), onglets),
    el('div', { className: 'admin-grille' }, colonne, fiche)),
    { titre: 'Garages à valider', page: 'admin' });
}

function ficheAdmin(g) {
  const [libelle, genre] = LIBELLES_STATUT_ADMIN[g.statut] || [g.statut, ''];
  const lignes = [
    ['Adresse', `${g.adresse}, ${g.ville}`],
    ['Horaires', g.horaires],
    ['Téléphone', g.telephone || 'Non renseigné'],
    ['Compte du garagiste', g.email_garagiste],
  ];
  return el('section', { className: 'admin-fiche', 'aria-labelledby': 'admin-fiche-titre' },
    el('header', {}, el('h2', { id: 'admin-fiche-titre' }, g.nom), pastille(libelle, genre)),
    el('dl', {}, lignes.map(([cle, valeur]) => el('div', {}, el('dt', { className: 'petit gris' }, cle), el('dd', {}, valeur)))),
    el('div', { className: 'boutons' },
      g.statut !== 'refuse' ? bouton('Refuser le dossier', { genre: 'danger', onclick: (e) => pendant(e.currentTarget, () => changerStatutAdmin(g, 'refuse')) }) : null,
      g.statut !== 'valide' ? bouton('Valider le garage', { onclick: (e) => pendant(e.currentTarget, () => changerStatutAdmin(g, 'valide')) }) : null));
}

async function changerStatutAdmin(g, statut) {
  try {
    const maj = await api(`/admin/garages/${g.id}/statut`, { methode: 'PATCH', corps: { statut } });
    Object.assign(g, maj);
    notifier(statut === 'valide' ? `${g.nom} est validé et visible par les clients.` : `${g.nom} est refusé.`);
    dessinerAdmin();
  } catch (err) {
    if (err.statut === 401) { session = null; location.replace(lienConnexion()); return; }
    notifier(err.message, true);
  }
}
