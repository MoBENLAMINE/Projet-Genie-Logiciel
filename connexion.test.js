// T02.6 : tests de la connexion
// - le cookie porte les 3 attributs : HttpOnly, Secure, SameSite
// - la route d'administration refuse un client et accepte un administrateur
// Jira : SCRUM-23
// Lancer : npx jest tests/connexion.test.js
// Dépend de T02.1 (connexion), T02.2 (verifierJeton), T02.4 (déconnexion), T06 (admin)

const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/db');

const MOT_DE_PASSE = 'MotDePasse2026!';
const EMAIL_CLIENT = 'client.test@example.com';
const EMAIL_ADMIN = 'admin.test@example.com';

// Crée un utilisateur de test via la route d'inscription, puis fixe son rôle en base
async function creerUtilisateur(email, role) {
  await request(app)
    .post('/auth/inscription')
    .send({ email, motDePasse: MOT_DE_PASSE, role: 'client' });
  if (role !== 'client') {
    await pool.query('UPDATE utilisateur SET role = $1 WHERE lower(email) = lower($2)', [role, email]);
  }
}

// Extrait l'en-tête Set-Cookie du jeton
function cookieDuJeton(reponse) {
  const cookies = reponse.headers['set-cookie'] || [];
  return cookies.find((c) => c.startsWith('jeton='));
}

beforeAll(async () => {
  // Base de test vide : on repart de zéro pour ces deux comptes
  await pool.query('DELETE FROM utilisateur WHERE lower(email) IN ($1, $2)', [EMAIL_CLIENT, EMAIL_ADMIN]);
  await creerUtilisateur(EMAIL_CLIENT, 'client');
  await creerUtilisateur(EMAIL_ADMIN, 'administrateur');
});

afterAll(async () => {
  await pool.end();
});

describe('Cookie de connexion', () => {
  test('le cookie contient HttpOnly, Secure et SameSite', async () => {
    const reponse = await request(app)
      .post('/auth/connexion')
      .send({ email: EMAIL_CLIENT, motDePasse: MOT_DE_PASSE });

    expect(reponse.status).toBe(200);
    const cookie = cookieDuJeton(reponse);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=(Strict|Lax)/i);
  });

  test('le cookie expire au bout de 2 heures', async () => {
    const reponse = await request(app)
      .post('/auth/connexion')
      .send({ email: EMAIL_CLIENT, motDePasse: MOT_DE_PASSE });

    const cookie = cookieDuJeton(reponse);
    expect(cookie).toMatch(/Max-Age=7200/);
  });
});

describe('Route d\'administration', () => {
  test('sans jeton : 401', async () => {
    const reponse = await request(app).get('/admin/garages?statut=en_attente');
    expect(reponse.status).toBe(401);
  });

  test('avec un jeton de client : 403', async () => {
    const connexion = await request(app)
      .post('/auth/connexion')
      .send({ email: EMAIL_CLIENT, motDePasse: MOT_DE_PASSE });
    const cookie = cookieDuJeton(connexion);

    const reponse = await request(app)
      .get('/admin/garages?statut=en_attente')
      .set('Cookie', cookie);
    expect(reponse.status).toBe(403);
  });

  test('avec un jeton d\'administrateur : 200', async () => {
    const connexion = await request(app)
      .post('/auth/connexion')
      .send({ email: EMAIL_ADMIN, motDePasse: MOT_DE_PASSE });
    const cookie = cookieDuJeton(connexion);

    const reponse = await request(app)
      .get('/admin/garages?statut=en_attente')
      .set('Cookie', cookie);
    expect(reponse.status).toBe(200);
    expect(Array.isArray(reponse.body)).toBe(true);
  });
});
