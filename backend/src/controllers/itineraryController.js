const fetch = require('node-fetch');
const { insertItinerary: insertDb, listByEmail: listDb } = require('../models/itineraryRepo');
const { getUserByEmail } = require('../models/userRepo');
const { insertItinerary: insertMem, listByEmail: listMem } = require('../models/itineraryStore');
const useDb = (process.env.USE_DB || 'false').toLowerCase() === 'true';

const HF_TOKEN = process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const SERPAPI_KEY = process.env.SERPAPI_KEY || '';
const BING_API_KEY = process.env.BING_API_KEY || '';

// coordenadas simples por ciudad
const CITY_COORDS = {
  'Bogotá': { lat: 4.711, lon: -74.072 },
  'Medellín': { lat: 6.244, lon: -75.577 },
  'Cartagena': { lat: 10.391, lon: -75.479 },
  'Cali': { lat: 3.452, lon: -76.532 },
  'Barranquilla': { lat: 10.963, lon: -74.796 },
  'Santa Marta': { lat: 11.240, lon: -74.199 },
  'Guatapé': { lat: 6.232, lon: -75.162 },
  'Valledupar': { lat: 10.476, lon: -73.243 }
};

function validateCreatePayload(body) {
  const required = ['userEmail','nombre','ciudad','dias'];
  for (const k of required) { if (!body[k]) return `Falta campo requerido: ${k}`; }
  const diasNum = Number(body.dias);
  if (!Number.isFinite(diasNum)) return 'dias debe ser numérico';
  if (diasNum < 1 || diasNum > 7) return 'dias debe estar entre 1 y 7';
  return null;
}

async function getWeatherSummary(ciudad, fecha_inicio) {
  const coords = CITY_COORDS[ciudad];
  if (!coords) return 'Sin datos de clima disponibles para la ciudad seleccionada.';
  const params = new URLSearchParams({
    latitude: String(coords.lat),
    longitude: String(coords.lon),
    current: 'temperature_2m,relative_humidity_2m,pressure_msl,weather_code,wind_speed_10m,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'America/Bogota'
  });
  const url = `${OPEN_METEO_URL}?${params.toString()}`;
  try {
    const r = await fetch(url);
    const j = await r.json();
    const max = j.daily?.temperature_2m_max?.[0];
    const min = j.daily?.temperature_2m_min?.[0];
    const code = j.current?.weather_code;
    const map = {
      0: 'cielo despejado', 1: 'mayormente despejado', 2: 'parcialmente nublado', 3: 'nublado',
      51: 'llovizna ligera', 53: 'llovizna', 55: 'llovizna intensa', 61: 'lluvia ligera',
      63: 'lluvia moderada', 65: 'lluvia intensa', 80: 'chubascos'
    };
    const cond = map[code] || 'condiciones variables';
    return `Clima estimado en ${ciudad}: max ${Math.round(max)}°C, min ${Math.round(min)}°C, ${cond}.`;
  } catch (_) {
    return 'No se pudo obtener el clima, continúa con suposiciones razonables.';
  }
}

// Obtiene conocimiento básico y lugares de interés desde Wikipedia / Wikivoyage (ES)
async function getCityKnowledge(ciudad) {
  const enc = encodeURIComponent(ciudad);
  const sources = [];
  const summaries = [];
  const webFindings = [];
  const cityQualifier = `${ciudad} Colombia`;
  const consultas = [
    `actividades de aventura en ${cityQualifier} -España -Spain -Murcia`,
    `lugares para visitar en ${cityQualifier} -España -Spain -Murcia`,
    `vida nocturna en ${cityQualifier} -España -Spain -Murcia`,
    `sitios históricos en ${cityQualifier} -España -Spain -Murcia`,
    `restaurantes recomendados en ${cityQualifier} -España -Spain -Murcia`,
    `${cityQualifier} planes actividades sitios que visitar recomendaciones turismo experiencias -España -Spain -Murcia`
  ];
  try {
    const r1 = await fetch(`https://es.wikipedia.org/api/rest_v1/page/summary/${enc}`);
    if (r1.ok) {
      const j = await r1.json();
      if (j.extract) summaries.push(j.extract);
      if (j.content_urls?.desktop?.page) sources.push(j.content_urls.desktop.page);
    }
  } catch (_) {}
  try {
    const r2 = await fetch(`https://es.wikivoyage.org/api/rest_v1/page/summary/${enc}`);
    if (r2.ok) {
      const j = await r2.json();
      if (j.extract) summaries.push(j.extract);
      if (j.content_urls?.desktop?.page) sources.push(j.content_urls.desktop.page);
    }
  } catch (_) {}
  // Búsqueda de páginas relacionadas (lugares/actividades)
  let poi = [];
  try {
    const q = encodeURIComponent(`${ciudad} lugares que visitar actividades qué hacer`);
    const r3 = await fetch(`https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&utf8=1&srlimit=10`);
    if (r3.ok) {
      const j = await r3.json();
      if (j?.query?.search) {
        poi = j.query.search
          .map(s => s?.title)
          .filter(Boolean)
          .slice(0, 10);
      }
    }
  } catch (_) {}

  // Integración con buscador externo: SerpAPI o Bing
  try {
    const pushFinding = (title, link, snippet) => {
      if (!title || !link) return;
      // Excluir resultados claramente de España/Murcia/Cartagena (España)
      const badGeo = /(España|Spain|Murcia|Cartagena\s*\(España\))/i;
      if (badGeo.test(title) || badGeo.test(snippet || '') || badGeo.test(link)) return;
      // Evitar duplicados por título + link
      const exists = webFindings.some(w => w.title === title && w.link === link);
      if (!exists) {
        webFindings.push({ title, link, snippet: snippet || '' });
        sources.push(link);
      }
    };
    for (const q of consultas) {
      const query = encodeURIComponent(q);
      if (SERPAPI_KEY) {
        const url = `https://serpapi.com/search.json?engine=google&q=${query}&hl=es&gl=co&num=10&api_key=${SERPAPI_KEY}`;
        const r = await fetch(url);
        const j = await r.json();
        const organic = j.organic_results || [];
        for (const o of organic.slice(0, 10)) {
          pushFinding(o.title, o.link, o.snippet);
        }
      } else if (BING_API_KEY) {
        const url = `https://api.bing.microsoft.com/v7.0/search?q=${query}&mkt=es-CO`;
        const r = await fetch(url, { headers: { 'Ocp-Apim-Subscription-Key': BING_API_KEY } });
        const j = await r.json();
        const webPages = j.webPages?.value || [];
        for (const o of webPages.slice(0, 10)) {
          pushFinding(o.name, o.url, o.snippet || o.description);
        }
      }
      // Limitar tamaño para evitar prompts enormes
      if (webFindings.length >= 30) break;
    }
  } catch (_) {}
  const summaryText = summaries.join('\n\n');
  return { summaryText, suggestedPoi: poi, sources, webFindings };
}

function buildPrompt(payload, weatherText) {
  const { nombre, ciudad, destinos = [], dias, fecha_inicio, intereses = [], presupuesto_usd, notas, ritmo, cityIntel } = payload;
  const ritmoTxt = (ritmo === 'relajado' || ritmo === 'relaxed') ? 'Relajado' : (ritmo === 'intenso' || ritmo === 'intense') ? 'Intenso' : 'Moderado';
  
  // Filtrado ULTRA AGRESIVO del contexto web
  const webContext = [];
  if (cityIntel?.summaryText) {
    // Solo usar si no contiene patrones de artículo
    const summary = cityIntel.summaryText;
    const hasBadPatterns = /(qué hacer|las mejores|los mejores|destinos|lugares para|turismo en|visitar en|top\s*\d+|ranking|lista de)/i.test(summary);
    if (!hasBadPatterns && summary.length > 50) {
      webContext.push(summary);
    }
  }
  
  if (Array.isArray(cityIntel?.webFindings)) {
    cityIntel.webFindings.forEach(f => {
      const snippet = (f.snippet || '').trim();
      const title = (f.title || '').trim();
      
      // Filtros ultra agresivos
      const badTitlePatterns = /(qué hacer|las mejores|los mejores|destinos|lugares para|turismo en|visitar en|top\s*\d+|ranking|lista|guía|mejores sitios|imperdibles|recomendados)/i;
      const badSnippetPatterns = /(qué hacer|las mejores|los mejores|destinos|lugares para|turismo en|visitar en|top\s*\d+|ranking|lista|guía|sitios web|página|artículo)/i;
      const incoherentPatterns = /(pasea por|haz una pausa en|explora.*y.*con toque|carga energías con)/i;
      
      // Solo usar snippets que pasen todos los filtros
      if (snippet && 
          snippet.length > 20 && 
          snippet.length < 200 &&
          !badTitlePatterns.test(title) &&
          !badSnippetPatterns.test(snippet) &&
          !incoherentPatterns.test(snippet) &&
          !snippet.includes('...') &&
          snippet.split(' ').length > 5) {
        webContext.push(snippet);
      }
    });
  }
  
  // Solo POIs que no sean títulos de artículos
  if (Array.isArray(cityIntel?.suggestedPoi)) {
    const cleanPois = cityIntel.suggestedPoi.filter(poi => {
      const badPatterns = /(qué hacer|las mejores|turismo en|lugares para|visitar en)/i;
      return poi && !badPatterns.test(poi) && poi.length < 50;
    });
    if (cleanPois.length > 0) {
      webContext.push(`Lugares específicos: ${cleanPois.slice(0, 5).join(', ')}`);
    }
  }
  
  const contexto = webContext.join('\n\n');

  return `ERES UN GUÍA LOCAL EXPERTO DE ${ciudad.toUpperCase()}. Tu trabajo es crear un itinerario PERFECTO y COHERENTE.

CONTEXTO FILTRADO (úsalo como inspiración, NUNCA copies frases):
${contexto}

DATOS DEL VIAJE:
- Ciudad: ${ciudad}
- Duración: ${dias} días  
- Fecha: ${fecha_inicio || 'flexible'}
- Intereses: ${intereses.join(', ') || 'experiencias auténticas'}
- Destinos: ${destinos.join(', ') || 'por definir'}
- Presupuesto: ${presupuesto_usd || 'moderado'}
- Ritmo: ${ritmoTxt}
- Preferencias: "${notas || 'experiencias locales auténticas'}"

${weatherText}

🚫 PROHIBICIONES ABSOLUTAS:
- JAMÁS uses frases como "Qué hacer en...", "Las mejores...", "Destinos imperdibles", "Lugares para visitar"
- JAMÁS copies títulos de páginas web o artículos
- JAMÁS uses "Turismo en Colombia", "Pasea por...", "Haz una pausa en..."
- JAMÁS repitas la misma frase o estructura
- JAMÁS uses "con toque de..." o "carga energías con..."
- JAMÁS hagas preguntas al usuario
- JAMÁS uses "Nota:" literal

✅ OBLIGATORIO:
- Cada actividad debe ser una ACCIÓN ESPECÍFICA y COHERENTE
- Usa verbos directos: "Camina", "Visita", "Prueba", "Explora", "Descubre"
- Menciona lugares REALES y específicos cuando sea posible
- Máximo 20 palabras por descripción
- Tono conversacional como un amigo local
- Actividades por ritmo:
  * Relajado: 1-2 por sección
  * Moderado: 2-3 por sección  
  * Intenso: 3-5 por sección

EJEMPLOS DE LO QUE QUIERO:
✅ "Camina por las murallas coloniales al amanecer"
✅ "Prueba arepas de huevo en el mercado de Bazurto"
✅ "Explora las calles coloridas de Getsemaní"

EJEMPLOS DE LO QUE ODIO:
❌ "Pasea por Turismo en Colombia"
❌ "Haz una pausa en Atlántico (Colombia)"
❌ "Qué hacer en Cartagena: Las mejores..."
❌ "Carga energías con toque de vida nocturna"

FORMATO JSON OBLIGATORIO:
{
  "dias": [{
    "fecha": "YYYY-MM-DD",
    "titulo": "Día 1 en ${ciudad}",
    "actividades": [
      {"hora": "8:00 AM", "descripcion": "Acción específica y coherente", "segmento": "mañana"}
    ]
  }],
  "recomendaciones": ["Consejo práctico específico", "Otro consejo útil", "Tercer consejo local"]
}

GENERA AHORA UN ITINERARIO PERFECTO, COHERENTE Y SIN FRASES ROBÓTICAS.`;
}

function buildFallbackPlan(payload) {
  const { dias, fecha_inicio, ciudad, ritmo = 'moderate', destinos = [], intereses = [], notas = '', cityIntel = {} } = payload;
  const start = fecha_inicio ? new Date(fecha_inicio) : new Date();
  const range = (ritmo === 'relajado' || ritmo === 'relaxed')
    ? { min: 1, max: 2 }
    : (ritmo === 'intenso' || ritmo === 'intense')
      ? { min: 3, max: 5 }
      : { min: 2, max: 3 };
  const pickCount = () => Math.floor(Math.random() * (range.max - range.min + 1)) + range.min;
  const times = {
    'mañana': ['8:00 AM', '9:30 AM', '11:00 AM'],
    'tarde': ['12:30 PM', '2:00 PM', '3:30 PM', '5:00 PM'],
    'noche': ['7:00 PM', '8:30 PM', '9:30 PM']
  };
  const normalize = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const banned = /(qué hacer|las mejores|los mejores|mejores cosas|10 mejores|destinos imperdibles|lugares para visitar|guía completa|artículo|ranking|top\s*\d+)/i;
  // Construir una piscina de lugares amigables (sin títulos de artículos)
  const poiFromIntel = Array.isArray(cityIntel.suggestedPoi) ? cityIntel.suggestedPoi.map(normalize) : [];
  const poiFromDestinos = Array.isArray(destinos) ? destinos.map(normalize) : [];
  const poolBase = poiFromIntel.concat(poiFromDestinos).filter(Boolean);
  const poolGeneric = [
    'barrio histórico', 'mercado local', 'plaza central', `mirador de ${ciudad}`, 'cafetería tradicional', 'playa cercana', 'parque urbano'
  ];
  const pool = Array.from(new Set(poolBase.length ? poolBase : poolGeneric)).filter(p => !banned.test(p));
  const bias = Array.isArray(intereses) ? intereses.map(normalize).filter(Boolean) : [];
  const choose = (arr, n) => {
    const res = [];
    const copy = arr.slice();
    while (res.length < n && copy.length) {
      const i = Math.floor(Math.random() * copy.length);
      res.push(copy.splice(i, 1)[0]);
    }
    return res;
  };
  const verbs = {
    'mañana': ['Camina por', 'Visita', 'Toma un café en', 'Explora'],
    'tarde': ['Explora', 'Prueba', 'Visita', 'Descubre'],
    'noche': ['Disfruta de', 'Cena en', 'Toma un cóctel en', 'Recorre']
  };
  const biasPhrase = () => {
    if (!bias.length) return '';
    const b = choose(bias, 1)[0];
    // convertir underscore a espacio si aplica, evitando clichés
    return `; incluye ${b.replace(/_/g,' ')}`;
  };
  const fmtPlace = (p) => {
    const s = String(p || '').trim();
    if (!s) return 'un rincón local';
    return s
      .replace(/\bCartagena\s*\(España\)/gi, 'Cartagena, Colombia')
      .replace(/\bCiudad Amurallada\b/gi, 'la Ciudad Amurallada')
      .replace(/\bPremio Mandarache\b/gi, 'un evento local');
  };
  const makeDesc = (seg, place) => {
    const v = verbs[seg][Math.floor(Math.random() * verbs[seg].length)];
    const p = fmtPlace(place || (seg === 'noche' ? 'un sitio animado' : 'un rincón local'));
    const extra = biasPhrase();
    // Frase corta, en segunda persona, sin preguntas ni "Nota:"
    if (seg === 'mañana') return `${v} ${p}${extra}.`;
    if (seg === 'tarde') return `${v} ${p}${extra}.`;
    return `${v} ${p}${extra}.`;
  };
  const resultDias = [];
  for (let i = 0; i < Number(dias); i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const dayActivities = [];
    for (const seg of ['mañana','tarde','noche']) {
      const count = pickCount();
      const titles = pool.length ? choose(pool, count) : choose(poolGeneric, count);
      for (let k = 0; k < count; k++) {
        const hora = times[seg][Math.min(k, times[seg].length - 1)];
        const place = titles[k] || '';
        dayActivities.push({ hora, descripcion: makeDesc(seg, place), segmento: seg });
      }
    }
    resultDias.push({
      fecha: `${yyyy}-${mm}-${dd}`,
      titulo: `Día ${i + 1} – ${ciudad}`,
      actividades: dayActivities
    });
  }
  return { dias: resultDias, recomendaciones: ['Pregunta a locales por sitios auténticos', 'Lleva efectivo para pequeños gastos', 'Hidrátate y usa protector solar'] };
}

async function callHuggingFace(prompt, payloadForFallback) {
  if (!HF_TOKEN) return buildFallbackPlan(payloadForFallback);
  const url = 'https://api-inference.huggingface.co/models/mistralai/Mixtral-8x7B-Instruct-v0.1';
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${HF_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ inputs: prompt, options: { wait_for_model: true } })
  });
  const j = await r.json();
  // Las respuestas pueden venir como array con campo generated_text
  let text = '';
  if (Array.isArray(j) && j[0]?.generated_text) text = j[0].generated_text;
  else if (typeof j === 'string') text = j;
  else if (j?.generated_text) text = j.generated_text;
  if (!text) throw new Error('Respuesta vacía de Hugging Face');
  // Intentar extraer JSON
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const jsonStr = text.slice(start, end + 1);
    try { return JSON.parse(jsonStr); } catch (_) { /* caer a texto */ }
  }
  return { raw: text };
}

// Alternativa: OpenAI Chat Completions (si hay API key)
async function callOpenAI(prompt, payloadForFallback) {
  if (!OPENAI_API_KEY) return buildFallbackPlan(payloadForFallback);
  const url = 'https://api.openai.com/v1/chat/completions';
  const body = {
    model: OPENAI_MODEL,
    messages: [
      { role: 'system', content: 'Eres un asistente experto en viajes por Colombia. Devuelves siempre JSON válido.' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.8,
    response_format: { type: 'json_object' }
  };
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await r.json();
  const text = j?.choices?.[0]?.message?.content;
  if (!text) return buildFallbackPlan(payloadForFallback);
  try { return JSON.parse(text); } catch (_) { return { raw: text }; }
}

// Sanitizador de texto para eliminar frases robóticas e incoherencias
function sanitizeText(text, ciudad) {
  let s = String(text || '').trim();
  if (!s) return s;
  const replacements = [
    [/\bcon toque de\b[^.]+/gi, ''],
    [/\bcarga energías[^.]*\./gi, '.'],
    [/\bvive la ciudad a tu ritmo[^.]*\./gi, '.'],
    [/\bdisfruta el ambiente nocturno[^.]*\./gi, '.'],
    [/\bHaz una pausa en\b/gi, 'Descansa en'],
    [/\bPasea por\b/gi, 'Camina por'],
    [/\bCartagena\s*\(España\)/gi, 'Cartagena, Colombia'],
    [/\bEspaña\b/gi, ''],
  ];
  for (const [re, val] of replacements) {
    s = s.replace(re, val);
  }
  // Compactar espacios y asegurar punto final
  s = s.replace(/\s+/g, ' ').trim();
  if (!/[.!?]$/.test(s)) s += '.';
  // Limitar a 20 palabras
  const words = s.split(' ');
  if (words.length > 20) s = words.slice(0, 20).join(' ') + (/[.!?]$/.test(s) ? '' : '.');
  return s;
}

function sanitizePlan(plan, ciudad) {
  if (!plan || !Array.isArray(plan.dias)) return plan;
  const out = { ...plan, dias: [] };
  for (const d of plan.dias) {
    const seen = new Set();
    const actividades = [];
    for (const a of (d.actividades || [])) {
      const desc = sanitizeText(a.descripcion, ciudad);
      if (seen.has(desc)) {
        const alt = sanitizeText('Explora otro rincón cercano.', ciudad);
        actividades.push({ ...a, descripcion: alt });
      } else {
        actividades.push({ ...a, descripcion: desc });
        seen.add(desc);
      }
    }
    out.dias.push({ ...d, actividades });
  }
  if (Array.isArray(out.recomendaciones)) {
    out.recomendaciones = out.recomendaciones.map(r => sanitizeText(r, ciudad));
  }
  return out;
}

// POST /api/itineraries
async function createItinerary(req, res, next) {
  try {
    const errMsg = validateCreatePayload(req.body);
    if (errMsg) return res.status(400).json({ error: errMsg });
    // Busca ID de usuario por correo si la base de datos lo requiere
    let userId = undefined;
  if (useDb) {
      const email = String(req.body.userEmail || '').trim();
      const usr = await getUserByEmail(email);
      if (usr && typeof usr.id === 'number') {
        userId = usr.id;
      } else {
        return res.status(401).json({ error: 'Debe iniciar sesión para crear itinerarios' });
      }
    }
    // Si el cliente envía un plan ya procesado, guardarlo directamente
    const override = req.body.plan_override;
    if (override && Array.isArray(override.dias)) {
      const clean = sanitizePlan(override, req.body.ciudad);
      const payload = userId ? { ...req.body, userId } : req.body;
      const saved = useDb ? await insertDb(payload, clean) : insertMem(payload, clean);
      return res.json({ ok: true, itinerary: saved });
    }
    const weatherText = await getWeatherSummary(req.body.ciudad, req.body.fecha_inicio);
    const cityIntel = await getCityKnowledge(req.body.ciudad);
    const prompt = buildPrompt({ ...req.body, cityIntel }, weatherText);
    // Intenta OpenAI si hay API key; si no, HuggingFace; si no, fallback
    let plan;
    try {
      if (OPENAI_API_KEY) {
        console.log('[Itinerary] Using OpenAI provider');
        plan = await callOpenAI(prompt, { ...req.body, cityIntel });
      } else if (HF_TOKEN) {
        console.log('[Itinerary] Using HuggingFace provider');
        plan = await callHuggingFace(prompt, { ...req.body, cityIntel });
      } else {
        console.log('[Itinerary] Using Fallback generator');
        plan = buildFallbackPlan({ ...req.body, cityIntel });
      }
    } catch (e) {
      console.warn('[Itinerary] Provider error, falling back:', e && e.message);
      plan = buildFallbackPlan({ ...req.body, cityIntel });
    }
    // Sanitizar el plan antes de guardar
    const cleanPlan = sanitizePlan(plan, req.body.ciudad);
    const payload = userId ? { ...req.body, userId } : req.body;
    const saved = useDb ? await insertDb(payload, cleanPlan) : insertMem(payload, cleanPlan);
    res.json({ ok: true, itinerary: saved });
  } catch (err) {
    next(err);
  }
}

// GET /api/itineraries?email=...
async function listItineraries(req, res, next) {
  try {
    const email = String(req.query.email || '');
    if (!email) return res.status(400).json({ error: 'email requerido' });
    const items = useDb ? await listDb(email) : listMem(email);
    res.json({ ok: true, items });
  } catch (err) { next(err); }
}

const { generateHumanizedItinerary } = require('../services/openaiItinerary');

function planToNarrativeText(plan, ciudad) {
  if (!plan || !Array.isArray(plan.dias)) return '';
  const lines = [];
  for (let i = 0; i < plan.dias.length; i++) {
    const d = plan.dias[i];
    const fecha = d.fecha ? ` (${d.fecha})` : '';
    lines.push(`Día ${i + 1} – ${ciudad}${fecha}`);
    for (const a of (d.actividades || [])) {
      const hora = a.hora && a.hora !== '—' ? `${a.hora}: ` : '';
      lines.push(`${hora}${a.descripcion}`);
    }
    lines.push('');
  }
  if (Array.isArray(plan.recomendaciones) && plan.recomendaciones.length) {
    lines.push('Recomendaciones generales:');
    plan.recomendaciones.forEach(r => lines.push(`- ${r}`));
  }
  return lines.join('\n');
}

// POST /api/itinerarios/humanizado
async function createHumanized(req, res, next) {
  try {
    const body = req.body || {};
    const ciudad = String(body.ciudad || '').trim();
    const dias = Number(body.dias || 0);
    if (!ciudad) return res.status(400).json({ error: 'ciudad requerida' });
    if (!Number.isFinite(dias) || dias < 1 || dias > 7) {
      return res.status(400).json({ error: 'dias debe ser un número entre 1 y 7' });
    }
    try {
      const texto = await generateHumanizedItinerary(body);
      return res.json({ itinerario: texto });
    } catch (e) {
      const msg = String(e && e.message || '');
      const is429 = /\b429\b/.test(msg);
      const insufficient = /insufficient_quota|quota/i.test(msg);
      const overloaded = /overloaded/i.test(msg);
      if (is429 || insufficient || overloaded) {
        // Fallback local: construir plan y devolver texto narrativo
        const plan = buildFallbackPlan(body);
        const clean = sanitizePlan(plan, ciudad);
        const narrative = planToNarrativeText(clean, ciudad);
        return res.status(200).json({ itinerario: narrative, fallback: true });
      }
      throw e;
    }
  } catch (err) { next(err); }
}

module.exports = { createItinerary, listItineraries, createHumanized };