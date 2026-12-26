// Pages du client : accueil (01), recherche (04), prise de rendez-vous (05), confirmation (06), mes rendez-vous (07).
'use strict';

const NB_JOURS = 6;
const DELAI_ANNULATION = 'Annulation gratuite jusqu’à 2 h avant'; // règle T11.2 de l'API

// ---------- Barre de recherche (accueil et recherche) ----------

function selecteur(libelle, options, valeur) {
  const liste = el('select', {}, options.map(([v, texte]) => el('option', { value: v }, texte)));
  liste.value = valeur;
  return { liste, bloc: el('label', { className: 'case-recherche' }, el('span', {}, libelle), liste, icone('chevron-down')) };
}

function barreRecherche({ grande = false, villes, ville, prestation, date }) {
  // La ville demandée reste proposée même si aucun garage ne s'y trouve.
  const nomsVilles = [...new Set([...villes, ville])].sort((a, b) => a.localeCompare(b, 'fr'));
  const choixPrestation = selecteur('Prestation', Object.entries(PRESTATIONS).map(([v, p]) => [v, p.nom]), prestation);
  const choixVille = selecteur('Ville', nomsVilles.map((v) => [v, v]), ville);
  const texteDate = el('b', {}, dateCourte(date));
  const champDate = el('input', {
    type: 'date', value: date, min: aujourdhui(), required: true,
    onchange: () => { if (estDateValide(champDate.value)) texteDate.textContent = dateCourte(champDate.value); },
    onclick: () => { try { champDate.showPicker(); } catch (_) { /* navigateur sans showPicker */ } },
  });

  return el('form', {
    className: `recherche ${grande ? 'grande' : ''}`,
    role: 'search',
    onsubmit: (e) => {
      e.preventDefault();
      const cible = lien('#/recherche', { prestation: choixPrestation.liste.value, ville: choixVille.liste.value, date: champDate.value });
      if (location.hash === cible) naviguer();
      else location.hash = cible;
    },
  },
    choixPrestation.bloc,
    choixVille.bloc,
    el('label', { className: 'case-recherche' }, el('span', {}, 'Date'), texteDate, champDate, icone('chevron-down')),
    el('button', { type: 'submit', className: 'lancer', 'aria-label': 'Rechercher' }, icone('search', grande ? 24 : 22), el('b', {}, 'Rechercher')));
}

const villesDe = (garages) => [...new Set(garages.map((g) => g.ville))];
const demain = () => ajouterJours(aujourdhui(), 1);

// ---------- 01 Accueil ----------

async function vueAccueil() {
  const vue = nouvelleVue();
  let garages = [];
  let erreur = null;
  try { garages = await chargerGarages(); } catch (err) { erreur = err; }
  if (estPerimee(vue)) return;

  const villes = villesDe(garages);
  const ville = villes.includes(DEFAULT_VILLE) || villes.length === 0 ? DEFAULT_VILLE : villes[0];
  const libres = el('section', { className: 'section libres', hidden: true });

  const besoins = Object.entries(PRESTATIONS).map(([type, p]) => {
    const offres = garages.flatMap((g) => g.prestations.filter((o) => o.type === type));
    const prix = offres.length ? Math.min(...offres.map((o) => Number(o.prix_mad))) : null;
    const duree = offres.length ? Math.min(...offres.map((o) => o.duree_min)) : null;
    return el('a', { className: 'besoin', href: lien('#/recherche', { prestation: type, ville, date: demain() }) },
      icone(p.icone, 40), el('h3', {}, p.nom),
      el('p', { className: 'gris' }, duree ? `${duree} min` : 'Pas encore proposée'),
      prix !== null && el('b', {}, `Dès ${formaterMAD(prix)}`));
  });

  const garantie = (nom, titre, texte) => el('li', {}, icone(nom, 24), el('div', {}, el('b', {}, titre), el('p', { className: 'gris' }, texte)));
  // Exemple de planning, purement décoratif : ce ne sont pas de vrais rendez-vous.
  const lundiProchain = ajouterJours(lundiDe(aujourdhui()), 7);
  const exemple = (jours, heure, nom, prestation) => el('div', { className: 'exemple' },
    plaque(`${ajouterJours(lundiProchain, jours)}T${heure}`, 'm'), el('div', {}, el('b', {}, nom), el('p', { className: 'petit gris' }, prestation)));

  vueCourante([
    el('section', { className: 'hero' },
      el('h1', {}, 'Le bon garage à Rabat, ', el('br'), 'réservé en deux minutes'),
      barreRecherche({ grande: true, villes, ville, prestation: 'vidange', date: demain() }),
      el('p', {}, el('span', {}, 'Paiement sur place.'), ' ', el('span', {}, `${DELAI_ANNULATION}.`))),
    erreur && el('div', { className: 'section' }, alerte(erreur.message)),
    el('section', { className: 'section' },
      el('h2', {}, 'De quoi votre voiture a-t-elle besoin ?'),
      el('p', { className: 'chapo gris' }, 'Le prix et la durée sont affichés avant de réserver.'),
      el('div', { className: 'besoins' }, besoins)),
    libres,
    el('section', { className: 'verifies' },
      el('img', { src: 'assets/photos/comptoir.jpg', alt: '', loading: 'lazy' }),
      el('div', {},
        el('h2', {}, 'Aucun garage n’apparaît sans avoir été vérifié'),
        el('ul', {},
          garantie('file-text', 'Registre de commerce', 'L’entreprise existe et son activité est déclarée.'),
          garantie('store', 'Patente', 'Le garage est en règle à l’adresse indiquée.'),
          garantie('shield-check', 'Assurance RC', 'Votre voiture est couverte pendant l’intervention.')))),
    el('section', { className: 'appel-garagistes' },
      el('div', {},
        el('h2', {}, 'Garagistes, remplissez vos créneaux libres'),
        el('p', { className: 'chapo' }, 'Vous fixez vos horaires, vos prix et vos disponibilités. Les clients réservent sans vous appeler.'),
        session?.role === 'garage'
          ? bouton('Ouvrir mon espace garage', { genre: 'clair', grand: true, href: '#/garagiste/planning' })
          : bouton('Inscrire mon garage', { genre: 'clair', grand: true, href: '#/inscription?role=garage' })),
      el('div', { className: 'exemples', 'aria-hidden': 'true' },
        exemple(0, '09:00', 'Salma Berrada', 'Vidange'), exemple(0, '11:00', 'Omar Tazi', 'Freins'), exemple(1, '14:00', 'Nadia El Idrissi', 'Révision'))),
    piedDePage(),
  ].filter(Boolean), { page: 'accueil' });

  remplirGaragesLibres(libres, garages, { vue, ville });
}

// « Libres dès… » : le premier créneau libre vient de GET /garages/comparer (3 garages au plus par appel).
async function remplirGaragesLibres(zone, garages, { vue, ville }) {
  const candidats = garages.filter((g) => g.prestations.some((p) => p.type === 'vidange'))
    .sort((a, b) => (b.ville === ville) - (a.ville === ville)).slice(0, 9);
  const paquets = [];
  for (let i = 0; i < candidats.length; i += 3) paquets.push(candidats.slice(i, i + 3).map((g) => g.id));
  let trouves;
  try {
    trouves = (await Promise.all(paquets.map((ids) => api(`/garages/comparer?ids=${ids.join(',')}&prestation=vidange`)))).flat();
  } catch (_) {
    return; // Section facultative : sans réponse, elle reste masquée.
  }
  // De préférence quatre photos différentes : on prend d'abord un garage par photo.
  const libres = trouves.filter((g) => g.premier_creneau_libre);
  const uniques = libres.filter((g, i) => libres.findIndex((x) => photoDe(x.id) === photoDe(g.id)) === i);
  const choisis = [...new Set([...uniques, ...libres])].slice(0, 4);
  if (estPerimee(vue) || choisis.length === 0) return;
  const jour = choisis.map((g) => dateDe(g.premier_creneau_libre)).sort().pop();
  const quand = jour === aujourdhui() ? 'aujourd’hui' : jour === demain() ? 'demain' : `le ${dateLongue(jour)}`;
  zone.append(
    el('div', { className: 'rangee' }, el('h2', {}, jour <= demain() ? `Libres dès ${quand}` : `Libres d’ici ${quand}`),
      bouton('Voir tous les garages', { genre: 'clair', href: lien('#/recherche', { prestation: 'vidange', ville, date: demain() }) })),
    el('div', { className: 'vitrine' }, choisis.map((g) => el('a', {
      href: lien(`#/garage/${g.id}`, { prestation: 'vidange', ville: g.ville, date: dateDe(g.premier_creneau_libre) }),
    },
      el('img', { src: photoDe(g.id, true), alt: '', loading: 'lazy' }),
      el('h4', {}, g.nom),
      el('p', { className: 'petit gris' }, `${g.adresse}, ${g.ville}`),
      el('b', {}, `Vidange à ${formaterMAD(g.prestation.prix_mad)}`)))));
  zone.hidden = false;
}

function piedDePage() {
  const colonne = (titre, liens) => el('div', {}, el('b', {}, titre), liens.map(([texte, href]) => el('a', { href }, texte)));
  return el('footer', { className: 'pied' },
    el('div', {}, logo(), el('p', {}, 'Le rendez-vous garage, à Rabat.')),
    el('nav', { 'aria-label': 'Pied de page' },
      colonne('Clients', [['Trouver un garage', '#/recherche'], ['Mes rendez-vous', '#/rendez-vous'], ['Créer un compte', '#/inscription']]),
      colonne('Garagistes', [['Inscrire mon garage', '#/inscription?role=garage'], ['Se connecter', '#/connexion']])));
}

// ---------- 04 Recherche ----------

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

const creneauxDuJour = (garageId, date) => api(`/garages/${garageId}/creneaux?date=${encodeURIComponent(date)}`);

const MAX_RESULTATS = 60;
const TRIS = {
  prix: ['Du moins cher au plus cher', (a, b) => a.offre.prix_mad - b.offre.prix_mad],
  heure: ['Du plus tôt au plus tard', (a, b) => (a.creneau || '~').localeCompare(b.creneau || '~')],
};

// Appelle « tache » sur chaque élément, huit à la fois au plus.
async function parLots(elements, tache) {
  const file = [...elements];
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (file.length > 0) await tache(file.shift());
  }));
}

async function vueRecherche() {
  const vue = nouvelleVue();
  const parametres = parametresDuHash();
  const ville = parametres.get('ville') || DEFAULT_VILLE;
  const prestation = PRESTATIONS[parametres.get('prestation')] ? parametres.get('prestation') : 'vidange';
  const date = estDateValide(parametres.get('date')) ? parametres.get('date') : demain();
  const { nom } = PRESTATIONS[prestation];

  vueCourante(chargement('Recherche des garages…'), { titre: 'Trouver un garage', page: 'recherche' });
  let tous;
  try {
    tous = await chargerGarages();
  } catch (err) {
    if (!estPerimee(vue)) vueCourante(el('div', { className: 'page' }, alerte(err.message)), { titre: 'Trouver un garage' });
    return;
  }
  const meme = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
  const trouves = tous.filter((g) => meme(g.ville, ville) && g.prestations.some((p) => p.type === prestation));
  const resultats = trouves.slice(0, MAX_RESULTATS).map((garage) => ({
    garage, offre: garage.prestations.find((p) => p.type === prestation), creneau: null,
  }));
  await parLots(resultats, async (r) => {
    try {
      const creneaux = await creneauxDuJour(r.garage.id, date);
      r.creneau = marquerReservables(creneaux, r.offre.duree_min).find((c) => c.reservable)?.debut || null;
    } catch (_) { r.creneau = null; }
  });
  if (estPerimee(vue)) return;

  const barre = barreRecherche({ villes: villesDe(tous), ville, prestation, date });
  const resume = el('div', { className: 'resume-recherche' },
    el('a', { href: '#/', 'aria-label': 'Retour à l’accueil' }, icone('arrow-left')),
    el('button', { type: 'button', 'aria-expanded': 'false', onclick: () => {
      const ouvert = entete.classList.toggle('ouvert');
      resume.lastChild.setAttribute('aria-expanded', String(ouvert));
    } },
      el('span', {}, el('b', {}, `${nom} à ${ville}`), el('small', {}, majuscule(dateLongue(date)))), icone('sliders')));

  let seulementLibres = false;
  let tri = 'prix';
  const filtre = el('button', { type: 'button', className: 'filtre', 'aria-pressed': 'false', onclick: () => {
    seulementLibres = !seulementLibres;
    filtre.setAttribute('aria-pressed', String(seulementLibres));
    dessiner();
  } }, 'Libre ce jour-là');
  const choixTri = el('select', { 'aria-label': 'Trier les garages', onchange: () => { tri = choixTri.value; dessiner(); } },
    Object.entries(TRIS).map(([v, [texte]]) => el('option', { value: v }, texte)));
  const entete = el('div', { className: 'entete-recherche' }, resume, barre, resultats.length > 0 && el('div', { className: 'filtres' }, filtre));

  if (resultats.length === 0) {
    vueCourante([entete, el('div', { className: 'page' }, etatVide('Aucun garage pour cette recherche',
      `Aucun garage vérifié ne propose « ${nom.toLowerCase()} » à ${ville}. Essayez une autre ville ou une autre prestation.`))],
    { titre: 'Trouver un garage', page: 'recherche' });
    return;
  }

  const cartes = new Map(resultats.map((r) => [r.garage.id, carteGarage(r, { ville, prestation, date })]));
  const liste = el('div', { className: 'liste-garages' });
  const titre = el('h1', { className: 'h3', role: 'status' });
  const activer = (id) => {
    for (const [autre, carte] of cartes) carte.classList.toggle('actif', autre === id);
    plan.surligner(id);
  };
  const plan = creerCarte([...resultats].sort(TRIS.prix[1]).map((r) => r.garage), {
    prixDe: (g) => formaterMAD(g.prestations.find((p) => p.type === prestation).prix_mad),
    auChoix: (id) => {
      activer(id);
      cartes.get(id).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
  });
  for (const [id, carte] of cartes) {
    carte.addEventListener('pointerenter', () => activer(id));
    carte.addEventListener('focusin', () => activer(id));
  }
  function dessiner() {
    const visibles = resultats.filter((r) => !seulementLibres || r.creneau).sort(TRIS[tri][1]);
    const libres = visibles.filter((r) => r.creneau).length;
    titre.textContent = libres === 0
      ? `Aucun garage libre ${jourSemaine(date)}`
      : `${libres} garage${libres > 1 ? 's' : ''} libre${libres > 1 ? 's' : ''} ${jourSemaine(date)}`;
    liste.replaceChildren(...visibles.map((r) => cartes.get(r.garage.id)));
    if (petitEcran() && visibles.length > 0) activer(visibles[0].garage.id);
    if (visibles.length === 0) liste.append(el('p', { className: 'gris' }, 'Essayez une autre date, ou retirez le filtre pour voir tous les garages.'));
    if (trouves.length > MAX_RESULTATS) liste.append(el('p', { className: 'petit gris' }, `Les ${MAX_RESULTATS} premiers garages sur ${trouves.length} sont affichés.`));
  }
  dessiner();
  vueCourante([entete, el('div', { className: 'resultats' },
    el('section', { className: 'colonne-liste' },
      el('div', { className: 'rangee' }, titre, el('label', { className: 'tri' }, choixTri, icone('chevron-down', 18))), liste),
    plan)], { titre: `${nom} à ${ville}`, page: 'recherche' });
  auDepart(() => plan.detruire());
}

function carteGarage({ garage, offre, creneau }, { ville, prestation, date }) {
  const href = lien(`#/garage/${garage.id}`, { ville, prestation, date, debut: creneau });
  return el('article', { className: 'garage' },
    el('img', { src: photoDe(garage.id, true), alt: '', loading: 'lazy' }),
    el('div', { className: 'garage-texte' },
      el('div', {},
        el('h2', { className: 'h5' }, garage.nom),
        el('p', { className: 'petit gris' }, `${garage.adresse}, ${garage.ville}`),
        el('p', { className: 'petit gris services' }, majuscule(garage.prestations.map((p) => PRESTATIONS[p.type].nom.toLowerCase()).join(', ')))),
      el('div', { className: 'garage-bas' },
        el('div', { className: 'garage-creneau' },
          el('p', { className: 'petit gris' }, creneau ? 'Prochain créneau' : 'Complet ce jour-là'),
          creneau && plaque(creneau)),
        el('b', { className: 'h5 prix' }, formaterMAD(offre.prix_mad)),
        bouton(creneau ? 'Réserver' : 'Autres jours', { genre: creneau ? 'plein' : 'clair', href, 'aria-label': `${creneau ? 'Réserver' : 'Voir les autres jours'}, ${garage.nom}` }))));
}

// ---------- 05 Prise de rendez-vous (et changement d'horaire d'un rendez-vous existant) ----------

async function vueReservation(garageId) {
  const vue = nouvelleVue();
  const parametres = parametresDuHash();
  const rdvAChanger = /^\d+$/.test(parametres.get('rdv') || '') ? Number(parametres.get('rdv')) : null;
  const optionsVue = { titre: 'Prendre rendez-vous', page: 'reservation' };
  vueCourante(chargement('Chargement du garage…'), optionsVue);

  let garage;
  try {
    garage = (await chargerGarages()).find((g) => g.id === Number(garageId));
  } catch (err) {
    if (!estPerimee(vue)) vueCourante(el('div', { className: 'page' }, alerte(err.message)), optionsVue);
    return;
  }
  if (estPerimee(vue)) return;
  if (!garage) {
    vueCourante(el('div', { className: 'page' }, etatVide('Garage introuvable', 'Ce garage n’est pas, ou plus, proposé sur Garabat.',
      bouton('Trouver un garage', { href: '#/recherche' }))), optionsVue);
    return;
  }

  const dateDemandee = parametres.get('date');
  const etat = {
    prestation: garage.prestations.find((p) => p.type === parametres.get('prestation')) || garage.prestations[0],
    date: estDateValide(dateDemandee) && dateDemandee >= aujourdhui() ? dateDemandee : demain(),
    debut: parametres.get('debut'),
    creneaux: new Map(), // date -> créneaux de l'API
  };
  etat.premierJour = etat.date;

  const zonePrestations = el('div', { className: 'choix-prestations' });
  const zoneJours = el('div', { className: 'jours' });
  const zoneSemaine = el('div', { className: 'semaine' });
  const zoneHeures = el('div', {});
  const zoneErreur = el('div', {});
  const recap = el('aside', { className: 'recap', 'aria-label': 'Votre rendez-vous' });

  const jours = () => Array.from({ length: NB_JOURS }, (_, i) => ajouterJours(etat.premierJour, i));
  const reservables = (iso) => marquerReservables(etat.creneaux.get(iso) || [], etat.prestation.duree_min);
  const debutValide = () => etat.debut && reservables(dateDe(etat.debut)).some((c) => c.debut === etat.debut && c.reservable);

  async function chargerSemaine() {
    await Promise.all(jours().filter((iso) => !etat.creneaux.has(iso)).map(async (iso) => {
      etat.creneaux.set(iso, await creneauxDuJour(garage.id, iso));
    }));
  }

  // L'adresse de la page suit les choix : on peut recharger, partager, ou revenir après la connexion.
  function memoriser() {
    history.replaceState(null, '', lien(`#/garage/${garage.id}`, {
      ville: garage.ville, prestation: etat.prestation.type, date: etat.date, debut: etat.debut, rdv: rdvAChanger,
    }));
  }

  function dessiner() {
    if (!debutValide()) etat.debut = null;
    memoriser();
    dessinerPrestations();
    dessinerJours();
    dessinerHeures();
    dessinerRecap();
  }

  function dessinerPrestations() {
    const proposees = rdvAChanger ? [etat.prestation] : garage.prestations;
    zonePrestations.replaceChildren(...proposees.map((p) => {
      const choisie = p === etat.prestation;
      return el('button', {
        type: 'button', className: 'prestation', 'aria-pressed': String(choisie),
        onclick: () => {
          // Sur mobile, seule la prestation choisie est visible : un appui dessus montre les autres.
          zonePrestations.classList.toggle('ouvert');
          if (!choisie) { etat.prestation = p; zoneErreur.replaceChildren(); dessiner(); }
        },
      },
        icone(PRESTATIONS[p.type].icone, 24),
        el('span', { className: 'grandit' }, el('b', {}, PRESTATIONS[p.type].nom), el('small', {}, `${p.duree_min} min`)),
        el('b', { className: 'h4 prix' }, formaterMAD(p.prix_mad)),
        choisie && proposees.length > 1 && el('span', { className: 'changer' }, 'Changer'));
    }));
  }

  function dessinerJours() {
    const semaine = jours();
    zoneJours.replaceChildren(...semaine.map((iso) => {
      const creneaux = etat.creneaux.get(iso) || [];
      const libre = reservables(iso).some((c) => c.reservable);
      const note = libre ? moisCourt(iso) : creneaux.length === 0 ? 'fermé' : 'complet';
      return el('button', {
        type: 'button', className: 'jour', 'aria-pressed': String(iso === etat.date), disabled: !libre && iso !== etat.date,
        'aria-label': `${dateLongue(iso)}${libre ? '' : `, ${note}`}`,
        onclick: () => { etat.date = iso; etat.debut = null; dessiner(); },
      }, el('span', {}, majuscule(dateFr(iso, { weekday: 'short' }))), el('b', {}, midi(iso).getDate()), el('span', {}, note));
    }));
    const deplacer = (n) => async () => {
      const cible = ajouterJours(etat.premierJour, n);
      etat.premierJour = cible < aujourdhui() ? aujourdhui() : cible;
      try {
        await chargerSemaine();
      } catch (err) { notifier(err.message, true); return; }
      if (estPerimee(vue)) return;
      etat.date = jours().find((iso) => reservables(iso).some((c) => c.reservable)) || etat.premierJour;
      etat.debut = null;
      dessiner();
    };
    zoneSemaine.replaceChildren(
      el('b', { className: 'petit' }, `${jourMois(semaine[0])} au ${jourMois(semaine[NB_JOURS - 1])}`),
      el('button', { type: 'button', className: 'fleche', 'aria-label': 'Jours précédents', disabled: etat.premierJour <= aujourdhui(), onclick: deplacer(-NB_JOURS) }, icone('chevron-left', 22)),
      el('button', { type: 'button', className: 'fleche', 'aria-label': 'Jours suivants', onclick: deplacer(NB_JOURS) }, icone('chevron-right', 22)));
  }

  function dessinerHeures() {
    const creneaux = reservables(etat.date);
    if (creneaux.length === 0) {
      zoneHeures.replaceChildren(el('p', { className: 'gris' }, 'Le garage n’a pas ouvert de créneau ce jour-là. Choisissez un autre jour.'));
      return;
    }
    const groupe = (titre, heures) => heures.length > 0 && [
      el('p', { className: 'petit gris moment' }, titre),
      el('div', { className: 'heures' }, heures.map((c) => el('button', {
        type: 'button', className: 'heure', disabled: !c.reservable, 'aria-pressed': String(c.debut === etat.debut),
        onclick: () => { etat.debut = c.debut; zoneErreur.replaceChildren(); dessiner(); },
      }, heureDe(c.debut)))),
    ];
    const nom = PRESTATIONS[etat.prestation.type].nom.toLowerCase();
    zoneHeures.replaceChildren(...[
      groupe('Matin', creneaux.filter((c) => heureDe(c.debut) < '12:30')),
      groupe('Après-midi', creneaux.filter((c) => heureDe(c.debut) >= '12:30')),
      creneaux.some((c) => !c.reservable) && el('p', { className: 'petit gris note-heures' },
        `Durée pour « ${nom} » : ${etat.prestation.duree_min} min. Les heures barrées sont prises, passées ou trop courtes.`),
    ].flat().filter(Boolean));
  }

  function dessinerRecap() {
    const ligne = (cle, valeur, grande) => el('div', { className: 'ligne' }, el('span', {}, cle), el(grande ? 'strong' : 'b', { className: grande ? 'h3' : '' }, valeur));
    const libelle = rdvAChanger ? 'Changer l’horaire' : 'Confirmer le rendez-vous';
    const valider = bouton(etat.debut ? libelle : 'Choisissez une heure', { grand: true, disabled: !etat.debut, onclick: () => pendant(valider, confirmer) });
    recap.replaceChildren(
      el('h2', { className: 'h3' }, rdvAChanger ? 'Nouvel horaire' : 'Votre rendez-vous'),
      el('div', { className: 'recap-plaque' }, plaque(etat.debut || etat.date, 'g'),
        el('p', { className: 'recap-prix' }, el('b', {}, formaterMAD(etat.prestation.prix_mad)), el('small', {}, 'sur place'))),
      el('div', { className: 'recap-lignes' },
        ligne('Garage', garage.nom),
        ligne('Prestation', PRESTATIONS[etat.prestation.type].nom),
        ligne('Fin prévue', etat.debut ? heureDe(avancerMinutes(etat.debut, etat.prestation.duree_min)) : 'à choisir'),
        ligne('À payer sur place', formaterMAD(etat.prestation.prix_mad), true)),
      zoneErreur, valider,
      el('p', { className: 'petit gris centre' }, DELAI_ANNULATION));
  }

  async function confirmer() {
    zoneErreur.replaceChildren();
    if (!session) { location.hash = lienConnexion(); return; }
    try {
      if (rdvAChanger) {
        await api(`/rendez-vous/${rdvAChanger}/changer`, { methode: 'PATCH', corps: { debut: etat.debut } });
        notifier('Votre rendez-vous a changé d’horaire.');
        location.hash = '#/rendez-vous';
        return;
      }
      const rdv = await api('/rendez-vous', { methode: 'POST', corps: { garage_id: garage.id, prestation_id: etat.prestation.id, debut: etat.debut } });
      location.hash = `#/confirmation/${rdv.id}`;
    } catch (err) {
      if (err.statut === 401) { session = null; location.hash = lienConnexion(); return; }
      await montrerEchec(err);
    }
  }

  async function montrerEchec(err) {
    const message = err.statut === 403
      ? 'Vous êtes connecté avec un compte garagiste. Pour réserver, connectez-vous avec un compte client.'
      : err.message;
    const suggestions = Array.isArray(err.corps.suggestions) ? err.corps.suggestions : [];
    if (err.statut === 409) {
      // Les disponibilités ont changé : on les recharge avant de proposer autre chose.
      etat.creneaux.clear();
      try { await chargerSemaine(); } catch (_) { /* le message d'origine suffit */ }
      dessiner();
    }
    zoneErreur.replaceChildren(alerte(message));
    if (suggestions.length === 0) return;
    zoneErreur.append(el('div', { className: 'suggestions' }, suggestions.map((s) => bouton(`${dateCourte(dateDe(s))} à ${heureDe(s)}`, {
      genre: 'clair',
      onclick: async () => {
        etat.premierJour = dateDe(s);
        etat.date = dateDe(s);
        try { await chargerSemaine(); } catch (e) { notifier(e.message, true); return; }
        etat.debut = s;
        zoneErreur.replaceChildren();
        dessiner();
      },
    }))));
  }

  try {
    await chargerSemaine();
  } catch (err) {
    if (!estPerimee(vue)) vueCourante(el('div', { className: 'page' }, alerte(err.message)), optionsVue);
    return;
  }
  if (estPerimee(vue)) return;
  // Sans jour précis demandé, on ouvre directement le premier jour où il reste une place.
  if (!dateDemandee) etat.date = jours().find((iso) => reservables(iso).some((c) => c.reservable)) || etat.date;
  dessiner();

  const retour = rdvAChanger ? '#/rendez-vous' : lien('#/recherche', { ville: garage.ville, prestation: etat.prestation.type, date: etat.date });
  const texteRetour = rdvAChanger ? 'Retour à mes rendez-vous' : 'Retour aux résultats';
  const autresPhotos = ['atelier', 'comptoir'].map((p) => `assets/photos/${p}.jpg`).filter((p) => p !== photoDe(garage.id));
  if (autresPhotos.length < 2) autresPhotos.unshift('assets/photos/facade-bleue.jpg');
  vueCourante([
    el('div', { className: 'barre-mobile' }, el('a', { href: retour, 'aria-label': texteRetour }, icone('arrow-left')), el('b', {}, garage.nom)),
    el('div', { className: 'page reservation' },
      el('a', { className: 'retour', href: retour }, icone('arrow-left'), texteRetour),
      el('figure', { className: 'galerie' },
        [photoDe(garage.id), ...autresPhotos].map((src) => el('img', { src, alt: '' })),
        el('figcaption', {}, 'Photos d’illustration')),
      el('div', { className: 'rangee titre-garage' },
        el('div', {}, el('h1', { className: 'h2' }, garage.nom),
          el('p', { className: 'infos petit gris' }, el('span', {}, `${garage.adresse}, ${garage.ville}`), el('span', {}, `Ouvert : ${garage.horaires}`), pastille('Garage vérifié'))),
        el('div', { className: 'boutons' }, boutonItineraire(garage),
          garage.telephone && bouton('Appeler', { genre: 'clair', icone: 'phone', href: `tel:${garage.telephone.replace(/[^\d+]/g, '')}` }))),
      el('div', { className: 'deux-colonnes' },
        el('div', {},
          el('h2', { className: 'h3 titre-prestation' }, rdvAChanger ? 'Prestation réservée' : 'Quelle prestation ?'), zonePrestations,
          el('div', { className: 'rangee titre-jour' }, el('h2', { className: 'h3' }, 'Quel jour ?'), zoneSemaine), zoneJours,
          el('h2', { className: 'h3 titre-heure' }, 'Quelle heure ?'), zoneHeures),
        recap)),
  ], { titre: garage.nom, page: 'reservation' });
}

// ---------- 06 Confirmation ----------

async function vueConfirmation(id) {
  const vue = nouvelleVue();
  vueCourante(chargement('Chargement de votre rendez-vous…'), { titre: 'Rendez-vous réservé', page: 'confirmation' });
  const rdvs = await chargerMesRendezVous(vue);
  if (!rdvs) return;
  const rdv = rdvs.find((r) => r.id === Number(id));
  if (!rdv) { location.replace('#/rendez-vous'); return; }
  const info = (nom, texte) => el('li', {}, icone(nom, 22), texte);
  const confirme = rdv.etat === 'confirme';
  vueCourante(el('div', { className: 'confirmation' },
    el('div', { className: 'confirmation-texte' },
      el('h1', {}, 'C’est réservé'),
      el('p', { className: 'chapo' }, `${PRESTATIONS[rdv.prestation].nom} chez ${rdv.garage}, ${dateLongue(dateDe(rdv.debut))}.`),
      plaque(rdv.debut, 'tg'),
      el('ul', {},
        info('map-pin', `${rdv.adresse}, ${rdv.ville}`),
        info('clock', `${rdv.duree_min} min, fin prévue à ${heureDe(avancerMinutes(rdv.debut, rdv.duree_min))}`),
        info('store', confirme ? 'Rendez-vous confirmé par le garage' : 'Votre créneau est bloqué, le garage doit encore le confirmer')),
      el('div', { className: 'boutons' }, bouton('Voir mes rendez-vous', { grand: true, href: '#/rendez-vous' }), boutonItineraire(rdv, { grand: true }))),
    el('img', { src: photoDe(rdv.garage_id), alt: '' })), { titre: 'Rendez-vous réservé', page: 'confirmation' });
}

// ---------- 07 Mes rendez-vous ----------

// Renvoie la liste, ou null si la page a changé ou si l'utilisateur est renvoyé à la connexion.
async function chargerMesRendezVous(vue) {
  try {
    const rdvs = await api('/rendez-vous/moi');
    return estPerimee(vue) ? null : rdvs;
  } catch (err) {
    if (estPerimee(vue)) return null;
    if (err.statut === 401) { session = null; location.replace(lienConnexion()); return null; }
    vueCourante(el('div', { className: 'page' }, err.statut === 403
      ? etatVide('Page réservée aux clients', 'Vos rendez-vous de garagiste sont dans le planning.', bouton('Ouvrir le planning', { href: '#/garagiste/planning' }))
      : alerte(err.message)), { titre: 'Mes rendez-vous' });
    return null;
  }
}

const ETATS_RDV = { a_confirmer: ['En attente', 'ambre'], confirme: ['Confirmé', ''], annule: ['Annulé', 'neutre'], termine: ['Terminé', 'neutre'] };

async function vueMesRendezVous() {
  const vue = nouvelleVue();
  vueCourante(chargement('Chargement de vos rendez-vous…'), { titre: 'Mes rendez-vous', page: 'rendez-vous' });
  const rdvs = await chargerMesRendezVous(vue);
  if (!rdvs) return;

  const maintenant = new Date();
  const futur = (r) => new Date(`${r.debut}:00`) > maintenant;
  const actif = (r) => r.etat === 'a_confirmer' || r.etat === 'confirme';
  const groupes = {
    avenir: ['À venir', rdvs.filter((r) => actif(r) && futur(r))],
    passes: ['Passés', rdvs.filter((r) => r.etat === 'termine' || (actif(r) && !futur(r))).reverse()],
    annules: ['Annulés', rdvs.filter((r) => r.etat === 'annule').reverse()],
  };
  const demande = parametresDuHash().get('voir');
  const choisi = groupes[demande] ? demande : 'avenir';
  const liste = groupes[choisi][1];

  const actions = (r, premier) => [
    premier && boutonItineraire(r, { genre: 'plein' }),
    bouton('Modifier', { genre: 'clair', href: lien(`#/garage/${r.garage_id}`, { ville: r.ville, prestation: r.prestation, date: dateDe(r.debut), rdv: r.id }) }),
    bouton('Annuler', { genre: 'danger', onclick: () => demanderAnnulation(r) }),
  ];
  const etiquette = (r) => pastille(...ETATS_RDV[r.etat]);

  const vedette = (r) => el('article', { className: 'vedette' },
    el('img', { src: photoDe(r.garage_id), alt: '' }),
    el('div', {},
      el('div', { className: 'rangee' }, el('b', {}, dansCombien(dateDe(r.debut))), etiquette(r)),
      plaque(r.debut, 'g'),
      el('div', {}, el('h2', { className: 'h3' }, PRESTATIONS[r.prestation].nom),
        el('p', { className: 'gris' }, `${r.garage}, ${r.adresse}, ${r.ville}`),
        el('p', { className: 'gris' }, `${r.duree_min} min, ${formaterMAD(r.prix_mad)} à payer sur place`)),
      el('div', { className: 'boutons' }, actions(r, true))));
  // Sur téléphone, les boutons d'une ligne s'ouvrent avec la flèche.
  const deplier = () => el('button', {
    type: 'button', className: 'carre nu rdv-deplier', 'aria-label': 'Modifier ou annuler', 'aria-expanded': 'false',
    onclick: (e) => e.currentTarget.setAttribute('aria-expanded', String(e.currentTarget.closest('.rdv').classList.toggle('ouvert'))),
  }, icone('chevron-down'));
  const ligne = (r) => el('article', { className: 'rdv' },
    plaque(r.debut),
    el('div', { className: 'grandit' }, el('b', {}, PRESTATIONS[r.prestation].nom), el('p', { className: 'petit gris' }, r.garage, el('span', { className: 'rdv-adresse' }, `, ${r.adresse}`))),
    choisi === 'avenir' && deplier(),
    etiquette(r), el('b', { className: 'rdv-prix' }, formaterMAD(r.prix_mad)),
    choisi === 'avenir' && el('div', { className: 'boutons' }, actions(r, false)));

  let corps;
  if (liste.length === 0) {
    const texte = { avenir: 'Réservez un garage : le rendez-vous s’affichera ici.', passes: 'Vos anciens rendez-vous s’afficheront ici.', annules: 'Vous n’avez annulé aucun rendez-vous.' }[choisi];
    corps = [etatVide({ avenir: 'Aucun rendez-vous à venir', passes: 'Aucun rendez-vous passé', annules: 'Aucun rendez-vous annulé' }[choisi], texte)];
  } else if (choisi === 'avenir') {
    const [premier, ...suite] = liste;
    corps = [vedette(premier), suite.length > 0 && el('section', { className: 'ensuite' }, el('h2', { className: 'h3' }, 'Ensuite'), suite.map(ligne))];
  } else {
    corps = [el('section', {}, liste.map(ligne))];
  }

  vueCourante(el('div', { className: 'page mes-rdv' },
    el('div', { className: 'rangee' }, el('h1', { className: 'h2' }, 'Mes rendez-vous'),
      el('nav', { className: 'filtres', 'aria-label': 'Filtrer les rendez-vous' }, Object.entries(groupes).map(([cle, [nom, r]]) => el('a', {
        className: 'filtre', href: lien('#/rendez-vous', { voir: cle === 'avenir' ? null : cle }), 'aria-current': cle === choisi ? 'true' : null,
      }, `${nom} (${r.length})`)))),
    corps,
    el('div', { className: 'encart' }, el('div', {}, el('h2', { className: 'h4' }, 'Un autre entretien à prévoir ?'), el('p', { className: 'petit' }, 'Comparez les prix et les créneaux des garages de Rabat.')),
      bouton('Trouver un garage', { genre: 'sombre', href: '#/recherche' }))), { titre: 'Mes rendez-vous', page: 'rendez-vous' });
}

function demanderAnnulation(rdv) {
  ouvrirFenetre('Annuler ce rendez-vous ?', (fermer) => {
    const erreur = el('div', {});
    const valider = bouton('Annuler le rendez-vous', {
      genre: 'danger',
      onclick: () => pendant(valider, async () => {
        try {
          await api(`/rendez-vous/${rdv.id}/annuler`, { methode: 'PATCH' });
          fermer();
          notifier('Votre rendez-vous est annulé.');
          naviguer();
        } catch (err) { erreur.replaceChildren(alerte(err.message)); }
      }),
    });
    return [
      plaque(rdv.debut, 'm'),
      el('p', {}, `${PRESTATIONS[rdv.prestation].nom} chez ${rdv.garage}. Le créneau sera rendu aux autres clients.`),
      erreur,
      el('div', { className: 'boutons' }, bouton('Garder le rendez-vous', { genre: 'clair', onclick: fermer }), valider),
    ];
  });
}
