const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const testDirectory = path.join(__dirname, '.tmp');
const databasePath = path.join(testDirectory, `myjourney-${process.pid}.sqlite`);
fs.mkdirSync(testDirectory, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DB_PATH = databasePath;
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';

const app = require('../backend/src/app');
const db = require('../backend/src/database/connection');

test('API completa: autenticação, sincronização e recursos pessoais', async t => {
  const agent = request.agent(app);
  const password = 'Forte!123';
  const newPassword = 'Nova!456Senha';

  await t.test('saúde e cadastro', async () => {
    const health = await request(app).get('/api/health').expect(200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.database, 'sqlite');

    await request(app).post('/api/auth/register')
      .send({ name: 'Ana', email: 'ana@example.com', password: 'fraca' }).expect(400);

    const created = await agent.post('/api/auth/register')
      .send({ name: 'Ana Silva', email: 'ANA@example.com', password }).expect(201);
    assert.equal(created.body.user.email, 'ana@example.com');
    assert.match(created.headers['set-cookie'][0], /HttpOnly/);

    await request(app).post('/api/auth/register')
      .send({ name: 'Outra', email: 'ana@example.com', password }).expect(409);
  });

  await t.test('sessão e sincronização', async () => {
    const me = await agent.get('/api/auth/me').expect(200);
    assert.equal(me.body.user.name, 'Ana');

    const data = { profile: { name: 'Ana', read: [1, 0, 0, 0, 0, 0] }, diary: [] };
    await agent.put('/api/sync').send({ data }).expect(200);
    const synced = await agent.get('/api/sync').expect(200);
    assert.deepEqual(synced.body.data, data);
  });

  await t.test('diário isolado por usuário', async () => {
    await agent.post('/api/diary').send({ mood: 'Calmo', intensity: 0 }).expect(400);
    const created = await agent.post('/api/diary').send({
      mood: 'Calmo', intensity: 6, trigger_text: 'Trabalho', thoughts: 'Vai passar', notes: 'Respirei'
    }).expect(201);
    const id = created.body.id;
    assert.ok(id > 0);

    const list = await agent.get('/api/diary').expect(200);
    assert.equal(list.body.entries.length, 1);
    assert.equal(list.body.entries[0].mood, 'Calmo');

    await agent.put(`/api/diary/${id}`).send({ mood: 'Bem', intensity: 3 }).expect(200);
    await agent.delete(`/api/diary/${id}`).expect(204);
    await agent.delete(`/api/diary/${id}`).expect(404);
  });

  await t.test('lembretes e GAD-7', async () => {
    const reminder = await agent.post('/api/reminders').send({
      time: '08:30', days: [0, 1, 1, 1, 1, 1, 0], types: ['breath'], enabled: true
    }).expect(201);
    const reminderId = reminder.body.id;
    const reminders = await agent.get('/api/reminders').expect(200);
    assert.equal(reminders.body.reminders[0].enabled, true);
    assert.deepEqual(reminders.body.reminders[0].days, [0, 1, 1, 1, 1, 1, 0]);
    await agent.patch(`/api/reminders/${reminderId}`).send({ enabled: false }).expect(200);
    await agent.delete(`/api/reminders/${reminderId}`).expect(204);

    await agent.post('/api/gad7').send({ score: 4, answers: [0, 0, 0, 0, 0, 0, 0] }).expect(400);
    await agent.post('/api/gad7').send({ score: 4, answers: [1, 1, 1, 1, 0, 0, 0] }).expect(201);
    const results = await agent.get('/api/gad7').expect(200);
    assert.equal(results.body.results[0].score, 4);
  });

  await t.test('perfil, e-mail e senha', async () => {
    await agent.patch('/api/auth/profile').send({ name: 'Aninha' }).expect(200);
    await agent.patch('/api/auth/email').send({ email: 'aninha@example.com', password }).expect(200);
    await request(app).post('/api/auth/login').send({ email: 'ana@example.com', password }).expect(401);

    await agent.patch('/api/auth/password')
      .send({ currentPassword: password, newPassword }).expect(200);
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);

    await request(app).post('/api/auth/login')
      .send({ email: 'aninha@example.com', password }).expect(401);
    const freshAgent = request.agent(app);
    await freshAgent.post('/api/auth/login')
      .send({ email: 'aninha@example.com', password: newPassword }).expect(200);
    await freshAgent.delete('/api/auth/account').send({ password: newPassword }).expect(204);
    await freshAgent.get('/api/auth/me').expect(401);
  });
});

test.after(async () => {
  await db.close();
  fs.rmSync(testDirectory, { recursive: true, force: true });
});
