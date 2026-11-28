-- Reversión de supabase/migrations/20261128120000_compartir_playlists.sql
--
-- Borra lo de compartir playlists con jugadoras: la tarea de pg_cron «videos-recordatorio», las funciones y las tres
-- tablas nuevas. Las playlists, los clips, los dibujos, los avisos ya enviados y todo lo demás no se tocan.
-- Un único bloque DO (todo o nada); correr como postgres en el editor SQL de Supabase.
-- Si ya se compartió alguna playlist, NO corre (para no perder las asignaciones ni lo que vieron las jugadoras). Para
-- seguir igual, cambiar v_borrar_datos a true.

DO $revertir_compartir_playlists$
DECLARE
  v_borrar_datos constant boolean := false;
  v_asignaciones bigint := 0;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;
  IF to_regclass('seguridad_privado.respaldo_compartir_playlists') IS NULL THEN
    RAISE EXCEPTION 'No hay respaldo (seguridad_privado.respaldo_compartir_playlists): la migración no está aplicada. No se tocó nada.';
  END IF;
  IF to_regclass('public.analisis_asignaciones') IS NOT NULL THEN
    SELECT count(*) INTO v_asignaciones FROM public.analisis_asignaciones;
  END IF;
  IF v_asignaciones > 0 AND NOT v_borrar_datos THEN
    RAISE EXCEPTION 'Hay % playlists compartidas. No se tocó nada (cambiar v_borrar_datos a true para borrarlas igual).', v_asignaciones;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'videos-recordatorio') THEN
    PERFORM cron.unschedule('videos-recordatorio');
  END IF;
  DROP FUNCTION IF EXISTS public.analisis_compartir_playlist(uuid, uuid[], timestamptz, text, boolean, boolean, jsonb);
  DROP FUNCTION IF EXISTS public.analisis_cerrar_asignacion(uuid);
  DROP FUNCTION IF EXISTS public.analisis_seguimiento_playlist(uuid);
  DROP FUNCTION IF EXISTS public.portal_videos();
  DROP FUNCTION IF EXISTS public.portal_video(uuid);
  DROP FUNCTION IF EXISTS public.portal_video_visto(uuid, uuid);
  DROP FUNCTION IF EXISTS analisis_privado.recordar_videos();
  DROP TABLE IF EXISTS public.analisis_asignacion_vistas;
  DROP TABLE IF EXISTS public.analisis_asignacion_jugadoras;
  DROP TABLE IF EXISTS public.analisis_asignaciones;
  DROP TABLE seguridad_privado.respaldo_compartir_playlists;

  IF to_regclass('public.analisis_asignaciones') IS NOT NULL OR to_regprocedure('public.portal_video(uuid)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'videos-recordatorio') THEN
    RAISE EXCEPTION 'La reversión no quedó completa. Se deshizo todo.';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: se revirtió compartir playlists con jugadoras.';
END
$revertir_compartir_playlists$;
