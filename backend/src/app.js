require('dotenv').config();
const express = require('express');
const cors = require('cors');
const itineraryRoutes = require('./routes/itineraryRoutes');
const authRoutes = require('./routes/authRoutes');
const weatherRoutes = require('./routes/weatherRoutes');


const app = express();


// CORS desde .env (coma-separado) o default localhost:4200
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:4200,http://127.0.0.1:4200')
.split(',')
.map(s => s.trim())
.filter(Boolean);


app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));


// Rutas API
app.use('/api', itineraryRoutes); // /api/generar-itinerario
app.use('/api/auth', authRoutes); // /api/auth/* (login, register, forgot, reset)
app.use('/api', weatherRoutes);   // /api/weather


// Healthcheck
app.get('/health', (req, res) => {
res.json({ status: 'OK', timestamp: new Date().toISOString() });
});


// 404
app.use('*', (req, res) => {
res.status(404).json({ error: 'Endpoint not found' });
});


// Error handler
app.use((err, req, res, next) => {
console.error('Error:', err);
res.status(500).json({ error: 'Internal server error' });
});


module.exports = app;


