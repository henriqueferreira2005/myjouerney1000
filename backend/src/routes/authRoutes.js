const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database/connection');
const auth = require('../middleware/auth');
const { createUser, findUserByEmail, findUserById } = require('../services/authService');

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function publicUser(user) {
  return { id: Number(user.id), name: user.name, email: user.email, createdAt: user.created_at };
}

function setSessionCookie(res, user) {
  const token = jwt.sign(
    { email: user.email },
    auth.jwtSecret(),
    { subject: String(user.id), expiresIn: COOKIE_MAX_AGE_SECONDS, algorithm: 'HS256' }
  );
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `mj_session=${encodeURIComponent(token)}; Max-Age=${COOKIE_MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure}`
  );
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `mj_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128 &&
    /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
}

router.post('/register', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = req.body.password;

  if (name.length < 2 || name.length > 80 || !EMAIL.test(email) || !validPassword(password)) {
    return res.status(400).json({ error: 'Revise nome, e-mail e senha. A senha deve cumprir todos os requisitos.' });
  }
  if (await findUserByEmail(email)) return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const user = await createUser(name.split(/\s+/)[0], email, passwordHash);
    setSessionCookie(res, user);
    return res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error.code === '23505' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
    }
    throw error;
  }
});

router.post('/login', async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = EMAIL.test(email) ? await findUserByEmail(email) : null;
  const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!valid) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  setSessionCookie(res, user);
  return res.json({ user: publicUser(user) });
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

router.get('/me', auth, async (req, res) => {
  const user = await findUserById(req.user.id);
  if (!user) return res.status(401).json({ error: 'Conta não encontrada.' });
  return res.json({ user: publicUser(user) });
});

router.post('/verify', auth, async (req, res) => {
  const user = await findUserById(req.user.id);
  const valid = user && typeof req.body.password === 'string'
    ? await bcrypt.compare(req.body.password, user.password_hash)
    : false;
  if (!valid) return res.status(401).json({ error: 'Senha incorreta.' });
  return res.json({ valid: true });
});

router.patch('/profile', auth, async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Nome inválido.' });
  const result = await db.query('UPDATE users SET name = $1 WHERE id = $2 RETURNING id, name, email, created_at', [name, req.user.id]);
  return res.json({ user: publicUser(result.rows[0]) });
});

router.patch('/email', auth, async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = await findUserById(req.user.id);
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Senha incorreta.' });
  if (await findUserByEmail(email)) return res.status(409).json({ error: 'Este e-mail já está em uso.' });

  try {
    const result = await db.query('UPDATE users SET email = LOWER($1) WHERE id = $2 RETURNING id, name, email, created_at', [email, req.user.id]);
    setSessionCookie(res, result.rows[0]);
    return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    if (error.code === '23505' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Este e-mail já está em uso.' });
    }
    throw error;
  }
});

router.patch('/password', auth, async (req, res) => {
  const currentPassword = req.body.currentPassword;
  const newPassword = req.body.newPassword;
  const user = await findUserById(req.user.id);
  if (!user || typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, user.password_hash))) {
    return res.status(401).json({ error: 'Senha atual incorreta.' });
  }
  if (!validPassword(newPassword)) return res.status(400).json({ error: 'A nova senha não cumpre os requisitos.' });
  if (await bcrypt.compare(newPassword, user.password_hash)) return res.status(400).json({ error: 'A nova senha deve ser diferente.' });
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, req.user.id]);
  return res.json({ message: 'Senha alterada.' });
});

router.delete('/account', auth, async (req, res) => {
  const user = await findUserById(req.user.id);
  const valid = user && typeof req.body.password === 'string'
    ? await bcrypt.compare(req.body.password, user.password_hash)
    : false;
  if (!valid) return res.status(401).json({ error: 'Senha incorreta.' });
  await db.query('DELETE FROM users WHERE id = $1', [req.user.id]);
  clearSessionCookie(res);
  return res.status(204).end();
});

module.exports = router;
