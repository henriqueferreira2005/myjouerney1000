const router = require('express').Router();
const db = require('../database/connection');
const auth = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  const result = await db.query(`
    SELECT id, mood, intensity, trigger_text, thoughts, sensations, notes,
           entry_date, created_at, updated_at
    FROM diary_entries WHERE user_id = $1 ORDER BY entry_date DESC
  `, [req.user.id]);
  res.json({ entries: result.rows });
});

router.post('/', async (req, res) => {
  const { mood, intensity, trigger_text = '', thoughts = '', sensations = '', notes = '', entry_date = null } = req.body;
  if (typeof mood !== 'string' || !Number.isInteger(intensity) || intensity < 1 || intensity > 10) {
    return res.status(400).json({ error: 'Informe humor e intensidade entre 1 e 10.' });
  }
  const result = await db.query(`
    INSERT INTO diary_entries
      (user_id, mood, intensity, trigger_text, thoughts, sensations, notes, entry_date)
    VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, CURRENT_TIMESTAMP))
    RETURNING id, entry_date
  `, [req.user.id, mood.trim().slice(0, 40), intensity, trigger_text, thoughts, sensations, notes, entry_date]);
  res.status(201).json({ id: Number(result.rows[0].id), entryDate: result.rows[0].entry_date });
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { mood, intensity, trigger_text = '', thoughts = '', sensations = '', notes = '', entry_date = null } = req.body;
  if (!Number.isInteger(id) || typeof mood !== 'string' || !Number.isInteger(intensity) || intensity < 1 || intensity > 10) {
    return res.status(400).json({ error: 'Dados do registro inválidos.' });
  }
  const result = await db.query(`
    UPDATE diary_entries
    SET mood=$1, intensity=$2, trigger_text=$3, thoughts=$4, sensations=$5, notes=$6,
        entry_date=COALESCE($7, entry_date), updated_at=CURRENT_TIMESTAMP
    WHERE id=$8 AND user_id=$9 RETURNING id
  `, [mood.trim().slice(0, 40), intensity, trigger_text, thoughts, sensations, notes, entry_date, id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Registro não encontrado.' });
  res.json({ message: 'Registro atualizado.' });
});

router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identificador inválido.' });
  const result = await db.query('DELETE FROM diary_entries WHERE id=$1 AND user_id=$2 RETURNING id', [id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Registro não encontrado.' });
  res.status(204).end();
});

module.exports = router;
