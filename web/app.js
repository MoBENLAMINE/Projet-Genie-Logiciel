// Site Garabat : recherche de garages (écran 03) et prise de rendez-vous (écran 04).
// Tout le contenu venant de l'API est écrit avec textContent (jamais innerHTML).
'use strict';

const PRESTATIONS = {
  vidange: 'Vidange',
  freins: 'Freins',
  diagnostic: 'Diagnostic',
  revision: 'Révision',
};
const JOURS_AFFICHES = 5;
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

// Crée un élément. Les enfants textuels sont ajoutés en texte brut.
function el(balise, attributs = {}, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === null || valeur === false) continue;
    if (cle === 'className') noeud.className = valeur;
    else if (cle.startsWith('on')) noeud.addEventListener(cle.slice(2), valeur);
    else noeud.setAttribute(cle, valeur === true ? '' : String(valeur));
  }
  for (const enfant of enfants) {
    if (enfant === null || enfant === undefined || enfant === false) continue;
    noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  }
  return noeud;
}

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

// Date locale au format AAAA-MM-JJ.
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

// Créneau au format AAAA-MM-JJTHH:MM (heure locale de Rabat, sans fuseau, comme l'API).
function formaterCreneau(d) {
  return `${dateISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function avancer30Minutes(creneau) {
  const d = new Date(`${creneau}:00`);
  d.setMinutes(d.getMinutes() + 30);
  return formaterCreneau(d);
}

const heureDe = (creneau) => creneau.slice(11, 16);
const dateDe = (creneau) => creneau.slice(0, 10);

function formaterDateLongue(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function formaterJourCourt(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

const formaterMAD = (montant) => `${Number(montant).toLocaleString('fr-FR')} MAD`;
const libelleDuree = (minutes) => `${minutes} min`;

function lienAvecParametres(base, parametres) {
  const query = Object.entries(parametres)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}

function parametresDuHash() {
  const morceaux = location.hash.split('?');
  return new URLSearchParams(morceaux[1] || '');
}

// ---------- Recherche (écran 03) ----------

async function vueRecherche() {
  const parametres = parametresDuHash();
  const ville = parametres.get('ville') || DEFAULT_VILLE;
  const prestation = parametres.get('prestation') || 'vidange';
  const date = parametres.get('date') || ajouterJours(dateISO(new Date()), 1);
  const aujourdhui = dateISO(new Date());

  const champVille = el('input', { id: 'ville', type: 'text', value: ville, maxlength: 100, required: true });
  const champPrestation = el('select', { id: 'prestation' },
    ...Object.entries(PRESTATIONS).map(([valeur, libelle]) =>
      el('option', { value: valeur, selected: valeur === prestation }, libelle)));
  const champDate = el('input', { id: 'date', type: 'date', value: date, min: aujourdhui, required: true });

  const formulaire = el('form', {
    className: 'carte recherche',
    onsubmit: (e) => {
      e.preventDefault();
      location.hash = lienAvecParametres('#/', {
        ville: champVille.value.trim() || DEFAULT_VILLE,
        prestation: champPrestation.value,
        date: champDate.value,
      });
    },
  },
    el('div', { className: 'champ' }, el('label', { for: 'ville' }, 'Ville'), champVille),
    el('div', { className: 'champ' }, el('label', { for: 'prestation' }, 'Prestation'), champPrestation),
    el('div', { className: 'champ' }, el('label', { for: 'date' }, 'Date souhaitée'), champDate),
    el('button', { type: 'submit', className: 'bouton bouton-principal' }, 'Rechercher'));

  vueCourante([
    el('h1', {}, `Trouver un garage à ${ville}`),
    el('p', { className: 'sous-titre' }, 'Garages validés par notre équipe, avec leurs prestations et tarifs.'),
    formulaire,
    el('div', { className: 'chargement', id: 'resultats' }, 'Recherche en cours…'),
  ]);

  let garages;
  try {
    garages = await api(lienAvecParametres('/garages', { ville, prestation }));
  } catch (err) {
    $('#resultats').className = 'alerte';
    $('#resultats').textContent = err.message;
    return;
  }

  // Tri par prix croissant de la prestation recherchée (la liste ne contient que ce type).
  garages.sort((a, b) => (a.prestations[0]?.prix_mad ?? 0) - (b.prestations[0]?.prix_mad ?? 0));

  const zone = $('#resultats');
  if (garages.length === 0) {
    zone.className = 'vide';
    zone.textContent = `Aucun garage ne propose ${PRESTATIONS[prestation].toLowerCase()} à ${ville} pour le moment.`;
    return;
  }

  zone.className = '';
  zone.replaceChildren(
    el('div', { className: 'entete-resultats' },
      el('h2', {}, `${garages.length} garage${garages.length > 1 ? 's' : ''} disponible${garages.length > 1 ? 's' : ''}`),
      el('p', {}, 'Trier par : prix croissant')),
    el('div', { className: 'grille-garages' }, ...garages.map((g) => carteGarage(g, { ville, prestation, date }))),
  );
}

function carteGarage(garage, { ville, prestation, date }) {
  const offre = garage.prestations[0];
  return el('article', { className: 'carte garage' },
    el('div', { className: 'garage-bandeau' },
      el('span', { className: 'badge' }, 'Validé'),
      el('span', { className: 'initiale', 'aria-hidden': 'true' }, garage.nom.trim().charAt(0).toUpperCase())),
    el('div', { className: 'garage-corps' },
      el('h3', { className: 'garage-nom' }, garage.nom),
      el('p', { className: 'garage-adresse' }, `${garage.adresse}, ${garage.ville}`),
      el('p', { className: 'garage-horaires' }, `Horaires : ${garage.horaires}`),
      el('div', { className: 'ligne-prestation' },
        el('span', { className: 'libelle' }, `${PRESTATIONS[offre.type]} · ${libelleDuree(offre.duree_min)}`),
        el('span', { className: 'prix' }, formaterMAD(offre.prix_mad))),
      el('a', {
        className: 'bouton bouton-principal bouton-bloc',
        href: lienAvecParametres(`#/garage/${garage.id}`, { ville, prestation, date }),
        style: 'text-align:center;text-decoration:none;display:block',
      }, 'Voir les créneaux')));
}

// ---------- Prise de rendez-vous (écran 04) ----------

// Un créneau de départ est réservable si le garage est ouvert, que le créneau n'est pas passé,
// et que les créneaux de 30 minutes suivants (durée / 30) sont tous libres.
function marquerReservables(creneaux, dureeMin) {
  const statuts = new Map(creneaux.map((c) => [c.debut, c.statut]));
  const maintenant = new Date();
  const nombre = Math.ceil(dureeMin / 30);
  return creneaux.map((c) => {
    let reservable = new Date(`${c.debut}:00`) > maintenant;
    let courant = c.debut;
    for (let i = 0; reservable && i < nombre; i += 1) {
      reservable = statuts.get(courant) === 'libre';
      courant = avancer30Minutes(courant);
    }
    return { debut: c.debut, reservable };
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
    const garages = await api(lienAvecParametres('/garages', { ville }));
    garage = garages.find((g) => g.id === Number(garageId));
  } catch (err) {
    return vueCourante([el('p', { className: 'alerte' }, err.message), lienRetourRecherche()]);
  }
  if (!garage) {
    return vueCourante([el('h1', {}, 'Garage introuvable'),
      el('p', { className: 'sous-titre' }, "Ce garage n'est pas (ou plus) proposé."), lienRetourRecherche()]);
  }

  const prestation = garage.prestations.find((p) => p.type === choisie) || garage.prestations[0];
  const jours = Array.from({ length: JOURS_AFFICHES }, (_, i) => ajouterJours(date, i));

  let creneaux;
  try {
    creneaux = await api(`/garages/${garage.id}/creneaux?date=${encodeURIComponent(date)}`);
  } catch (err) {
    return vueCourante([el('h1', {}, garage.nom), el('p', { className: 'alerte' }, err.message), lienRetourRecherche()]);
  }
  const selectionnables = marquerReservables(creneaux, prestation.duree_min);
  const creneauChoisi = selectionnables.find((c) => c.debut === debutPropose && c.reservable)?.debut || null;

  const lienPour = (params) => lienAvecParametres(`#/garage/${garage.id}`, {
    ville, date, prestation: prestation.type, debut: undefined, ...params,
  });

  const boutonsPrestation = garage.prestations.map((p) => el('a', {
    className: 'prestation',
    href: lienPour({ prestation: p.type }),
    'aria-pressed': p.type === prestation.type ? 'true' : 'false',
  },
    el('span', { className: 'coche', 'aria-hidden': 'true' }, '✓'),
    el('span', { className: 'nom' }, PRESTATIONS[p.type]),
    el('span', { className: 'petit' }, libelleDuree(p.duree_min)),
    el('span', { className: 'prix' }, formaterMAD(p.prix_mad))));

  const boutonsJours = jours.map((iso) => el('a', {
    className: 'jour',
    href: lienPour({ date: iso }),
    'aria-pressed': iso === date ? 'true' : 'false',
  }, formaterJourCourt(iso)));

  const maintenant = new Date();
  const boutonsCreneaux = selectionnables.map(({ debut, reservable }) => {
    const passe = new Date(`${debut}:00`) <= maintenant;
    const actif = debut === creneauChoisi;
    return el('button', {
      type: 'button',
      className: 'creneau',
      disabled: !reservable,
      'aria-pressed': actif ? 'true' : 'false',
      title: !reservable ? (passe ? 'Créneau passé' : 'Indisponible') : '',
      onclick: () => { location.hash = lienPour({ debut }); },
    }, heureDe(debut));
  });

  const aucunCreneau = creneaux.length === 0;
  const legende = el('div', { className: 'legende' },
    el('span', { className: 'l-libre' }, 'Libre'),
    el('span', { className: 'l-indispo' }, 'Indisponible'),
    el('span', { className: 'l-choisi' }, 'Sélectionné'));

  const recap = recapitulatif({ garage, prestation, date, creneauChoisi });

  vueCourante([
    el('a', { className: 'lien-retour', href: lienAvecParametres('#/', { ville, prestation: prestation.type, date }) }, '‹ Retour aux résultats'),
    el('div', { className: 'entete-garage' },
      el('h1', {}, garage.nom),
      el('span', { className: 'pastille' }, 'Validé')),
    el('p', { className: 'infos-garage' }, `${garage.adresse}, ${garage.ville} · Horaires : ${garage.horaires}`),
    el('div', { className: 'reservation' },
      el('div', {},
        el('section', { className: 'carte bloc' },
          el('h2', {}, '1. Choisissez une prestation'),
          el('div', { className: 'prestations' }, ...boutonsPrestation)),
        el('section', { className: 'carte bloc' },
          el('h2', {}, '2. Choisissez un créneau'),
          el('div', { className: 'jours' }, ...boutonsJours),
          el('div', { style: 'height:16px' }),
          aucunCreneau
            ? el('p', { className: 'vide' }, 'Aucun créneau ouvert ce jour-là. Essayez un autre jour.')
            : el('div', { className: 'creneaux' }, ...boutonsCreneaux),
          legende,
          el('p', { className: 'note' }, `La ${PRESTATIONS[prestation.type].toLowerCase()} dure ${prestation.duree_min} min : ${Math.ceil(prestation.duree_min / 30)} créneaux de 30 minutes consécutifs sont réservés.`))),
      recap),
  ]);
}

function recapitulatif({ garage, prestation, date, creneauChoisi }) {
  const zoneErreur = el('div', { id: 'erreur-rdv' });
  const bouton = el('button', {
    type: 'button',
    className: 'bouton bouton-principal bouton-bloc',
    disabled: !creneauChoisi,
    onclick: () => confirmerRendezVous({ garage, prestation, creneau: creneauChoisi, zone: zoneErreur }),
  }, 'Confirmer le rendez-vous');

  const fin = creneauChoisi ? avancer30MinutesN(creneauChoisi, prestation.duree_min) : null;

  return el('aside', { className: 'carte recap', 'aria-label': 'Récapitulatif' },
    el('h2', {}, 'Récapitulatif'),
    el('dl', {},
      el('div', { className: 'ligne' }, el('dt', {}, 'Garage'), el('dd', {}, garage.nom)),
      el('div', { className: 'ligne' }, el('dt', {}, 'Prestation'), el('dd', {}, `${PRESTATIONS[prestation.type]} · ${libelleDuree(prestation.duree_min)}`)),
      el('div', { className: 'ligne' }, el('dt', {}, 'Date'), el('dd', {}, formaterDateLongue(date))),
      el('div', { className: 'ligne' }, el('dt', {}, 'Heure'),
        el('dd', {}, creneauChoisi ? `${heureDe(creneauChoisi)} – ${fin}` : 'Choisissez un créneau'))),
    el('div', { className: 'total' }, el('span', {}, 'Total à payer sur place'), el('span', { className: 'prix' }, formaterMAD(prestation.prix_mad))),
    zoneErreur,
    bouton,
    el('p', { className: 'note' }, "Annulation gratuite jusqu'à 2 h avant le rendez-vous."));
}

// Heure de fin = début + durée de la prestation.
function avancer30MinutesN(creneau, dureeMin) {
  const d = new Date(`${creneau}:00`);
  d.setMinutes(d.getMinutes() + dureeMin);
  return heureDe(formaterCreneau(d));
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
      zone.append(el('div', { className: 'suggestions' },
        ...err.corps.suggestions.map((s) => el('a', {
          className: 'bouton bouton-bloc',
          href: lienAvecParametres(`#/garage/${garage.id}`, {
            prestation: prestation.type, date: dateDe(s), debut: s,
          }),
          style: 'text-align:center;text-decoration:none;display:block',
        }, `${formaterJourCourt(dateDe(s))} à ${heureDe(s)}`))));
      return;
    }
    zone.append(el('p', { className: 'alerte' }, err.message));
  }
}

function demandeConnexion({ garage, prestation, creneau, zone }) {
  return el('div', { className: 'connexion-requise' },
    el('p', { style: 'margin:0 0 10px' }, 'Connectez-vous pour réserver ce créneau.'),
    el('button', {
      type: 'button',
      className: 'bouton bouton-principal bouton-bloc',
      onclick: async () => {
        try {
          await api('/dev/connexion', { methode: 'POST' });
          zone.replaceChildren();
          confirmerRendezVous({ garage, prestation, creneau, zone });
        } catch (_) {
          notifier('Connexion indisponible sur ce serveur.', true);
        }
      },
    }, 'Continuer en mode démonstration'));
}

function vueConfirmation({ garage, prestation, rdv }) {
  vueCourante([
    el('section', { className: 'confirmation' },
      el('div', { className: 'coche-grand', 'aria-hidden': 'true' }, '✓'),
      el('h1', {}, 'Demande de rendez-vous enregistrée'),
      el('p', { className: 'sous-titre' }, 'Le garage doit maintenant confirmer votre rendez-vous.'),
      el('div', { className: 'carte recap' },
        el('dl', {},
          el('div', { className: 'ligne' }, el('dt', {}, 'Garage'), el('dd', {}, garage.nom)),
          el('div', { className: 'ligne' }, el('dt', {}, 'Prestation'), el('dd', {}, `${PRESTATIONS[prestation.type]} · ${libelleDuree(prestation.duree_min)}`)),
          el('div', { className: 'ligne' }, el('dt', {}, 'Date'), el('dd', {}, formaterDateLongue(dateDe(rdv.debut)))),
          el('div', { className: 'ligne' }, el('dt', {}, 'Heure'), el('dd', {}, heureDe(rdv.debut))),
          el('div', { className: 'ligne' }, el('dt', {}, 'Statut'), el('dd', {}, 'En attente de confirmation'))),
        el('p', { className: 'note' }, `Numéro de rendez-vous : ${rdv.id}`)),
      el('a', { className: 'lien-retour', href: '#/' }, '‹ Retour à la recherche')),
  ]);
}

function lienRetourRecherche() {
  return el('a', { className: 'lien-retour', href: '#/' }, '‹ Retour à la recherche');
}

// ---------- Routage ----------

// Routes : #/ (recherche) et #/garage/:id (prise de rendez-vous). Les paramètres suivent le « ? ».
function naviguer() {
  const chemin = location.hash.split('?')[0];
  const garage = /^#\/garage\/(\d+)$/.exec(chemin);
  if (garage) vueReservation(garage[1]);
  else vueRecherche();
}

window.addEventListener('hashchange', naviguer);
window.addEventListener('DOMContentLoaded', naviguer);
