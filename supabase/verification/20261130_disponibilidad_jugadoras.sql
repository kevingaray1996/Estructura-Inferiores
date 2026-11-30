-- Verificación (solo lectura) de supabase/migrations/20261130120000_disponibilidad_jugadoras.sql
-- Correr en el editor SQL de Supabase después de la migración. Si algo no está bien, frena con un mensaje claro.
-- No modifica nada.

DO $verificar_disponibilidad_jugadoras$
DECLARE
  v_mal text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF to_regclass('public.disponibilidad_jugadoras') IS NULL THEN
    RAISE EXCEPTION 'Falta la tabla disponibilidad_jugadoras.';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.disponibilidad_jugadoras'::regclass) THEN
    RAISE EXCEPTION 'La tabla no tiene la seguridad por filas activada y forzada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disponibilidad_jugadoras'
                  AND policyname = 'sin_cuentas_jugadoras' AND permissive = 'RESTRICTIVE') THEN
    RAISE EXCEPTION 'Falta la red sin_cuentas_jugadoras.';
  END IF;
  IF has_table_privilege('anon', 'public.disponibilidad_jugadoras', 'SELECT') OR has_table_privilege('anon', 'public.disponibilidad_jugadoras', 'INSERT') THEN
    RAISE EXCEPTION 'anon tiene permisos sobre la disponibilidad.';
  END IF;
  -- Escribir: solo coordinación, médico y preparador físico (nunca el técnico).
  SELECT string_agg(policyname, ', ') INTO v_mal FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'disponibilidad_jugadoras'
     AND permissive = 'PERMISSIVE' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
     AND (coalesce(qual, with_check) LIKE '%tecnico%' OR coalesce(with_check, qual) LIKE '%tecnico%');
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Reglas que dejan escribir al técnico: %.', v_mal; END IF;
  -- Leer: el técnico sí.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disponibilidad_jugadoras'
                  AND cmd = 'SELECT' AND qual LIKE '%tecnico%') THEN
    RAISE EXCEPTION 'La lectura no incluye al técnico.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sellar_disponibilidad' AND tgrelid = 'public.disponibilidad_jugadoras'::regclass) THEN
    RAISE EXCEPTION 'Falta el trigger sellar_disponibilidad.';
  END IF;
  -- La tabla no copia datos clínicos.
  SELECT string_agg(column_name, ', ') INTO v_mal FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'disponibilidad_jugadoras'
     AND column_name IN ('descripcion', 'diagnostico', 'zona_corporal', 'link_informe', 'detalle');
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'La tabla tiene columnas clínicas: %.', v_mal; END IF;
  RAISE NOTICE 'Todo bien: disponibilidad_jugadoras con % filas.', (SELECT count(*) FROM public.disponibilidad_jugadoras);
END
$verificar_disponibilidad_jugadoras$;
