const crypto = require('crypto');

// In-memory user store. In production use a DB.
// User shape: { id, name, email, passwordHash, salt, createdAt }
const usersByEmail = new Map();
let seq = 1;

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(password + ':' + salt).digest('hex');
}

function createUser({ name, email, password }) {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const user = { id: seq++, name, email, passwordHash, salt, createdAt: new Date().toISOString() };
  usersByEmail.set(email.toLowerCase(), user);
  return user;
}

function getUserByEmail(email) {
  return usersByEmail.get((email || '').toLowerCase()) || null;
}

function verifyPassword(user, password) {
  if (!user) return false;
  const calc = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(user.passwordHash));
}

function updatePassword(email, newPassword) {
  const user = usersByEmail.get((email || '').toLowerCase());
  if (!user) return false;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(newPassword, salt);
  user.salt = salt;
  user.passwordHash = passwordHash;
  return true;
}

module.exports = { createUser, getUserByEmail, verifyPassword, updatePassword };