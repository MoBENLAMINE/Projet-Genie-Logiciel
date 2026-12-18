// Espace garagiste (démo) : profil, prestations et planning, d'après les maquettes 06, 07 et 08.
// La démo n'a pas de connexion garagiste : les données sont des exemples gardés dans la page,
// rien n'est envoyé à l'API.

const GICONES = {
  coche: 'assets/1b9ecdc6e7b9cc05.svg',
  cocheVert: 'assets/89ec597167b25547.svg',
  bouclier: 'assets/3e51db5dfa2ad06a.svg',
  plus: 'assets/7193df7bddc035c1.svg',
  horloge: 'assets/b1397a7d75729b86.svg',
  etoile: 'assets/748ca4bd14dc5c2c.svg',
  euro: 'assets/07362cb8f31d781a.svg',
  graphique: 'assets/4f93f19adeaba3af.svg',
  kpiCalendrier: 'assets/249c87381f72af3a.svg',
};
// Chaque icône de menu existe en deux couleurs (inactive, active) : les SVG ont leur couleur figée.
const ICONES_MENU = {
  profil: ['assets/3a6c58aeb8844ee7.svg', 'assets/17d6bd34f845a8b7.svg'],
  prestations: ['assets/1a73a190760ca221.svg', 'assets/758d5194d7dc91e5.svg'],
  planning: ['assets/a6a7eac7ed5c4c26.svg', 'assets/166553daac62f0cc.svg'],
};
const PHOTO_COUVERTURE = 'assets/3dd93907d7f96c86.png';
const PHOTO_ATELIER = 'assets/cb3184eddafac126.png';
const ONGLETS_GARAGE = [
  { id: 'profil', libelle: 'Mon profil' },
  { id: 'prestations', libelle: 'Prestations' },
  { id: 'planning', libelle: 'Planning' },
];
const DUREES = [30, 60, 90, 120];

// Données de démo : le garage et ses prestations (valeurs de la maquette).
const GARAGE = {
  nom: 'Garage Atlas Agdal',
  adresse: 'Avenue Hassan II, n° 42',
  ville: 'Rabat',
  telephone: '+212 5 37 00 00 00',
  description: 'Spécialiste de la vidange, des freins et du diagnostic électronique.',
};
let prestations = [
  { id: 1, nom: 'Vidange complète + filtre', duree: 60, prix: 350, actif: true },
  { id: 2, nom: 'Freinage avant', duree: 60, prix: 420, actif: true },
  { id: 3, nom: 'Diagnostic électronique', duree: 30, prix: 150, actif: true },
  { id: 4, nom: 'Climatisation (recharge)', duree: 90, prix: 280, actif: false },
  { id: 5, nom: 'Géométrie des trains', duree: 120, prix: 390, actif: true },
];
let prestationEditee = 1;

// Planning : 20 créneaux de 30 min, de 08:00 à 17:30, pour les 6 jours de la semaine.
// Chaque bloc : [première ligne, nombre de lignes, état, libellé].
const HEURES = Array.from({ length: 20 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const PLANNING_INITIAL = [
  { jour: 'Lun 14', blocs: [[2, 2, 'reserve', 'Vidange · 09:00'], [8, 2, 'pause', 'Pause'], [12, 2, 'reserve', 'Vidange · 14:00']] },
  { jour: 'Mar 15', blocs: [[6, 2, 'reserve', 'Vidange · 11:00'], [16, 2, 'reserve', 'Vidange · 16:00']] },
  { jour: 'Mer 16', blocs: [[0, 4, 'reserve', 'Vidange · 08:00'], [10, 2, 'pause', 'Pause']] },
  { jour: 'Jeu 17', blocs: [[4, 2, 'reserve', 'Vidange · 10:00'], [16, 2, 'pause', 'Pause']] },
  { jour: 'Ven 18', blocs: [[10, 4, 'reserve', 'Vidange · 13:00']] },
  { jour: 'Sam 19', blocs: [[0, 2, 'pause', 'Pause'], [6, 2, 'reserve', 'Vidange · 11:00'], [14, 2, 'pause', 'Pause']] },
];
const creerPlanning = () => PLANNING_INITIAL.map((j) => {
  const creneaux = Array.from({ length: 20 }, () => ({ etat: 'libre', libelle: '' }));
  for (const [debut, nombre, etat, libelle] of j.blocs) {
    for (let k = 0; k < nombre; k++) creneaux[debut + k] = { etat, libelle: k === 0 ? libelle : '' };
  }
  return { jour: j.jour, creneaux };
});
let planning = creerPlanning();

// ---------- Briques communes ----------

const imageIcone = (src, classe = 'icone') => el('img', { src, alt: '', 'aria-hidden': 'true', className: classe });

function marquerNavigation(section) {
  for (const lien of document.querySelectorAll('[data-section]')) {
    const actif = lien.dataset.section === section;
    lien.classList.toggle('actif', actif);
    if (actif) lien.setAttribute('aria-current', 'page');
    else lien.removeAttribute('aria-current');
  }
}

function champ(libelle, valeur, { multiligne = false } = {}) {
  const saisie = multiligne
    ? el('textarea', { className: 'saisie zone', rows: 3 })
    : el('input', { className: 'saisie', type: 'text' });
  saisie.value = valeur;
  return { saisie, bloc: el('label', { className: 'champ' }, el('span', { className: 'champ-libelle' }, libelle), saisie) };
}

function cadreGarage(section, contenu) {
  const menu = el('aside', { className: 'barre-garage', 'aria-label': 'Menu de l’espace garagiste' },
    ...ONGLETS_GARAGE.map((o) => {
      const actif = o.id === section;
      return el('a', { href: `#/garagiste/${o.id}`, className: `onglet-garage${actif ? ' actif' : ''}`, 'aria-current': actif ? 'page' : undefined },
        imageIcone(ICONES_MENU[o.id][actif ? 1 : 0], 'icone-onglet'), o.libelle);
    }));
  return el('div', { className: 'espace-garage' }, menu, el('section', { className: 'contenu-garage' }, ...[].concat(contenu)));
}

function enTeteGarage(titre, sousTitre, droite = null) {
  return el('div', { className: 'entete-page' },
    el('div', {}, el('h1', { className: 'titre-page' }, titre), el('p', { className: 'sous-titre' }, sousTitre)),
    droite);
}

const notifierDemo = (texte) => notifier(`${texte} (démo : rien n’est envoyé au serveur)`);

// ---------- 06 Profil du garage ----------

function vueProfilGarage() {
  const nom = champ('Nom du garage', GARAGE.nom);
  const adresse = champ('Adresse', GARAGE.adresse);
  const ville = champ('Ville', GARAGE.ville);
  const telephone = champ('Téléphone', GARAGE.telephone);
  const description = champ('Description', GARAGE.description, { multiligne: true });

  const enregistrer = el('button', {
    type: 'button', className: 'bouton-garage',
    onclick: () => {
      if (!nom.saisie.value.trim()) return notifier('Le nom du garage est obligatoire.', true);
      Object.assign(GARAGE, {
        nom: nom.saisie.value.trim(), adresse: adresse.saisie.value.trim(), ville: ville.saisie.value.trim(),
        telephone: telephone.saisie.value.trim(), description: description.saisie.value.trim(),
      });
      notifierDemo('Profil enregistré');
      vueProfilGarage();
    },
  }, imageIcone(GICONES.coche, 'icone-petit'), 'Enregistrer');

  const kpi = (libelle, icone, valeur) => el('div', { className: 'kpi' },
    el('div', { className: 'kpi-haut' }, el('span', { className: 'kpi-libelle' }, libelle),
      el('span', { className: 'kpi-icone' }, imageIcone(GICONES[icone], 'icone-petit'))),
    el('p', { className: 'kpi-valeur' }, valeur));

  const etape = (libelle, etat) => el('div', { className: 'etape' },
    el('span', { className: 'etape-gauche' },
      imageIcone(etat === 'ok' ? GICONES.cocheVert : GICONES.horloge, 'icone-petit'), libelle),
    el('span', etat === 'ok' ? { className: 'etape-ok' } : { className: 'etape-attente' }, etat === 'ok' ? 'Terminé' : 'En cours'));

  const couverture = el('header', { className: 'couverture' },
    el('img', { src: PHOTO_COUVERTURE, alt: '' }),
    el('div', { className: 'voile', 'aria-hidden': 'true' }),
    el('div', { className: 'couverture-texte' },
      el('div', {},
        el('h1', { className: 'couverture-titre' }, GARAGE.nom),
        el('p', { className: 'couverture-sous' }, `${GARAGE.ville} · Inscrit le 2 déc. 2026`)),
      el('span', { className: 'pastille pastille-ambre' }, 'En attente de validation')));

  vueCourante(cadreGarage('profil', [
    couverture,
    el('div', { className: 'rangee-kpi' },
      kpi('Réservations ce mois', 'kpiCalendrier', '42'),
      kpi('Note moyenne', 'etoile', '4,8'),
      kpi('Chiffre d’affaires', 'euro', '18 400 MAD'),
      kpi('Taux d’occupation', 'graphique', '76 %')),
    el('div', { className: 'grille-deux' },
      el('form', { className: 'carte carte-form', onsubmit: (e) => e.preventDefault() },
        el('h2', { className: 'titre-carte' }, 'Informations du garage'),
        el('div', { className: 'ligne-champs' }, nom.bloc, telephone.bloc),
        el('div', { className: 'ligne-champs' }, adresse.bloc, ville.bloc),
        description.bloc,
        enregistrer),
      el('div', { className: 'colonne-droite' },
        el('div', { className: 'carte' },
          el('h2', { className: 'titre-carte-petit' }, 'Statut de validation'),
          etape('Compte créé', 'ok'),
          etape('Documents envoyés (RC, patente)', 'ok'),
          etape('Validation administrateur', 'attente')),
        el('div', { className: 'carte' },
          el('h2', { className: 'titre-carte-petit' }, 'Photos du garage'),
          el('div', { className: 'photos' },
            el('img', { src: PHOTO_COUVERTURE, alt: 'Atelier du garage' }),
            el('img', { src: PHOTO_ATELIER, alt: 'Outils de l’atelier' })))))
  ]));
}

// ---------- 07 Prestations ----------

function tableauPrestations() {
  const lignes = prestations.map((p) => el('tr', {
    className: `ligne${p.id === prestationEditee ? ' actif' : ''}`,
    onclick: () => { prestationEditee = p.id; vuePrestationsGarage(); },
  },
    el('td', { className: 'cellule-nom' }, p.nom),
    el('td', {}, `${p.duree} min`),
    el('td', { className: 'prix' }, formaterMAD(p.prix)),
    el('td', {}, el('button', {
      type: 'button',
      className: `pastille ${p.actif ? 'pastille-teal' : 'pastille-grise'}`,
      onclick: (e) => { e.stopPropagation(); p.actif = !p.actif; vuePrestationsGarage(); },
    }, p.actif ? 'Active' : 'Inactive'))));
  return el('div', { className: 'carte carte-table' },
    el('table', { className: 'tableau' },
      el('thead', {}, el('tr', {}, ...['Prestation', 'Durée', 'Prix', 'Statut'].map((t) => el('th', {}, t)))),
      el('tbody', {}, ...lignes)));
}

function formulairePrestation(p) {
  const nom = champ('Nom de la prestation', p.nom);
  const prix = champ('Prix (MAD)', String(p.prix));
  let duree = p.duree;
  const boutons = new Map();
  const choisir = (d) => {
    duree = d;
    for (const [valeur, bouton] of boutons) {
      bouton.classList.toggle('actif', valeur === d);
      bouton.setAttribute('aria-pressed', String(valeur === d));
    }
  };
  for (const d of DUREES) {
    boutons.set(d, el('button', { type: 'button', className: 'segment', 'aria-pressed': 'false', onclick: () => choisir(d) }, `${d} min`));
  }
  choisir(duree);
  const aide = el('p', { className: 'aide', role: 'status' }, 'Durée multiple de 30 min, prix ≥ 0 MAD.');

  const enregistrer = () => {
    const nomSaisi = nom.saisie.value.trim();
    const prixSaisi = prix.saisie.value.trim();
    let erreur = '';
    if (!nomSaisi) erreur = 'Le nom de la prestation est obligatoire.';
    else if (duree % 30 !== 0) erreur = 'La durée doit être un multiple de 30 min.';
    else if (!/^\d+$/.test(prixSaisi)) erreur = 'Le prix doit être un nombre entier de MAD, 0 ou plus.';
    if (erreur) {
      aide.textContent = erreur;
      aide.classList.add('erreur');
      return;
    }
    Object.assign(p, { nom: nomSaisi, duree, prix: Number(prixSaisi) });
    notifierDemo('Prestation enregistrée');
    vuePrestationsGarage();
  };

  return el('div', { className: 'carte carte-edition' },
    el('img', { className: 'photo-carte', src: PHOTO_ATELIER, alt: '' }),
    el('h2', { className: 'titre-carte-petit' }, `Modifier : ${p.nom}`),
    nom.bloc,
    el('div', { className: 'champ' },
      el('span', { className: 'champ-libelle' }, 'Durée'),
      el('div', { className: 'segments' }, ...boutons.values())),
    prix.bloc,
    aide,
    el('button', { type: 'button', className: 'bouton-garage bouton-large', onclick: enregistrer }, 'Enregistrer la prestation'));
}

function vuePrestationsGarage() {
  const actuelle = prestations.find((p) => p.id === prestationEditee) || prestations[0];
  const nouvelle = el('button', {
    type: 'button', className: 'bouton-garage',
    onclick: () => {
      const id = Math.max(0, ...prestations.map((p) => p.id)) + 1;
      prestations = [...prestations, { id, nom: 'Nouvelle prestation', duree: 30, prix: 0, actif: true }];
      prestationEditee = id;
      vuePrestationsGarage();
    },
  }, imageIcone(GICONES.plus, 'icone-petit'), 'Nouvelle prestation');

  vueCourante(cadreGarage('prestations', [
    enTeteGarage('Prestations proposées', 'Durée multiple de 30 min · Prix en MAD, 0 minimum', nouvelle),
    el('div', { className: 'grille-deux' }, tableauPrestations(), el('div', { className: 'colonne-droite' }, formulairePrestation(actuelle))),
  ]));
}

// ---------- 08 Planning ----------

function caseCreneau(indexJour, indexCreneau, creneau) {
  const classe = `case case-${creneau.etat}`;
  if (creneau.etat === 'libre') {
    return el('button', { type: 'button', className: classe, title: 'Passer en pause', onclick: () => basculer(indexJour, indexCreneau, 'pause') }, 'Libre');
  }
  if (creneau.etat === 'pause') {
    return el('button', { type: 'button', className: classe, title: 'Rouvrir ce créneau', onclick: () => basculer(indexJour, indexCreneau, 'libre') }, creneau.libelle);
  }
  return el('div', { className: classe }, creneau.libelle);
}

function basculer(indexJour, indexCreneau, nouvelEtat) {
  const creneau = planning[indexJour].creneaux[indexCreneau];
  creneau.etat = nouvelEtat;
  creneau.libelle = nouvelEtat === 'pause' ? 'Pause' : '';
  vuePlanningGarage();
}

function vuePlanningGarage() {
  const legende = el('div', { className: 'legende' },
    el('span', {}, el('i', { className: 'pastille-couleur couleur-libre' }), 'Libre'),
    el('span', {}, el('i', { className: 'pastille-couleur couleur-reserve' }), 'Réservé'),
    el('span', {}, el('i', { className: 'pastille-couleur couleur-pause' }), 'Pause'));

  const colonneHeures = el('div', { className: 'col-heures' },
    el('div', { className: 'entete-jour', 'aria-hidden': 'true' }),
    ...HEURES.map((h) => el('div', { className: 'heure' }, h)));

  const colonnes = planning.map((j, ij) => el('div', { className: 'col-jour' },
    el('div', { className: 'entete-jour' }, j.jour),
    ...j.creneaux.map((c, ic) => caseCreneau(ij, ic, c))));

  vueCourante(cadreGarage('planning', [
    enTeteGarage('Planning de la semaine', 'Semaine du 14 au 19 décembre 2026 · créneaux de 30 min', legende),
    el('div', { className: 'carte grille-planning' }, colonneHeures, ...colonnes),
    el('p', { className: 'aide-discrete' }, 'Démo : cliquez sur un créneau libre pour le mettre en pause, puis de nouveau pour le rouvrir.'),
  ]));
}

// ---------- Routage ----------

function vueEspaceGarage(section) {
  if (section === 'prestations') vuePrestationsGarage();
  else if (section === 'planning') vuePlanningGarage();
  else vueProfilGarage();
}
