const useDb = (process.env.USE_DB || 'false').toLowerCase() === 'true';
const { getUserByEmail: getUserByEmailDb, createUser: createUserDb, updatePassword: updatePasswordDb } = require('../models/userRepo');
const { createUser: createUserMem, getUserByEmail: getUserByEmailMem, verifyPassword: verifyPasswordMem, updatePassword: updatePasswordMem } = require('../models/userStore');
const { hashPassword, verifyPassword, createSalt } = require('../models/password');
const nodemailer = require('nodemailer');
const crypto = require('crypto');

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Helpers swap based on storage
async function getUserByEmail(email) {
  if (useDb) return await getUserByEmailDb(email);
  return getUserByEmailMem(email);
}
async function createUser({ name, email, password }) {
  if (useDb) {
    const salt = createSalt();
    const password_hash = hashPassword(password, salt);
    return await createUserDb({ name, email, password_hash, salt });
  }
  return createUserMem({ name, email, password });
}

// POST /api/auth/register
async function register(req, res) {
  try {
    const { name, email, password } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Nombre inválido' });
    }
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ error: 'Correo inválido' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Contraseña debe tener al menos 6 caracteres' });
    }
    const existing = await getUserByEmail(email.trim());
    if (existing) {
      return res.status(409).json({ error: 'El correo ya está registrado' });
    }
    const user = await createUser({ name: name.trim(), email: email.trim(), password });
    return res.status(201).json({ id: user.id, name: user.name, email: user.email });
  } catch (err) {
    console.error('Error en register:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// POST /api/auth/login
async function login(req, res) {
  try {
    const { email, password } = req.body || {};
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ error: 'Correo inválido' });
    }
    const user = await getUserByEmail(email.trim());
    if (!user) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }
    const ok = useDb
      ? verifyPassword(password || '', user.salt, user.password_hash)
      : verifyPasswordMem(user, password || '');
    if (!ok) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }
    return res.json({ id: user.id, name: user.name, email: user.email });
  } catch (err) {
    console.error('Error en login:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// POST /api/auth/forgot
const resetTokens = new Map();
const APP_URL = process.env.APP_URL || 'http://localhost:4200';
const EMAIL_FROM = process.env.EMAIL_FROM || 'no-reply@colombian-itinerizer.local';
let mailer = null;
if (process.env.EMAIL_HOST) {
  mailer = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: parseInt(process.env.EMAIL_PORT || '587', 10),
    secure: (process.env.EMAIL_SECURE || 'false').toLowerCase() === 'true',
    auth: process.env.EMAIL_USER ? { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS } : undefined,
  });
}
async function sendResetEmail(to, link) {
  if (!mailer) {
    console.log('[MAIL] SMTP no configurado; simulando envío:', link);
    return true;
  }
  await mailer.sendMail({
    from: EMAIL_FROM,
    to,
    subject: 'Recuperación de contraseña – Colombian Itinerizer',
    html: `
      <div style="font-family: Inter, Arial, sans-serif; background:#111; color:#fff; padding:24px;">
        <div style="max-width:560px; margin:auto; background:#1a1a1a; border-radius:16px; box-shadow:0 10px 24px rgba(0,0,0,0.6);">
          <div style="padding:24px 24px 8px; text-align:center;">
            <h1 style="margin:0; font-size:26px; color:#FFCD00; text-shadow:0 3px 6px rgba(0,0,0,0.9);">Recuperar contraseña</h1>
            <p style="margin:12px 0 0; opacity:.9">Has solicitado restablecer tu contraseña.</p>
          </div>
          <div style="padding:8px 24px 24px;">
            <p>Haz clic en el botón para continuar. Este enlace expira en 1 hora.</p>
            <a href="${link}" style="display:inline-block; background:#FFCD00; color:#000; font-weight:800; text-decoration:none; padding:12px 20px; border-radius:10px; box-shadow:0 4px 8px rgba(0,0,0,1); text-shadow:0 3px 6px rgba(0,0,0,0.9);">Restablecer contraseña</a>
            <p style="margin-top:16px; font-size:12px; opacity:.7">Si no solicitaste esto, ignora este correo.</p>
          </div>
        </div>
      </div>
    `
  });
  return true;
}
async function forgot(req, res) {
  try {
    const { email } = req.body || {};
    if (!email || !validateEmail(email)) {
      return res.status(400).json({ error: 'Correo inválido' });
    }
    const user = await getUserByEmail(email.trim());
    if (!user) {
      return res.status(404).json({ error: 'No existe una cuenta con ese correo' });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 3600_000; // 1 hora
    resetTokens.set(token, { email: user.email.toLowerCase(), expiresAt });
    const link = `${APP_URL}/reset?token=${token}&email=${encodeURIComponent(user.email)}`;
    await sendResetEmail(user.email, link);
    console.log(`[RECOVERY] Enviado enlace de recuperación a: ${user.email} -> ${link}`);
    return res.status(202).json({ ok: true, message: 'Se enviaron instrucciones a tu correo' });
  } catch (err) {
    console.error('Error en forgot:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// POST /api/auth/reset
async function reset(req, res) {
  try {
    const { email, token, password } = req.body || {};
    if (!email || !validateEmail(email)) return res.status(400).json({ error: 'Correo inválido' });
    if (!token || typeof token !== 'string') return res.status(400).json({ error: 'Token inválido' });
    if (!password || typeof password !== 'string' || password.length < 6) return res.status(400).json({ error: 'Contraseña debe tener al menos 6 caracteres' });

    const entry = resetTokens.get(token);
    if (!entry || entry.email !== email.toLowerCase() || entry.expiresAt < Date.now()) {
      return res.status(400).json({ error: 'Token inválido o expirado' });
    }

    const user = await getUserByEmail(email.trim());
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });

    const salt = createSalt();
    const password_hash = hashPassword(password, salt);
    let ok = false;
    if (useDb) {
      ok = await updatePasswordDb(email.trim(), salt, password_hash);
    } else {
      ok = updatePasswordMem(email.trim(), password);
    }
    resetTokens.delete(token);
    if (!ok) return res.status(500).json({ error: 'No se pudo actualizar la contraseña' });
    return res.status(200).json({ ok: true, message: 'Tu contraseña fue actualizada' });
  } catch (err) {
    console.error('Error en reset:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

module.exports = { register, login, forgot, reset };