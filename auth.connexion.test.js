// T02.6 : tests de la connexion
// Cookie avec les 3 attributs ; route d'administration refusée à un client.
const request = require('supertest');
const argon2 = require('argon2');
const app = require('../src/app');
const pool = require('../src/db');
const { creerUtilisateur, viderTables } = require('./aides');

beforeEach(async () => {
  await viderTables();
  const hash = await argon2.hash('motdepasse1');
  await creerUtilisateur('client@test.ma', 'client', hash);
});
afterAll(() => pool.end());

test('connexion correcte : cookie HttpOnly, Secure, SameSite=Lax, valable 2 heures', async () => {
  const r = await request(app)
    .post('/auth/connexion')
    .send({ email: 'client@test.ma', motDePasse: 'motdepasse1' });
  expect(r.status).toBe(200);
  const cookie = r.headers['set-cookie'].find((c) => c.startsWith('jeton='));
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/Secure/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
  expect(cookie).toMatch(/Max-Age=7200/);
});

test('mauvais mot de passe et e-mail inconnu : la même réponse 401', async () => {
  const mauvaisMdp = await request(app)
    .post('/auth/connexion')
    .send({ email: 'client@test.ma', motDePasse: 'mauvais' });
  const inconnu = await request(app)
    .post('/auth/connexion')
    .send({ email: 'inconnu@test.ma', motDePasse: 'motdepasse1' });
  expect(mauvaisMdp.status).toBe(401);
  expect(inconnu.status).toBe(401);
  expect(mauvaisMdp.body).toEqual(inconnu.body);
});

test('route protégée sans cookie : 401', async () => {
  const r = await request(app).get('/admin/tableau');
  expect(r.status).toBe(401);
});

test('route d\'administration avec un client : 403', async () => {
  const connexion = await request(app)
    .post('/auth/connexion')
    .send({ email: 'client@test.ma', motDePasse: 'motdepasse1' });
  const cookie = connexion.headers['set-cookie'].find((c) => c.startsWith('jeton='));
  const r = await request(app).get('/admin/tableau').set('Cookie', cookie.split(';')[0]);
  expect(r.status).toBe(403);
});
