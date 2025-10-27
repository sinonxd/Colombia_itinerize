const crypto = require('crypto');

function hashPassword(password, salt) {
  const hash = crypto.createHash('sha256');
  hash.update(password + salt);
  return hash.digest('hex');
}

function verifyPassword(password, salt, passwordHash) {
  return hashPassword(password, salt) === passwordHash;
}

function createSalt() {
  return crypto.randomBytes(16).toString('hex');
}

module.exports = { hashPassword, verifyPassword, createSalt };