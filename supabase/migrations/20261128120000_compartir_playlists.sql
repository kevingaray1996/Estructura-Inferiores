-- Análisis · Etapa 6: compartir playlists con las jugadoras (asignaciones con vencimiento, seguimiento y avisos).
-- Diseño: docs/analisis-etapa6.md
--
-- Qué cambia (NO modifica ni mueve datos existentes: solo crea tablas, funciones y una tarea de pg_cron nuevas):
--   a) public.analisis_asignaciones: cada vez que se comparte una playlist (foto de sus clips, mensaje, vencimiento,
--      si muestra las notas y si manda el recordatorio).
--   b) public.analisis_asignacion_jugadoras: a quién va (jugadoras de la categoría de la playlist).
--   c) public.analisis_asignacion_vistas: qué clip vio cada jugadora (primera y última vez, cuántas veces).
--      Las tres: RLS forzado, nada para anon, authenticated solo LEE (quien puede ver las playlists de esa categoría)
--      y la red RESTRICTIVE «sin_cuentas_jugadoras». Nadie escribe directo: todo va por las funciones.
--   d) Funciones del cuerpo técnico (escribir: solo puede_administrar_analisis()):
--      analisis_compartir_playlist, analisis_cerrar_asignacion; leer: analisis_seguimiento_playlist.
--   e) Funciones de la jugadora (SECURITY DEFINER; la identidad sale de su cuenta, nunca de un parámetro; solo
--      asignaciones suyas, vigentes y no cerradas): portal_videos, portal_video, portal_video_visto.
--   f) Aviso push al compartir (cola de avisos existente, tipo «manual») y recordatorio un día antes de vencer a las
--      que no vieron nada: tarea de pg_cron «videos-recordatorio» (cada hora, minuto 7).
-- Las tablas de Análisis que ya existen no cambian: siguen cerradas para las cuentas de jugadoras.
--
-- Un único bloque DO (todo o nada; correr como postgres en el editor SQL de Supabase). Espera como máximo 5 s por
-- cada bloqueo; si algo está ocupado, aborta sin aplicar nada y se vuelve a correr.
-- Reversión: supabase/rollback/20261128120000_compartir_playlists.sql
-- Verificación posterior (solo lectura): supabase/verification/20261128_compartir_playlists.sql

DO $compartir_playlists$
DECLARE
  v_jobid bigint;
  v_mal text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;

  -- 1) Requisitos.
  IF to_regclass('public.analisis_playlists') IS NULL OR to_regclass('public.analisis_playlist_clips') IS NULL
     OR to_regclass('public.analisis_dibujos') IS NULL OR to_regclass('public.avisos_envios') IS NULL
     OR to_regclass('public.jugadores') IS NULL
     OR to_regnamespace('seguridad_privado') IS NULL OR to_regnamespace('analisis_privado') IS NULL
     OR to_regprocedure('portal_privado.es_cuenta_jugadora()') IS NULL
     OR to_regprocedure('portal_privado.jugadora_activa()') IS NULL
     OR to_regprocedure('public.puede_administrar_analisis()') IS NULL
     OR to_regprocedure('public.puede_consultar_playlist(uuid)') IS NULL
     OR to_regprocedure('public.mi_rol()') IS NULL THEN
    RAISE EXCEPTION 'Faltan requisitos (playlists de la etapa 2, dibujos de la etapa 4, cuentas de jugadoras, avisos o esquemas privados). No se tocó nada.';
  END IF;
  IF to_regprocedure('cron.schedule(text,text,text)') IS NULL OR to_regclass('cron.job') IS NULL THEN
    RAISE EXCEPTION 'Falta pg_cron (cron.schedule). No se tocó nada.';
  END IF;
  IF to_regclass('public.analisis_asignaciones') IS NOT NULL OR to_regclass('seguridad_privado.respaldo_compartir_playlists') IS NOT NULL
     OR EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'videos-recordatorio') THEN
    RAISE EXCEPTION 'Ya está aplicada (existe la tabla, el respaldo o la tarea videos-recordatorio). No se tocó nada.';
  END IF;

  -- 2) Respaldo: lo que se crea (para la reversión).
  CREATE TABLE seguridad_privado.respaldo_compartir_playlists (tipo text NOT NULL, nombre text NOT NULL, detalle text, PRIMARY KEY (tipo, nombre));
  REVOKE ALL ON seguridad_privado.respaldo_compartir_playlists FROM PUBLIC, anon, authenticated;
  INSERT INTO seguridad_privado.respaldo_compartir_playlists (tipo, nombre) VALUES
    ('tabla', 'public.analisis_asignaciones'), ('tabla', 'public.analisis_asignacion_jugadoras'), ('tabla', 'public.analisis_asignacion_vistas'),
    ('funcion', 'public.analisis_compartir_playlist'), ('funcion', 'public.analisis_cerrar_asignacion'),
    ('funcion', 'public.analisis_seguimiento_playlist'), ('funcion', 'public.portal_videos'), ('funcion', 'public.portal_video'),
    ('funcion', 'public.portal_video_visto'), ('funcion', 'analisis_privado.recordar_videos');

  -- 3) Tablas.
  CREATE TABLE public.analisis_asignaciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    playlist_id uuid NOT NULL REFERENCES public.analisis_playlists(id) ON DELETE CASCADE,
    categoria_id uuid NOT NULL REFERENCES public.categorias(id) ON DELETE CASCADE,
    nombre text NOT NULL,
    mensaje text,
    mostrar_notas boolean NOT NULL DEFAULT false,
    vence_en timestamptz NOT NULL,
    recordar boolean NOT NULL DEFAULT true,
    recordado_en timestamptz,
    cerrada_en timestamptz,
    clips jsonb NOT NULL,
    creado_por uuid,
    creado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT asignaciones_nombre_check CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80),
    CONSTRAINT asignaciones_mensaje_check CHECK (mensaje IS NULL OR char_length(mensaje) BETWEEN 1 AND 200),
    CONSTRAINT asignaciones_clips_check CHECK (jsonb_typeof(clips) = 'array' AND jsonb_array_length(clips) BETWEEN 1 AND 200
                                               AND octet_length(clips::text) <= 400000)
  );
  COMMENT ON TABLE public.analisis_asignaciones IS
    'Análisis: playlist compartida con jugadoras (foto de los clips al compartir, mensaje y vencimiento). docs/analisis-etapa6.md';
  CREATE INDEX analisis_asignaciones_playlist_idx ON public.analisis_asignaciones (playlist_id, creado_en DESC);
  CREATE INDEX analisis_asignaciones_vence_idx ON public.analisis_asignaciones (vence_en) WHERE cerrada_en IS NULL;

  CREATE TABLE public.analisis_asignacion_jugadoras (
    asignacion_id uuid NOT NULL REFERENCES public.analisis_asignaciones(id) ON DELETE CASCADE,
    jugador_id uuid NOT NULL REFERENCES public.jugadores(id) ON DELETE CASCADE,
    PRIMARY KEY (asignacion_id, jugador_id)
  );
  COMMENT ON TABLE public.analisis_asignacion_jugadoras IS 'Análisis: jugadoras a las que va cada playlist compartida.';
  CREATE INDEX analisis_asignacion_jugadoras_jugador_idx ON public.analisis_asignacion_jugadoras (jugador_id);

  CREATE TABLE public.analisis_asignacion_vistas (
    asignacion_id uuid NOT NULL,
    jugador_id uuid NOT NULL,
    clip_id uuid NOT NULL,
    primera timestamptz NOT NULL DEFAULT now(),
    ultima timestamptz NOT NULL DEFAULT now(),
    veces integer NOT NULL DEFAULT 1 CHECK (veces >= 1),
    PRIMARY KEY (asignacion_id, jugador_id, clip_id),
    FOREIGN KEY (asignacion_id, jugador_id) REFERENCES public.analisis_asignacion_jugadoras (asignacion_id, jugador_id) ON DELETE CASCADE
  );
  COMMENT ON TABLE public.analisis_asignacion_vistas IS 'Análisis: qué clip de una playlist compartida vio cada jugadora (solo la anota portal_video_visto).';

  -- 4) Seguridad: RLS forzado, nada para anon, authenticated solo lee (quien ve las playlists de esa categoría),
  --    red RESTRICTIVE para las cuentas de jugadoras. Nadie escribe directo.
  ALTER TABLE public.analisis_asignaciones ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.analisis_asignaciones FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.analisis_asignacion_jugadoras ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.analisis_asignacion_jugadoras FORCE ROW LEVEL SECURITY;
  ALTER TABLE public.analisis_asignacion_vistas ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.analisis_asignacion_vistas FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON TABLE public.analisis_asignaciones, public.analisis_asignacion_jugadoras, public.analisis_asignacion_vistas FROM PUBLIC, anon, authenticated;
  GRANT SELECT ON TABLE public.analisis_asignaciones, public.analisis_asignacion_jugadoras, public.analisis_asignacion_vistas TO authenticated;
  GRANT ALL ON TABLE public.analisis_asignaciones, public.analisis_asignacion_jugadoras, public.analisis_asignacion_vistas TO service_role;

  CREATE POLICY asignaciones_lectura ON public.analisis_asignaciones AS PERMISSIVE FOR SELECT TO authenticated
    USING (public.puede_consultar_playlist(categoria_id));
  CREATE POLICY sin_cuentas_jugadoras ON public.analisis_asignaciones AS RESTRICTIVE FOR ALL TO authenticated
    USING (NOT (SELECT portal_privado.es_cuenta_jugadora())) WITH CHECK (NOT (SELECT portal_privado.es_cuenta_jugadora()));
  CREATE POLICY asignacion_jugadoras_lectura ON public.analisis_asignacion_jugadoras AS PERMISSIVE FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.analisis_asignaciones a WHERE a.id = analisis_asignacion_jugadoras.asignacion_id));
  CREATE POLICY sin_cuentas_jugadoras ON public.analisis_asignacion_jugadoras AS RESTRICTIVE FOR ALL TO authenticated
    USING (NOT (SELECT portal_privado.es_cuenta_jugadora())) WITH CHECK (NOT (SELECT portal_privado.es_cuenta_jugadora()));
  CREATE POLICY asignacion_vistas_lectura ON public.analisis_asignacion_vistas AS PERMISSIVE FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.analisis_asignaciones a WHERE a.id = analisis_asignacion_vistas.asignacion_id));
  CREATE POLICY sin_cuentas_jugadoras ON public.analisis_asignacion_vistas AS RESTRICTIVE FOR ALL TO authenticated
    USING (NOT (SELECT portal_privado.es_cuenta_jugadora())) WITH CHECK (NOT (SELECT portal_privado.es_cuenta_jugadora()));

  -- 5) Cuerpo técnico: compartir (solo puede_administrar_analisis()).
  -- p_clips: [{ id (clip de la playlist), video_id, inicio, fin, etiqueta, partido, minuto }] en el orden a mostrar.
  -- La acción, el espejo, la nota y «con dibujos» los toma la base de la playlist (no los manda la pantalla).
  CREATE FUNCTION public.analisis_compartir_playlist(p_playlist_id uuid, p_jugadoras uuid[], p_vence_en timestamptz,
      p_mensaje text, p_mostrar_notas boolean, p_recordar boolean, p_clips jsonb)
   RETURNS uuid
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE
    v_playlist public.analisis_playlists%ROWTYPE;
    v_jugadoras uuid[];
    v_mensaje text := nullif(btrim(coalesce(p_mensaje, ''), E' \t\r\n'), '');
    v_clips jsonb;
    v_id uuid;
  BEGIN
    IF auth.uid() IS NULL OR portal_privado.es_cuenta_jugadora() OR NOT coalesce(public.puede_administrar_analisis(), false) THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_playlist FROM public.analisis_playlists p WHERE p.id = p_playlist_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'playlist_invalida' USING ERRCODE = '22023'; END IF;

    SELECT array_agg(DISTINCT x ORDER BY x) INTO v_jugadoras FROM unnest(coalesce(p_jugadoras, '{}'::uuid[])) x WHERE x IS NOT NULL;
    IF v_jugadoras IS NULL OR cardinality(v_jugadoras) > 200
       OR EXISTS (SELECT 1 FROM unnest(v_jugadoras) x
                   WHERE NOT EXISTS (SELECT 1 FROM public.jugadores j WHERE j.id = x AND j.categoria_id = v_playlist.categoria_id)) THEN
      RAISE EXCEPTION 'jugadoras_invalidas' USING ERRCODE = '22023';
    END IF;
    IF p_vence_en IS NULL OR p_vence_en <= now() + interval '1 minute' OR p_vence_en > now() + interval '61 days' THEN
      RAISE EXCEPTION 'vencimiento_invalido' USING ERRCODE = '22023';
    END IF;
    IF v_mensaje IS NOT NULL AND char_length(v_mensaje) > 200 THEN
      RAISE EXCEPTION 'mensaje_invalido' USING ERRCODE = '22023';
    END IF;

    -- Clips: forma válida, de esta playlist y sin repetir.
    IF p_clips IS NULL OR jsonb_typeof(p_clips) <> 'array' OR jsonb_array_length(p_clips) NOT BETWEEN 1 AND 200
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_clips) x
                   WHERE CASE WHEN jsonb_typeof(x) <> 'object' THEN true
                              WHEN coalesce(x->>'video_id', '') !~ '^[A-Za-z0-9_-]{11}$' THEN true
                              WHEN jsonb_typeof(x->'inicio') IS DISTINCT FROM 'number' OR jsonb_typeof(x->'fin') IS DISTINCT FROM 'number' THEN true
                              ELSE (x->>'inicio')::numeric < 0 OR (x->>'fin')::numeric <= (x->>'inicio')::numeric
                                   OR (x->>'fin')::numeric - (x->>'inicio')::numeric > 600 END)
       OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_clips) x) <> jsonb_array_length(p_clips)
       OR (SELECT count(*) FROM jsonb_array_elements(p_clips) x
             JOIN public.analisis_playlist_clips pc ON pc.id::text = x->>'id' AND pc.playlist_id = p_playlist_id) <> jsonb_array_length(p_clips) THEN
      RAISE EXCEPTION 'clips_invalidos' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_agg(jsonb_build_object(
             'id', pc.id, 'evento_id', pc.evento_id, 'espejo', pc.espejo, 'video_id', t.x->>'video_id',
             'inicio', round((t.x->>'inicio')::numeric, 3), 'fin', round((t.x->>'fin')::numeric, 3),
             'etiqueta', left(coalesce(t.x->>'etiqueta', ''), 60), 'partido', left(coalesce(t.x->>'partido', ''), 120),
             'minuto', left(coalesce(t.x->>'minuto', ''), 20), 'nota', pc.nota, 'con_dibujos', pc.con_dibujos) ORDER BY t.n)
      INTO v_clips
      FROM jsonb_array_elements(p_clips) WITH ORDINALITY AS t(x, n)
      JOIN public.analisis_playlist_clips pc ON pc.id::text = t.x->>'id' AND pc.playlist_id = p_playlist_id;

    INSERT INTO public.analisis_asignaciones (playlist_id, categoria_id, nombre, mensaje, mostrar_notas, vence_en, recordar, clips, creado_por)
    VALUES (v_playlist.id, v_playlist.categoria_id, v_playlist.nombre, v_mensaje, coalesce(p_mostrar_notas, false), p_vence_en,
            coalesce(p_recordar, true), v_clips, auth.uid())
    RETURNING id INTO v_id;
    INSERT INTO public.analisis_asignacion_jugadoras (asignacion_id, jugador_id) SELECT v_id, x FROM unnest(v_jugadoras) x;

    -- Aviso push (cola de avisos existente; respeta la preferencia «Mensajes» de cada jugadora).
    INSERT INTO public.avisos_envios (tipo, categoria_id, fecha, jugadoras, texto, enviado_por, rol_remitente)
    VALUES ('manual', v_playlist.categoria_id, (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, v_jugadoras,
            left('Video nuevo del cuerpo técnico: ' || v_playlist.nombre, 140), auth.uid(), public.mi_rol());
    RETURN v_id;
  END $f$;

  CREATE FUNCTION public.analisis_cerrar_asignacion(p_id uuid)
   RETURNS void
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  BEGIN
    IF auth.uid() IS NULL OR portal_privado.es_cuenta_jugadora() OR NOT coalesce(public.puede_administrar_analisis(), false) THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.analisis_asignaciones a WHERE a.id = p_id) THEN
      RAISE EXCEPTION 'asignacion_invalida' USING ERRCODE = '22023';
    END IF;
    UPDATE public.analisis_asignaciones SET cerrada_en = now() WHERE id = p_id AND cerrada_en IS NULL;
  END $f$;

  -- Seguimiento: por asignación y por jugadora, si la vio, cuántos clips y cuándo.
  CREATE FUNCTION public.analisis_seguimiento_playlist(p_playlist_id uuid)
   RETURNS jsonb
   LANGUAGE plpgsql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_categoria uuid; v_salida jsonb;
  BEGIN
    SELECT p.categoria_id INTO v_categoria FROM public.analisis_playlists p WHERE p.id = p_playlist_id;
    IF auth.uid() IS NULL OR portal_privado.es_cuenta_jugadora() OR v_categoria IS NULL OR NOT public.puede_consultar_playlist(v_categoria) THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'id', a.id, 'creado_en', a.creado_en, 'vence_en', a.vence_en, 'cerrada_en', a.cerrada_en,
             'vigente', a.cerrada_en IS NULL AND a.vence_en > now(), 'mensaje', a.mensaje, 'mostrar_notas', a.mostrar_notas,
             'total', jsonb_array_length(a.clips),
             'jugadoras', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                              'id', j.id, 'nombre', j.nombre, 'apellido', j.apellido,
                              'vistos', (SELECT count(*) FROM public.analisis_asignacion_vistas v
                                          WHERE v.asignacion_id = a.id AND v.jugador_id = j.id),
                              'ultima', (SELECT max(v.ultima) FROM public.analisis_asignacion_vistas v
                                          WHERE v.asignacion_id = a.id AND v.jugador_id = j.id))
                            ORDER BY j.apellido, j.nombre), '[]'::jsonb)
                             FROM public.analisis_asignacion_jugadoras aj JOIN public.jugadores j ON j.id = aj.jugador_id
                            WHERE aj.asignacion_id = a.id))
           ORDER BY a.creado_en DESC), '[]'::jsonb)
      INTO v_salida
      FROM public.analisis_asignaciones a
     WHERE a.playlist_id = p_playlist_id;
    RETURN v_salida;
  END $f$;

  -- 6) Jugadora: solo lo suyo, vigente y no cerrado. La identidad sale de su cuenta (jugadora_activa).
  CREATE FUNCTION public.portal_videos()
   RETURNS jsonb
   LANGUAGE plpgsql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_id uuid := portal_privado.jugadora_activa(); v_salida jsonb;
  BEGIN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'id', a.id, 'nombre', a.nombre, 'mensaje', a.mensaje, 'vence_en', a.vence_en,
             'clips', jsonb_array_length(a.clips),
             'vistos', (SELECT count(*) FROM public.analisis_asignacion_vistas v WHERE v.asignacion_id = a.id AND v.jugador_id = v_id))
           ORDER BY a.vence_en, a.creado_en), '[]'::jsonb)
      INTO v_salida
      FROM public.analisis_asignaciones a
      JOIN public.analisis_asignacion_jugadoras aj ON aj.asignacion_id = a.id AND aj.jugador_id = v_id
     WHERE a.cerrada_en IS NULL AND a.vence_en > now();
    RETURN v_salida;
  END $f$;

  CREATE FUNCTION public.portal_video(p_id uuid)
   RETURNS jsonb
   LANGUAGE plpgsql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE
    v_id uuid := portal_privado.jugadora_activa();
    v_a public.analisis_asignaciones%ROWTYPE;
    v_marca text;
    v_clips jsonb;
  BEGIN
    SELECT a.* INTO v_a FROM public.analisis_asignaciones a
      JOIN public.analisis_asignacion_jugadoras aj ON aj.asignacion_id = a.id AND aj.jugador_id = v_id
     WHERE a.id = p_id AND a.cerrada_en IS NULL AND a.vence_en > now();
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este video ya no está disponible.' USING ERRCODE = 'P0002';
    END IF;
    SELECT btrim(j.nombre) || coalesce(' ' || left(btrim(j.apellido), 1) || '.', '') INTO v_marca FROM public.jugadores j WHERE j.id = v_id;
    -- Por clip: lo necesario para reproducirlo. La nota, solo si se activó; los dibujos, solo si el clip va con dibujos.
    SELECT coalesce(jsonb_agg(
             jsonb_build_object('id', t.c->>'id', 'video_id', t.c->>'video_id', 'inicio', t.c->'inicio', 'fin', t.c->'fin',
               'rotulo', concat_ws(' · ', nullif(t.c->>'etiqueta', ''), nullif(t.c->>'partido', ''), nullif(t.c->>'minuto', '')))
             || CASE WHEN v_a.mostrar_notas AND nullif(btrim(coalesce(t.c->>'nota', '')), '') IS NOT NULL
                     THEN jsonb_build_object('nota', t.c->>'nota') ELSE '{}'::jsonb END
             || coalesce((SELECT jsonb_build_object('dibujo', d.datos) FROM public.analisis_dibujos d
                           WHERE coalesce((t.c->>'con_dibujos')::boolean, true)
                             AND d.evento_id::text = t.c->>'evento_id' AND d.espejo = coalesce((t.c->>'espejo')::boolean, false)), '{}'::jsonb)
           ORDER BY t.n), '[]'::jsonb)
      INTO v_clips
      FROM jsonb_array_elements(v_a.clips) WITH ORDINALITY AS t(c, n);
    RETURN jsonb_build_object('id', v_a.id, 'nombre', v_a.nombre, 'mensaje', v_a.mensaje, 'vence_en', v_a.vence_en,
                              'marca', coalesce(v_marca, ''), 'clips', v_clips);
  END $f$;

  CREATE FUNCTION public.portal_video_visto(p_id uuid, p_clip uuid)
   RETURNS void
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_id uuid := portal_privado.jugadora_activa();
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.analisis_asignaciones a
                     JOIN public.analisis_asignacion_jugadoras aj ON aj.asignacion_id = a.id AND aj.jugador_id = v_id
                    WHERE a.id = p_id AND a.cerrada_en IS NULL AND a.vence_en > now()
                      AND EXISTS (SELECT 1 FROM jsonb_array_elements(a.clips) c WHERE c->>'id' = p_clip::text)) THEN
      RAISE EXCEPTION 'Este video ya no está disponible.' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.analisis_asignacion_vistas (asignacion_id, jugador_id, clip_id) VALUES (p_id, v_id, p_clip)
    ON CONFLICT (asignacion_id, jugador_id, clip_id)
      DO UPDATE SET ultima = now(), veces = least(public.analisis_asignacion_vistas.veces + 1, 100000);
  END $f$;

  -- 7) Recordatorio: un día antes de vencer, a las que no vieron ningún clip (una sola vez por asignación).
  CREATE FUNCTION analisis_privado.recordar_videos()
   RETURNS integer
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE r record; v_sin uuid[]; n integer := 0;
  BEGIN
    FOR r IN SELECT a.id, a.categoria_id, a.nombre FROM public.analisis_asignaciones a
              WHERE a.recordar AND a.recordado_en IS NULL AND a.cerrada_en IS NULL
                AND a.vence_en > now() AND a.vence_en <= now() + interval '24 hours'
              ORDER BY a.vence_en FOR UPDATE SKIP LOCKED LOOP
      SELECT array_agg(aj.jugador_id ORDER BY aj.jugador_id) INTO v_sin
        FROM public.analisis_asignacion_jugadoras aj
        JOIN public.jugadores j ON j.id = aj.jugador_id AND j.categoria_id = r.categoria_id
       WHERE aj.asignacion_id = r.id
         AND NOT EXISTS (SELECT 1 FROM public.analisis_asignacion_vistas v WHERE v.asignacion_id = r.id AND v.jugador_id = aj.jugador_id);
      IF v_sin IS NOT NULL THEN
        INSERT INTO public.avisos_envios (tipo, categoria_id, fecha, jugadoras, texto, enviado_por, rol_remitente)
        VALUES ('manual', r.categoria_id, (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, v_sin,
                left('Tu video «' || r.nombre || '» vence mañana. Miralo antes.', 140), NULL, NULL);
        n := n + 1;
      END IF;
      UPDATE public.analisis_asignaciones SET recordado_en = now() WHERE id = r.id;
    END LOOP;
    RETURN n;
  END $f$;

  -- Permisos de las funciones.
  REVOKE ALL ON FUNCTION public.analisis_compartir_playlist(uuid, uuid[], timestamptz, text, boolean, boolean, jsonb),
    public.analisis_cerrar_asignacion(uuid), public.analisis_seguimiento_playlist(uuid),
    public.portal_videos(), public.portal_video(uuid), public.portal_video_visto(uuid, uuid) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.analisis_compartir_playlist(uuid, uuid[], timestamptz, text, boolean, boolean, jsonb),
    public.analisis_cerrar_asignacion(uuid), public.analisis_seguimiento_playlist(uuid),
    public.portal_videos(), public.portal_video(uuid), public.portal_video_visto(uuid, uuid) TO authenticated;
  REVOKE ALL ON FUNCTION analisis_privado.recordar_videos() FROM PUBLIC, anon, authenticated, service_role;

  -- 8) Tarea de pg_cron: cada hora, minuto 7.
  v_jobid := cron.schedule('videos-recordatorio', '7 * * * *', 'SELECT analisis_privado.recordar_videos()');
  INSERT INTO seguridad_privado.respaldo_compartir_playlists (tipo, nombre, detalle) VALUES ('cron', 'videos-recordatorio', v_jobid::text);

  -- 9) Verificación.
  IF EXISTS (SELECT 1 FROM pg_class WHERE oid IN ('public.analisis_asignaciones'::regclass, 'public.analisis_asignacion_jugadoras'::regclass,
                                                   'public.analisis_asignacion_vistas'::regclass) AND NOT (relrowsecurity AND relforcerowsecurity))
     OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
           AND tablename IN ('analisis_asignaciones', 'analisis_asignacion_jugadoras', 'analisis_asignacion_vistas')
           AND policyname = 'sin_cuentas_jugadoras' AND permissive = 'RESTRICTIVE') <> 3
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                 AND tablename IN ('analisis_asignaciones', 'analisis_asignacion_jugadoras', 'analisis_asignacion_vistas')
                 AND permissive = 'PERMISSIVE' AND cmd <> 'SELECT')
     OR has_table_privilege('anon', 'public.analisis_asignaciones', 'SELECT')
     OR has_table_privilege('authenticated', 'public.analisis_asignaciones', 'INSERT')
     OR has_table_privilege('authenticated', 'public.analisis_asignacion_vistas', 'INSERT')
     OR has_function_privilege('anon', 'public.portal_video(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'analisis_privado.recordar_videos()', 'EXECUTE') THEN
    RAISE EXCEPTION 'La seguridad de lo nuevo no quedó como se esperaba. Se deshizo todo.';
  END IF;
  SELECT string_agg(p.proname, ', ') INTO v_mal FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('analisis_compartir_playlist', 'analisis_cerrar_asignacion',
         'analisis_seguimiento_playlist', 'portal_videos', 'portal_video', 'portal_video_visto') AND NOT p.prosecdef;
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Funciones sin SECURITY DEFINER: %. Se deshizo todo.', v_mal; END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'videos-recordatorio' AND j.command = 'SELECT analisis_privado.recordar_videos()') THEN
    RAISE EXCEPTION 'La tarea videos-recordatorio no quedó agendada. Se deshizo todo.';
  END IF;

  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: compartir playlists con jugadoras (tablas, funciones, avisos y recordatorio).';
END
$compartir_playlists$;
