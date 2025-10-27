const express = require('express');
const { createItinerary, listItineraries, createHumanized } = require('../controllers/itineraryController');

const router = express.Router();

router.post('/itineraries', createItinerary);
router.get('/itineraries', listItineraries);
router.post('/itinerarios/humanizado', createHumanized);

module.exports = router;