const router = require('express').Router();
const db = require('../database/connection');
const auth = require('../middleware/auth');

router.use(auth);

function decodeData(value) {
  if (!value) return {};
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (_error) { return {}; }
  }
  return value;
}

router.get('/', async (req, res) => {
  const result = await db.query('SELECT data, updated_at FROM user_state WHERE user_id = $1', [req.user.id]);
  const row = result.rows[0];
  return res.json({ data: row ? decodeData(row.data) : {}, updatedAt: row ? row.updated_at : null });
});

router.put('/', async (req, res) => {
  const data = req.body && req.body.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ error: 'Dados de sincronização inválidos.' });
  }
  const encoded = JSON.stringify(data);
  if (Buffer.byteLength(encoded, 'utf8') > 1_500_000) {
    return res.status(413).json({ error: 'Os dados da conta excedem o limite permitido.' });
  }
  const dataExpression = db.dialect === 'postgres' ? 'CAST($2 AS JSONB)' : '$2';
  const result = await db.query(`
    INSERT INTO user_state (user_id, data, updated_at) VALUES ($1, ${dataExpression}, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
    RETURNING updated_at
  `, [req.user.id, encoded]);
  return res.json({ saved: true, updatedAt: result.rows[0].updated_at });
});

module.exports = router;
