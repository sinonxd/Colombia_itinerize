const fetch = require('node-fetch');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

function buildDayPrompt(ciudad, fechaISO, actividades, context) {
  const { intereses = [], presupuesto_usd, ritmo, notas } = context || {};
  const header = [
    `Ciudad: ${ciudad}`,
    fechaISO ? `Fecha: ${fechaISO}` : '',
    intereses.length ? `Intereses: ${intereses.join(', ')}` : '',
    presupuesto_usd ? `Presupuesto: ${presupuesto_usd}` : '',
    ritmo ? `Ritmo: ${ritmo}` : '',
    notas ? `Notas: ${notas}` : '',
  ].filter(Boolean).join('\n');
  const lines = [
    header,
    '',
    'Genera descripciones narrativas en español para cada actividad, máximo 3 líneas por actividad.',
    'Tono: conversacional, local, coherente con el lugar y el momento del día.',
    'Evita repetición, evita clichés y titulares tipo "Qué hacer" o "Los mejores".',
    'Devuelve SOLO JSON con un array "descripciones" en el mismo orden de las actividades.',
    'Cada descripción debe ampliar el título: qué ver, por qué es relevante, consejos prácticos.',
    '',
    'Actividades:',
    ...actividades.map((a, i) => `- [${i}] ${a.hora || '—'} ${a.titulo || a.descripcion || ''}`),
    '',
    '{ "descripciones": ["..."] }'
  ];
  return lines.join('\n');
}

async function generateNarrativesForPlan(plan, context) {
  const apiKey = process.env.GROQ_API_KEY || '';
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  if (!apiKey) {
    return plan; // sin cambios si no hay clave
  }
  if (!plan || !Array.isArray(plan.dias)) return plan;

  for (let i = 0; i < plan.dias.length; i++) {
    const day = plan.dias[i];
    const acts = Array.isArray(day.actividades) ? day.actividades : [];
    if (!acts.length) continue;
    // Construir títulos base a partir de descripcion si existe, o dejar titulo explícito
    const actsForPrompt = acts.map(a => ({
      hora: a.hora || '—',
      titulo: (a.titulo || '').trim() || (a.descripcion || '').split('\n')[0]
    }));
    const prompt = buildDayPrompt(context?.ciudad || '', day.fecha || '', actsForPrompt, context);
    try {
      const r = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'Eres un planificador de viajes colombiano que escribe descripciones narrativas útiles y concisas. Devuelve solo JSON válido.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.6,
          response_format: { type: 'json_object' }
        })
      });
      const j = await r.json();
      const text = j?.choices?.[0]?.message?.content || '';
      let obj;
      try { obj = JSON.parse(text); } catch (_) {
        // intento extraer JSON simple
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
          obj = JSON.parse(text.slice(start, end + 1));
        }
      }
      const descs = Array.isArray(obj?.descripciones) ? obj.descripciones : [];
      for (let k = 0; k < acts.length; k++) {
        const d = String(descs[k] || '').trim();
        const baseTitle = actsForPrompt[k]?.titulo || (acts[k].descripcion || '').split('\n')[0] || '';
        if (d) {
          // Mantiene el título en la primera línea y añade narrativa IA debajo
          const title = baseTitle.trim();
          // Limita narrativa a máximo 3 líneas
          const lines = d.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 3);
          const narrative = lines.join('\n');
          acts[k].descripcion = title ? `${title}\n${narrative}` : narrative;
        }
      }
    } catch (e) {
      // En caso de error, mantener actividades sin narrativa adicional
    }
  }

  return plan;
}

module.exports = { generateNarrativesForPlan };