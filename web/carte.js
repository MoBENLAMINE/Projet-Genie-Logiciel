// Carte des garages : MapLibre GL avec les tuiles OpenFreeMap (données OpenStreetMap).
// OpenFreeMap ne demande ni clé ni inscription : aucun secret à garder, et la carte marche aussi en ligne.
// Conditions : https://openfreemap.org/tos/ (mention « OpenFreeMap © OpenMapTiles, OpenStreetMap » obligatoire).
'use strict';

const CENTRE_RABAT = [-6.8416, 33.9911];
const TUILES = 'https://tiles.openfreemap.org';

// Style de la maquette : terre brume, eau bleu clair, parcs menthe, rues blanches.
const POLICE_CARTE = ['Noto Sans Regular'];
const largeurRue = (fine, large) => ['interpolate', ['exponential', 1.5], ['zoom'], 11, fine, 17, large];
const nomLieu = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
const rues = (id, classes, fine, large, minzoom = 0) => ({
  id,
  type: 'line',
  source: 'plan',
  'source-layer': 'transportation',
  minzoom,
  filter: ['in', ['get', 'class'], ['literal', classes]],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': '#FFFFFF', 'line-width': largeurRue(fine, large) },
});

const STYLE_CARTE = {
  version: 8,
  glyphs: `${TUILES}/fonts/{fontstack}/{range}.pbf`,
  sources: {
    plan: {
      type: 'vector',
      url: `${TUILES}/planet`,
      attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">© OpenMapTiles</a> Données <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'terre', type: 'background', paint: { 'background-color': '#E9EFEC' } },
    {
      id: 'verdure', type: 'fill', source: 'plan', 'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
      paint: { 'fill-color': '#CFE8DB', 'fill-opacity': 0.7 },
    },
    { id: 'parcs', type: 'fill', source: 'plan', 'source-layer': 'park', paint: { 'fill-color': '#CFE8DB' } },
    { id: 'eau', type: 'fill', source: 'plan', 'source-layer': 'water', paint: { 'fill-color': '#C9DAFF' } },
    { id: 'cours-eau', type: 'line', source: 'plan', 'source-layer': 'waterway', paint: { 'line-color': '#C9DAFF', 'line-width': 2 } },
    rues('rues-petites', ['minor', 'service'], 0.4, 9, 12.5),
    rues('rues-moyennes', ['tertiary', 'secondary'], 1.2, 15),
    rues('rues-grandes', ['primary', 'trunk', 'motorway'], 2.4, 22),
    {
      id: 'noms-rues', type: 'symbol', source: 'plan', 'source-layer': 'transportation_name', minzoom: 14,
      layout: { 'symbol-placement': 'line', 'text-field': nomLieu, 'text-font': POLICE_CARTE, 'text-size': 11 },
      paint: { 'text-color': '#51635C', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
    },
    {
      id: 'noms-eau', type: 'symbol', source: 'plan', 'source-layer': 'water_name',
      layout: { 'text-field': nomLieu, 'text-font': POLICE_CARTE, 'text-size': 13 },
      paint: { 'text-color': '#2450C8' },
    },
    {
      id: 'noms-lieux', type: 'symbol', source: 'plan', 'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']]],
      layout: {
        'text-field': nomLieu, 'text-font': POLICE_CARTE,
        'text-size': ['match', ['get', 'class'], 'city', 17, 'town', 15, 13],
      },
      paint: { 'text-color': '#51635C', 'text-halo-color': '#E9EFEC', 'text-halo-width': 1.5 },
    },
  ],
};

// La bibliothèque pèse 1 Mo : elle n'est chargée que sur la page de recherche.
let chargementMapLibre = null;
function chargerMapLibre() {
  if (!chargementMapLibre) {
    document.head.append(el('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }));
    chargementMapLibre = new Promise((ok, echec) => {
      document.head.append(el('script', { src: 'vendor/maplibre/maplibre-gl.js', onload: ok, onerror: echec }));
    });
  }
  return chargementMapLibre;
}

// Adresse -> position avec Nominatim (OpenStreetMap). Une seule requête à la fois, espacée d'une seconde
// (règle d'usage du service), et le résultat est gardé dans le navigateur.
const CLE_GEO = 'garabat-geo-v3';
let fileGeo = Promise.resolve();

function lireGeo() {
  try { return JSON.parse(localStorage.getItem(CLE_GEO)) || {}; } catch (_) { return {}; }
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Position [longitude, latitude], ou null si l'adresse est inconnue. Une panne du service lève une erreur, pour ne pas être gardée.
async function chercherAdresse(requete) {
  const reponse = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ma&accept-language=fr&q=${encodeURIComponent(requete)}`);
  if (!reponse.ok) throw new Error(`Nominatim a répondu ${reponse.status}`);
  const [resultat] = await reponse.json();
  return resultat ? [Number(resultat.lon), Number(resultat.lat)] : null;
}

// Le service refuse parfois une requête sans raison durable : une seule nouvelle tentative, après une pause.
async function chercherAvecReprise(requete) {
  try {
    return await chercherAdresse(requete);
  } catch (_) {
    await pause(2000);
    return chercherAdresse(requete);
  }
}

function geolocaliser(garage, toujoursUtile) {
  const requete = `${garage.adresse}, ${garage.ville}, Maroc`;
  const connu = lireGeo();
  if (requete in connu) return Promise.resolve(connu[requete]);
  const suivant = fileGeo.then(async () => {
    if (!toujoursUtile()) return null;
    try {
      // Nominatim ne connaît pas toujours le quartier : à défaut, on cherche la rue et la ville seules.
      let point = await chercherAvecReprise(requete);
      const rueSeule = `${garage.adresse.split(',')[0]}, ${garage.ville}, Maroc`;
      if (!point && rueSeule !== requete) {
        await pause(1100);
        point = await chercherAvecReprise(rueSeule);
      }
      try { localStorage.setItem(CLE_GEO, JSON.stringify({ ...lireGeo(), [requete]: point })); } catch (_) { /* stockage refusé */ }
      return point;
    } catch (_) {
      return null;
    } finally {
      await pause(1100);
    }
  });
  fileGeo = suivant;
  return suivant;
}

// Crée la carte. Un garage dont l'adresse n'est pas trouvée n'est pas placé : on le dit sous la carte.
function creerCarte(garages, { prixDe, auChoix }) {
  const zone = el('div', { className: 'carte-zone' });
  const legende = el('p', { className: 'carte-legende', role: 'status', hidden: true });
  const bloc = el('section', { className: 'carte', 'aria-label': 'Carte des garages' }, zone, legende);
  const reperes = new Map();
  let retirer = false;
  let carte = null;
  let actif = null;

  // Quand deux prix se chevauchent, un seul reste écrit : celui du garage choisi, sinon le premier de « garages ».
  // L'autre devient un point, toujours cliquable. Le calcul est refait après chaque déplacement ou zoom.
  function degager() {
    if (!carte) return;
    const occupes = [];
    const ordre = garages.map((g) => g.id).filter((id) => reperes.has(id)).sort((a, b) => (b === actif) - (a === actif));
    for (const id of ordre) {
      const noeud = reperes.get(id).getElement();
      const { x, y } = carte.project(reperes.get(id).getLngLat());
      const cadre = () => ({ x, y, l: noeud.offsetWidth / 2 + 3, h: noeud.offsetHeight / 2 + 3 });
      noeud.classList.remove('reduit');
      const place = cadre();
      noeud.classList.toggle('reduit', occupes.some((o) => Math.abs(o.x - x) < o.l + place.l && Math.abs(o.y - y) < o.h + place.h));
      occupes.push(cadre());
    }
  }

  const surligner = (id) => {
    actif = id;
    for (const [autre, repere] of reperes) {
      repere.getElement().classList.toggle('actif', autre === id);
    }
    degager();
  };
  const indisponible = () => {
    zone.replaceChildren(el('p', { className: 'carte-indisponible' }, 'La carte ne s’affiche pas pour le moment. La liste des garages reste complète.'));
  };

  (async () => {
    try {
      await chargerMapLibre();
      if (retirer) return;
      carte = new maplibregl.Map({
        container: zone, style: STYLE_CARTE, center: CENTRE_RABAT, zoom: 11.6,
        attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false,
        // Sur petit écran, un doigt fait défiler la page et deux doigts déplacent la carte.
        cooperativeGestures: matchMedia('(max-width: 980px)').matches,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + molette pour zoomer sur la carte',
          'CooperativeGesturesHandler.MacHelpText': '⌘ + molette pour zoomer sur la carte',
          'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte',
          'NavigationControl.ZoomIn': 'Agrandir', 'NavigationControl.ZoomOut': 'Réduire',
        },
      });
    } catch (_) {
      indisponible();
      return;
    }
    carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    carte.on('moveend', degager);
    bloc.detruire = () => { retirer = true; carte.remove(); };

    const cadre = new maplibregl.LngLatBounds();
    let introuvables = 0;
    await Promise.all(garages.map(async (garage) => {
      const position = await geolocaliser(garage, () => !retirer);
      if (retirer) return;
      if (!position) { introuvables += 1; return; }
      const repere = el('button', { type: 'button', className: `repere${garage.id === actif ? ' actif' : ''}`, 'aria-label': `${garage.nom}, ${prixDe(garage)}`, onclick: () => auChoix(garage.id) }, prixDe(garage));
      reperes.set(garage.id, new maplibregl.Marker({ element: repere }).setLngLat(position).addTo(carte));
      cadre.extend(position);
      degager();
      // Sur téléphone, la barre de recherche couvre le haut de la carte et la liste en couvre le bas.
      const padding = petitEcran() ? { top: 98, bottom: 72, left: 52, right: 52 } : { top: 100, bottom: 100, left: 70, right: 70 };
      carte.fitBounds(cadre, { padding, maxZoom: 14, duration: 400 });
    }));
    if (retirer || introuvables === 0) return;
    legende.textContent = introuvables === 1
      ? '1 garage n’est pas sur la carte : son adresse n’a pas pu être située.'
      : `${introuvables} garages ne sont pas sur la carte : leur adresse n’a pas pu être située.`;
    legende.hidden = false;
  })();

  bloc.detruire = () => { retirer = true; };
  bloc.surligner = surligner;
  return bloc;
}
