// In-memory itinerary store for development when USE_DB=false
const store = new Map(); // email -> array of itineraries
let seq = 1;

function insertItinerary(payload, planJson) {
  const { userEmail, nombre, ciudad, destinos = [], dias, fecha_inicio, intereses = [], presupuesto_usd, notas } = payload;
  const created = {
    id: seq++,
    userEmail,
    nombre,
    ciudad,
    destinos,
    dias: Number(dias),
    fecha_inicio: fecha_inicio || null,
    intereses,
    presupuesto_usd: presupuesto_usd || null,
    notas: notas || null,
    plan: planJson,
    creado_en: new Date().toISOString()
  };
  const key = (userEmail || '').toLowerCase();
  const arr = store.get(key) || [];
  arr.unshift(created);
  store.set(key, arr);
  return created;
}

function listByEmail(email) {
  const key = (email || '').toLowerCase();
  return (store.get(key) || []).slice();
}

module.exports = { insertItinerary, listByEmail };