const { pool } = require('../db/pool');

async function getUserByEmail(email) {
  const { rows } = await pool.query(
    'SELECT id, nombre, correo, contrasena, fecha_registro FROM usuarios WHERE correo = $1 LIMIT 1',
    [email]
  );
  const row = rows[0];
  if (!row) return null;
  let salt = null;
  let password_hash = null;
  if (row.contrasena && typeof row.contrasena === 'string' && row.contrasena.includes(':')) {
    const parts = row.contrasena.split(':');
    salt = parts[0];
    password_hash = parts[1];
  }
  return {
    id: row.id,
    name: row.nombre,
    email: row.correo,
    salt,
    password_hash,
    created_at: row.fecha_registro,
  };
}

async function createUser({ name, email, password_hash, salt }) {
  const password_combined = `${salt}:${password_hash}`;
  const { rows } = await pool.query(
    'INSERT INTO usuarios (nombre, correo, contrasena, fecha_registro) VALUES ($1, $2, $3, NOW()) RETURNING id, nombre, correo, fecha_registro',
    [name, email, password_combined]
  );
  const row = rows[0];
  return { id: row.id, name: row.nombre, email: row.correo, created_at: row.fecha_registro };
}

async function updatePassword(email, salt, password_hash) {
  const password_combined = `${salt}:${password_hash}`;
  const { rowCount } = await pool.query(
    'UPDATE usuarios SET contrasena = $1 WHERE correo = $2',
    [password_combined, email]
  );
  return rowCount > 0;
}

module.exports = { getUserByEmail, createUser, updatePassword };