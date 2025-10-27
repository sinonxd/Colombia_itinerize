const fetch = require('node-fetch');
const cache = new Map();
const TTL_MS = Number(process.env.CACHE_TTL_MS || 5 * 60 * 1000);
const setCache = (k, v) => cache.set(k, { value: v, expiry: Date.now() + TTL_MS });
const getCache = (k) => { const e = cache.get(k); if (!e) return null; if (Date.now() > e.expiry) { cache.delete(k); return null; } return e.value; };
function conditionTextES(code) { const map = { 0:'Despejado',1:'Mayormente despejado',2:'Parcialmente nublado',3:'Nublado',45:'Niebla',48:'Niebla helada',51:'Llovizna ligera',53:'Llovizna moderada',55:'Llovizna intensa',56:'Llovizna helada ligera',57:'Llovizna helada intensa',61:'Lluvia ligera',63:'Lluvia moderada',65:'Lluvia intensa',66:'Lluvia helada ligera',67:'Lluvia helada intensa',71:'Nieve ligera',73:'Nieve moderada',75:'Nieve intensa',77:'Granizo',80:'Chubascos ligeros',81:'Chubascos moderados',82:'Chubascos fuertes',85:'Chubascos de nieve',86:'Chubascos de nieve intensos',95:'Tormenta',96:'Tormenta con granizo',99:'Tormenta severa con granizo' }; return map[code] || 'Datos no disponibles'; }
function pickNearestIndex(times) { const now = Date.now(); let bestIdx = 0, bestDiff = Infinity; for (let i=0;i<times.length;i++){ const t = new Date(times[i]).getTime(); const diff = Math.abs(t - now); if (diff < bestDiff) { bestDiff = diff; bestIdx = i; } } return bestIdx; }
const getWeather = async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lon = parseFloat(req.query.lon);
    const timezone = req.query.timezone || 'America/Bogota';
    if (Number.isNaN(lat) || Number.isNaN(lon)) { return res.status(400).json({ error: 'Par�metros lat y lon inv�lidos' }); }
    const key = lat + ',' + lon + ',' + timezone;
    const cached = getCache(key); if (cached) return res.json(cached);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&timezone=' + encodeURIComponent(timezone) + '&current_weather=true&hourly=temperature_2m,relativehumidity_2m,pressure_msl,weathercode,is_day,windspeed_10m&daily=temperature_2m_max,temperature_2m_min&windspeed_unit=kmh&temperature_unit=celsius';
    const resp = await fetch(url); if (!resp.ok) return res.status(502).json({ error: 'Error al consultar Open-Meteo' });
    const data = await resp.json(); const cw = data.current_weather || {}; const hourly = data.hourly || {}; const daily = data.daily || {};
    const times = Array.isArray(hourly.time) ? hourly.time : [];
    const idx = times.length ? pickNearestIndex(times) : 0;
    const safeAt = (arr, i) => Array.isArray(arr) ? arr[Math.min(Math.max(i,0), arr.length - 1)] : null;
    // Seleccionar índices representativos del mismo día para mañana/tarde/noche
    const clamp = (i) => Math.min(Math.max(i, 0), times.length ? times.length - 1 : 0);
    const currentDT = times.length ? new Date(times[idx]) : new Date();
    const y = currentDT.getFullYear(), m = currentDT.getMonth(), d = currentDT.getDate();
    const targetIndexForHour = (hour) => {
      if (!times.length) return idx;
      const target = new Date(y, m, d, hour, 0, 0, 0);
      let bestIdx = idx, bestDiff = Infinity;
      for (let i = 0; i < times.length; i++) {
        const dt = new Date(times[i]);
        if (dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
          const diff = Math.abs(dt.getTime() - target.getTime());
          if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
        }
      }
      return clamp(bestIdx);
    };
    const temp = typeof cw.temperature === 'number' ? cw.temperature : safeAt(hourly.temperature_2m, idx);
    const humidity = safeAt(hourly.relativehumidity_2m, idx);
    // Usar presión a nivel del mar para valores más comparables (hPa)
    const pressure = safeAt(hourly.pressure_msl, idx);
    const windspeed = typeof cw.windspeed === 'number' ? cw.windspeed : safeAt(hourly.windspeed_10m, idx);
    const wcode = typeof cw.weathercode === 'number' ? cw.weathercode : (safeAt(hourly.weathercode, idx) || 0);
    const isDay = typeof cw.is_day === 'number' ? cw.is_day === 1 : (safeAt(hourly.is_day, idx) === 1);
    const segMorningIdx = targetIndexForHour(9);
    const segAfternoonIdx = targetIndexForHour(15);
    const segNightIdx = targetIndexForHour(21);
    const morning = { temp: safeAt(hourly.temperature_2m, segMorningIdx), weatherCode: (safeAt(hourly.weathercode, segMorningIdx) || wcode), isDay: safeAt(hourly.is_day, segMorningIdx) === 1 };
    const afternoon = { temp: safeAt(hourly.temperature_2m, segAfternoonIdx), weatherCode: (safeAt(hourly.weathercode, segAfternoonIdx) || wcode), isDay: safeAt(hourly.is_day, segAfternoonIdx) === 1 };
    const night = { temp: safeAt(hourly.temperature_2m, segNightIdx), weatherCode: (safeAt(hourly.weathercode, segNightIdx) || wcode), isDay: safeAt(hourly.is_day, segNightIdx) === 1 };
    const payload = { current: { temperature: temp, humidity: humidity, pressure: pressure, windspeed: windspeed, weatherCode: wcode, isDay: isDay, conditionText: conditionTextES(wcode) }, segments: { morning: morning, afternoon: afternoon, night: night }, daily: { max: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null, min: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null } };
    // Evitar caché en proxies/navegador para distintos lat/lon
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    setCache(key, payload);
    res.json(payload);
  } catch (err) { console.error('Error en getWeather:', err); res.status(500).json({ error: 'Error interno del servidor' }); }
};
module.exports = { getWeather };
