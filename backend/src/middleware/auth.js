const jwt = require('jsonwebtoken');

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && (process.env.NODE_ENV !== 'production' || secret.length >= 32)) return secret;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET ausente ou menor que 32 caracteres.');
  return 'myjourney-development-secret-change-before-production';
}

function readCookie(request, name) {
  const cookie = request.headers.cookie || '';
  const item = cookie.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}

function authenticate(req, res, next) {
  const authorization = req.headers.authorization || '';
  const [scheme, bearer] = authorization.split(' ');
  const token = scheme === 'Bearer' ? bearer : readCookie(req, 'mj_session');

  if (!token) return res.status(401).json({ error: 'Autenticação necessária.' });

  try {
    const payload = jwt.verify(token, jwtSecret(), { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), email: payload.email };
    return next();
  } catch (_error) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}

authenticate.jwtSecret = jwtSecret;
module.exports = authenticate;
