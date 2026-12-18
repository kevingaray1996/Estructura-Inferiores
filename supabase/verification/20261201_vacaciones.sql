-- Verificación (solo lectura) de supabase/migrations/20261201120000_vacaciones.sql
-- Correr en el editor SQL de Supabase después de la migración. Si algo no está bien, frena con un mensaje claro.
-- No modifica nada.

DO $verificar_vacaciones$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'avisos_pausas' AND column_name = 'tipo') THEN
    RAISE EXCEPTION 'Falta la columna avisos_pausas.tipo.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.avisos_pausas WHERE tipo NOT IN ('pausa', 'vacaciones')) THEN
    RAISE EXCEPTION 'Hay pausas con un tipo inválido.';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname = 'bloquear_en_vacaciones' AND NOT tgisinternal
        AND tgrelid IN ('public.asistencias'::regclass, 'public.entrenamiento_bloques'::regclass, 'public.sesiones_fisicas'::regclass)) <> 3 THEN
    RAISE EXCEPTION 'Faltan triggers de bloqueo (tienen que ser 3: asistencias, entrenamiento_bloques, sesiones_fisicas).';
  END IF;
  IF to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text, text)') IS NULL
     OR to_regprocedure('public.avisos_crear_pausa(uuid, date, date, text)') IS NOT NULL
     OR to_regprocedure('public.vacaciones_rango(uuid, date, date)') IS NULL
     OR to_regprocedure('avisos_privado.en_vacaciones(uuid, date)') IS NULL THEN
    RAISE EXCEPTION 'Faltan funciones o quedó la versión vieja de avisos_crear_pausa.';
  END IF;
  IF has_function_privilege('anon', 'public.vacaciones_rango(uuid, date, date)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.avisos_crear_pausa(uuid, date, date, text, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'avisos_privado.en_vacaciones(uuid, date)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'avisos_privado.bloquear_en_vacaciones()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.vacaciones_rango(uuid, date, date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Los permisos de las funciones no son los esperados.';
  END IF;
  RAISE NOTICE 'Todo bien: % pausas (% de vacaciones).', (SELECT count(*) FROM public.avisos_pausas), (SELECT count(*) FROM public.avisos_pausas WHERE tipo = 'vacaciones');
END
$verificar_vacaciones$;
