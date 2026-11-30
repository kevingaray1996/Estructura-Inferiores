-- Médicos · Etapa 2: vuelta a jugar por etapas y días perdidos.
-- Diseño: docs/medicos-vuelta-jugar.md
--
-- Qué cambia (NO modifica ni mueve datos existentes: agrega tres columnas a public.fichas_medicas):
--   a) fase_retorno: etapa de la vuelta a jugar de un registro del mapa (reposo, kinesiologia, vuelta_parcial, alta).
--      NULL = sin etapa cargada (todos los registros que ya existen quedan así). Solo en registros del mapa
--      (con zona_corporal).
--   b) fecha_fase: desde cuándo está en esa etapa. Va junto con fase_retorno (las dos o ninguna) y no puede ser
--      anterior al inicio del registro.
--   c) impide_jugar (false por defecto, también para todos los registros que ya existen): si ese registro dejó a la
--      jugadora sin poder entrenar ni jugar. Con esto se cuentan los días perdidos.
--   La vuelta estimada usa la columna que ya existía (fecha_estimada_alta).
--   Permisos: no cambian. Las políticas, el trigger validar_ficha_corporal y las restricciones del mapa se conservan.
--
-- Un único bloque DO (todo o nada; correr como postgres en el editor SQL de Supabase). Espera como máximo 5 s por la
-- tabla; si está ocupada, aborta sin aplicar nada y se vuelve a correr.
-- Reversión: supabase/rollback/20261129120000_medicos_vuelta_jugar.sql
-- Verificación posterior (solo lectura): supabase/verification/20261129_medicos_vuelta_jugar.sql

DO $medicos_vuelta_jugar$
DECLARE
  v_filas bigint;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;

  -- 1) Requisitos.
  IF to_regclass('public.fichas_medicas') IS NULL OR to_regnamespace('seguridad_privado') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                     AND table_name = 'fichas_medicas' AND column_name = 'zona_corporal')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.fichas_medicas'::regclass AND conname = 'ficha_mapa_coherente') THEN
    RAISE EXCEPTION 'Faltan requisitos (fichas_medicas con el mapa corporal o el esquema seguridad_privado). No se tocó nada.';
  END IF;
  IF to_regclass('seguridad_privado.respaldo_medicos_vuelta_jugar') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fichas_medicas'
                 AND column_name IN ('fase_retorno', 'fecha_fase', 'impide_jugar')) THEN
    RAISE EXCEPTION 'Ya está aplicada (existe el respaldo o alguna de las columnas). No se tocó nada.';
  END IF;
  SELECT count(*) INTO v_filas FROM public.fichas_medicas;

  -- 2) Respaldo: lo que se crea (no se modifican filas, así que no hace falta copiar datos).
  CREATE TABLE seguridad_privado.respaldo_medicos_vuelta_jugar (tipo text NOT NULL, nombre text NOT NULL, PRIMARY KEY (tipo, nombre));
  REVOKE ALL ON seguridad_privado.respaldo_medicos_vuelta_jugar FROM PUBLIC, anon, authenticated;
  INSERT INTO seguridad_privado.respaldo_medicos_vuelta_jugar VALUES
    ('columna', 'public.fichas_medicas.fase_retorno'),
    ('columna', 'public.fichas_medicas.fecha_fase'),
    ('columna', 'public.fichas_medicas.impide_jugar'),
    ('restriccion', 'ficha_vuelta_jugar_coherente'),
    ('filas_antes', v_filas::text);

  -- 3) Columnas.
  ALTER TABLE public.fichas_medicas
    ADD COLUMN fase_retorno text,
    ADD COLUMN fecha_fase date,
    ADD COLUMN impide_jugar boolean NOT NULL DEFAULT false;
  ALTER TABLE public.fichas_medicas ADD CONSTRAINT ficha_vuelta_jugar_coherente CHECK (
    (fase_retorno IS NULL AND fecha_fase IS NULL)
    OR (fase_retorno IN ('reposo', 'kinesiologia', 'vuelta_parcial', 'alta') AND fecha_fase IS NOT NULL
        AND zona_corporal IS NOT NULL AND (fecha IS NULL OR fecha_fase >= fecha))
  );
  COMMENT ON COLUMN public.fichas_medicas.fase_retorno IS
    'Etapa de la vuelta a jugar (reposo | kinesiologia | vuelta_parcial | alta). NULL: sin etapa. Solo registros del mapa. No es un alta médica firmada.';
  COMMENT ON COLUMN public.fichas_medicas.fecha_fase IS 'Desde cuándo está en fase_retorno. Va junto con fase_retorno.';
  COMMENT ON COLUMN public.fichas_medicas.impide_jugar IS
    'true si este registro dejó a la jugadora sin poder entrenar ni jugar (cuenta para los días perdidos).';

  -- 4) Verificación.
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fichas_medicas'
       AND column_name IN ('fase_retorno', 'fecha_fase', 'impide_jugar')) <> 3
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.fichas_medicas'::regclass AND conname = 'ficha_vuelta_jugar_coherente')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'validar_ficha_corporal' AND tgrelid = 'public.fichas_medicas'::regclass) THEN
    RAISE EXCEPTION 'Las columnas o la restricción no quedaron como se esperaba. Se deshizo todo.';
  END IF;
  IF (SELECT count(*) FROM public.fichas_medicas) <> v_filas
     OR EXISTS (SELECT 1 FROM public.fichas_medicas WHERE fase_retorno IS NOT NULL OR fecha_fase IS NOT NULL OR impide_jugar) THEN
    RAISE EXCEPTION 'Algún registro existente cambió. Se deshizo todo.';
  END IF;
  IF has_table_privilege('anon', 'public.fichas_medicas', 'SELECT') THEN
    RAISE EXCEPTION 'anon puede leer fichas_medicas. Se deshizo todo.';
  END IF;

  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: vuelta a jugar por etapas en fichas_medicas (% registros sin cambios).', v_filas;
END
$medicos_vuelta_jugar$;
