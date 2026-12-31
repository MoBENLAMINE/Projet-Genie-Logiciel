// Espace garagiste : profil (08), prestations (09) et planning (10), branchés sur l'API.
'use strict';

const PAGES_GARAGE = { profil: ['Profil du garage', 'store'], prestations: ['Prestations', 'wrench'], planning: ['Planning', 'calendar'] };
const STATUTS_GARAGE = { valide: ['Visible par les clients', ''], en_attente: ['En attente de validation', 'ambre'], refuse: ['Dossier refusé', 'rouge'] };
const DUREES = [30, 60, 90, 120];

let monGarage = null; // fiche du garage connecté, ou null tant que le profil n'existe pas

function cadreGarage(page, contenu) {
  const menu = el('aside', { className: 'menu-garage' },
    logo(),
    el('nav', { 'aria-label': 'Espace garage' }, Object.entries(PAGES_GARAGE).map(([cle, [nom, ic]]) => el('a', { href: `#/garagiste/${cle}`, 'aria-current': cle === page ? 'page' : null }, icone(ic), nom))),
    el('div', { className: 'menu-pied' }, avatar(),
      el('div', { className: 'grandit' }, el('b', { className: 'petit' }, session.nom), el('p', { className: 'petit gris' }, monGarage?.nom || 'Garage à créer')),
      el('button', { type: 'button', className: 'carre nu', 'aria-label': 'Se déconnecter', onclick: deconnecter }, icone('log-out'))));
  vueCourante(el('div', { className: 'espace-garage' }, menu, el('div', { className: 'contenu-garage' }, contenu)),
    { titre: PAGES_GARAGE[page][0], cadre: 'garage', page });
}

async function vueEspaceGarage(page) {
  const vue = nouvelleVue();
  if (!session) { location.replace(lienConnexion()); return; }
  if (session.role !== 'garage') {
    vueCourante(el('div', { className: 'page' }, etatVide('Espace réservé aux garagistes', 'Vous êtes connecté avec un compte client.', bouton('Trouver un garage', { href: '#/recherche' }))), { titre: 'Espace garage' });
    return;
  }
  cadreGarage(page, chargement('Chargement…'));
  try {
    try {
      monGarage = await api('/garages/moi');
    } catch (err) {
      if (err.statut !== 404) throw err;
      monGarage = null;
    }
    if (estPerimee(vue)) return;
    if (page === 'profil') await vueProfil(vue);
    else if (!monGarage) cadreGarage(page, etatVide('Commencez par le profil de votre garage', 'Le nom, l’adresse et les horaires sont demandés avant d’ajouter des prestations et des créneaux.', bouton('Remplir le profil', { href: '#/garagiste/profil' })));
    else if (page === 'prestations') await vuePrestations(vue);
    else await vuePlanning(vue);
  } catch (err) {
    if (estPerimee(vue)) return;
    if (err.statut === 401) { session = null; location.replace(lienConnexion()); return; }
    cadreGarage(page, alerte(err.message));
  }
}

// ---------- 08 Profil ----------

async function vueProfil(vue) {
  const g = monGarage || {};
  const semaine = monGarage ? await api(lien('/rendez-vous/planning', { date: lundiDe(aujourdhui()), vue: 'semaine' })) : [];
  if (estPerimee(vue)) return;

  const nom = champ('Nom du garage', { value: g.nom || '', required: true, maxlength: 150 });
  const telephone = champ('Téléphone', { type: 'tel', value: g.telephone || '', maxlength: 30, autocomplete: 'tel' });
  const adresse = champ('Adresse', { value: g.adresse || '', required: true, maxlength: 255, aide: 'Elle place votre garage sur la carte.' });
  const ville = champ('Ville', { value: g.ville || DEFAULT_VILLE, required: true, maxlength: 100 });
  const horaires = champ('Horaires', { value: g.horaires || '', required: true, maxlength: 255, placeholder: 'Lundi au samedi, 8 h 30 à 18 h', aide: 'Texte affiché aux clients. Les heures réservables s’ouvrent dans le planning.' });
  const erreur = el('div', {});
  const texteEnvoi = monGarage ? 'Enregistrer' : 'Créer mon garage';
  const enregistrer = bouton(texteEnvoi, { type: 'submit', form: 'form-profil', className: 'btn plein grand-ecran' });
  const enregistrerEnBas = bouton(texteEnvoi, { type: 'submit', className: 'btn plein grand petit-ecran' });
  const formulaire = el('form', {
    id: 'form-profil', className: 'formulaire',
    onsubmit: (e) => {
      e.preventDefault();
      erreur.replaceChildren();
      pendant(e.submitter || enregistrer, async () => {
        try {
          await api('/garages/moi', { methode: 'PUT', corps: {
            nom: nom.saisie.value, telephone: telephone.saisie.value, adresse: adresse.saisie.value, ville: ville.saisie.value, horaires: horaires.saisie.value,
          } });
          notifier('Profil enregistré.');
          naviguer();
        } catch (err) { erreur.replaceChildren(alerte(err.message)); }
      });
    },
  }, el('div', { className: 'champs' }, nom.bloc, telephone.bloc), el('div', { className: 'champs' }, adresse.bloc, ville.bloc), horaires.bloc, erreur, enregistrerEnBas);

  const rdvs = rendezVousDu(semaine);
  const { n: aConfirmer, libres } = monGarage ? await api('/rendez-vous/a-confirmer') : { n: 0, libres: 0 };
  const chiffre = (valeur, texte) => el('div', {}, el('b', { className: 'h3' }, valeur), el('p', { className: 'petit gris' }, texte));
  const etape = (faite, texte) => el('li', { className: faite ? '' : 'attente' }, icone(faite ? 'check' : 'clock'), texte);
  const { statut } = g;

  cadreGarage('profil', [
    el('div', { className: 'rangee' },
      el('div', {}, el('h1', { className: 'h2' }, g.nom || 'Créez votre garage'),
        monGarage ? pastille(...STATUTS_GARAGE[statut]) : el('p', { className: 'gris' }, 'Ces informations seront vues par les clients.')),
      el('div', { className: 'boutons' }, statut === 'valide' && bouton('Voir ma page', { genre: 'clair', icone: 'eye', href: lien(`#/garage/${g.id}`, { ville: g.ville }) }), enregistrer)),
    el('div', { className: 'grille-profil' },
      el('div', {}, formulaire,
        monGarage && el('div', { className: 'chiffres' }, chiffre(rdvs.length, 'rendez-vous cette semaine'),
          chiffre(aConfirmer, 'à confirmer'), chiffre(libres, 'créneaux encore libres'))),
      el('aside', { className: 'panneau' }, el('h2', { className: 'h4' }, 'Votre dossier'),
        el('ul', { className: 'etapes' }, etape(true, 'Compte créé'), etape(Boolean(monGarage), 'Profil rempli'),
          etape(statut === 'valide', statut === 'refuse' ? 'Dossier refusé par l’administrateur' : statut === 'valide' ? 'Garage validé par l’administrateur' : 'Validation par l’administrateur')),
        el('p', { className: 'petit gris' }, statut === 'valide' ? 'Les clients trouvent votre garage dans la recherche dès qu’il propose une prestation.' : 'Votre garage n’apparaît pas dans la recherche avant la validation. Vous pouvez déjà préparer vos prestations et votre planning.')))]);
}

// ---------- 09 Prestations ----------

let prestationChoisie = null; // identifiant, ou « nouvelle »

async function vuePrestations(vue) {
  const liste = await api('/prestations');
  if (estPerimee(vue)) return;
  if (prestationChoisie !== 'nouvelle' && !liste.some((p) => p.id === prestationChoisie)) {
    prestationChoisie = liste.length ? liste[0].id : 'nouvelle';
  }
  const dessiner = () => {
    const actuelle = liste.find((p) => p.id === prestationChoisie);
    const choisir = (id) => () => { prestationChoisie = id; dessiner(); 
      // Sur téléphone, le formulaire s'ouvre dans une fenêtre, au lieu d'être loin sous la liste.
      if (petitEcran()) ouvrirEditeur(liste.find((p) => p.id === id));
      else $('.editeur select').focus();
    };
    const enLigne = monGarage.statut === 'valide';
    cadreGarage('prestations', [
      el('div', { className: 'rangee' },
        el('div', {}, el('h1', { className: 'h2' }, 'Prestations'), el('p', { className: 'gris' }, 'Ce que les clients peuvent réserver, avec la durée et le prix.')),
        bouton('Ajouter une prestation', { icone: 'plus', onclick: choisir('nouvelle') })),
      el('div', { className: 'grille-prestations' },
        el('div', { className: 'lignes-prestations' },
          liste.length === 0 && el('p', { className: 'gris' }, 'Aucune prestation pour le moment. Ajoutez la première.'),
          liste.map((p) => el('button', { type: 'button', className: 'ligne-prestation', 'aria-pressed': String(p.id === prestationChoisie), onclick: choisir(p.id) },
            icone(PRESTATIONS[p.type].icone, 24), el('b', { className: 'grandit' }, PRESTATIONS[p.type].nom), el('span', {}, `${p.duree_min} min`), el('b', {}, formaterMAD(p.prix_mad)),
            pastille(enLigne ? 'En ligne' : 'En attente', enLigne ? '' : 'ambre'))),
          el('p', { className: 'info' }, icone('info'), 'Le nouveau prix et la nouvelle durée s’affichent aussi sur les rendez-vous déjà pris pour cette prestation.')),
        editeurPrestation(actuelle)),
    ]);
  };
  dessiner();
}

const titreEditeur = (p) => (p ? PRESTATIONS[p.type].nom : 'Nouvelle prestation');
const ouvrirEditeur = (p) => ouvrirFenetre(titreEditeur(p), () => editeurPrestation(p));

function editeurPrestation(p) {
  const type = champ('Type', { options: Object.entries(PRESTATIONS).map(([v, x]) => [v, x.nom]), value: p ? p.type : 'vidange' });
  const prix = champ('Prix en MAD', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal', required: true, value: p ? Number(p.prix_mad) : '' });
  const durees = [...new Set([...DUREES, ...(p ? [p.duree_min] : [])])].sort((a, b) => a - b);
  const erreur = el('div', {});
  const enregistrer = bouton(p ? 'Enregistrer la prestation' : 'Ajouter la prestation', { grand: true, type: 'submit' });
  const formulaire = el('form', {
    className: 'panneau editeur formulaire',
    onsubmit: (e) => {
      e.preventDefault();
      erreur.replaceChildren();
      const corps = { type: type.saisie.value, duree_min: Number(new FormData(formulaire).get('duree')), prix_mad: prix.saisie.value };
      pendant(enregistrer, async () => {
        try {
          const enregistree = p
            ? await api(`/prestations/${p.id}`, { methode: 'PUT', corps })
            : await api('/prestations', { methode: 'POST', corps });
          prestationChoisie = enregistree.id;
          notifier(p ? 'Prestation enregistrée.' : 'Prestation ajoutée.');
          naviguer();
        } catch (err) { erreur.replaceChildren(alerte(err.message)); }
      });
    },
  },
    el('h2', { className: 'h3' }, titreEditeur(p)),
    type.bloc,
    el('fieldset', { className: 'durees' }, el('legend', {}, 'Durée'),
      el('div', {}, durees.map((d) => el('label', {}, el('input', { type: 'radio', name: 'duree', value: d, checked: d === (p ? p.duree_min : 60) }), el('span', {}, d)))),
      el('p', { className: 'petit gris' }, 'En minutes, par tranche de 30')),
    prix.bloc, erreur, enregistrer);
  return formulaire;
}

// ---------- 10 Planning ----------

function lundiDe(iso) {
  return ajouterJours(iso, -((midi(iso).getDay() + 6) % 7));
}

// Regroupe les créneaux de 30 minutes d'un même rendez-vous : { id, debut, nombre, etat, client, prestation }.
function rendezVousDu(creneaux) {
  const rdvs = new Map();
  for (const c of creneaux) {
    if (c.statut !== 'reserve') continue;
    const rdv = rdvs.get(c.rendez_vous_id);
    if (rdv) rdv.nombre += 1;
    else rdvs.set(c.rendez_vous_id, { id: c.rendez_vous_id, debut: c.debut, nombre: 1, etat: c.etat, client: c.client, prestation: c.prestation });
  }
  return [...rdvs.values()];
}

const enMinutes = (heure) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
const enHeure = (minutes) => `${deuxChiffres(Math.floor(minutes / 60))}:${deuxChiffres(minutes % 60)}`;

async function vuePlanning(vue) {
  const demandee = parametresDuHash().get('semaine');
  const lundi = lundiDe(estDateValide(demandee) ? demandee : aujourdhui());
  const creneaux = await api(lien('/rendez-vous/planning', { date: lundi, vue: 'semaine' }));
  if (estPerimee(vue)) return;

  const parDebut = new Map(creneaux.map((c) => [c.debut, c]));
  const rdvs = rendezVousDu(creneaux);
  // Dimanche n'est affiché que si le garage y a ouvert des créneaux.
  const dimanche = ajouterJours(lundi, 6);
  const jours = Array.from({ length: creneaux.some((c) => dateDe(c.debut) === dimanche) ? 7 : 6 }, (_, i) => ajouterJours(lundi, i));
  const heures = creneaux.map((c) => enMinutes(heureDe(c.debut)));
  const debut = Math.min(540, ...heures);
  const fin = Math.max(1080, ...heures.map((h) => h + 30));
  const ligneDe = (minutes) => (minutes - debut) / 30 + 2;

  const grille = el('div', { className: 'planning' });
  grille.style.setProperty('--jours', jours.length);
  grille.style.setProperty('--lignes', (fin - debut) / 30);
  const placer = (noeud, colonne, ligne, nombre = 1) => {
    noeud.style.gridArea = `${ligne} / ${colonne} / span ${nombre} / auto`;
    grille.append(noeud);
  };
  for (let m = debut; m < fin; m += 30) {
    if (m % 60 === 0) placer(el('span', { className: 'planning-heure' }, enHeure(m)), 1, ligneDe(m));
  }
  jours.forEach((iso, i) => {
    const duJour = rdvs.filter((r) => dateDe(r.debut) === iso);
    placer(el('div', { className: `planning-jour${iso === aujourdhui() ? ' courant' : ''}` }, el('b', {}, `${majuscule(dateFr(iso, { weekday: 'short' }))} ${midi(iso).getDate()}`),
      el('span', {}, `${duJour.length} rendez-vous`)), i + 2, 1);
    for (let m = debut; m < fin; m += 30) {
      const statut = parDebut.get(`${iso}T${enHeure(m)}`)?.statut || 'ferme';
      placer(el('span', { className: `cellule ${statut}${m % 60 === 0 ? ' pleine' : ''}` }), i + 2, ligneDe(m));
    }
    for (const r of duJour) {
      placer(el('button', { type: 'button', className: `evenement ${r.etat || ''}${r.nombre === 1 ? ' court' : ''}`, onclick: () => ouvrirRendezVous(r) },
        el('b', {}, PRESTATIONS[r.prestation]?.nom || 'Rendez-vous'), el('span', {}, r.client || '')), i + 2, ligneDe(enMinutes(heureDe(r.debut))), r.nombre);
    }
  });

  const dernier = jours[jours.length - 1];
  const legende = (classe, texte) => el('span', {}, el('i', { className: classe }), texte);
  const versSemaine = (n) => lien('#/garagiste/planning', { semaine: ajouterJours(lundi, n) });
  cadreGarage('planning', [
    el('div', { className: 'rangee entete-planning' },
      el('div', { className: 'semaine' }, el('h1', { className: 'h2' }, `${jourMois(lundi)} au ${jourMois(dernier)}`),
        el('a', { className: 'carre', 'aria-label': 'Semaine précédente', href: versSemaine(-7) }, icone('chevron-left')),
        el('a', { className: 'carre', 'aria-label': 'Semaine suivante', href: versSemaine(7) }, icone('chevron-right'))),
      el('div', { className: 'legende' }, legende('confirme', 'Confirmé'), legende('a_confirmer', 'À confirmer'), legende('libre', 'Libre'), legende('ferme', 'Fermé')),
      bouton('Ouvrir des créneaux', { icone: 'plus', onclick: () => ouvrirCreneaux(lundi) })),
    creneaux.length === 0 && el('p', { className: 'info' }, icone('info'), 'Aucun créneau ouvert cette semaine : les clients ne peuvent pas réserver.'),
    planningDuJour(lundi, jours, creneaux, rdvs),
    el('div', { className: 'planning-cadre', tabindex: 0, role: 'region', 'aria-label': 'Planning de la semaine' }, grille),
  ]);
}

// Sur téléphone, sept colonnes ne tiennent pas : on choisit un jour, puis on lit sa journée de haut en bas.
let jourPlanning = null;

function planningDuJour(lundi, jours, creneaux, rdvs) {
  if (!jours.includes(jourPlanning)) {
    jourPlanning = [aujourdhui(), rdvs[0] && dateDe(rdvs[0].debut)].find((iso) => jours.includes(iso)) || lundi;
  }
  const zone = el('div', { className: 'planning-telephone' });
  const nombre = (n) => (n === 0 ? 'aucun rendez-vous' : `${n} rendez-vous`);

  function dessiner() {
    const choixJours = el('div', { className: 'jours-planning' }, jours.map((iso) => {
      const n = rdvs.filter((r) => dateDe(r.debut) === iso).length;
      return el('button', {
        type: 'button', className: 'jour', 'aria-pressed': String(iso === jourPlanning), 'aria-label': `${dateLongue(iso)}, ${nombre(n)}`,
        onclick: () => { jourPlanning = iso; dessiner(); $('.jours-planning [aria-pressed="true"]').focus(); },
      }, el('span', {}, majuscule(dateFr(iso, { weekday: 'short' }))), el('b', {}, midi(iso).getDate()), el('i', { className: n > 0 ? 'occupe' : '' }));
    }));

    // Les demi-heures voisines de même statut forment un seul bloc ; un rendez-vous est toujours un bloc à part.
    const blocs = [];
    for (const c of creneaux.filter((x) => dateDe(x.debut) === jourPlanning)) {
      const dernier = blocs[blocs.length - 1];
      const suite = dernier && dernier.fin === c.debut && dernier.statut === c.statut && dernier.rdv === c.rendez_vous_id;
      if (suite) dernier.fin = avancerMinutes(c.debut, 30);
      else blocs.push({ debut: c.debut, fin: avancerMinutes(c.debut, 30), statut: c.statut, rdv: c.rendez_vous_id });
    }
    const horaire = (b) => el('span', { className: 'bloc-heures' }, el('b', {}, heureDe(b.debut)), el('small', {}, heureDe(b.fin)));
    const ligne = (b) => {
      const r = b.statut === 'reserve' && rdvs.find((x) => x.id === b.rdv);
      if (!r) return el('li', { className: `bloc ${b.statut}` }, horaire(b), libelleBloc(b.statut), actionBlocage(b));
      return el('li', {}, el('button', { type: 'button', className: `bloc rendez-vous ${r.etat || ''}`, onclick: () => ouvrirRendezVous(r) },
        horaire(b), el('span', { className: 'grandit' }, el('b', {}, PRESTATIONS[r.prestation]?.nom || 'Rendez-vous'), el('small', {}, r.client || 'Client')),
        r.etat && pastille(...ETATS_RDV[r.etat])));
    };
    const duJour = rdvs.filter((r) => dateDe(r.debut) === jourPlanning);
    zone.replaceChildren(choixJours,
      el('div', { className: 'rangee' }, el('h2', { className: 'h4' }, majuscule(dateLongue(jourPlanning))), el('p', { className: 'petit gris' }, majuscule(nombre(duJour.length)))),
      blocs.length > 0 ? el('ul', { className: 'blocs' }, blocs.map(ligne)) : el('p', { className: 'jour-ferme gris' }, 'Aucun créneau ouvert ce jour-là.'));
  }
  dessiner();
  return zone;
}

// US14 : un créneau libre peut être bloqué (il n'est plus réservable), un créneau bloqué peut être rouvert.
// Un créneau réservé n'a pas de bouton : il faut d'abord annuler le rendez-vous.
const libelleBloc = (statut) => (statut === 'libre' ? 'Libre' : statut === 'bloque' ? 'Bloqué' : 'Fermé');

function actionBlocage(b) {
  if (b.statut !== 'libre' && b.statut !== 'bloque') return null;
  const bloquer = b.statut === 'libre';
  return bouton(bloquer ? 'Bloquer' : 'Débloquer', {
    genre: 'clair',
    onclick: (e) => pendant(e.currentTarget, async () => {
      try {
        const reponse = await api(`/creneaux/${bloquer ? 'bloquer' : 'debloquer'}`, { methode: 'POST', corps: { debut: b.debut, fin: b.fin } });
        if (bloquer) notifier(reponse.bloques > 0 ? 'Créneau bloqué : il n’est plus réservable.' : 'Ce créneau n’était plus libre.', reponse.bloques === 0);
        else notifier(reponse.debloques > 0 ? 'Créneau rouvert : il est de nouveau réservable.' : 'Ce créneau n’était plus bloqué.');
        naviguer();
        return reponse;
      } catch (err) {
        notifier(err.message, true);
        return null;
      }
    }),
  });
}

function ouvrirRendezVous(r) {
  ouvrirFenetre(`${PRESTATIONS[r.prestation]?.nom || 'Rendez-vous'}, ${r.client || 'client'}`, (fermer) => {
    const erreur = el('div', {});
    const changer = (etat, texte, genre, message) => {
      const b = bouton(texte, { genre, onclick: () => pendant(b, async () => {
        try {
          await api(`/rendez-vous/${r.id}/statut`, { methode: 'PATCH', corps: { etat } });
          fermer();
          notifier(message);
          naviguer();
        } catch (err) { erreur.replaceChildren(alerte(err.message)); }
      }) });
      return b;
    };
    const commence = new Date(`${r.debut}:00`) <= new Date();
    return [
      el('div', { className: 'rangee' }, plaque(r.debut, 'm'), r.etat && pastille(...ETATS_RDV[r.etat])),
      el('p', {}, `${r.nombre * 30} min, fin prévue à ${heureDe(avancerMinutes(r.debut, r.nombre * 30))}.`),
      erreur,
      r.etat !== 'termine' && el('div', { className: 'boutons' },
        r.etat === 'a_confirmer' && changer('confirme', 'Confirmer', 'plein', 'Rendez-vous confirmé.'),
        commence && changer('termine', 'Marquer terminé', 'clair', 'Rendez-vous terminé.'),
        changer('annule', 'Annuler ce rendez-vous', 'danger', 'Rendez-vous annulé, le créneau est de nouveau libre.')),
    ];
  });
}

// Ouvre des créneaux jour par jour : l'API remplit toute la plage donnée, nuits comprises si on lui passe plusieurs jours.
function ouvrirCreneaux(lundi) {
  ouvrirFenetre('Ouvrir des créneaux', (fermer) => {
    const premier = lundi < aujourdhui() ? aujourdhui() : lundi;
    const heures = Array.from({ length: 33 }, (_, i) => enHeure(360 + i * 30)).map((h) => [h, h]);
    const du = champ('Du', { type: 'date', value: premier, min: aujourdhui(), required: true });
    const au = champ('Au', { type: 'date', value: ajouterJours(lundi, 5) < premier ? premier : ajouterJours(lundi, 5), min: aujourdhui(), required: true });
    const de = champ('De', { options: heures, value: '09:00' });
    const a = champ('À', { options: heures, value: '18:00' });
    const jours = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((nom, i) => el('label', {}, el('input', { type: 'checkbox', name: 'jour', value: (i + 1) % 7, checked: i < 6 }), el('span', {}, nom)));
    const erreur = el('div', {});
    const valider = bouton('Ouvrir ces créneaux', { grand: true, type: 'submit' });
    const formulaire = el('form', {
      className: 'formulaire',
      onsubmit: (e) => {
        e.preventDefault();
        const refuser = (texte) => erreur.replaceChildren(alerte(texte));
        const choisis = new Set(new FormData(formulaire).getAll('jour').map(Number));
        const dates = [];
        for (let iso = du.saisie.value; iso <= au.saisie.value && dates.length <= 31; iso = ajouterJours(iso, 1)) dates.push(iso);
        const retenues = dates.filter((iso) => choisis.has(midi(iso).getDay()));
        if (dates.length > 31) return refuser('Choisissez une période de 31 jours au plus.');
        if (a.saisie.value <= de.saisie.value) return refuser('L’heure de fin doit être après l’heure de début.');
        if (retenues.length === 0) return refuser('Aucun jour ne correspond : vérifiez les dates et les jours cochés.');
        erreur.replaceChildren();
        return pendant(valider, async () => {
          let ajoutes = 0;
          try {
            for (const iso of retenues) {
              ajoutes += (await api('/creneaux/ouvrir', { methode: 'POST', corps: { debut: `${iso}T${de.saisie.value}`, fin: `${iso}T${a.saisie.value}` } })).ajoutes;
            }
            fermer();
            notifier(ajoutes === 0 ? 'Ces créneaux étaient déjà ouverts.' : `${ajoutes} créneaux de 30 minutes ouverts.`);
            naviguer();
          } catch (err) { refuser(ajoutes > 0 ? `${err.message} ${ajoutes} créneaux ont déjà été ouverts.` : err.message); }
        });
      },
    },
      el('div', { className: 'champs egaux' }, du.bloc, au.bloc),
      el('div', { className: 'champs egaux' }, de.bloc, a.bloc),
      el('fieldset', { className: 'durees' }, el('legend', {}, 'Jours'), el('div', {}, jours)),
      el('p', { className: 'petit gris' }, 'Pour garder une pause, ouvrez le matin puis l’après-midi séparément. Pour fermer un créneau libre, bloquez-le depuis le planning du jour.'),
      erreur, valider);
    return formulaire;
  });
}
