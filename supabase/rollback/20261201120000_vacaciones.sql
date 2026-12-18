
-- Reversión de supabase/migrations/20261201120000_vacaciones.sql
--
-- Saca el bloqueo de las 3 tablas, borra vacaciones_rango y la columna «tipo» de avisos_pausas, y devuelve
-- avisos_crear_pausa y avisos_panel a como estaban (desde el respaldo). Las pausas quedan, sin distinguir
-- cuáles eran «vacaciones» (la lista de las que lo eran está en seguridad_privado.respaldo_vacaciones, hasta que
-- este script borra el respaldo al terminar).
-- Un único bloque DO (todo o nada); correr como postgres en el editor SQL de Supabase.

DO $revertir_vacaciones$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;
  IF to_regclass('seguridad_privado.respaldo_vacaciones') IS NULL THEN
    RAISE EXCEPTION 'No hay respaldo (seguridad_privado.respaldo_vacaciones): la migración no está aplicada. No se tocó nada.';
  END IF;

  DROP TRIGGER IF EXISTS bloquear_en_vacaciones ON public.asistencias;
  DROP TRIGGER IF EXISTS bloquear_en_vacaciones ON public.entrenamiento_bloques;
  DROP TRIGGER IF EXISTS bloquear_en_vacaciones ON public.sesiones_fisicas;
  DROP FUNCTION IF EXISTS avisos_privado.bloquear_en_vacaciones();
  DROP FUNCTION IF EXISTS avisos_privado.en_vacaciones(uuid, date);
  DROP FUNCTION IF EXISTS public.vacaciones_rango(uuid, date, date);

  -- Las dos funciones, tal como estaban.
  DROP FUNCTION IF EXISTS public.avisos_crear_pausa(uuid, date, date, text, text);
  EXECUTE (SELECT valor FROM seguridad_privado.respaldo_vacaciones WHERE clave = 'def_avisos_crear_pausa');
  EXECUTE (SELECT valor FROM seguridad_privado.respaldo_vacaciones WHERE clave = 'def_avisos_panel');
  REVOKE ALL ON FUNCTION public.avisos_crear_pausa(uuid, date, date, text), public.avisos_panel()
    FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.avisos_crear_pausa(uuid, date, date, text), public.avisos_panel() TO authenticated;

  ALTER TABLE public.avisos_pausas DROP CONSTRAINT IF EXISTS avisos_pausas_tipo_check;
  ALTER TABLE public.avisos_pausas DROP COLUMN IF EXISTS tipo;
  DROP TABLE seguridad_privado.respaldo_vacaciones;

  IF to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text)') IS NULL
     OR to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text, text)') IS NOT NULL
     OR to_regprocedure('public.vacaciones_rango(uuid, date, date)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'avisos_pausas' AND column_name = 'tipo') THEN
    RAISE EXCEPTION 'La reversión no quedó completa. Se deshizo todo.';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: se revirtieron las vacaciones.';
END
$revertir_vacaciones$;
