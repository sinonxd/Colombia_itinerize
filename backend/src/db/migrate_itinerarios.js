require('dotenv').config();
const { pool } = require('./pool');

(async () => {
  try {
    await pool.query(`
      -- Crea la tabla si no existe, con una columna base para evitar conflictos de ownership
      CREATE TABLE IF NOT EXISTS itinerarios (
        id SERIAL PRIMARY KEY
      );

      -- Añade columnas faltantes de manera idempotente sin imponer NOT NULL para evitar fallos en tablas ya pobladas
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS usuario_id INTEGER;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS usuario_correo TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS nombre TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS ciudad TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS titulo TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS subtitulo TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS destinos JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS dias INTEGER;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS fecha_inicio DATE;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS intereses JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS presupuesto_usd TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS notas TEXT;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS plan JSONB;
      ALTER TABLE itinerarios ADD COLUMN IF NOT EXISTS creado_en TIMESTAMP DEFAULT NOW();

      -- Crea índice del correo del usuario si no existe
      CREATE INDEX IF NOT EXISTS idx_itinerarios_usuario ON itinerarios(usuario_correo);
      CREATE INDEX IF NOT EXISTS idx_itinerarios_usuario_id ON itinerarios(usuario_id);

      -- Intenta agregar FK a la tabla de usuarios (esquema español 'usuarios' o inglés 'users')
      DO $$ BEGIN
        BEGIN
          ALTER TABLE itinerarios ADD CONSTRAINT fk_itinerarios_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
        EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_table THEN NULL; WHEN invalid_foreign_key THEN NULL; END;
        BEGIN
          ALTER TABLE itinerarios ADD CONSTRAINT fk_itinerarios_user FOREIGN KEY (usuario_id) REFERENCES users(id) ON DELETE CASCADE;
        EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_table THEN NULL; WHEN invalid_foreign_key THEN NULL; END;
      END $$;
    `);
    console.log('Migration completed: itinerarios table is ready.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
})();