const { pool } = require('../db/pool');

async function insertItinerary(payload, planJson) {
  const { userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, userId } = payload;
  // Construye valores de compatibilidad para posibles columnas antiguas
  const titulo = nombre || ciudad || 'Itinerario';
  const subtitulo = ciudad || null;

  // Intento 1: con usuario_id y con titulo/subtitulo
  if (typeof userId === 'number') {
    try {
      const { rows } = await pool.query(
        `INSERT INTO itinerarios (usuario_id, usuario_correo, titulo, subtitulo, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::jsonb, $11, $12, $13::jsonb)
         RETURNING id, usuario_correo as userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan, creado_en`,
        [userId, userEmail, titulo, subtitulo, nombre, ciudad, JSON.stringify(destinos || []), dias, fecha_inicio || null, JSON.stringify(intereses || []), presupuesto_usd || null, notas || null, JSON.stringify(planJson)]
      );
      return rows[0];
    } catch (err) {
      if (err && err.code !== '42703') throw err;
      // Intento 1b: con usuario_id pero sin titulo/subtitulo
      try {
        const { rows } = await pool.query(
          `INSERT INTO itinerarios (usuario_id, usuario_correo, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9, $10, $11::jsonb)
           RETURNING id, usuario_correo as userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan, creado_en`,
          [userId, userEmail, nombre, ciudad, JSON.stringify(destinos || []), dias, fecha_inicio || null, JSON.stringify(intereses || []), presupuesto_usd || null, notas || null, JSON.stringify(planJson)]
        );
        return rows[0];
      } catch (err2) {
        if (err2 && err2.code !== '42703') throw err2;
        // Si incluso 'usuario_id' no existe, caemos a intentos sin usuario_id
      }
    }
  }

  // Intento 2: sin usuario_id, con titulo/subtitulo
  try {
    const { rows } = await pool.query(
      `INSERT INTO itinerarios (usuario_correo, titulo, subtitulo, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb, $10, $11, $12::jsonb)
       RETURNING id, usuario_correo as userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan, creado_en`,
      [userEmail, titulo, subtitulo, nombre, ciudad, JSON.stringify(destinos || []), dias, fecha_inicio || null, JSON.stringify(intereses || []), presupuesto_usd || null, notas || null, JSON.stringify(planJson)]
    );
    return rows[0];
  } catch (err) {
    if (err && err.code !== '42703') throw err;
    // Intento 2b: sin usuario_id y sin titulo/subtitulo
    const { rows } = await pool.query(
      `INSERT INTO itinerarios (usuario_correo, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7::jsonb, $8, $9, $10::jsonb)
       RETURNING id, usuario_correo as userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan, creado_en`,
      [userEmail, nombre, ciudad, JSON.stringify(destinos || []), dias, fecha_inicio || null, JSON.stringify(intereses || []), presupuesto_usd || null, notas || null, JSON.stringify(planJson)]
    );
    return rows[0];
  }
}

async function listByEmail(email) {
  const { rows } = await pool.query(
    `SELECT id, usuario_correo as userEmail, nombre, ciudad, destinos, dias, fecha_inicio, intereses, presupuesto_usd, notas, plan, creado_en
     FROM itinerarios WHERE usuario_correo = $1 ORDER BY creado_en DESC`,
    [email]
  );
  return rows;
}

module.exports = { insertItinerary, listByEmail };