const express = require('express');
const { getWeather } = require('../controllers/weatherController');

const router = express.Router();

function validateWeatherQuery(req, res, next) {
  const { lat, lon, timezone } = req.query;
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
    return res.status(400).json({ error: 'lat y lon son requeridos y deben ser numericos' });
  }
  if (timezone && typeof timezone !== 'string') {
    return res.status(400).json({ error: 'timezone debe ser string' });
  }
  next();
}

router.get('/weather', validateWeatherQuery, getWeather);

module.exports = router;
