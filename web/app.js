// En-tête, navigation mobile et routage du site Garabat.
// Routes : #/ (accueil), #/recherche, #/garage/:id, #/confirmation/:id, #/rendez-vous, #/connexion,
// #/inscription, #/compte et #/garagiste/profil|prestations|planning. Les paramètres suivent le « ? ».
'use strict';

const ROUTES = [
  [/^#\/recherche$/, vueRecherche, 'recherche'],
  [/^#\/garage\/(\d+)$/, vueReservation, 'recherche'],
  [/^#\/confirmation\/(\d+)$/, vueConfirmation, 'recherche'],
  [/^#\/rendez-vous$/, vueMesRendezVous, 'rendez-vous'],
  [/^#\/connexion$/, vueConnexion, 'compte'],
  [/^#\/inscription$/, vueInscription, 'compte'],
  [/^#\/compte$/, vueCompte, 'compte'],
  [/^#\/garagiste\/(profil|prestations|planning)$/, vueEspaceGarage, 'garage'],
  [/^#\/admin\/connexion$/, vueConnexionAdmin, 'compte'],
  [/^#\/admin\/garages$/, vueAdmin, 'admin'],
];

function dessinerNavigation(section) {
  const lienNav = (texte, href, nom) => el('a', { href, 'aria-current': nom && nom === section ? 'page' : null }, texte);
  const garage = session?.role === 'garage';
  const liens = [lienNav('Trouver un garage', '#/recherche', 'recherche')];
  if (garage) liens.push(lienNav('Mon espace garage', '#/garagiste/planning', 'garage'));
  else if (session) liens.push(lienNav('Mes rendez-vous', '#/rendez-vous', 'rendez-vous'));
  else liens.push(lienNav('Vous êtes garagiste ?', '#/inscription?role=garage'));
  if (session?.role === 'administrateur') liens.splice(0, liens.length, lienNav('Garages à valider', '#/admin/garages', 'admin'));

  const menu = el('div', { id: 'menu', className: 'menu-flottant', popover: 'auto', onclick: () => menu.hidePopover() },
    liens.map((l) => l.cloneNode(true)),
    session
      ? [lienNav('Mon compte', '#/compte', 'compte'), el('button', { type: 'button', onclick: deconnecter }, 'Se déconnecter')]
      : [lienNav('Se connecter', '#/connexion'), lienNav('Créer un compte', '#/inscription')]);

  $('#entete').replaceChildren(
    el('div', { className: 'nav-gauche' }, logo(), el('nav', { 'aria-label': 'Navigation principale' }, liens)),
    session
      ? el('button', { type: 'button', className: 'nav-compte', popovertarget: 'menu', 'aria-label': `Menu du compte de ${session.nom}` }, el('b', { className: 'petit' }, session.nom), avatar())
      : el('div', { className: 'nav-compte' }, bouton('Se connecter', { genre: 'texte', href: '#/connexion' }), bouton('Créer un compte', { href: '#/inscription' })),
    el('button', { type: 'button', className: 'nav-menu', popovertarget: 'menu', 'aria-label': 'Menu' }, icone('menu', 24)),
    menu);

  const onglet = (texte, nom, href, cle) => el('a', { href, 'aria-current': cle === section ? 'page' : null }, icone(nom, 24), texte);
  $('#onglets').replaceChildren(
    onglet('Rechercher', 'search', section === 'accueil' ? '#/' : '#/recherche', section === 'accueil' ? 'accueil' : 'recherche'),
    garage ? onglet('Mon garage', 'store', '#/garagiste/planning', 'garage')
      : session?.role === 'administrateur' ? onglet('Garages', 'store', '#/admin/garages', 'admin')
      : onglet('Rendez-vous', 'calendar', '#/rendez-vous', 'rendez-vous'),
    onglet('Compte', 'user', session ? '#/compte' : '#/connexion', 'compte'));
}

// Une page peut demander un nettoyage quand on la quitte (la carte, par exemple).
let nettoyage = null;
function auDepart(fn) { nettoyage = fn; }

let pageAffichee = null;
function naviguer() {
  if (nettoyage) { nettoyage(); nettoyage = null; }
  for (const fenetre of document.querySelectorAll('dialog[open]')) fenetre.close();
  const chemin = location.hash.split('?')[0];
  const route = ROUTES.find(([motif]) => motif.test(chemin));
  dessinerNavigation(route ? route[2] : 'accueil');
  if (pageAffichee !== chemin) {
    window.scrollTo(0, 0);
    if (pageAffichee !== null) $('#app').focus({ preventScroll: true });
    pageAffichee = chemin;
  }
  if (route) route[1](route[0].exec(chemin)[1]);
  else vueAccueil();
}

window.addEventListener('hashchange', naviguer);
chargerSession().then(naviguer);
