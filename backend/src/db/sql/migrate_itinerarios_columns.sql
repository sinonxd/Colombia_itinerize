-- Ajuste de esquema para tabla 'itinerarios'
-- Añade columnas: usuario_id, titulo, subtitulo
-- Crea índices y agrega FK condicional hacia 'usuarios(id)' o 'users(id)'

BEGIN;

-- Asegura la existencia de la tabla base
CREATE TABLE IF NOT EXISTS itinerarios (
  id SERIAL PRIMARY KEY
);

-- Añade columnas faltantes de forma idempotente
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

-- Índices útiles
CREATE INDEX IF NOT EXISTS idx_itinerarios_usuario ON itinerarios(usuario_correo);
CREATE INDEX IF NOT EXISTS idx_itinerarios_usuario_id ON itinerarios(usuario_id);

-- Backfill seguro para evitar valores nulos en títulos si existen filas previas
UPDATE itinerarios
SET titulo = COALESCE(titulo, nombre, ciudad),
    subtitulo = COALESCE(subtitulo, ciudad)
WHERE (titulo IS NULL OR subtitulo IS NULL);

-- FK condicional: prioriza 'usuarios', sino intenta 'users'
DO $$
DECLARE
  fk_exists BOOLEAN;
  usuarios_exists BOOLEAN;
  users_exists BOOLEAN;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'fk_itinerarios_usuario'
      AND table_name = 'itinerarios'
  ) INTO fk_exists;

  IF NOT fk_exists THEN
    SELECT EXISTS(
      SELECT 1 FROM information_schema.tables WHERE table_name = 'usuarios'
    ) INTO usuarios_exists;

    IF usuarios_exists THEN
      BEGIN
        ALTER TABLE itinerarios
          ADD CONSTRAINT fk_itinerarios_usuario
          FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
              WHEN undefined_table THEN NULL;
              WHEN invalid_foreign_key THEN NULL;
      END;
    ELSE
      SELECT EXISTS(
        SELECT 1 FROM information_schema.tables WHERE table_name = 'users'
      ) INTO users_exists;

      IF users_exists THEN
        BEGIN
          ALTER TABLE itinerarios
            ADD CONSTRAINT fk_itinerarios_usuario
            FOREIGN KEY (usuario_id) REFERENCES users(id) ON DELETE CASCADE;
        EXCEPTION WHEN duplicate_object THEN NULL;
                WHEN undefined_table THEN NULL;
                WHEN invalid_foreign_key THEN NULL;
        END;
      END IF;
    END IF;
  END IF;
END $$;

COMMIT;