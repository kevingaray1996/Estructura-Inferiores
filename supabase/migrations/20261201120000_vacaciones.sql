
-- Vacaciones del club (y semanas de descanso): una pausa de Avisos de tipo «vacaciones» que también se ve en
-- Planificación y bloquea la carga de asistencia, de entrenamiento y de sesiones físicas de entrenamiento.
--
-- Qué cambia:
--   public.avisos_pausas: columna nueva «tipo» ('pausa' | 'vacaciones'). Las pausas ya cargadas cuyo motivo
--     empieza con «vacaciones» (sin importar mayúsculas) pasan a tipo 'vacaciones'; las demás quedan 'pausa'.
--   public.avisos_crear_pausa: recibe un quinto dato opcional, p_tipo (por defecto 'pausa'). Las llamadas viejas
--     siguen funcionando.
--   public.avisos_panel: cada pausa devuelve también su tipo.
--   public.vacaciones_rango(categoria, desde, hasta): NUEVA. La leen coordinación, técnico, médico y preparador
--     físico (no las cuentas de jugadoras). Devuelve las pausas de esa categoría (o de todo el club) que tocan el rango.
--   Triggers de bloqueo (los pone la base, además de la pantalla): en un día de vacaciones de la categoría de la
--     jugadora no se puede cargar, cambiar ni borrar en public.asistencias, public.entrenamiento_bloques ni
--     public.sesiones_fisicas de tipo 'entrenamiento'. Quedan libres los datos personales, médicos y de
--     estadística, y las sesiones de partido. El borrado en cascada (borrar una jugadora o una categoría) no se
--     bloquea. Quien corre SQL como postgres (sin sesión de usuario) tampoco queda bloqueado.
--   NO se modifican filas salvo la columna nueva «tipo» de avisos_pausas (ver arriba).
--
-- Un único bloque DO (todo o nada; correr como postgres en el editor SQL de Supabase). Espera como máximo 5 s por
-- tabla; si está ocupada, aborta sin aplicar nada y se vuelve a correr.
-- Reversión: supabase/rollback/20261201120000_vacaciones.sql
-- Verificación posterior (solo lectura): supabase/verification/20261201_vacaciones.sql

DO $vacaciones$
DECLARE
  v_panel text; v_crear text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;

  -- 1) Si ya está aplicada, avisa eso primero; después, los requisitos.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'avisos_pausas' AND column_name = 'tipo')
     OR to_regclass('seguridad_privado.respaldo_vacaciones') IS NOT NULL THEN
    RAISE EXCEPTION 'Ya está aplicada (existe la columna o el respaldo). No se tocó nada.';
  END IF;
  IF to_regclass('public.avisos_pausas') IS NULL OR to_regclass('public.asistencias') IS NULL
     OR to_regclass('public.entrenamiento_bloques') IS NULL OR to_regclass('public.sesiones_fisicas') IS NULL
     OR to_regnamespace('avisos_privado') IS NULL OR to_regnamespace('seguridad_privado') IS NULL
     OR to_regprocedure('public.avisos_panel()') IS NULL
     OR to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text)') IS NULL
     OR to_regclass('public.jugadores') IS NULL
     OR to_regprocedure('portal_privado.es_cuenta_jugadora()') IS NULL
     OR to_regprocedure('public.mi_rol()') IS NULL THEN
    RAISE EXCEPTION 'Faltan requisitos (avisos, asistencias, carga, esquemas privados o mi_rol). No se tocó nada.';
  END IF;

  -- 2) Respaldo: las dos funciones tal como estaban (para la reversión) y las pausas que pasan a «vacaciones».
  v_panel := pg_get_functiondef('public.avisos_panel()'::regprocedure);
  v_crear := pg_get_functiondef('public.avisos_crear_pausa(uuid, date, date, text)'::regprocedure);
  CREATE TABLE seguridad_privado.respaldo_vacaciones (clave text PRIMARY KEY, valor text NOT NULL);
  REVOKE ALL ON seguridad_privado.respaldo_vacaciones FROM PUBLIC, anon, authenticated;
  INSERT INTO seguridad_privado.respaldo_vacaciones VALUES
    ('def_avisos_panel', v_panel),
    ('def_avisos_crear_pausa', v_crear),
    ('pausas_pasadas_a_vacaciones',
       coalesce((SELECT string_agg(p.id::text, ',' ORDER BY p.id) FROM public.avisos_pausas p WHERE p.motivo ~* '^\s*vacaciones'), ''));

  -- 3) La columna.
  ALTER TABLE public.avisos_pausas ADD COLUMN tipo text NOT NULL DEFAULT 'pausa';
  ALTER TABLE public.avisos_pausas ADD CONSTRAINT avisos_pausas_tipo_check CHECK (tipo IN ('pausa', 'vacaciones'));
  UPDATE public.avisos_pausas SET tipo = 'vacaciones' WHERE motivo ~* '^\s*vacaciones';

  -- 4) Crear pausa con tipo (la firma de 4 datos se reemplaza por una de 5, el quinto opcional).
  DROP FUNCTION public.avisos_crear_pausa(uuid, date, date, text);
  CREATE FUNCTION public.avisos_crear_pausa(p_categoria_id uuid, p_desde date, p_hasta date, p_motivo text, p_tipo text DEFAULT 'pausa')
   RETURNS uuid
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_motivo text := nullif(btrim(p_motivo), ''); v_id uuid;
  BEGIN
    IF public.mi_rol() IS DISTINCT FROM 'coordinacion' THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    IF p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde OR char_length(v_motivo) > 80
       OR p_tipo IS NULL OR p_tipo NOT IN ('pausa', 'vacaciones')
       OR (p_categoria_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categorias c WHERE c.id = p_categoria_id)) THEN
      RAISE EXCEPTION 'pausa_invalida' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.avisos_pausas (categoria_id, desde, hasta, motivo, tipo, creada_por)
    VALUES (p_categoria_id, p_desde, p_hasta, v_motivo, p_tipo, auth.uid())
    RETURNING id INTO v_id;
    RETURN v_id;
  END $f$;

  -- 5) Panel de avisos: igual que antes, con el tipo de cada pausa.
  CREATE OR REPLACE FUNCTION public.avisos_panel()
   RETURNS jsonb
   LANGUAGE plpgsql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_hoy date := (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date; v_categorias jsonb; v_pausas jsonb;
  BEGIN
    IF public.mi_rol() IS DISTINCT FROM 'coordinacion' THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'categoria_id', c.id, 'nombre', c.nombre,
             'activo', coalesce(cfg.activo, false),
             'dias', coalesce(to_jsonb(cfg.dias), '[]'::jsonb),
             'hora_wellness', to_char(cfg.hora_wellness, 'HH24:MI'),
             'hora_rpe', to_char(cfg.hora_rpe, 'HH24:MI'),
             'jugadoras', (SELECT count(*) FROM public.jugadores j WHERE j.categoria_id = c.id),
             'con_avisos', (SELECT count(DISTINCT j.id) FROM public.jugadores j
                              JOIN public.cuentas_jugadoras cu ON cu.jugador_id = j.id AND cu.activa
                              JOIN public.avisos_suscripciones s ON s.jugador_id = j.id AND s.usuario_id = cu.usuario_id
                             WHERE j.categoria_id = c.id),
             'hoy', (SELECT jsonb_build_object('aplica', d.aplica, 'motivo', d.motivo) FROM avisos_privado.dia(c.id, v_hoy) d))
           ORDER BY c.orden, c.nombre), '[]'::jsonb)
      INTO v_categorias
      FROM public.categorias c LEFT JOIN public.avisos_config cfg ON cfg.categoria_id = c.id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'categoria_id', p.categoria_id, 'categoria', c.nombre,
                                                 'desde', p.desde, 'hasta', p.hasta, 'motivo', p.motivo, 'tipo', p.tipo)
                              ORDER BY p.desde, p.hasta, p.id), '[]'::jsonb)
      INTO v_pausas
      FROM public.avisos_pausas p LEFT JOIN public.categorias c ON c.id = p.categoria_id
     WHERE p.hasta >= v_hoy;
    RETURN jsonb_build_object('categorias', v_categorias, 'pausas', v_pausas);
  END $f$;

  -- 6) Lectura para todo el cuerpo técnico: pausas de una categoría (y las de todo el club) que tocan el rango.
  CREATE FUNCTION public.vacaciones_rango(p_categoria_id uuid, p_desde date, p_hasta date)
   RETURNS jsonb
   LANGUAGE plpgsql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  BEGIN
    IF public.mi_rol() IS NULL OR public.mi_rol() NOT IN ('coordinacion', 'tecnico', 'medico', 'preparador_fisico')
       OR (SELECT portal_privado.es_cuenta_jugadora()) THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    IF p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde OR p_hasta - p_desde > 800 THEN
      RAISE EXCEPTION 'rango_invalido' USING ERRCODE = '22023';
    END IF;
    RETURN coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'categoria_id', p.categoria_id, 'desde', p.desde, 'hasta', p.hasta,
                                          'motivo', p.motivo, 'tipo', p.tipo) ORDER BY p.desde, p.hasta, p.id)
        FROM public.avisos_pausas p
       WHERE (p.categoria_id IS NULL OR p.categoria_id = p_categoria_id) AND p.desde <= p_hasta AND p.hasta >= p_desde), '[]'::jsonb);
  END $f$;

  -- 7) Bloqueo del lado de la base.
  CREATE FUNCTION avisos_privado.en_vacaciones(p_categoria_id uuid, p_fecha date) RETURNS boolean
   LANGUAGE sql
   STABLE SECURITY DEFINER
   SET search_path TO ''
  AS $f$
    SELECT EXISTS (SELECT 1 FROM public.avisos_pausas p
                    WHERE p.tipo = 'vacaciones' AND (p.categoria_id IS NULL OR p.categoria_id = p_categoria_id)
                      AND p_fecha BETWEEN p.desde AND p.hasta);
  $f$;

  CREATE FUNCTION avisos_privado.bloquear_en_vacaciones() RETURNS trigger
   LANGUAGE plpgsql
   SECURITY DEFINER
   SET search_path TO ''
  AS $f$
  DECLARE v_fila jsonb; v_cat uuid;
  BEGIN
    -- Sin sesión de usuario (SQL del administrador) o borrado en cascada: no se bloquea.
    IF auth.uid() IS NULL THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    -- Se mira la fila nueva y, si cambia, también la vieja (para que no se pueda mover un dato fuera o dentro de un día bloqueado).
    FOR v_fila IN
      SELECT x.f FROM (
        SELECT CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END AS f
        UNION ALL
        SELECT CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END
      ) x WHERE x.f IS NOT NULL
    LOOP
      IF TG_TABLE_NAME = 'entrenamiento_bloques' THEN
        v_cat := (v_fila ->> 'categoria_id')::uuid;
      ELSE
        IF TG_TABLE_NAME = 'sesiones_fisicas' AND (v_fila ->> 'tipo') IS DISTINCT FROM 'entrenamiento' THEN CONTINUE; END IF;
        SELECT j.categoria_id INTO v_cat FROM public.jugadores j WHERE j.id = (v_fila ->> 'jugador_id')::uuid;
      END IF;
      IF avisos_privado.en_vacaciones(v_cat, (v_fila ->> 'fecha')::date) THEN
        RAISE EXCEPTION 'vacaciones' USING ERRCODE = '22023', HINT = 'Ese día es de vacaciones: no se carga asistencia ni entrenamiento.';
      END IF;
    END LOOP;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END $f$;

  CREATE TRIGGER bloquear_en_vacaciones BEFORE INSERT OR UPDATE OR DELETE ON public.asistencias
    FOR EACH ROW EXECUTE FUNCTION avisos_privado.bloquear_en_vacaciones();
  CREATE TRIGGER bloquear_en_vacaciones BEFORE INSERT OR UPDATE OR DELETE ON public.entrenamiento_bloques
    FOR EACH ROW EXECUTE FUNCTION avisos_privado.bloquear_en_vacaciones();
  CREATE TRIGGER bloquear_en_vacaciones BEFORE INSERT OR UPDATE OR DELETE ON public.sesiones_fisicas
    FOR EACH ROW EXECUTE FUNCTION avisos_privado.bloquear_en_vacaciones();

  -- 8) Permisos.
  REVOKE ALL ON FUNCTION avisos_privado.en_vacaciones(uuid, date), avisos_privado.bloquear_en_vacaciones(),
    public.avisos_crear_pausa(uuid, date, date, text, text), public.avisos_panel(), public.vacaciones_rango(uuid, date, date)
    FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.avisos_crear_pausa(uuid, date, date, text, text), public.avisos_panel(),
    public.vacaciones_rango(uuid, date, date) TO authenticated;

  -- 9) Verificación.
  IF (SELECT count(*) FROM pg_trigger WHERE tgname = 'bloquear_en_vacaciones' AND NOT tgisinternal) <> 3
     OR to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text)') IS NOT NULL
     OR to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text, text)') IS NULL
     OR has_function_privilege('anon', 'public.vacaciones_rango(uuid, date, date)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.vacaciones_rango(uuid, date, date)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'avisos_privado.bloquear_en_vacaciones()', 'EXECUTE')
     OR EXISTS (SELECT 1 FROM public.avisos_pausas WHERE tipo NOT IN ('pausa', 'vacaciones')) THEN
    RAISE EXCEPTION 'Algo no quedó como se esperaba. Se deshizo todo.';
  END IF;

  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: vacaciones aplicadas (columna tipo, vacaciones_rango y bloqueo en 3 tablas).';
END
$vacaciones$;
