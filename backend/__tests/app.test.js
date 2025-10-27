const request = require('supertest');
jest.mock('node-fetch', () => jest.fn());
const fetch = require('node-fetch');
const app = require('../src/app');

function buildMockWeather(now = new Date()) {
  const toISO = d => new Date(d).toISOString().slice(0,19);
  const hours = Array.from({ length: 6 }, (_, i) => new Date(now.getTime() + (i - 2) * 60 * 60 * 1000));
  const hourlyTime = hours.map(h => toISO(h));
  const hourlyLen = hourlyTime.length;
  return {
    latitude: 10,
    longitude: 11,
    timezone: 'America/Bogota',
    current_weather: {
      time: toISO(now),
      temperature: 24.2,
      weathercode: 1,
      windspeed: 3.6,
      is_day: 1,
    },
    hourly: {
      time: hourlyTime,
      temperature_2m: Array(hourlyLen).fill(24.2),
      relativehumidity_2m: Array(hourlyLen).fill(70),
      surface_pressure: Array(hourlyLen).fill(1012.3),
      windspeed_10m: Array(hourlyLen).fill(3.6),
      weathercode: Array(hourlyLen).fill(1),
      is_day: Array(hourlyLen).fill(1),
    },
    daily: {
      time: [toISO(now).slice(0,10)],
      temperature_2m_max: [30.0],
      temperature_2m_min: [20.0],
    },
    hourly_units: {
      temperature_2m: '°C',
      relativehumidity_2m: '%',
      surface_pressure: 'hPa',
      windspeed_10m: 'm/s',
    },
    daily_units: {
      temperature_2m_max: '°C',
      temperature_2m_min: '°C',
    },
  };
}

beforeEach(() => {
  fetch.mockReset();
});

describe('Backend API', () => {
  test('GET /health returns OK', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'OK');
  });

  test('GET /api/weather without params returns 400', async () => {
    const res = await request(app).get('/api/weather');
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('GET /api/weather returns payload when fetch mocked', async () => {
    const mockData = buildMockWeather();
    fetch.mockResolvedValue({ ok: true, json: async () => mockData });

    const res = await request(app).get('/api/weather?lat=10&lon=11&timezone=America%2FBogota');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('current');
    expect(res.body).toHaveProperty('segments');
    expect(res.body).toHaveProperty('daily');
  });
});
