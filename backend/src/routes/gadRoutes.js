const router = require('express').Router();
const db = require('../database/connection');
const auth = require('../middleware/auth');

router.use(auth);

router.get('/', async (req, res) => {
  const result = await db.query(
    'SELECT id, score, answers_json, created_at FROM gad7_results WHERE user_id=$1 ORDER BY created_at DESC',
    [req.user.id]
  );
  const results = result.rows.map(item => ({
    id: Number(item.id), score: item.score, answers: JSON.parse(item.answers_json), created_at: item.created_at
  }));
  res.json({ results });
});

router.post('/', async (req, res) => {
  const { score, answers } = req.body;
  const calculated = Array.isArray(answers) ? answers.reduce((sum, value) => sum + Number(value), 0) : NaN;
  if (!Number.isInteger(score) || score < 0 || score > 21 ||
      !Array.isArray(answers) || answers.length !== 7 ||
      answers.some(value => !Number.isInteger(value) || value < 0 || value > 3) || calculated !== score) {
    return res.status(400).json({ error: 'Resultado GAD-7 inválido.' });
  }
  const result = await db.query(
    'INSERT INTO gad7_results (user_id, score, answers_json) VALUES ($1, $2, $3) RETURNING id, created_at',
    [req.user.id, score, JSON.stringify(answers)]
  );
  res.status(201).json({ id: Number(result.rows[0].id), score, createdAt: result.rows[0].created_at });
});

module.exports = router;
