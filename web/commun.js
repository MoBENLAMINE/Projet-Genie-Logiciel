// Outils partagés par toutes les pages du site Garabat : DOM, appels à l'API, dates, briques visuelles.
// Tout contenu venant de l'API est écrit avec textContent (jamais innerHTML).
'use strict';

const PRESTATIONS = {
  vidange: { nom: 'Vidange', icone: 'droplet' },
  freins: { nom: 'Freins', icone: 'disc-3' },
  diagnostic: { nom: 'Diagnostic', icone: 'gauge' },
  revision: { nom: 'Révision', icone: 'clipboard-check' },
};
const DEFAULT_VILLE = 'Rabat';

// L'API ne stocke pas de photos : chaque garage reçoit une photo d'illustration, toujours la même.
const PHOTOS = ['facade-bleue', 'atelier', 'agdal', 'freins'];
const photoDe = (garageId, petite = false) => `assets/photos/${PHOTOS[(garageId - 1) % PHOTOS.length]}${petite ? '-petit' : ''}.jpg`;

class ErreurApi extends Error {
  constructor(statut, corps) {
    super((corps && corps.erreur) || 'Une erreur est survenue. Réessayez dans un instant.');
    this.statut = statut;
    this.corps = corps || {};
  }
}

// Même limite que les styles « Mobile » de styles.css.
const petitEcran = () => matchMedia('(max-width: 760px)').matches;

// ---------- DOM ----------

const $ = (selecteur) => document.querySelector(selecteur);

function el(balise, attributs = {}, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === null || valeur === false) continue;
    if (cle === 'className') noeud.className = valeur;
    else if (cle.startsWith('on')) noeud.addEventListener(cle.slice(2), valeur);
    else noeud.setAttribute(cle, valeur === true ? '' : String(valeur));
  }
  for (const enfant of enfants.flat()) {
    if (enfant === null || enfant === undefined || enfant === false) continue;
    noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  }
  return noeud;
}

function icone(nom, taille = 20) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('width', taille);
  svg.setAttribute('height', taille);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', `assets/icones.svg#${nom}`);
  svg.append(use);
  return svg;
}

// Affiche une page. « cadre » choisit l'habillage : site (en-tête), auth (plein écran) ou garage (menu latéral).
function vueCourante(contenu, { titre, cadre = 'site', page = '' } = {}) {
  document.body.dataset.cadre = cadre;
  document.body.dataset.page = page;
  document.title = titre ? `${titre} | Garabat` : 'Garabat : trouver un garage à Rabat';
  $('#app').replaceChildren(...[].concat(contenu));
}

// Un appel lent ne doit pas remplacer la page que l'on a ouverte entre-temps.
let numeroDeVue = 0;
const nouvelleVue = () => { numeroDeVue += 1; return numeroDeVue; };
const estPerimee = (numero) => numero !== numeroDeVue;

function notifier(texte, erreur = false) {
  const zone = $('#notification');
  zone.textContent = texte;
  zone.className = erreur ? 'notification erreur' : 'notification';
  zone.hidden = false;
  clearTimeout(notifier.minuteur);
  notifier.minuteur = setTimeout(() => { zone.hidden = true; }, 5000);
}

// ---------- API ----------

async function api(chemin, { methode = 'GET', corps } = {}) {
  const options = { method: methode, credentials: 'same-origin', headers: {} };
  if (corps !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(corps);
  }
  let reponse;
  try {
    reponse = await fetch(chemin, options);
  } catch (_) {
    throw new ErreurApi(0, { erreur: 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.' });
  }
  let donnees = null;
  try { donnees = await reponse.json(); } catch (_) { donnees = null; }
  if (!reponse.ok) throw new ErreurApi(reponse.status, donnees);
  return donnees;
}

// Garages validés, avec leurs prestations toujours dans le même ordre.
async function chargerGarages() {
  const ordre = Object.keys(PRESTATIONS);
  const garages = await api('/garages');
  for (const g of garages) g.prestations.sort((a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type));
  return garages;
}

// Compte connecté ({ id, nom, email, role }) ou null.
let session = null;

async function chargerSession() {
  try {
    session = await api('/auth/moi');
  } catch (_) {
    session = null;
  }
  return session;
}

// ---------- Dates (heure locale, au format de l'API AAAA-MM-JJTHH:MM) ----------

const deuxChiffres = (n) => String(n).padStart(2, '0');
const dateISO = (d) => `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`;
const aujourdhui = () => dateISO(new Date());
const midi = (iso) => new Date(`${iso}T12:00:00`);
const heureDe = (creneau) => creneau.slice(11, 16);
const dateDe = (creneau) => creneau.slice(0, 10);
const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);
const dateFr = (iso, options) => midi(iso).toLocaleDateString('fr-FR', options);

function ajouterJours(iso, n) {
  const d = midi(iso);
  d.setDate(d.getDate() + n);
  return dateISO(d);
}

function avancerMinutes(creneau, minutes) {
  const d = new Date(`${creneau}:00`);
  d.setMinutes(d.getMinutes() + minutes);
  return `${dateISO(d)}T${deuxChiffres(d.getHours())}:${deuxChiffres(d.getMinutes())}`;
}

const estDateValide = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && !Number.isNaN(midi(iso).getTime());
const moisCourt = (iso) => dateFr(iso, { month: 'short' });
const jourSemaine = (iso) => dateFr(iso, { weekday: 'long' });
const jourMois = (iso) => `${midi(iso).getDate()} ${moisCourt(iso)}`;
const dateCourte = (iso) => majuscule(dateFr(iso, { weekday: 'short', day: 'numeric', month: 'short' }));
const dateLongue = (iso) => dateFr(iso, { weekday: 'long', day: 'numeric', month: 'long' });

function dansCombien(iso) {
  const jours = Math.round((midi(iso) - midi(aujourdhui())) / 86400000);
  if (jours <= 0) return 'Aujourd’hui';
  return jours === 1 ? 'Demain' : `Dans ${jours} jours`;
}

const formaterMAD = (montant) => `${Number(montant).toLocaleString('fr-FR')} MAD`;

// ---------- Adresses de page (#/chemin?cle=valeur) ----------

function lien(base, parametres = {}) {
  const query = Object.entries(parametres)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}

function parametresDuHash() {
  const debut = location.hash.indexOf('?');
  return new URLSearchParams(debut === -1 ? '' : location.hash.slice(debut + 1));
}

const lienConnexion = (retour = location.hash) => lien('#/connexion', { retour });

const lienItineraire = (g) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${g.adresse}, ${g.ville}, Maroc`)}`;

// ---------- Briques visuelles ----------

const logo = (href = '#/') => el('a', { className: 'logo', href, 'aria-label': 'Garabat, accueil' }, el('b', {}, 'Gara'), el('b', {}, 'bat'));

// La plaque : signature de la maquette, une date écrite comme une plaque d'immatriculation marocaine.
function plaque(creneau, taille = '') {
  const iso = dateDe(creneau);
  const heure = creneau.length > 10 ? heureDe(creneau) : '--:--';
  const texte = creneau.length > 10 ? `${dateLongue(iso)} à ${heure}` : dateLongue(iso);
  return el('span', { className: `plaque ${taille}`, role: 'img', 'aria-label': texte },
    el('b', {}, deuxChiffres(midi(iso).getDate())), el('b', {}, moisCourt(iso)), el('b', {}, heure));
}

// Bouton ou lien selon la présence de href. genre : plein, sombre, clair, danger, texte.
function bouton(texte, { genre = 'plein', grand = false, icone: nom, href, ...attributs } = {}) {
  const base = { className: `btn ${genre}${grand ? ' grand' : ''}`, ...attributs };
  const contenu = [nom && icone(nom), el('span', {}, texte)];
  return href ? el('a', { href, ...base }, contenu) : el('button', { type: 'button', ...base }, contenu);
}

const boutonItineraire = (g, options = {}) => bouton('Itinéraire', {
  genre: 'clair', icone: 'navigation', href: lienItineraire(g), target: '_blank', rel: 'noopener', ...options,
});

const pastille = (texte, genre = '') => el('span', { className: `pastille ${genre}` }, texte);

let numeroDeChamp = 0;
function champ(libelle, { aide, className = '', options, ...attributs } = {}) {
  numeroDeChamp += 1;
  const id = `champ-${numeroDeChamp}`;
  const aideId = aide ? `${id}-aide` : undefined;
  const saisie = options
    ? el('select', { id, className: 'saisie', ...attributs }, options.map(([valeur, texte]) => el('option', { value: valeur }, texte)))
    : el('input', { id, className: 'saisie', type: 'text', 'aria-describedby': aideId, ...attributs });
  if (attributs.value !== undefined) saisie.value = attributs.value;
  let boite = saisie;
  if (attributs.type === 'password') {
    const voir = el('button', { type: 'button', className: 'voir', 'aria-label': 'Afficher le mot de passe', 'aria-pressed': 'false' }, icone('eye'));
    voir.addEventListener('click', () => {
      const visible = saisie.type === 'password';
      saisie.type = visible ? 'text' : 'password';
      voir.setAttribute('aria-pressed', String(visible));
      voir.replaceChildren(icone(visible ? 'eye-off' : 'eye'));
    });
    boite = el('div', { className: 'avec-bouton' }, saisie, voir);
  }
  const bloc = el('div', { className: `champ ${className}` },
    el('label', { for: id }, libelle), boite, aide && el('p', { id: aideId, className: 'petit gris' }, aide));
  return { bloc, saisie };
}

const alerte = (texte) => el('p', { className: 'alerte', role: 'alert' }, texte);
const chargement = (texte) => el('p', { className: 'chargement', role: 'status' }, texte);

function etatVide(titre, texte, action) {
  return el('div', { className: 'vide' }, el('h3', {}, titre), el('p', { className: 'gris' }, texte), action);
}

// Fenêtre modale native. « contenu » reçoit la fonction de fermeture.
function ouvrirFenetre(titre, contenu) {
  const fenetre = el('dialog', { className: 'fenetre', 'aria-label': titre });
  const fermer = () => fenetre.close();
  fenetre.append(
    el('div', { className: 'fenetre-titre' }, el('h3', {}, titre),
      el('button', { type: 'button', className: 'carre', 'aria-label': 'Fermer', onclick: fermer }, icone('x'))),
    ...[].concat(contenu(fermer)).filter(Boolean));
  fenetre.addEventListener('close', () => fenetre.remove());
  document.body.append(fenetre);
  fenetre.showModal();
}

// Désactive le bouton pendant l'action, pour éviter un double envoi.
async function pendant(btn, action) {
  btn.disabled = true;
  try {
    return await action();
  } finally {
    btn.disabled = false;
  }
}
