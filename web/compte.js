// Connexion (02), inscription (03) et page « Compte ».
'use strict';

// Page d'arrivée après la connexion. Seules les adresses internes (#/…) sont acceptées comme retour.
function apresConnexion() {
  const retour = parametresDuHash().get('retour');
  if (retour && retour.startsWith('#/') && !/^#\/(connexion|inscription)/.test(retour)) return retour;
  return session?.role === 'garage' ? '#/garagiste/profil' : '#/rendez-vous';
}

function cadreCompte({ photo, question, action, href }, contenu, titre) {
  vueCourante(el('div', { className: 'compte' },
    el('img', { className: 'compte-photo', src: `assets/photos/${photo}.jpg`, alt: '' }),
    el('div', { className: 'compte-cote' },
      el('div', { className: 'rangee' }, logo(), el('p', { className: 'petit gris' }, `${question} `, el('a', { href }, action))),
      el('div', { className: 'compte-centre' }, contenu))), { titre, cadre: 'auth' });
}

async function connecter(email, motDePasse) {
  await api('/auth/connexion', { methode: 'POST', corps: { email, mot_de_passe: motDePasse } });
  await chargerSession();
  if (!session) throw new ErreurApi(0, { erreur: 'La connexion n’a pas été gardée. Autorisez les cookies pour ce site puis réessayez.' });
}

function vueConnexion() {
  nouvelleVue();
  if (session) { location.replace(apresConnexion()); return; }
  const retour = parametresDuHash().get('retour');
  const pourReserver = (retour || '').startsWith('#/garage/');
  const email = champ('Adresse e-mail', { type: 'email', name: 'email', autocomplete: 'email', required: true });
  const mdp = champ('Mot de passe', { type: 'password', name: 'mot_de_passe', autocomplete: 'current-password', required: true });
  const erreur = el('div', {});
  const valider = bouton('Se connecter', { grand: true, type: 'submit' });
  cadreCompte({ photo: 'oudaias', question: 'Pas encore de compte ?', action: 'Créer un compte', href: lien('#/inscription', { retour }) },
    el('form', {
      className: 'formulaire etroit',
      onsubmit: (e) => {
        e.preventDefault();
        erreur.replaceChildren();
        pendant(valider, async () => {
          try {
            await connecter(email.saisie.value.trim(), mdp.saisie.value);
            location.replace(apresConnexion());
          } catch (err) { erreur.replaceChildren(alerte(err.message)); }
        });
      },
    },
      el('div', {}, el('h1', { className: 'h2' }, 'Content de vous revoir'),
        el('p', { className: 'gris' }, pourReserver ? 'Connectez-vous pour confirmer votre rendez-vous. Votre choix est gardé.' : 'Connectez-vous pour retrouver vos rendez-vous.')),
      email.bloc, mdp.bloc, erreur, valider,
      el('div', { className: 'admin-acces' }, el('p', { className: 'petit gris' }, 'Vous gérez Garabat ?'),
        bouton('Entrer comme administrateur', { genre: 'clair', href: '#/admin/connexion' }))), 'Se connecter');
}

// Connexion de l'administrateur : e-mail et mot de passe, puis vérification du rôle par l'API.
async function connecterAdmin(email, motDePasse) {
  await api('/auth/connexion-administrateur', { methode: 'POST', corps: { email, mot_de_passe: motDePasse } });
  await chargerSession();
  if (!session) throw new ErreurApi(0, { erreur: 'La connexion n’a pas été gardée. Autorisez les cookies pour ce site puis réessayez.' });
}

function vueConnexionAdmin() {
  nouvelleVue();
  if (session?.role === 'administrateur') { location.replace('#/admin/garages'); return; }
  const email = champ('Adresse e-mail', { type: 'email', name: 'email', autocomplete: 'username', required: true });
  const mdp = champ('Mot de passe', { type: 'password', name: 'mot_de_passe', autocomplete: 'current-password', required: true });
  const erreur = el('div', {});
  const valider = bouton('Se connecter', { grand: true, type: 'submit' });
  cadreCompte({ photo: 'atelier', question: 'Vous êtes client ou garagiste ?', action: 'Connexion habituelle', href: '#/connexion' },
    el('form', {
      className: 'formulaire etroit',
      onsubmit: (e) => {
        e.preventDefault();
        erreur.replaceChildren();
        pendant(valider, async () => {
          try {
            await connecterAdmin(email.saisie.value.trim(), mdp.saisie.value);
            location.replace('#/admin/garages');
          } catch (err) { erreur.replaceChildren(alerte(err.message)); }
        });
      },
    },
      el('div', {}, el('h1', { className: 'h2' }, 'Espace administrateur'),
        el('p', { className: 'gris' }, 'Réservé à l’équipe Garabat. Entrez l’adresse et le mot de passe du compte administrateur.')),
      email.bloc, mdp.bloc, erreur, valider), 'Connexion administrateur');
}

function vueInscription() {
  nouvelleVue();
  if (session) { location.replace(apresConnexion()); return; }
  const retour = parametresDuHash().get('retour');
  const roleInitial = parametresDuHash().get('role') === 'garage' ? 'garage' : 'client';
  const choixRole = (valeur, nom, titre, texte) => el('label', { className: 'role' },
    el('input', { type: 'radio', name: 'role', value: valeur, checked: valeur === roleInitial }),
    icone(nom, 28), el('b', {}, titre), el('small', {}, texte));
  const nom = champ('Nom complet', { name: 'nom', autocomplete: 'name', required: true, maxlength: 120 });
  const email = champ('Adresse e-mail', { type: 'email', name: 'email', autocomplete: 'email', required: true, maxlength: 255 });
  const mdp = champ('Mot de passe', { type: 'password', name: 'mot_de_passe', autocomplete: 'new-password', required: true, minlength: 8, aide: '8 caractères minimum' });
  const erreur = el('div', {});
  const valider = bouton('Créer mon compte', { grand: true, type: 'submit' });
  const formulaire = el('form', {
    className: 'formulaire',
    onsubmit: (e) => {
      e.preventDefault();
      erreur.replaceChildren();
      const role = new FormData(formulaire).get('role');
      const adresse = email.saisie.value.trim();
      pendant(valider, async () => {
        try {
          await api('/auth/inscription', { methode: 'POST', corps: { nom: nom.saisie.value.trim(), email: adresse, mot_de_passe: mdp.saisie.value, role } });
          await connecter(adresse, mdp.saisie.value);
          location.replace(role === 'garage' ? '#/garagiste/profil' : apresConnexion());
        } catch (err) { erreur.replaceChildren(alerte(err.message)); }
      });
    },
  },
    el('h1', { className: 'h2' }, 'Créer un compte'),
    el('fieldset', { className: 'roles' }, el('legend', { className: 'hors-ecran' }, 'Type de compte'),
      choixRole('client', 'user', 'Je suis client', 'Je réserve un garage.'),
      choixRole('garage', 'wrench', 'Je suis garagiste', 'Je propose mes services.')),
    nom.bloc, email.bloc, mdp.bloc, erreur, valider,
    el('p', { className: 'petit gris' }, 'Garagistes : votre garage apparaît dans la recherche une fois votre dossier validé.'));
  cadreCompte({ photo: 'comptoir', question: 'Déjà inscrit ?', action: 'Se connecter', href: lien('#/connexion', { retour }) }, formulaire, 'Créer un compte');
}

async function deconnecter() {
  try {
    await api('/auth/deconnexion', { methode: 'POST' });
  } catch (err) {
    notifier(err.message, true);
    return;
  }
  session = null;
  notifier('Vous êtes déconnecté.');
  if (location.hash === '#/') naviguer();
  else location.hash = '#/';
}

function vueCompte() {
  nouvelleVue();
  if (!session) { location.replace(lienConnexion('#/compte')); return; }
  const garage = session.role === 'garage';
  vueCourante(el('div', { className: 'page etroite' },
    el('div', { className: 'identite' }, avatar(), el('div', {}, el('h1', { className: 'h3' }, session.nom), el('p', { className: 'gris' }, session.email))),
    el('div', { className: 'ligne' }, el('span', {}, 'Type de compte'), el('b', {}, garage ? 'Garagiste' : 'Client')),
    el('div', { className: 'boutons' },
      bouton(garage ? 'Mon espace garage' : 'Mes rendez-vous', { href: garage ? '#/garagiste/planning' : '#/rendez-vous' }),
      bouton('Se déconnecter', { genre: 'clair', icone: 'log-out', onclick: deconnecter }))), { titre: 'Mon compte', page: 'compte' });
}

function avatar() {
  const initiales = session.nom.trim().split(/\s+/).slice(0, 2).map((m) => m.charAt(0).toUpperCase()).join('');
  return el('span', { className: 'avatar', 'aria-hidden': 'true' }, initiales);
}
