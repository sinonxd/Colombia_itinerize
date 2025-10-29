const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } = require('docx');

function heading(text, level = HeadingLevel.HEADING_1) {
  return new Paragraph({ text, heading: level, spacing: { after: 200 } });
}
function para(text, opts = {}) {
  return new Paragraph({ children: [new TextRun({ text })], ...opts });
}
function bullet(text) {
  return new Paragraph({ text, bullet: { level: 0 } });
}

async function main() {
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: 'Colombian Itinerizer: Generador inteligente de itinerarios turísticos para ciudades de Colombia', bold: true, size: 32 }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 300 },
          }),

          heading('Autor', HeadingLevel.HEADING_2),
          para('[Tu nombre completo] — Programa [Tu carrera] — [Tu institución]'),

          heading('Resumen', HeadingLevel.HEADING_2),
          para('Aplicación web que crea itinerarios personalizados de viaje para ciudades colombianas combinando datos del usuario con generación asistida por IA. Frontend en Angular, backend en Node.js + Express con API REST y almacenamiento en BD o memoria según entorno. Integra proveedor de IA para narrativa por actividad y API de clima. Presenta por día título, fecha, horas, actividades con narrativa y recomendaciones finales.'),

          heading('Palabras clave', HeadingLevel.HEADING_2),
          para('Itinerarios de viaje; IA generativa; Angular; Node.js; Express; PostgreSQL; Open-Meteo; Colombia; UX vítreo'),

          heading('Introducción', HeadingLevel.HEADING_2),
          para('El turismo urbano requiere herramientas que simplifiquen la planificación personalizada. Inspirado por Itinerize, este proyecto propone una solución local para Colombia, que recoge preferencias del usuario y produce una agenda diaria clara y útil, con narrativa breve y recomendaciones.'),

          heading('Planteamiento del problema', HeadingLevel.HEADING_2),
          bullet('Planificar viajes manualmente es costoso y propenso a inconsistencias.'),
          bullet('Se necesitan itinerarios con horarios, narrativa útil y recomendaciones.'),
          bullet('Formato estructurado para visualización y guardado.'),

          heading('Objetivos', HeadingLevel.HEADING_2),
          bullet('Diseñar un API REST que reciba datos del formulario y devuelva un plan estructurado.'),
          bullet('Implementar un parser robusto: día, fecha, hora, actividad, narrativa y recomendaciones.'),
          bullet('Integrar autenticación y persistencia en BD o memoria.'),
          bullet('Ofrecer interfaz con diseño vítreo y legible por franjas del día.'),

          heading('Justificación', HeadingLevel.HEADING_2),
          para('La IA aporta narrativa útil frente a itinerarios genéricos; la estructura JSON asegura consistencia visual y guardado fiable.'),

          heading('Alcance', HeadingLevel.HEADING_2),
          bullet('Generación de itinerarios de 1–7 días por ciudad en Colombia.'),
          bullet('Narrativa por actividad en español y recomendaciones.'),
          bullet('Autenticación, guardado y listado por usuario.'),
          bullet('Clima informativo por segmentos (mañana/tarde/noche).'),

          heading('Limitaciones', HeadingLevel.HEADING_2),
          bullet('Dependencia del proveedor de IA para estilos de texto.'),
          bullet('En entornos sin clave, la narrativa puede degradarse.'),
          bullet('La calidad del clima depende de la disponibilidad de Open-Meteo.'),

          heading('Marco teórico', HeadingLevel.HEADING_2),
          bullet('IA generativa aplicada a asistencia turística.'),
          bullet('Patrones REST y diseño de APIs.'),
          bullet('Parsing de texto semi-estructurado a JSON.'),
          bullet('UX con glassmorphism y jerarquía visual por días y horas.'),

          heading('Estado del arte y fuentes', HeadingLevel.HEADING_2),
          bullet('Itinerize (referencia conceptual): https://www.itinerize.es/'),
          bullet('Angular — documentación oficial: https://angular.io/'),
          bullet('Express — documentación oficial: https://expressjs.com/'),
          bullet('PostgreSQL — documentación oficial: https://www.postgresql.org/docs/'),
          bullet('Open-Meteo — API: https://open-meteo.com/'),
          bullet('Diseño vítreo: https://uxdesign.cc/glassmorphism-in-user-interfaces-2f4f4f9d3f28'),

          heading('Metodología', HeadingLevel.HEADING_2),
          bullet('Definir requerimientos y estructura JSON objetivo.'),
          bullet('Implementar backend: rutas, controladores y servicios.'),
          bullet('Integrar IA: prompt → narrativa → parser → JSON.'),
          bullet('Ajustes de frontend: vista y estilos vítreos.'),
          bullet('Validación con casos típicos y revisión en DevTools.'),

          heading('Arquitectura del sistema', HeadingLevel.HEADING_2),
          para('Frontend Angular en http://localhost:4200; Backend Node.js + Express en http://localhost:3000. Rutas: /api/generar-itinerario, /api/itineraries, /api/auth/*, /api/weather. Controladores: itineraryController, authController, weatherController. Servicios: groqNarrative (narrativa por actividad), groqPlanner (JSON estricto). Persistencia: PostgreSQL o memoria. CORS controlado por variable de entorno.'),

          heading('Diseño e implementación', HeadingLevel.HEADING_2),
          bullet('Formato del plan: dias[], cada día con fecha, título y actividades[hora, descripción].'),
          bullet('Parser de días y actividades con normalización de horas.'),
          bullet('Narrativa por actividad: máximo 3 líneas útiles y concisas.'),
          bullet('Recomendaciones: extracción flexible (Recomendaciones/Consejos/Sugerencias/Tips).'),

          heading('Datos y modelo', HeadingLevel.HEADING_2),
          para('Tabla itinerarios con usuario_correo, nombre, ciudad, destinos (JSONB), dias, fecha_inicio, intereses (JSONB), presupuesto_usd, notas y plan (JSONB). Usuarios en tabla usuarios con contraseñas protegidas.'),

          heading('Flujo de generación y guardado', HeadingLevel.HEADING_2),
          bullet('Frontend envía formulario a /api/generar-itinerario; muestra resultado vítreo.'),
          bullet('Guardado en /api/itineraries (requiere autenticación).'),
          bullet('Listado por /api/itineraries?email=...'),

          heading('Interfaz de usuario', HeadingLevel.HEADING_2),
          bullet('Modal vítreo con fecha en amarillo y jerarquía visual.'),
          bullet('Actividades con hora, título y narrativa breve debajo.'),
          bullet('Recomendaciones al final.'),

          heading('Pruebas y validación', HeadingLevel.HEADING_2),
          bullet('Casos con 2–3 días y múltiples intereses.'),
          bullet('Verificación de narrativa y horarios en Network/DevTools.'),

          heading('Resultados', HeadingLevel.HEADING_2),
          para('Se obtienen itinerarios con narrativa concisa por actividad, horarios adecuados y una interfaz agradable; persistencia y autenticación completas.'),

          heading('Riesgos y mitigaciones', HeadingLevel.HEADING_2),
          bullet('Respuestas con formato inesperado: fortalecer patrones y fallback.'),
          bullet('Falta de credenciales: mantener plan básico y avisar al usuario.'),
          bullet('CORS y seguridad: limitar orígenes y validar entradas.'),

          heading('Conclusiones', HeadingLevel.HEADING_2),
          para('El enfoque conversacional con parser a JSON equilibra naturalidad y estructura; la narrativa por actividad aumenta la utilidad frente a itinerarios genéricos; el diseño vítreo mejora legibilidad y percepción de calidad.'),

          heading('Trabajo futuro', HeadingLevel.HEADING_2),
          bullet('Parametrizar tono y profundidad del prompt según usuario.'),
          bullet('Ampliar recomendaciones con fuentes locales verificadas.'),
          bullet('Integrar mapas y tiempos de desplazamiento.'),

          heading('Referencias', HeadingLevel.HEADING_2),
          para('Itinerize: https://www.itinerize.es/'),
          para('Angular: https://angular.io/'),
          para('Express: https://expressjs.com/'),
          para('PostgreSQL: https://www.postgresql.org/docs/'),
          para('Open-Meteo: https://open-meteo.com/'),
          para('Glassmorphism: https://uxdesign.cc/glassmorphism-in-user-interfaces-2f4f4f9d3f28'),

          heading('Anexos', HeadingLevel.HEADING_2),
          para('Endpoints principales: /api/auth/register, /api/auth/login, /api/auth/forgot, /api/auth/reset, /api/generar-itinerario, /api/itineraries, /api/itineraries?email=..., /api/weather.'),
          para('Variables de entorno (sin valores): PORT, USE_DB, CORS_ORIGIN, PGUSER, PGPASSWORD, PGDATABASE, PGHOST, PGPORT, GROQ_API_KEY, GROQ_MODEL, APP_URL, EMAIL_*. No incluir secretos en documentación pública.'),
        ],
      },
    ],
  });

  const outDir = path.join(process.cwd(), 'docs');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'trabajo_de_grado.docx');
  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buffer);
  console.log('Documento generado:', outPath);
}

main().catch(err => { console.error('Error generando DOCX:', err); process.exit(1); });