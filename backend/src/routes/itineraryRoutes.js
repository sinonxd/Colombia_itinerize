const express = require('express');
const { createItinerary, listItineraries, generateArli } = require('../controllers/itineraryController');

const router = express.Router();

// Generación IA directa
router.post('/generar-itinerario', generateArli);

// CRUD de itinerarios
router.post('/itineraries', createItinerary);
router.get('/itineraries', listItineraries);

module.exports = router;