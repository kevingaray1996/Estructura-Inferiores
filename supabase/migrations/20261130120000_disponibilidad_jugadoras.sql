-- Médicos · Disponibilidad para entrenar (lo que ve el cuerpo técnico, sin datos clínicos).
-- Diseño: docs/medicos-disponibilidad.md
--
-- Qué cambia (NO modifica ni mueve datos existentes: crea una tabla nueva):
--   public.disponibilidad_jugadoras: una fila por jugadora con
--     nivel: normal | limitada | aparte | no_entrena  («Entrena normal», «Entrena con límites», «Solo trabajo
--       aparte», «No entrena»),
--     nota: texto corto (hasta 140 letras) pensado para el entrenador, sin diagnóstico,
--     vuelta_estimada: fecha (opcional),
--     nivel_anterior y cambio_en: la base los pone sola cuando cambia el nivel (para avisar «cambió hoy»),
--     actualizado_por y actualizado_en: los pone la base.
--   Permisos: leen coordinación, técnico, médico y preparador físico; escriben coordinación, médico y preparador
--   físico. Nada para anon ni para cuentas de jugadoras (red RESTRICTIVE «sin_cuentas_jugadoras»).
--   El diagnóstico, la zona y los informes siguen solo en fichas_medicas: esta tabla no los copia.
--
-- Un único bloque DO (todo o nada; correr como postgres en el editor SQL de Supabase). Espera como máximo 5 s por
-- tabla; si está ocupada, aborta sin aplicar nada y se vuelve a correr.
-- Reversión: supabase/rollback/20261130120000_disponibilidad_jugadoras.sql
-- Verificación posterior (solo lectura): supabase/verification/20261130_disponibilidad_jugadoras.sql

DO $disponibilidad_jugadoras$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Correr como postgres (editor SQL de Supabase).'; END IF;

  -- 1) Requisitos.
  IF to_regclass('public.jugadores') IS NULL OR to_regclass('public.perfiles') IS NULL
     OR to_regnamespace('seguridad_privado') IS NULL OR to_regnamespace('medicos_privado') IS NULL
     OR to_regprocedure('portal_privado.es_cuenta_jugadora()') IS NULL
     OR to_regprocedure('public.mi_rol()') IS NULL THEN
    RAISE EXCEPTION 'Faltan requisitos (jugadores, perfiles, esquemas privados, cuentas de jugadoras o mi_rol). No se tocó nada.';
  END IF;
  IF to_regclass('public.disponibilidad_jugadoras') IS NOT NULL OR to_regclass('seguridad_privado.respaldo_disponibilidad_jugadoras') IS NOT NULL THEN
    RAISE EXCEPTION 'Ya está aplicada (existe la tabla o el respaldo). No se tocó nada.';
  END IF;

  -- 2) Respaldo: lo que se crea (no se modifican filas existentes).
  CREATE TABLE seguridad_privado.respaldo_disponibilidad_jugadoras (tipo text NOT NULL, nombre text NOT NULL, PRIMARY KEY (tipo, nombre));
  REVOKE ALL ON seguridad_privado.respaldo_disponibilidad_jugadoras FROM PUBLIC, anon, authenticated;
  INSERT INTO seguridad_privado.respaldo_disponibilidad_jugadoras VALUES
    ('tabla', 'public.disponibilidad_jugadoras'),
    ('funcion', 'medicos_privado.sellar_disponibilidad()');

  -- 3) La tabla.
  CREATE TABLE public.disponibilidad_jugadoras (
    jugador_id uuid PRIMARY KEY REFERENCES public.jugadores(id) ON DELETE CASCADE,
    nivel text NOT NULL,
    nota text,
    vuelta_estimada date,
    nivel_anterior text,
    cambio_en timestamptz NOT NULL DEFAULT now(),
    actualizado_por uuid,
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT disponibilidad_nivel_check CHECK (nivel IN ('normal', 'limitada', 'aparte', 'no_entrena')),
    CONSTRAINT disponibilidad_nivel_anterior_check CHECK (nivel_anterior IS NULL OR nivel_anterior IN ('normal', 'limitada', 'aparte', 'no_entrena')),
    CONSTRAINT disponibilidad_nota_check CHECK (nota IS NULL OR (char_length(nota) BETWEEN 1 AND 140)),
    CONSTRAINT disponibilidad_normal_sin_vuelta CHECK (nivel <> 'normal' OR vuelta_estimada IS NULL)
  );
  COMMENT ON TABLE public.disponibilidad_jugadoras IS
    'Cómo está cada jugadora para entrenar, para el cuerpo técnico. Sin diagnóstico ni datos clínicos (docs/medicos-disponibilidad.md).';

  -- 4) Sellos: quién y cuándo; si cambia el nivel, queda el anterior y la fecha del cambio.
  CREATE FUNCTION medicos_privado.sellar_disponibilidad() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO '' AS $f$
  BEGIN
    IF TG_OP = 'INSERT' THEN
      NEW.nivel_anterior := NULL;
      NEW.cambio_en := now();
    ELSE
      NEW.jugador_id := OLD.jugador_id;
      IF NEW.nivel IS DISTINCT FROM OLD.nivel THEN
        NEW.nivel_anterior := OLD.nivel;
        NEW.cambio_en := now();
      ELSE
        NEW.nivel_anterior := OLD.nivel_anterior;
        NEW.cambio_en := OLD.cambio_en;
      END IF;
    END IF;
    NEW.actualizado_en := now();
    NEW.actualizado_por := auth.uid();
    RETURN NEW;
  END
  $f$;
  REVOKE ALL ON FUNCTION medicos_privado.sellar_disponibilidad() FROM PUBLIC, anon, authenticated, service_role;
  CREATE TRIGGER sellar_disponibilidad BEFORE INSERT OR UPDATE ON public.disponibilidad_jugadoras
    FOR EACH ROW EXECUTE FUNCTION medicos_privado.sellar_disponibilidad();

  -- 5) Seguridad.
  ALTER TABLE public.disponibilidad_jugadoras ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.disponibilidad_jugadoras FORCE ROW LEVEL SECURITY;
  REVOKE ALL ON TABLE public.disponibilidad_jugadoras FROM PUBLIC, anon, authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.disponibilidad_jugadoras TO authenticated;
  GRANT ALL ON TABLE public.disponibilidad_jugadoras TO service_role;
  CREATE POLICY disponibilidad_lectura ON public.disponibilidad_jugadoras AS PERMISSIVE FOR SELECT TO authenticated
    USING ((SELECT public.mi_rol()) IN ('coordinacion', 'tecnico', 'medico', 'preparador_fisico'));
  CREATE POLICY disponibilidad_alta ON public.disponibilidad_jugadoras AS PERMISSIVE FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.mi_rol()) IN ('coordinacion', 'medico', 'preparador_fisico'));
  CREATE POLICY disponibilidad_edicion ON public.disponibilidad_jugadoras AS PERMISSIVE FOR UPDATE TO authenticated
    USING ((SELECT public.mi_rol()) IN ('coordinacion', 'medico', 'preparador_fisico'))
    WITH CHECK ((SELECT public.mi_rol()) IN ('coordinacion', 'medico', 'preparador_fisico'));
  CREATE POLICY disponibilidad_baja ON public.disponibilidad_jugadoras AS PERMISSIVE FOR DELETE TO authenticated
    USING ((SELECT public.mi_rol()) IN ('coordinacion', 'medico', 'preparador_fisico'));
  CREATE POLICY sin_cuentas_jugadoras ON public.disponibilidad_jugadoras AS RESTRICTIVE FOR ALL TO authenticated
    USING (NOT (SELECT portal_privado.es_cuenta_jugadora())) WITH CHECK (NOT (SELECT portal_privado.es_cuenta_jugadora()));

  -- 6) Verificación.
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.disponibilidad_jugadoras'::regclass)
     OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disponibilidad_jugadoras') <> 5
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'disponibilidad_jugadoras'
                     AND policyname = 'sin_cuentas_jugadoras' AND permissive = 'RESTRICTIVE')
     OR has_table_privilege('anon', 'public.disponibilidad_jugadoras', 'SELECT')
     OR has_table_privilege('anon', 'public.disponibilidad_jugadoras', 'INSERT')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sellar_disponibilidad' AND tgrelid = 'public.disponibilidad_jugadoras'::regclass) THEN
    RAISE EXCEPTION 'La tabla o su seguridad no quedaron como se esperaba. Se deshizo todo.';
  END IF;

  PERFORM pg_notify('pgrst', 'reload schema');
  RAISE NOTICE 'Listo: tabla disponibilidad_jugadoras creada (vacía).';
END
$disponibilidad_jugadoras$;
