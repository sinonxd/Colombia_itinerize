require('dotenv').config();
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

const pool = new Pool(connectionString ? { connectionString, ssl: { rejectUnauthorized: false } } : {
  host: process.env.PGHOST || 'localhost',
  port: parseInt(process.env.PGPORT || '5432', 10),
  database: process.env.PGDATABASE || 'colombian_itinerizer',
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || ''
});

module.exports = { pool };