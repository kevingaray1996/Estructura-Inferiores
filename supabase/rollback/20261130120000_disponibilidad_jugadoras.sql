-- Reversión de supabase/migrations/20261130120000_disponibilidad_jugadoras.sql
--
-- Borra la tabla de disponibilidad para entrenar y su función. Los jugadores, las fichas médicas y todo lo demás
-- no se tocan.
-- Un único bloque DO (todo o nada); correr como postgres en el editor SQL de Supabase.
-- Si ya hay disponibilidades cargadas, NO corre (para no perderlas). Para seguir igual, cambiar v_borrar_datos a true.

DO $revertir_disponibilidad_jugadoras$
DECLARE
  v_borrar_datos constant boolean := false;
  v_filas bigint := 0;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;
  IF to_regclass('seguridad_privado.respaldo_disponibilidad_jugadoras') IS NULL THEN
    RAISE EXCEPTION 'No hay respaldo (seguridad_privado.respaldo_disponibilidad_jugadoras): la migración no está aplicada. No se tocó nada.';
  END IF;
  IF to_regclass('public.disponibilidad_jugadoras') IS NOT NULL THEN
    SELECT count(*) INTO v_filas FROM public.disponibilidad_jugadoras;
  END IF;
  IF v_filas > 0 AND NOT v_borrar_datos THEN
    RAISE EXCEPTION 'Hay % disponibilidades cargadas. No se tocó nada (cambiar v_borrar_datos a true para borrarlas igual).', v_filas;
  END IF;

  DROP TABLE IF EXISTS public.disponibilidad_jugadoras;
  DROP FUNCTION IF EXISTS medicos_privado.sellar_disponibilidad();
  DROP TABLE seguridad_privado.respaldo_disponibilidad_jugadoras;

  IF to_regclass('public.disponibilidad_jugadoras') IS NOT NULL THEN
    RAISE EXCEPTION 'La reversión no quedó completa. Se deshizo todo.';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: se revirtió la disponibilidad para entrenar.';
END
$revertir_disponibilidad_jugadoras$;
