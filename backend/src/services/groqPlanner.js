const fetch = require('node-fetch');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

function buildPlanPrompt(form) {
  const ciudad = String(form.ciudad || '').trim();
  const dias = Math.min(Math.max(Number(form.dias || 1), 1), 7);
  const fecha_inicio = form.fecha_inicio || '';
  const ritmo = form.ritmo || '';
  const intereses = Array.isArray(form.intereses) ? form.intereses.join(', ') : String(form.intereses || '');
  const presupuesto = typeof form.presupuesto_usd === 'number' ? form.presupuesto_usd : form.presupuesto_usd || '';
  const notas = form.notas || '';

  const fmt = [
    `Genera un itinerario para ${ciudad} de ${dias} días.`,
    fecha_inicio ? `Fecha de inicio: ${fecha_inicio}.` : '',
    ritmo ? `Ritmo: ${ritmo}.` : '',
    intereses ? `Intereses: ${intereses}.` : '',
    presupuesto ? `Presupuesto: ${presupuesto}.` : '',
    notas ? `Notas: ${notas}.` : '',
    '',
    'Requisitos de formato estrictos:',
    '- Devuelve SOLO JSON válido con las claves: dias[], recomendaciones[].',
    '- Cada día: { fecha: "YYYY-MM-DD", titulo: string, actividades: [] }.',
    '- Cada actividad: { hora: string, descripcion: string }.',
    '- La primera línea de "descripcion" debe ser el título de la actividad (ej.: "Visita la Ciudad Amurallada").',
    '- Luego añade hasta 3 líneas narrativas coherentes, concisas y útiles (máximo 3 líneas).',
    '- NO repitas el título dentro de las líneas narrativas.',
    '- Evita clichés, titulares tipo "Qué hacer"/"Los mejores" y contenido publicitario.',
    '',
    'Ejemplo mínimo:',
    '{"dias":[{"fecha":"2025-11-04","titulo":"Día 1 – Cartagena","actividades":[{"hora":"08:00 AM","descripcion":"Camina por Getsemaní\nExplora sus murales y calles coloridas con recomendaciones de seguridad y horarios.\nSugiere puntos fotogénicos y cafés locales.\nIncluye orientación de cómo llegar."}]}],"recomendaciones":["Hidrátate","Usa bloqueador"]}'
  ].filter(Boolean).join('\n');

  return fmt;
}

function cleanTitleDup(title, narrative) {
  const t = String(title || '').trim();
  let n = String(narrative || '').trim();
  if (!t || !n) return n;
  // Elimina repeticiones del título al inicio de la narrativa
  const tLower = t.toLowerCase();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rmOnce = () => {
    n = n.replace(new RegExp('^' + esc(t) + '\s*[,.-]*\s*', 'i'), '');
    n = n.replace(new RegExp('^' + esc(tLower) + '\s*[,.-]*\s*', 'i'), '');
  };
  // Intenta remover hasta dos repeticiones consecutivas del título
  rmOnce();
  rmOnce();
  // Si quedó un patrón "título título ...", compacta a un solo título removiendo el segundo
  n = n.replace(new RegExp('^' + esc(t) + '\s+' + esc(t) + '\b', 'i'), t);
  // Limpia conectores colgantes
  n = n.replace(/\s*,\s*y\s*$/i, '').replace(/\s*y\s*,?$/i, '').trim();
  return n;
}

async function generatePlanWithGroq(form) {
  const apiKey = process.env.GROQ_API_KEY || '';
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  if (!apiKey) throw new Error('GROQ_API_KEY no configurada');

  const prompt = buildPlanPrompt(form);
  const r = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Eres un planificador de viajes colombiano. Devuelve SOLO JSON válido con el formato indicado.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' }
    })
  });

  const text = await r.text();
  if (!r.ok) throw new Error(`Groq error ${r.status}: ${text}`);
  let obj;
  try { obj = JSON.parse(text); } catch (_) {
    const s = text.indexOf('{'); const e = text.lastIndexOf('}');
    if (s >= 0 && e > s) obj = JSON.parse(text.slice(s, e + 1));
  }

  const plan = { dias: [], recomendaciones: [] };
  const inDays = Array.isArray(obj?.dias) ? obj.dias : [];
  const maxDays = Math.min(Math.max(Number(form.dias || 1), 1), 7);

  for (let i = 0; i < Math.min(inDays.length, maxDays); i++) {
    const d = inDays[i] || {};
    const actividades = Array.isArray(d.actividades) ? d.actividades.map(a => {
      const rawDesc = String(a?.descripcion || '').split(/\r?\n/);
      const title = (rawDesc[0] || '').trim();
      const bodyLines = rawDesc.slice(1).map(s => s.trim()).filter(Boolean).slice(0, 3);
      const cleaned = cleanTitleDup(title, bodyLines.join('\n'));
      const finalDesc = title ? [title, cleaned].filter(Boolean).join('\n') : cleaned;
      return {
        hora: String(a?.hora || '').trim(),
        descripcion: finalDesc
      };
    }) : [];
    plan.dias.push({
      fecha: String(d?.fecha || '').trim(),
      titulo: String(d?.titulo || '').trim(),
      actividades
    });
  }

  const recs = Array.isArray(obj?.recomendaciones) ? obj.recomendaciones : [];
  plan.recomendaciones = recs.map(r => String(r || '').trim()).filter(Boolean);
  return plan;
}

module.exports = { generatePlanWithGroq };