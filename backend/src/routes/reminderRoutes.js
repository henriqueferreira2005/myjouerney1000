const router = require('express').Router();
const db = require('../database/connection');
const auth = require('../middleware/auth');

router.use(auth);

function decode(row) {
  return {
    ...row,
    id: Number(row.id),
    enabled: Boolean(row.enabled),
    days: JSON.parse(row.days_json),
    types: JSON.parse(row.types_json)
  };
}

function valid(time, days, types) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time || '') &&
    Array.isArray(days) && days.length === 7 && days.every(value => value === 0 || value === 1 || typeof value === 'boolean') &&
    Array.isArray(types) && types.length > 0 && types.every(value => typeof value === 'string');
}

router.get('/', async (req, res) => {
  const result = await db.query('SELECT * FROM reminders WHERE user_id=$1 ORDER BY time', [req.user.id]);
  res.json({ reminders: result.rows.map(decode) });
});

router.post('/', async (req, res) => {
  const { time, days, types, enabled = true } = req.body;
  if (!valid(time, days, types)) return res.status(400).json({ error: 'Dados do lembrete inválidos.' });
  const result = await db.query(`
    INSERT INTO reminders (user_id, time, days_json, types_json, enabled)
    VALUES ($1, $2, $3, $4, $5) RETURNING id
  `, [req.user.id, time, JSON.stringify(days), JSON.stringify(types), enabled ? 1 : 0]);
  res.status(201).json({ id: Number(result.rows[0].id) });
});

router.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador inválido.' });
  const found = await db.query('SELECT * FROM reminders WHERE id=$1 AND user_id=$2', [id, req.user.id]);
  const current = found.rows[0];
  if (!current) return res.status(404).json({ error: 'Lembrete não encontrado.' });

  const time = req.body.time ?? current.time;
  const days = req.body.days ?? JSON.parse(current.days_json);
  const types = req.body.types ?? JSON.parse(current.types_json);
  const enabled = req.body.enabled ?? Boolean(current.enabled);
  if (!valid(time, days, types)) return res.status(400).json({ error: 'Dados do lembrete inválidos.' });

  await db.query(`
    UPDATE reminders SET time=$1, days_json=$2, types_json=$3, enabled=$4
    WHERE id=$5 AND user_id=$6
  `, [time, JSON.stringify(days), JSON.stringify(types), enabled ? 1 : 0, id, req.user.id]);
  res.json({ message: 'Lembrete atualizado.' });
});

router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador inválido.' });
  const result = await db.query('DELETE FROM reminders WHERE id=$1 AND user_id=$2 RETURNING id', [id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Lembrete não encontrado.' });
  res.status(204).end();
});

module.exports = router;
