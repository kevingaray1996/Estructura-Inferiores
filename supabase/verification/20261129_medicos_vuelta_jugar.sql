-- Verificación (solo lectura) de supabase/migrations/20261129120000_medicos_vuelta_jugar.sql
-- Correr en el editor SQL de Supabase después de la migración. Si algo no está bien, frena con un mensaje claro.
-- No modifica nada.

DO $verificar_medicos_vuelta_jugar$
DECLARE
  v_total bigint;
  v_etapas bigint;
  v_impide bigint;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fichas_medicas'
       AND column_name IN ('fase_retorno', 'fecha_fase', 'impide_jugar')) <> 3 THEN
    RAISE EXCEPTION 'Faltan columnas de la vuelta a jugar en fichas_medicas.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.fichas_medicas'::regclass AND conname = 'ficha_vuelta_jugar_coherente') THEN
    RAISE EXCEPTION 'Falta la restricción ficha_vuelta_jugar_coherente.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.fichas_medicas'::regclass AND conname = 'ficha_mapa_coherente')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'validar_ficha_corporal' AND tgrelid = 'public.fichas_medicas'::regclass)
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fichas_medicas'
                     AND policyname = 'mapa_corporal_solo_personal_autorizado' AND permissive = 'RESTRICTIVE') THEN
    RAISE EXCEPTION 'Se perdió algo del mapa corporal (restricción, trigger o barrera de roles).';
  END IF;
  IF has_table_privilege('anon', 'public.fichas_medicas', 'SELECT') THEN
    RAISE EXCEPTION 'anon puede leer fichas_medicas.';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE fase_retorno IS NOT NULL), count(*) FILTER (WHERE impide_jugar)
    INTO v_total, v_etapas, v_impide FROM public.fichas_medicas;
  RAISE NOTICE 'Todo bien: % registros médicos, % con etapa de vuelta a jugar, % marcados como «impide jugar».', v_total, v_etapas, v_impide;
END
$verificar_medicos_vuelta_jugar$;
