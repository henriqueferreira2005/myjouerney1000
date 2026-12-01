const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
require('dotenv').config({ path: path.join(__dirname, '../.env'), override: false });
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const db = require('./database/connection');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use((req, _res, next) => {
  if (req.body == null) req.body = {};
  next();
});

app.use(async (_req, _res, next) => {
  await db.ensureSchema();
  next();
});

app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

app.get('/api/health', async (_req, res) => {
  await db.query('SELECT 1');
  res.json({ status: 'ok', service: 'MyJourney API', database: db.dialect });
});
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/sync', require('./routes/syncRoutes'));
app.use('/api/diary', require('./routes/diaryRoutes'));
app.use('/api/reminders', require('./routes/reminderRoutes'));
app.use('/api/gad7', require('./routes/gadRoutes'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use(express.static(path.join(__dirname, '../../frontend'), {
  index: 'index.html',
  maxAge: process.env.NODE_ENV === 'production' ? '1y' : 0
}));
app.use((error, _req, res, _next) => {
  console.error(error);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

module.exports = app;
