// Site Garabat : recherche de garages (écran 03) et prise de rendez-vous (écran 04).
// Thème sombre de la maquette Figma « Garage Rabat - Maquettes v2 ».
// Tout contenu venant de l'API est écrit avec textContent (jamais innerHTML).
'use strict';

const PRESTATIONS = { vidange: 'Vidange', freins: 'Freins', diagnostic: 'Diagnostic', revision: 'Révision' };
const PHOTOS = ['assets/8113212969e7e3dd.png', 'assets/3dd93907d7f96c86.png', 'assets/cb3184eddafac126.png'];
const ICONES = {
  pin: 'assets/0b790ab24e0ca14a.svg',
  wrench: 'assets/29775ffb564bb1c5.svg',
  calendrier: 'assets/96e9f9bfb963f4f8.svg',
  recherche: 'assets/f3e7ce611c72adb9.svg',
  coche: 'assets/188ee617b0d19034.svg',
  cocheTeal: 'assets/1b9ecdc6e7b9cc05.svg',
  cocheOption: 'assets/1b379ee34d735a03.svg',
  etoile: 'assets/e275156eb267c7ce.svg',
  pinPetit: 'assets/7f91d45d89b737b0.svg',
  fleche: 'assets/e4dee7deef370c58.svg',
  flecheClaire: 'assets/5a5c4cb556a640a6.svg',
  horloge: 'assets/de61cb6c9941e01a.svg',
  calendrierSombre: 'assets/081aea20c28563a8.svg',
};
// Centre de Rabat, et point de repli quand l'adresse d'un garage ne se géolocalise pas.
const CENTRE_RABAT = [34.0209, -6.8416];
const NB_JOURS = 6;
const DEFAULT_VILLE = 'Rabat';

class ErreurApi extends Error {
  constructor(statut, corps) {
    super((corps && corps.erreur) || 'Une erreur est survenue.');
    this.statut = statut;
    this.corps = corps || {};
  }
}

// ---------- Outils ----------

const $ = (selecteur) => document.querySelector(selecteur);

function el(balise, attributs = {}, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === null || valeur === false) continue;
    if (cle === 'className') noeud.className = valeur;
    else if (cle === 'style') noeud.setAttribute('style', valeur);
    else if (cle.startsWith('on')) noeud.addEventListener(cle.slice(2), valeur);
    else noeud.setAttribute(cle, valeur === true ? '' : String(valeur));
  }
  for (const enfant of enfants) {
    if (enfant === null || enfant === undefined || enfant === false) continue;
    noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  }
  return noeud;
}

const icone = (nom, classe = '') => el('img', { src: ICONES[nom], alt: '', className: classe, 'aria-hidden': 'true' });

function vueCourante(contenu) {
  const app = $('#app');
  app.replaceChildren(...[].concat(contenu));
  app.focus({ preventScroll: true });
}

function notifier(texte, erreur = false) {
  const zone = $('#notification');
  zone.textContent = texte;
  zone.className = erreur ? 'notification erreur' : 'notification';
  zone.hidden = false;
  clearTimeout(notifier.minuteur);
  notifier.minuteur = setTimeout(() => { zone.hidden = true; }, 4000);
}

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
    throw new ErreurApi(0, { erreur: "Impossible de joindre le serveur. Vérifiez que l'API tourne." });
  }
  let donnees = null;
  try { donnees = await reponse.json(); } catch (_) { donnees = null; }
  if (!reponse.ok) throw new ErreurApi(reponse.status, donnees);
  return donnees;
}

function dateISO(d) {
  const mois = String(d.getMonth() + 1).padStart(2, '0');
  const jour = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mois}-${jour}`;
}

function ajouterJours(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dateISO(d);
}

function formaterCreneau(d) {
  return `${dateISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function avancerMinutes(creneau, minutes) {
  const d = new Date(`${creneau}:00`);
  d.setMinutes(d.getMinutes() + minutes);
  return formaterCreneau(d);
}

const heureDe = (creneau) => creneau.slice(11, 16);
const dateDe = (creneau) => creneau.slice(0, 10);
const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

function jourLong(iso) {
  return majuscule(new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
}

function jourCourt(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
}

function dateLongue(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

const formaterMAD = (montant) => `${Number(montant).toLocaleString('fr-FR')} MAD`;

function lien(base, parametres) {
  const query = Object.entries(parametres)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}

function parametresDuHash() {
  return new URLSearchParams(location.hash.split('?')[1] || '');
}

// ---------- Recherche (écran 03) ----------

async function vueRecherche() {
  const parametres = parametresDuHash();
  const ville = parametres.get('ville') || DEFAULT_VILLE;
  const prestation = parametres.get('prestation') || 'vidange';
  const date = parametres.get('date') || ajouterJours(dateISO(new Date()), 1);

  const champVille = el('input', { id: 'ville', type: 'text', value: ville, maxlength: 100, required: true });
  const champPrestation = el('select', { id: 'prestation' },
    ...Object.entries(PRESTATIONS).map(([valeur, libelle]) =>
      el('option', { value: valeur, selected: valeur === prestation }, libelle)));
  const champDate = el('input', { id: 'date', type: 'date', value: date, min: dateISO(new Date()), required: true });

  const barre = el('form', {
    className: 'carte barre-recherche',
    onsubmit: (e) => {
      e.preventDefault();
      location.hash = lien('#/', {
        ville: champVille.value.trim() || DEFAULT_VILLE,
        prestation: champPrestation.value,
        date: champDate.value,
      });
    },
  },
    el('div', { className: 'segment' }, icone('pin'),
      el('div', { style: 'flex:1;min-width:0' },
        el('label', { for: 'ville' }, 'VILLE'), champVille)),
    el('div', { className: 'segment' }, icone('wrench'),
      el('div', { style: 'flex:1;min-width:0' },
        el('label', { for: 'prestation' }, 'PRESTATION'), champPrestation)),
    el('div', { className: 'segment' }, icone('calendrier'),
      el('div', { style: 'flex:1;min-width:0' },
        el('label', { for: 'date' }, 'DATE'), champDate)),
    el('button', { type: 'submit', className: 'bouton bouton-recherche' }, icone('recherche'), 'Rechercher'));

  const zone = el('div', { className: 'chargement' }, 'Recherche en cours…');
  vueCourante([barre, zone]);

  let garages;
  try {
    garages = await api(lien('/garages', { ville, prestation }));
  } catch (err) {
    zone.className = 'alerte';
    zone.textContent = err.message;
    return;
  }
  garages.sort((a, b) => (a.prestations[0]?.prix_mad ?? 0) - (b.prestations[0]?.prix_mad ?? 0));

  if (garages.length === 0) {
    zone.className = 'vide';
    zone.textContent = `Aucun garage ne propose ${PRESTATIONS[prestation].toLowerCase()} à ${ville} pour le moment.`;
    return;
  }

  const cartes = garages.map((g, i) => carteGarage(g, { ville, prestation, date, photo: PHOTOS[i % PHOTOS.length] }));
  const plan = carteCarte(garages, { ville, prestation, date });

  vueCourante([
    barre,
    el('div', { className: 'division' },
      el('section', { className: 'resultats' },
        el('div', { className: 'entete-resultats' },
          el('h1', {}, `${garages.length} garage${garages.length > 1 ? 's' : ''} disponible${garages.length > 1 ? 's' : ''} à ${ville}`)),
        el('div', { className: 'grille-garages' }, ...cartes)),
      plan),
  ]);
}

function carteGarage(garage, { ville, prestation, date, photo }) {
  const offre = garage.prestations[0];
  const reservation = lien(`#/garage/${garage.id}`, { ville, prestation, date });
  return el('article', { className: 'carte garage' },
    el('div', { className: 'garage-photo' },
      el('img', { className: 'fond', src: photo, alt: '' }),
      el('div', { className: 'haut-photo' },
        el('span', { className: 'pilule verifie' }, icone('coche'), 'Vérifié'))),
    el('div', { className: 'garage-corps' },
      el('h3', { className: 'garage-nom' }, garage.nom),
      el('div', { className: 'ligne-meta' }, icone('pinPetit'), `${garage.ville} · ${garage.adresse}`),
      el('div', { className: 'etiquettes' },
        ...garage.prestations.map((p) => el('span', { className: 'etiquette' }, PRESTATIONS[p.type]))),
      el('div', { className: 'pied-carte' },
        el('span', { className: 'prix-depart' }, `Dès ${formaterMAD(offre.prix_mad).replace(' MAD', '')} MAD`),
        el('a', { className: 'bouton-reserver', href: reservation }, 'Réserver', icone('fleche')))));
}

// Carte réelle (Leaflet) dans le style sombre de la maquette. Les adresses sont géolocalisées une fois
// (Nominatim, résultat mis en cache dans le navigateur) ; sans résultat, le garage est placé près du centre.
const CLE_GEO = 'garabat-geo-v1';
let fileGeo = Promise.resolve();

function geolocaliser(adresse, ville) {
  const requete = `${adresse}, ${ville}, Maroc`;
  const tampon = JSON.parse(localStorage.getItem(CLE_GEO) || '{}');
  if (requete in tampon) return Promise.resolve(tampon[requete]);
  // Une seule requête à la fois, espacée d'une seconde (règle d'usage de Nominatim).
  const suivant = fileGeo.then(() => new Promise((ok) => setTimeout(ok, 1100)))
    .then(() => fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(requete)}`,
      { headers: { 'Accept-Language': 'fr' } }))
    .then((r) => r.json())
    .then((resultats) => {
      const point = resultats[0] ? [Number(resultats[0].lat), Number(resultats[0].lon)] : null;
      const cache = JSON.parse(localStorage.getItem(CLE_GEO) || '{}');
      cache[requete] = point;
      localStorage.setItem(CLE_GEO, JSON.stringify(cache));
      return point;
    })
    .catch(() => null);
  fileGeo = suivant;
  return suivant;
}

function pointDeRepli(id) {
  return [CENTRE_RABAT[0] + (((id * 37) % 100) - 50) * 0.002, CENTRE_RABAT[1] + (((id * 53) % 100) - 50) * 0.002];
}

function carteCarte(garages, { ville, prestation, date }) {
  const conteneur = el('div', { id: 'carte', className: 'carte carte-plan', 'aria-label': 'Carte des garages' });
  if (typeof L === 'undefined') {
    conteneur.append(el('p', { className: 'vide', style: 'padding:24px' }, 'Carte indisponible.'));
    return conteneur;
  }
  // Le conteneur doit être dans la page avant que Leaflet ne le dessine.
  setTimeout(() => {
    const carte = L.map(conteneur, { zoomControl: true }).setView(CENTRE_RABAT, 13);
    const cleCarto = (window.GARABAT_CONFIG && window.GARABAT_CONFIG.cartoKey) || '';
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${cleCarto ? `?key=${encodeURIComponent(cleCarto)}` : ''}`, {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(carte);
    // Les marqueurs apparaissent tout de suite, à leur position de repli, puis se déplacent à l'adresse trouvée.
    garages.forEach((g) => {
      const prix = Number(g.prestations[0].prix_mad).toLocaleString('fr-FR');
      const marqueur = L.marker(pointDeRepli(g.id), {
        icon: L.divIcon({ className: 'marqueur-prix', html: `<span>${prix} MAD</span>`, iconSize: null }),
        title: g.nom,
      }).addTo(carte);
      marqueur.on('click', () => { location.hash = lien(`#/garage/${g.id}`, { ville, prestation, date }); });
      geolocaliser(g.adresse, g.ville).then((position) => { if (position) marqueur.setLatLng(position); });
    });
  }, 0);
  return conteneur;
}

// ---------- Prise de rendez-vous (écran 04) ----------

// Un départ est réservable si le créneau n'est pas passé et que les créneaux de 30 minutes suivants
// (durée / 30) sont tous libres. L'API refait ce contrôle à la réservation.
function marquerReservables(creneaux, dureeMin) {
  const statuts = new Map(creneaux.map((c) => [c.debut, c.statut]));
  const maintenant = new Date();
  const nombre = Math.ceil(dureeMin / 30);
  return creneaux.map((c) => {
    let reservable = new Date(`${c.debut}:00`) > maintenant;
    let courant = c.debut;
    for (let i = 0; reservable && i < nombre; i += 1) {
      reservable = statuts.get(courant) === 'libre';
      courant = avancerMinutes(courant, 30);
    }
    return { debut: c.debut, statut: c.statut, reservable };
  });
}

async function vueReservation(garageId) {
  const parametres = parametresDuHash();
  const ville = parametres.get('ville') || DEFAULT_VILLE;
  const date = parametres.get('date') || ajouterJours(dateISO(new Date()), 1);
  const choisie = parametres.get('prestation');
  const debutPropose = parametres.get('debut');

  vueCourante([el('p', { className: 'chargement' }, 'Chargement du garage…')]);

  let garage;
  try {
    const garages = await api(lien('/garages', { ville }));
    garage = garages.find((g) => g.id === Number(garageId));
  } catch (err) {
    return vueCourante([el('p', { className: 'alerte' }, err.message), lienRetour()]);
  }
  if (!garage) {
    return vueCourante([el('h1', {}, 'Garage introuvable'),
      el('p', { className: 'petit', style: 'margin-top:8px' }, "Ce garage n'est pas (ou plus) proposé."), lienRetour()]);
  }

  const prestation = garage.prestations.find((p) => p.type === choisie) || garage.prestations[0];
  const jours = Array.from({ length: NB_JOURS }, (_, i) => ajouterJours(date, i));

  let creneaux;
  try {
    creneaux = await api(`/garages/${garage.id}/creneaux?date=${encodeURIComponent(date)}`);
  } catch (err) {
    return vueCourante([el('p', { className: 'alerte' }, err.message), lienRetour()]);
  }
  const selectionnables = marquerReservables(creneaux, prestation.duree_min);
  const creneauChoisi = selectionnables.find((c) => c.debut === debutPropose && c.reservable)?.debut || null;

  const lienPour = (params) => lien(`#/garage/${garage.id}`, {
    ville, date, prestation: prestation.type, ...params,
  });

  const maintenant = new Date();
  const cellulesCreneaux = selectionnables.map(({ debut, statut, reservable }) => {
    const passe = new Date(`${debut}:00`) <= maintenant;
    const choisi = debut === creneauChoisi;
    if (choisi) {
      return el('button', { type: 'button', className: 'creneau', 'aria-pressed': 'true', onclick: () => { location.hash = lienPour({ debut }); } },
        `${heureDe(debut)} · Choisi`);
    }
    if (statut === 'reserve') return el('button', { type: 'button', className: 'creneau reserve', disabled: true }, `${heureDe(debut)} · Réservé`);
    if (statut === 'bloque') return el('button', { type: 'button', className: 'creneau pause', disabled: true }, `${heureDe(debut)} · Pause`);
    if (!reservable) {
      return el('button', { type: 'button', className: 'creneau indisponible', disabled: true, title: passe ? 'Créneau passé' : 'Pas assez de temps libre' }, heureDe(debut));
    }
    return el('button', { type: 'button', className: 'creneau', 'aria-pressed': 'false', onclick: () => { location.hash = lienPour({ debut }); } }, heureDe(debut));
  });

  const blocPrestations = el('section', { className: 'carte bloc-prestations' },
    el('h2', {}, 'Choisissez une prestation'),
    ...garage.prestations.map((p) => {
      const selection = p.type === prestation.type;
      return el('a', {
        className: `option-prestation${selection ? ' choisie' : ''}`,
        href: lienPour({ prestation: p.type, debut: undefined }),
        'aria-current': selection ? 'true' : undefined,
      },
        el('div', { className: 'ligne-option' },
          el('span', { className: 'nom-option' }, PRESTATIONS[p.type]),
          selection ? icone('cocheOption', 'coche-option') : el('span', { className: 'coche-option ronde' })),
        el('div', { className: 'meta-option' }, icone('horloge'), `${p.duree_min} min  ·  ${formaterMAD(p.prix_mad)}`));
    }));

  const jourChoisi = date;
  const titre = el('div', { className: 'titre-jour' }, icone('calendrier'), el('h1', {}, jourLong(jourChoisi)));

  const barreJours = el('div', { className: 'jours' }, ...jours.map((iso) => el('a', {
    className: 'jour',
    href: lienPour({ date: iso, debut: undefined }),
    'aria-pressed': iso === date ? 'true' : 'false',
  },
    el('span', { className: 'nom-jour' }, jourCourt(iso)),
    el('span', { className: 'numero' }, dateDe(`${iso}T00:00`).slice(8, 10).replace(/^0/, '')))));

  const legende = el('div', { className: 'legende-creneaux' },
    el('span', {}, el('i', { style: 'border:1px solid #242d42;background:#07090f' }), 'Libre'),
    el('span', {}, el('i', { style: 'background:#ff9f1c' }), 'Sélectionné'),
    el('span', {}, el('i', { style: 'background:#242d42' }), 'Réservé'),
    el('span', {}, el('i', { style: 'background:#3a1a22' }), 'Pause'));

  const calendrier = el('section', { className: 'carte calendrier' },
    el('div', { className: 'entete-calendrier' }, titre),
    barreJours,
    creneaux.length === 0
      ? el('p', { className: 'vide' }, 'Aucun créneau ouvert ce jour-là. Essayez un autre jour.')
      : el('div', { className: 'grille-creneaux' }, ...cellulesCreneaux),
    legende);

  const zoneAlerte = el('div', { id: 'erreur-rdv' });
  const resume = barreResume({ garage, prestation, date, creneauChoisi, zone: zoneAlerte });

  vueCourante([
    el('nav', { className: 'etapes', 'aria-label': 'Étapes' },
      el('div', { className: 'etape faite' }, el('span', { className: 'rond' }, icone('cocheTeal')), 'Prestation'),
      el('div', { className: 'trait fait' }),
      el('div', { className: 'etape courante' }, el('span', { className: 'rond' }, '2'), 'Créneau'),
      el('div', { className: 'trait' }),
      el('div', { className: 'etape attente' }, el('span', { className: 'rond' }, '3'), 'Confirmation')),
    el('div', { className: 'principal' },
      el('div', { className: 'colonne-gauche' },
        el('section', { className: 'carte resume-garage' },
          el('div', { className: 'photo-resume' },
            el('img', { className: 'fond', src: PHOTOS[0], alt: '' }),
            el('span', { className: 'pilule verifie', style: 'position:relative' }, icone('coche'), 'Vérifié')),
          el('div', { className: 'texte-resume' },
            el('h3', {}, garage.nom),
            el('p', { className: 'petit' }, `${garage.adresse}, ${garage.ville} · ${garage.horaires}`))),
        blocPrestations),
      el('div', { className: 'colonne-droite' }, calendrier)),
    el('div', { style: 'height:24px' }),
    resume,
    zoneAlerte,
    lienRetour(),
  ]);
}

function barreResume({ garage, prestation, date, creneauChoisi, zone }) {
  const fin = creneauChoisi ? heureDe(avancerMinutes(creneauChoisi, prestation.duree_min)) : null;
  const bouton = el('button', {
    type: 'button',
    className: 'bouton bouton-confirmer',
    disabled: !creneauChoisi,
    onclick: () => confirmerRendezVous({ garage, prestation, creneau: creneauChoisi, zone }),
  }, 'Confirmer le rendez-vous', icone('flecheClaire'));

  return el('section', { className: 'carte barre-resume' },
    el('div', { className: 'resume-texte' },
      el('div', { className: 'pastille-icone' }, icone('calendrierSombre')),
      el('div', {},
        el('p', { className: 'titre' },
          creneauChoisi
            ? `${PRESTATIONS[prestation.type]} · ${dateLongue(dateDe(creneauChoisi))} · ${heureDe(creneauChoisi)} – ${fin}`
            : `${PRESTATIONS[prestation.type]} · ${dateLongue(date)} · choisissez un créneau`),
        el('p', { className: 'sous' }, `Total ${formaterMAD(prestation.prix_mad).replace(' MAD', '')} MAD · Paiement sur place`))),
    bouton);
}

async function confirmerRendezVous({ garage, prestation, creneau, zone }) {
  zone.replaceChildren();
  try {
    const rdv = await api('/rendez-vous', {
      methode: 'POST',
      corps: { garage_id: garage.id, prestation_id: prestation.id, debut: creneau },
    });
    return vueConfirmation({ garage, prestation, rdv });
  } catch (err) {
    if (err.statut === 401) return zone.append(demandeConnexion({ garage, prestation, creneau, zone }));
    if (err.statut === 409 && Array.isArray(err.corps.suggestions) && err.corps.suggestions.length > 0) {
      zone.append(el('p', { className: 'alerte' }, err.message));
      zone.append(el('div', { className: 'bloc-suggestions' },
        ...err.corps.suggestions.map((s) => el('a', {
          href: lien(`#/garage/${garage.id}`, { prestation: prestation.type, date: dateDe(s), debut: s }),
        }, `${dateLongue(dateDe(s))} à ${heureDe(s)}`))));
      return undefined;
    }
    return zone.append(el('p', { className: 'alerte' }, err.message));
  }
}

function demandeConnexion({ garage, prestation, creneau, zone }) {
  // Connexion réelle (T02.1) ou création de compte (T01.2), puis retour à la confirmation.
  let mode = 'connexion';
  const alerte = el('p', { className: 'alerte' });
  const champNom = el('input', { type: 'text', name: 'nom', autocomplete: 'name', placeholder: 'Nom complet' });
  const champEmail = el('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, placeholder: 'Adresse e-mail' });
  const champMdp = el('input', { type: 'password', name: 'mot_de_passe', autocomplete: 'current-password', required: true, placeholder: 'Mot de passe (8 caractères minimum)' });
  const bouton = el('button', { type: 'submit', className: 'bouton bouton-bloc' }, 'Se connecter');
  const bascule = el('button', { type: 'button', className: 'lien' }, 'Pas de compte ? Créer un compte');
  const formulaire = el('form', {
    className: 'formulaire-connexion',
    onsubmit: async (evenement) => {
      evenement.preventDefault();
      alerte.textContent = '';
      bouton.disabled = true;
      try {
        const identifiants = { email: champEmail.value.trim(), mot_de_passe: champMdp.value };
        if (mode === 'inscription') {
          await api('/auth/inscription', { methode: 'POST', corps: { ...identifiants, nom: champNom.value.trim(), role: 'client' } });
        }
        await api('/auth/connexion', { methode: 'POST', corps: identifiants });
        zone.replaceChildren();
        confirmerRendezVous({ garage, prestation, creneau, zone });
      } catch (err) {
        alerte.textContent = err.message;
      } finally {
        bouton.disabled = false;
      }
    },
  },
  champNom, champEmail, champMdp, alerte, bouton, bascule);
  champNom.hidden = true;
  bascule.addEventListener('click', () => {
    mode = mode === 'connexion' ? 'inscription' : 'connexion';
    champNom.hidden = mode !== 'inscription';
    champNom.required = mode === 'inscription';
    champMdp.autocomplete = mode === 'inscription' ? 'new-password' : 'current-password';
    bouton.textContent = mode === 'inscription' ? 'Créer mon compte' : 'Se connecter';
    bascule.textContent = mode === 'inscription' ? 'Déjà un compte ? Se connecter' : 'Pas de compte ? Créer un compte';
    alerte.textContent = '';
  });
  return el('div', { className: 'connexion-requise' },
    el('p', {}, 'Connectez-vous pour réserver ce créneau.'),
    formulaire);
}

function vueConfirmation({ garage, prestation, rdv }) {
  vueCourante([
    el('section', { className: 'confirmation' },
      el('div', { className: 'coche-grand', 'aria-hidden': 'true' }, '✓'),
      el('h1', {}, 'Demande de rendez-vous enregistrée'),
      el('p', { className: 'petit' }, 'Le garage doit maintenant confirmer votre rendez-vous.'),
      el('div', { className: 'carte recap-confirmation' },
        el('div', { className: 'ligne-recap' }, el('span', {}, 'Garage'), el('span', {}, garage.nom)),
        el('div', { className: 'ligne-recap' }, el('span', {}, 'Prestation'), el('span', {}, `${PRESTATIONS[prestation.type]} · ${prestation.duree_min} min`)),
        el('div', { className: 'ligne-recap' }, el('span', {}, 'Date'), el('span', {}, dateLongue(dateDe(rdv.debut)))),
        el('div', { className: 'ligne-recap' }, el('span', {}, 'Heure'), el('span', {}, heureDe(rdv.debut))),
        el('div', { className: 'ligne-recap' }, el('span', {}, 'Statut'), el('span', {}, 'En attente de confirmation')),
        el('p', { className: 'petit discret' }, `Numéro de rendez-vous : ${rdv.id}`)),
      el('a', { className: 'lien-retour', href: '#/' }, '‹ Retour à la recherche')),
  ]);
}

function lienRetour() {
  return el('a', { className: 'lien-retour', href: '#/' }, '‹ Retour à la recherche');
}

// ---------- Routage ----------

// Routes : #/ (recherche) et #/garage/:id (prise de rendez-vous). Les paramètres suivent le « ? ».
function naviguer() {
  const chemin = location.hash.split('?')[0];
  const garage = /^#\/garage\/(\d+)$/.exec(chemin);
  const espace = /^#\/garagiste\/(profil|prestations|planning)$/.exec(chemin);
  marquerNavigation(espace ? 'garagiste' : 'recherche');
  if (espace) vueEspaceGarage(espace[1]);
  else if (garage) vueReservation(garage[1]);
  else vueRecherche();
}

window.addEventListener('hashchange', naviguer);
window.addEventListener('DOMContentLoaded', naviguer);
