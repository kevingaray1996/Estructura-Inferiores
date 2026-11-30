-- Reversión de supabase/migrations/20261129120000_medicos_vuelta_jugar.sql
--
-- Borra las columnas fase_retorno, fecha_fase e impide_jugar de public.fichas_medicas y su restricción.
-- El resto de cada registro (zona, tipo, estado, fechas, observaciones) no se toca.
-- Un único bloque DO (todo o nada); correr como postgres en el editor SQL de Supabase.
-- Si ya hay etapas cargadas o registros marcados como «impide jugar», NO corre (para no perderlos). Para seguir
-- igual, cambiar v_borrar_datos a true.

DO $revertir_medicos_vuelta_jugar$
DECLARE
  v_borrar_datos constant boolean := false;
  v_usados bigint := 0;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;
  IF to_regclass('seguridad_privado.respaldo_medicos_vuelta_jugar') IS NULL THEN
    RAISE EXCEPTION 'No hay respaldo (seguridad_privado.respaldo_medicos_vuelta_jugar): la migración no está aplicada. No se tocó nada.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fichas_medicas'
       AND column_name IN ('fase_retorno', 'fecha_fase', 'impide_jugar')) = 3 THEN
    EXECUTE 'SELECT count(*) FROM public.fichas_medicas WHERE fase_retorno IS NOT NULL OR impide_jugar' INTO v_usados;
  END IF;
  IF v_usados > 0 AND NOT v_borrar_datos THEN
    RAISE EXCEPTION 'Hay % registros con etapa de vuelta a jugar o marcados como «impide jugar». No se tocó nada (cambiar v_borrar_datos a true para borrarlos igual).', v_usados;
  END IF;

  ALTER TABLE public.fichas_medicas DROP CONSTRAINT IF EXISTS ficha_vuelta_jugar_coherente;
  ALTER TABLE public.fichas_medicas DROP COLUMN IF EXISTS fase_retorno, DROP COLUMN IF EXISTS fecha_fase, DROP COLUMN IF EXISTS impide_jugar;
  DROP TABLE seguridad_privado.respaldo_medicos_vuelta_jugar;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fichas_medicas'
              AND column_name IN ('fase_retorno', 'fecha_fase', 'impide_jugar')) THEN
    RAISE EXCEPTION 'La reversión no quedó completa. Se deshizo todo.';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: se revirtió la vuelta a jugar por etapas.';
END
$revertir_medicos_vuelta_jugar$;
