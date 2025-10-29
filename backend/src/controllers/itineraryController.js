const { insertItinerary: insertDb, listByEmail: listDb } = require('../models/itineraryRepo');
const { getUserByEmail: getUserByEmailDb } = require('../models/userRepo');
const { insertItinerary: insertMem, listByEmail: listMem } = require('../models/itineraryStore');
const fetch = require('node-fetch');
const { generateNarrativesForPlan } = require('../services/groqNarrative');
const useDb = (process.env.USE_DB || 'false').toLowerCase() === 'true';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Helpers de fechas y texto
function parseInputDate(s) {
  const str = String(s || '').trim();
  if (!str) return null;
  // Soporta ISO (YYYY-MM-DD) y dd/mm/aaaa
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const m = str.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (m) {
    const d = m[1].padStart(2, '0');
    const mo = m[2].padStart(2, '0');
    const y = m[3];
    return `${y}-${mo}-${d}`;
  }
  const dt = new Date(str);
  if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  return null;
}

function addDaysISO(iso, days) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function normalizeHour(h) {
  const s = String(h || '').trim();
  const m1 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m1) {
    const hh = m1[1].padStart(2, '0');
    const mm = m1[2];
    const ampm = m1[3].toUpperCase();
    return `${hh}:${mm} ${ampm}`;
  }
  const m2 = s.match(/^(\d{1,2})\s*(AM|PM)$/i);
  if (m2) {
    const hh = m2[1].padStart(2, '0');
    const ampm = m2[2].toUpperCase();
    return `${hh}:00 ${ampm}`;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const hh = m24[1].padStart(2, '0');
    const mm = m24[2];
    return `${hh}:${mm}`;
  }
  return s; // deja tal cual si no matchea
}

function buildConversationalPrompt(form) {
  const nombre = String(form.nombre || '').trim();
  const ciudad = String(form.ciudad || '').trim();
  const dias = Math.max(1, Math.min(Number(form.dias || 1), 30));
  const fecha_inicio = form.fecha_inicio || '';
  const intereses = Array.isArray(form.intereses) ? form.intereses.join(', ') : String(form.intereses || '');
  const presupuesto = typeof form.presupuesto_usd === 'number' ? form.presupuesto_usd : String(form.presupuesto_usd || '');
  const ritmo = String(form.ritmo || '').trim();
  const notas = String(form.notas || '').trim();

  const lines = [
    `Hola, quiero que hagas un itinerario de ${dias} días llamado "${nombre || ciudad || 'Itinerario'}" para la ciudad de ${ciudad}.`,
    `La fecha de inicio es ${fecha_inicio}.`,
    intereses ? `Ten en cuenta que mis intereses son ${intereses}.` : '',
    presupuesto ? `Tengo un presupuesto aproximado de ${presupuesto} USD y prefiero un ritmo de viaje ${ritmo || 'moderado'}.` : `Prefiero un ritmo de viaje ${ritmo || 'moderado'}.`,
    notas ? `Además, considera que ${notas}.` : '',
    '',
    'Por favor, genera un itinerario diario, con horarios aproximados, actividades coherentes con mis intereses y estilo de viaje, y termina con recomendaciones generales sobre el tipo de actividades que debería priorizar.',
    'Escribe de forma natural y descriptiva, como una conversación humana. Usa español.',
    'Incluye referencias explícitas del tipo: "Día 1 - 9:00 AM: Visita a la Ciudad Amurallada ..." y al final "Recomendaciones:" con viñetas o líneas claras.',
  ].filter(Boolean);
  return lines.join('\n');
}

async function callGroqText(prompt) {
  const apiKey = process.env.GROQ_API_KEY || '';
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  if (!apiKey) throw new Error('GROQ_API_KEY no configurada');
  const r = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Eres un planificador de viajes colombiano. Responde en español con texto narrativo claro.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Groq error ${r.status}: ${JSON.stringify(j)}`);
  const text = j?.choices?.[0]?.message?.content || '';
  return String(text || '').trim();
}

function sliceByDays(text) {
  const src = String(text || '');
  const re = /(\n|^)\s*(?:D[íi]a|Dia|Day)\s*(\d{1,2})(?:\s*[-–—:\s]\s*)(.*)/gi;
  const matches = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    matches.push({ index: m.index, dayNum: parseInt(m[2], 10), header: (m[3] || '').trim() });
  }
  const blocks = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : src.length;
    const block = src.slice(start, end).trim();
    blocks.push({ day: matches[i].dayNum, text: block });
  }
  return blocks;
}

function parseActivities(blockText) {
  const lines = String(blockText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const acts = [];
  // Soporta varios formatos: "9:00 AM - Título", "9:00 AM: Título", "- 9:00 AM Título", "• 14:00 Visita ..."
  const actRe = /^(?:[-•]\s*)?(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?|\d{1,2}:\d{2})\s*[-–—:]?\s+(.*)$/i;
  for (const line of lines) {
    const m = line.match(actRe);
    if (m) {
      acts.push({ hora: normalizeHour(m[1]), descripcion: String(m[2] || '').trim() });
    }
  }
  // Si no se detectan horarios, intenta dividir por viñetas o frases con verbos de acción
  if (!acts.length) {
    const bulletLines = lines.filter(s => /^[-•]\s+/.test(s)).map(s => s.replace(/^[-•]\s+/, ''));
    const candidates = bulletLines.length ? bulletLines : lines;
    for (let i = 0; i < candidates.length; i++) {
      const text = candidates[i];
      if (!text) continue;
      acts.push({ hora: '', descripcion: text });
    }
  }
  return acts;
}

function rebalanceTimesIfNeeded(dia) {
  const defaults = ['09:00 AM', '02:00 PM', '07:00 PM'];
  const acts = Array.isArray(dia.actividades) ? dia.actividades : [];
  if (!acts.length) return;
  const times = acts.map(a => (a.hora || '').trim());
  const unique = new Set(times.filter(Boolean));
  const needRebalance = unique.size <= 1; // todas iguales o ninguna
  if (!needRebalance) return;
  let idx = 0;
  for (let i = 0; i < acts.length; i++) {
    const t = acts[i].hora && acts[i].hora.trim();
    if (!t || unique.size <= 1) {
      acts[i].hora = defaults[idx % defaults.length];
      idx++;
    }
  }
}

function extractRecommendations(text) {
  // Captura encabezados comunes: Recomendaciones, Consejos, Sugerencias, Tips
  const re = /(Recomendaciones|Consejos|Sugerencias|Tips)\s*[:\-–—]?\s*/i;
  const idx = text.search(re);
  if (idx < 0) return [];
  const tail = text.slice(idx).split(/\r?\n/).slice(1).join('\n');
  return tail
    .split(/\r?\n/)
    .map(s => s.replace(/^[-•]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 10);
}

function parseNarrativeToPlan(text, form) {
  const ciudad = String(form.ciudad || '').trim();
  const diasCount = Math.max(1, Math.min(Number(form.dias || 1), 30));
  const fechaISO = parseInputDate(form.fecha_inicio);
  const plan = { dias: [], recomendaciones: [] };

  const blocks = sliceByDays(text);
  for (let i = 0; i < Math.min(blocks.length || diasCount, diasCount); i++) {
    const b = blocks[i] || { day: i + 1, text: '' };
    const fecha = addDaysISO(fechaISO, (b.day ? b.day - 1 : i));
    const actividades = parseActivities(b.text);
    plan.dias.push({ fecha, titulo: `Día ${b.day || i + 1} – ${ciudad}`, actividades });
  }
  const recs = extractRecommendations(text);
  plan.recomendaciones = recs;
  return plan;
}


// Helper simple para sanitizar plan (ajusta según tus reglas)
function sanitizePlan(plan, ciudad) {
  if (!plan || typeof plan !== 'object') return { dias: [], recomendaciones: [] };
  const dias = Array.isArray(plan.dias) ? plan.dias
    .map(d => ({
      fecha: String(d.fecha || '').trim(),
      titulo: (d.titulo || (ciudad ? `Día en ${ciudad}` : '')).trim(),
      actividades: Array.isArray(d.actividades)
        ? d.actividades
            .map(a => ({
              hora: String(a?.hora || '').trim(),
              descripcion: String(a?.descripcion || '').trim(),
              segmento: a?.segmento
            }))
            .filter(a => a && (a.descripcion || a.hora))
        : []
    }))
    // No eliminar días vacíos: mantener encabezados para layout consistente
    : [];
  const recomendaciones = Array.isArray(plan.recomendaciones) ? plan.recomendaciones.filter(Boolean) : [];
  return { dias, recomendaciones };
}


// POST /api/generar-itinerario
async function generateArli(req, res, next) {
try {
const body = req.body || {};
const ciudad = String(body.ciudad || '').trim();
const dias = Number(body.dias || 0);
if (!ciudad) return res.status(400).json({ error: 'ciudad requerida' });
if (!Number.isFinite(dias) || dias < 1 || dias > 7) {
return res.status(400).json({ error: 'dias debe ser un número entre 1 y 7' });
}


// Generar plan con GROQ usando prompt conversacional y parseo narrativo
let plan;
try {
  const prompt = buildConversationalPrompt(body);
  const text = await callGroqText(prompt);
  plan = parseNarrativeToPlan(text, body);
  // Añadir narrativa por actividad usando GROQ (JSON estricto por día)
  try {
    plan = await generateNarrativesForPlan(plan, body);
  } catch (_) { /* si falla, continuar con plan básico */ }
  // Rebalancear horas si todas son iguales o faltan
  for (const d of plan.dias) rebalanceTimesIfNeeded(d);
} catch (e) {
  const msg = String(e && e.message || e);
  console.error('Error generating plan with GROQ (narrative):', msg);
  return res.status(500).json({ error: `Error al generar itinerario con GROQ: ${msg}` });
}


const clean = sanitizePlan(plan, ciudad);


// Persistencia: elegir DB o memoria
const payload = {
userEmail: body.userEmail || null,
userId: (typeof body.userId === 'number') ? body.userId : undefined,
nombre: body.nombre || null,
ciudad,
destinos: body.destinos || [],
dias: Number(dias),
fecha_inicio: body.fecha_inicio || null,
intereses: body.intereses || [],
presupuesto_usd: body.presupuesto_usd || null,
notas: body.notas || null
};


let saved = null;
try {
  // Si usamos DB y no se suministra userId, intentar resolverlo por email
  if (useDb && !payload.userId) {
    const u = await getUserByEmailDb(String(payload.userEmail || '').trim());
    if (!u || typeof u.id !== 'number') {
      return res.status(401).json({ ok: false, error: 'Usuario no encontrado en BD. Inicia sesión o regístrate.' });
    }
    payload.userId = u.id;
  }
  if (useDb) {
    saved = await insertDb(payload, clean);
  } else {
    saved = insertMem(payload, clean);
  }
} catch (errSave) {
console.error('Error saving itinerary:', errSave);
return res.status(500).json({ ok: false, error: 'Error al guardar itinerario', details: String(errSave && errSave.message || errSave) });
}


return res.json({ ok: true, plan: clean, saved });
} catch (err) { next(err); }
}

// POST /api/itineraries
async function createItinerary(req, res, next) {
  try {
    const body = req.body || {};
    const userEmail = String(body.userEmail || '').trim();
    if (!userEmail) return res.status(400).json({ error: 'userEmail requerido' });

    const ciudad = String(body.ciudad || '').trim();
    const dias = Number(body.dias || 0);
    if (!Number.isFinite(dias) || dias < 1 || dias > 30) {
      return res.status(400).json({ error: 'dias debe ser un número entre 1 y 30' });
    }

    // Si el frontend envió un plan ya generado/parsing, sanitizarlo
    let planJson = null;
    if (body.plan_override) {
      planJson = sanitizePlan(body.plan_override, ciudad);
    }

    const payload = {
      userEmail,
      userId: (typeof body.userId === 'number') ? body.userId : undefined,
      nombre: body.nombre || null,
      ciudad,
      destinos: Array.isArray(body.destinos) ? body.destinos : [],
      dias: dias,
      fecha_inicio: body.fecha_inicio || null,
      intereses: Array.isArray(body.intereses) ? body.intereses : [],
      presupuesto_usd: body.presupuesto_usd || null,
      notas: body.notas || null
    };

    let saved = null;
    try {
      if (useDb && !payload.userId) {
        const u = await getUserByEmailDb(String(payload.userEmail || '').trim());
        if (!u || typeof u.id !== 'number') {
          return res.status(401).json({ ok: false, error: 'Usuario no encontrado en BD. Inicia sesión o regístrate.' });
        }
        payload.userId = u.id;
      }
      if (useDb) {
        saved = await insertDb(payload, planJson);
      } else {
        saved = insertMem(payload, planJson);
      }
    } catch (errSave) {
      console.error('Error saving itinerary:', errSave);
      return res.status(500).json({ ok: false, error: 'Error al guardar itinerario', details: String(errSave && errSave.message || errSave) });
    }

    return res.status(201).json({ ok: true, itinerary: saved });
  } catch (err) { next(err); }
}

// GET /api/itineraries?email=...
async function listItineraries(req, res, next) {
  try {
    const email = String((req.query && req.query.email) || '').trim();
    if (!email) return res.status(400).json({ error: 'email requerido' });
    try {
      const items = useDb ? await listDb(email) : listMem(email);
      return res.json({ ok: true, items });
    } catch (errList) {
      console.error('Error listing itineraries:', errList);
      return res.status(500).json({ ok: false, error: 'Error al listar itinerarios', details: String(errList && errList.message || errList) });
    }
  } catch (err) { next(err); }
}

module.exports = { generateArli, createItinerary, listItineraries };