const fetch = require('node-fetch');

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-5';
const OPENAI_FALLBACK_MODEL = process.env.OPENAI_FALLBACK_MODEL || 'gpt-4o-mini';

function buildHumanizedPrompt(form) {
  const ciudad = String(form.ciudad || '').trim();
  const dias = Math.min(Math.max(Number(form.dias || 1), 1), 7);
  const fecha_inicio = form.fecha_inicio || '';
  const ritmo = form.ritmo || 'Moderado';
  const intereses = Array.isArray(form.intereses) ? form.intereses.join(', ') : String(form.intereses || '');
  const presupuesto = typeof form.presupuesto_usd === 'number' ? form.presupuesto_usd : form.presupuesto_usd || '';
  const notas = form.notas || '';
  const estilo = (form.estilo || 'Natural y descriptivo').toLowerCase();

  const base = [
    `Crea un itinerario de viaje detallado y realista para ${ciudad}.`,
    `Duración: ${dias} días (máximo 7).`,
    `Fecha de inicio: ${fecha_inicio}.`,
    `Ritmo del viaje: ${ritmo}.`,
    `Intereses principales: ${intereses}.`,
    `Presupuesto aproximado: ${presupuesto}.`,
    `Notas personales del usuario: ${notas}.`,
    '',
    'Instrucciones para el tono y estilo:',
    '- Usa lenguaje natural y cálido, como si un guía local diera recomendaciones reales.',
    '- Describe lugares, horarios y actividades concretas, no resultados de búsqueda.',
    '- Incluye comidas típicas, recorridos, visitas, eventos o experiencias coherentes con la ciudad.',
    '- Estructura el itinerario con formato de días y horas (por ejemplo: “Día 1 - Mañana: visita al Castillo de San Felipe”).',
    '- Evita frases genéricas como “Turismo en Colombia” o “Actividades populares”.',
    '- Integra inteligentemente las notas personales en la planificación.',
    '- Si hay datos de clima, tenlos en cuenta para las recomendaciones.',
    `- Estilo de narración: ${estilo}.`
  ].join('\n');

  return base;
}

async function generateHumanizedItinerary(form) {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY no configurada');
  }
  const url = 'https://api.openai.com/v1/chat/completions';
  const prompt = buildHumanizedPrompt(form);

  const attempt = async (model) => {
    const body = {
      model,
      messages: [
        { role: 'system', content: 'Eres un guía local que crea itinerarios realistas y humanos, evitando frases genéricas.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.85,
      max_tokens: 1200
    };
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    const text = await r.text();
    if (!r.ok) {
      const msg = `OpenAI error: ${r.status} ${text}`;
      const insufficient = r.status === 429 && /insufficient_quota|quota/i.test(text);
      const overloaded = r.status === 503;
      const rateLimit = r.status === 429 && /rate limit/i.test(text);
      const err = new Error(msg);
      err.status = r.status;
      err.raw = text;
      err.type = insufficient ? 'insufficient_quota' : rateLimit ? 'rate_limit' : overloaded ? 'overloaded' : 'other';
      throw err;
    }
    try {
      const j = JSON.parse(text);
      const content = j?.choices?.[0]?.message?.content || '';
      if (!content) throw new Error('Respuesta vacía de OpenAI');
      return content;
    } catch (e) {
      throw new Error(`Respuesta inválida de OpenAI: ${e.message}`);
    }
  };

  try {
    return await attempt(OPENAI_MODEL);
  } catch (e) {
    // Reintentar con modelo de respaldo ante cuotas/overload
    if ((e && (e.type === 'insufficient_quota' || e.type === 'overloaded' || e.type === 'rate_limit')) && OPENAI_FALLBACK_MODEL && OPENAI_FALLBACK_MODEL !== OPENAI_MODEL) {
      try {
        return await attempt(OPENAI_FALLBACK_MODEL);
      } catch (_) {
        throw e; // Propagar el error original si el respaldo también falla
      }
    }
    throw e;
  }
}

module.exports = { generateHumanizedItinerary };