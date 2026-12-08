// T03.2 (4 tests : complet, sans téléphone, sans horaires, modification)
// T03.3 (garage d'un autre compte → 403)
const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/db');
const { creerUtilisateur, jetonPour, viderTables } = require('./aides');

const profilComplet = {
  nom: 'Garage Atlas',
  adresse: '12 rue Oued Akreuch',
  ville: 'Rabat',
  horaires: '{"lun-sam":"09:00-18:00"}',
  telephone: '0612345678',
};

let jeton;
beforeEach(async () => {
  await viderTables();
  const id = await creerUtilisateur('garagiste@test.ma', 'garagiste');
  jeton = jetonPour(id, 'garagiste');
});
afterAll(() => pool.end());

describe('PUT /garages/moi (T03.2)', () => {
  test('profil complet : 201 à la première sauvegarde', async () => {
    const r = await request(app)
      .put('/garages/moi')
      .set('Cookie', `jeton=${jeton}`)
      .send(profilComplet);
    expect(r.status).toBe(201);
    expect(r.body.statut).toBe('en_attente');
  });

  test('sans téléphone : enregistré avec le statut en_attente', async () => {
    const { telephone, ...sansTel } = profilComplet;
    const r = await request(app)
      .put('/garages/moi')
      .set('Cookie', `jeton=${jeton}`)
      .send(sansTel);
    expect(r.status).toBe(201);
    expect(r.body.telephone).toBeNull();
    expect(r.body.statut).toBe('en_attente');
  });

  test('sans horaires : 400 et rien n\'est enregistré', async () => {
    const { horaires, ...sansHoraires } = profilComplet;
    const r = await request(app)
      .put('/garages/moi')
      .set('Cookie', `jeton=${jeton}`)
      .send(sansHoraires);
    expect(r.status).toBe(400);
    const { rows } = await pool.query('SELECT count(*) FROM garage');
    expect(rows[0].count).toBe('0');
  });

  test('modification : 200 et le nom est mis à jour', async () => {
    await request(app).put('/garages/moi').set('Cookie', `jeton=${jeton}`).send(profilComplet);
    const r = await request(app)
      .put('/garages/moi')
      .set('Cookie', `jeton=${jeton}`)
      .send({ ...profilComplet, nom: 'Garage Atlas Rabat' });
    expect(r.status).toBe(200);
    expect(r.body.nom).toBe('Garage Atlas Rabat');
  });
});

describe('contrôle du propriétaire (T03.3)', () => {
  test('modifier le garage d\'un autre compte : 403', async () => {
    const creation = await request(app)
      .put('/garages/moi')
      .set('Cookie', `jeton=${jeton}`)
      .send(profilComplet);
    const autreId = await creerUtilisateur('autre@test.ma', 'garagiste');
    const autreJeton = jetonPour(autreId, 'garagiste');

    const r = await request(app)
      .put(`/garages/${creation.body.id}`)
      .set('Cookie', `jeton=${autreJeton}`)
      .send({ ...profilComplet, nom: 'Piratage' });
    expect(r.status).toBe(403);
  });
});
