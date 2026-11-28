-- Verificación (solo lectura) de supabase/migrations/20261128120000_compartir_playlists.sql
-- Correr en el editor SQL de Supabase después de la migración. Si algo no está bien, frena con un mensaje claro.
-- No modifica nada.

DO $verificar_compartir_playlists$
DECLARE
  v_mal text;
  t text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  FOREACH t IN ARRAY ARRAY['analisis_asignaciones', 'analisis_asignacion_jugadoras', 'analisis_asignacion_vistas'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'Falta la tabla %.', t; END IF;
    IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'La tabla % no tiene la seguridad por filas activada y forzada.', t;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t
                    AND policyname = 'sin_cuentas_jugadoras' AND permissive = 'RESTRICTIVE') THEN
      RAISE EXCEPTION 'Falta la red sin_cuentas_jugadoras en %.', t;
    END IF;
    IF has_table_privilege('anon', 'public.' || t, 'SELECT') OR has_table_privilege('anon', 'public.' || t, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || t, 'INSERT') OR has_table_privilege('authenticated', 'public.' || t, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'La tabla % deja escribir directo o leer a anon.', t;
    END IF;
  END LOOP;
  SELECT string_agg(tablename || '.' || policyname, ', ') INTO v_mal FROM pg_policies
   WHERE schemaname = 'public' AND tablename IN ('analisis_asignaciones', 'analisis_asignacion_jugadoras', 'analisis_asignacion_vistas')
     AND permissive = 'PERMISSIVE' AND cmd <> 'SELECT';
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Reglas de escritura que no deberían estar: %.', v_mal; END IF;

  -- Las tablas de Análisis de siempre siguen cerradas para las cuentas de jugadoras.
  SELECT string_agg(c.relname, ', ') INTO v_mal FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname LIKE 'analisis\_%'
     AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname
                      AND p.policyname = 'sin_cuentas_jugadoras' AND p.permissive = 'RESTRICTIVE');
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Tablas de Análisis sin la red sin_cuentas_jugadoras: %.', v_mal; END IF;

  -- Funciones: SECURITY DEFINER, sin anon; la del recordatorio, solo postgres.
  SELECT string_agg(p.proname, ', ') INTO v_mal FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('analisis_compartir_playlist', 'analisis_cerrar_asignacion',
         'analisis_seguimiento_playlist', 'portal_videos', 'portal_video', 'portal_video_visto')
     AND (NOT p.prosecdef OR has_function_privilege('anon', p.oid, 'EXECUTE'));
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Funciones sin SECURITY DEFINER o con permiso para anon: %.', v_mal; END IF;
  IF (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('analisis_compartir_playlist',
        'analisis_cerrar_asignacion', 'analisis_seguimiento_playlist', 'portal_videos', 'portal_video', 'portal_video_visto')) <> 6 THEN
    RAISE EXCEPTION 'Faltan funciones de compartir playlists.';
  END IF;
  IF has_function_privilege('authenticated', 'analisis_privado.recordar_videos()', 'EXECUTE') THEN
    RAISE EXCEPTION 'La función del recordatorio la puede correr cualquiera.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'videos-recordatorio' AND j.command = 'SELECT analisis_privado.recordar_videos()') THEN
    RAISE EXCEPTION 'Falta la tarea de pg_cron videos-recordatorio.';
  END IF;

  -- Datos: la categoría de cada asignación es la de su playlist.
  SELECT string_agg(a.id::text, ', ') INTO v_mal FROM public.analisis_asignaciones a
    JOIN public.analisis_playlists p ON p.id = a.playlist_id WHERE p.categoria_id <> a.categoria_id;
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Asignaciones con otra categoría que su playlist: %.', v_mal; END IF;
  RAISE NOTICE 'Verificación OK: compartir playlists con jugadoras.';
END
$verificar_compartir_playlists$;

-- Resumen (solo lectura): asignaciones vigentes y vistas.
SELECT 'asignaciones vigentes' AS que, count(*)::text AS cuanto FROM public.analisis_asignaciones WHERE cerrada_en IS NULL AND vence_en > now()
UNION ALL SELECT 'asignaciones en total', count(*)::text FROM public.analisis_asignaciones
UNION ALL SELECT 'clips vistos (filas)', count(*)::text FROM public.analisis_asignacion_vistas
UNION ALL SELECT 'tarea de cron', coalesce((SELECT schedule || ' · ' || command FROM cron.job WHERE jobname = 'videos-recordatorio'), 'falta');
