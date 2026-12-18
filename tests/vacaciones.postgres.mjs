// Vacaciones: columna tipo en las pausas de Avisos, lectura para el cuerpo técnico, bloqueo de asistencia y carga en
// la base, reversión sin rastros. Sobre el esquema real con avisos aplicado, en PostgreSQL WASM en memoria. Sin credenciales.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'

const { PGlite } = await import(pathToFileURL(process.env.PLANIFICACION_PG_PATH || join(tmpdir(), 'comunicaciones-planificacion-pg/node_modules/@electric-sql/pglite/dist/index.js')).href)
const leer = r => readFileSync(new URL('../' + r, import.meta.url), 'utf8').replace(/^﻿/, '')
const esquema = leer('supabase/esquema/esquema_real.sql')
const etapaC = leer('supabase/migrations/20261114120000_pizarra_etapa_c.sql')
const etapa1 = leer('supabase/migrations/20261116120000_cuentas_jugadoras_etapa1.sql')
const avisos = leer('supabase/migrations/20261117120000_avisos_etapa2.sql')
const cambio = leer('supabase/migrations/20261201120000_vacaciones.sql')
const reversion = leer('supabase/rollback/20261201120000_vacaciones.sql')

const CAT = '10000000-0000-4000-8000-000000000001', RES = '10000000-0000-4000-8000-000000000002', SUB16 = '10000000-0000-4000-8000-000000000003'
const U = { coord: '00000000-0000-4000-8000-000000000001', tec: 'a0000000-0000-4000-8000-000000000002', pf: 'a0000000-0000-4000-8000-000000000003',
  med: 'a0000000-0000-4000-8000-000000000004', nadie: 'a0000000-0000-4000-8000-0000000000ff', tecres: 'a0000000-0000-4000-8000-000000000005',
  pfsin: 'a0000000-0000-4000-8000-000000000006',
  ana: 'c0000000-0000-4000-8000-000000000001', bea: 'c0000000-0000-4000-8000-000000000002', rita: 'c0000000-0000-4000-8000-000000000003',
  dora: 'c0000000-0000-4000-8000-000000000004' }
const MAIL = { coord: 'coord@club.test', tec: 'tec@club.test', pf: 'pf@club.test', med: 'med@club.test', nadie: 'nadie@club.test',
  tecres: 'tecres@club.test', pfsin: 'pfsin@club.test',
  ana: 'ana@jugadoras.test', bea: 'bea@jugadoras.test', rita: 'rita@jugadoras.test', dora: 'dora@jugadoras.test' }
const J = { ana: 'b0000000-0000-4000-8000-000000000001', bea: 'b0000000-0000-4000-8000-000000000002', rita: 'b0000000-0000-4000-8000-000000000003',
  cami: 'b0000000-0000-4000-8000-000000000004', dora: 'b0000000-0000-4000-8000-000000000005' }
const PARTIDO = 'd0000000-0000-4000-8000-000000000010'
const HOY = `(now() at time zone 'America/Argentina/Buenos_Aires')::date`
const TABLAS = ['avisos_config', 'avisos_pausas', 'avisos_suscripciones', 'avisos_preferencias', 'avisos_envios']
const P256 = 'B' + 'A'.repeat(86), AUTH = 'abcdefghij_-KLMNOPQRST'
const ep = n => `https://fcm.googleapis.com/fcm/send/${n}`
// Jueves 19/11/2026 a las 7:10 de Argentina (UTC-3) y el martes 17/11.
const JUE = '2026-11-19', MAR = '2026-11-17'

async function crearBase() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create role supabase_admin;
    create schema auth; create schema extensions; create schema storage;
    create table auth.users (instance_id uuid, id uuid primary key, aud varchar(255), role varchar(255), email text,
      banned_until timestamptz, last_sign_in_at timestamptz);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
    alter table storage.objects enable row level security;
    grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
    -- Simulación de pg_cron, pg_net y Vault (en producción son las extensiones reales).
    create schema cron; create schema net; create schema vault;
    create table cron.job (jobid bigserial primary key, schedule text not null, command text not null, jobname text unique,
      username text not null default current_user, active boolean not null default true);
    create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql
      as $$ insert into cron.job (jobname, schedule, command) values (job_name, schedule, command) returning jobid $$;
    create function cron.unschedule(job_name text) returns boolean language plpgsql as $$
      begin delete from cron.job where jobname = job_name;
        if not found then raise exception 'could not find valid entry for job ''%''', job_name; end if; return true; end $$;
    create table cron.job_run_details (runid bigserial primary key, jobid bigint, command text, status text,
      start_time timestamptz, end_time timestamptz);
    create table net.llamadas (id bigserial primary key, url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer);
    create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
      headers jsonb default '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds integer default 5000) returns bigint
      language sql as $$ insert into net.llamadas (url, body, params, headers, timeout_milliseconds)
        values (url, body, params, headers, timeout_milliseconds) returning id $$;
    create table vault.secretos (name text primary key, decrypted_secret text);
    create view vault.decrypted_secrets as select name, decrypted_secret from vault.secretos;
    revoke all on schema cron, net, vault from public;`)
  await db.exec(esquema.split('\n').filter(l => !l.startsWith('CREATE EXTENSION')).join('\n').replaceAll(' MAINTAIN,', ''))
  await db.exec(`
    drop policy "Biblioteca select autenticados" on storage.objects; drop policy "Biblioteca insert autenticados" on storage.objects;
    drop policy "Biblioteca update autenticados" on storage.objects; drop policy "Biblioteca delete autenticados" on storage.objects;
    CREATE POLICY "Biblioteca subir segun rol" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'Biblioteca' AND (
        (name ~ '^(jugadores|escudos|entrenamientos|videos)/[^/]+$' AND public.mi_rol() IN ('coordinacion', 'tecnico'))
        OR (name ~ '^staff/[^/]+$' AND public.mi_rol() = 'coordinacion')));
    insert into public.categorias (id, nombre, orden, es_reserva) values ('${CAT}','Primera División',1,false), ('${RES}','Reserva',2,true), ('${SUB16}','Sub 16',3,false);
    insert into auth.users (id, email) select (x->>'id')::uuid, x->>'email' from jsonb_array_elements('${JSON.stringify(Object.keys(U).map(k => ({ id: U[k], email: MAIL[k] })))}'::jsonb) x;
    insert into public.perfiles (email, nombre, rol, categoria_id) values ('${MAIL.coord}','Coordinadora','coordinacion',null),('${MAIL.tec}','Técnica','tecnico','${CAT}'),
      ('${MAIL.pf}','Profe','preparador_fisico','${CAT}'),('${MAIL.med}','Médica','medico',null),('${MAIL.tecres}','Técnico Reserva','tecnico','${RES}'),
      ('${MAIL.pfsin}','Profe sin categoría','preparador_fisico',null);
    insert into public.jugadores (id, nombre, apellido, categoria_id) values ('${J.ana}','Ana','Alvarez','${CAT}'),
      ('${J.bea}','Bea','Benitez','${CAT}'),('${J.rita}','Rita','Ruiz','${SUB16}'),('${J.cami}','Cami','Castro','${CAT}'),('${J.dora}','Dora','Diaz','${CAT}');
    insert into public.partidos (id, categoria_id, rival, fecha, hora) values ('${PARTIDO}','${CAT}','Rival','2026-11-22','10:00');
    insert into public.datafem_tablas (id) values (1);
    insert into public.evaluacion_criterios (nombre) values ('Técnica');
    insert into public.analisis_tipos_accion (codigo, etiqueta, etiqueta_boton, ubicacion, grupo) values ('Remate','Remate','Remate','opcional','ofensiva');`)
  await db.exec(etapaC)
  await db.exec(etapa1)
  return db
}

// Corre una consulta como un usuario y deshace todo (o confirma). rol: 'authenticated', 'anon' o 'service_role'.
async function como(db, quien, sql, params, { rol = 'authenticated', confirmar = false } = {}) {
  await db.exec('BEGIN')
  try {
    const claims = rol === 'anon' ? { role: 'anon' } : rol === 'service_role' ? { role: 'service_role' } : { sub: U[quien], email: MAIL[quien], role: 'authenticated' }
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    await db.exec(`SET LOCAL ROLE ${rol}`)
    const r = await db.query(sql, params)
    await db.exec(confirmar ? 'COMMIT' : 'ROLLBACK')
    return r
  } catch (e) { await db.exec('ROLLBACK'); throw e }
}
const valor = async (db, quien, sql, params, opciones) => (await como(db, quien, `select ${sql} as v`, params, opciones)).rows[0].v
const hacer = (db, quien, sql, params) => como(db, quien, sql, params, { confirmar: true })
const servicio = (db, sql, params) => como(db, null, sql, params, { rol: 'service_role', confirmar: true })
const codigo = (c, msg) => e => { assert.equal(e.code, c, e.message); if (msg) assert.match(e.message, msg); return true }
const n = async (db, sql, params) => (await db.query(`select (${sql})::int as n`, params)).rows[0].n

// Corre fn dentro de una transacción que se deshace.
async function enPrueba(db, fn) {
  await db.exec('BEGIN')
  try { return await fn() } finally { await db.exec('ROLLBACK') }
}

// Foto de políticas, funciones, permisos, esquemas y triggers fuera de los esquemas del sistema.
const FOTO = `
  select string_agg(linea, E'\\n' order by linea) as foto from (
    select format('pol %s.%s %s %s %s %s %s %s', schemaname, tablename, policyname, permissive, cmd, roles, qual, with_check) as linea from pg_policies
    union all select format('fn %s %s %s', p.oid::regprocedure, md5(pg_get_functiondef(p.oid)), p.proacl) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%'
    union all select format('rel %s.%s %s %s %s', n.nspname, c.relname, c.relkind, c.relacl, c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and c.relkind in ('r','p','v','m','f','S')
    union all select format('esq %s %s', nspname, nspacl) from pg_namespace where nspname not like 'pg_%' and nspname <> 'information_schema'
    union all select format('trg %s %s', tgrelid::regclass, tgname) from pg_trigger where not tgisinternal
    union all select format('def %s %s', defaclnamespace::regnamespace, defaclacl) from pg_default_acl
  ) t`
const foto = async db => (await db.query(FOTO)).rows[0].foto

const D1 = '2027-01-10', D2 = '2027-01-20', FUERA = '2027-03-01'
const SQL_ASIST = (j, f) => `insert into public.asistencias (fecha, jugador_id, estado) values ('${f}', '${j}', 'presente')`
const SQL_BLOQUE = (c, f) => `insert into public.entrenamiento_bloques (fecha, categoria_id, descripcion, duracion_minutos) values ('${f}', '${c}', 'Gimnasio', 40)`
const SQL_FISICA = (j, f, tipo) => `insert into public.sesiones_fisicas (fecha, jugador_id, tipo, rpe) values ('${f}', '${j}', '${tipo}', 5)`
const bloqueado = codigo('22023', /vacaciones/)

test('un solo DO en migración y reversión', () => {
  for (const [nombre, sql] of [['migración', cambio], ['reversión', reversion]]) {
    const sinComentarios = sql.replace(/--[^\n]*/g, '')
    assert.equal((sinComentarios.match(/^DO \$/gm) || []).length, 1, nombre)
    assert.doesNotMatch(sinComentarios, /^\s*(BEGIN|COMMIT)\s*;/mi, nombre)
    assert.doesNotMatch(sinComentarios, /TEMP(ORARY)? TABLE/i, nombre)
    assert.match(sinComentarios, /set_config\('lock_timeout', '5s', true\)/, nombre)
    assert.match(sinComentarios, /pg_notify\('pgrst', 'reload schema'\)/, nombre)
  }
})

test('vacaciones: migración, lectura, bloqueo en la base y reversión', async () => {
  const db = await crearBase()
  try {
    await db.exec(avisos)
    // Antes de migrar: una pausa «Vacaciones» (con mayúsculas y espacios) y un feriado.
    await db.exec(`insert into public.avisos_pausas (categoria_id, desde, hasta, motivo) values
      (null, '2026-12-20', '2027-02-10', '  VACACIONES de verano'), (null, '2026-12-25', '2026-12-25', 'Feriado')`)
    const antes = await foto(db)
    await db.exec(cambio)
    await assert.rejects(db.exec(cambio), /Ya está aplicada/)

    // Las pausas viejas: solo la de «vacaciones» cambió de tipo; el resto no se tocó.
    const filas = (await db.query(`select motivo, tipo from public.avisos_pausas order by desde`)).rows
    assert.deepEqual(filas.map(f => f.tipo), ['vacaciones', 'pausa'])
    assert.equal((await db.query(`select valor from seguridad_privado.respaldo_vacaciones where clave = 'pausas_pasadas_a_vacaciones'`)).rows[0].valor.split(',').length, 1)
    await db.exec(`delete from public.avisos_pausas`)

    // Crear: la coordinadora sí (con y sin tipo); el técnico no; un tipo raro no.
    const id = await valor(db, 'coord', `public.avisos_crear_pausa(null, '${D1}', '${D2}', 'Vacaciones', 'vacaciones')`, [], { confirmar: true })
    assert.ok(id)
    await hacer(db, 'coord', `select public.avisos_crear_pausa('${SUB16}', '2027-02-01', '2027-02-05', 'Feriado')`)
    assert.equal((await db.query(`select tipo from public.avisos_pausas where categoria_id = '${SUB16}'`)).rows[0].tipo, 'pausa')
    await assert.rejects(hacer(db, 'tec', `select public.avisos_crear_pausa(null, '${D1}', '${D2}', 'x', 'vacaciones')`), codigo('42501'))
    await assert.rejects(hacer(db, 'coord', `select public.avisos_crear_pausa(null, '${D1}', '${D2}', 'x', 'otra')`), codigo('22023'))
    const panel = await valor(db, 'coord', 'public.avisos_panel()')
    assert.deepEqual(panel.pausas.map(p => p.tipo).sort(), ['pausa', 'vacaciones'])

    // Lectura de rango: todo el cuerpo técnico; no un usuario sin perfil ni anon.
    for (const quien of ['coord', 'tec', 'pf', 'med', 'tecres']) {
      const r = await valor(db, quien, `public.vacaciones_rango('${CAT}', '2027-01-01', '2027-01-31')`)
      assert.equal(r.length, 1, quien)
      assert.equal(r[0].tipo, 'vacaciones')
    }
    assert.equal((await valor(db, 'tec', `public.vacaciones_rango('${CAT}', '2027-03-01', '2027-03-31')`)).length, 0)
    // La pausa de SUB16 no aparece en otra categoría.
    assert.equal((await valor(db, 'tec', `public.vacaciones_rango('${CAT}', '2027-02-01', '2027-02-28')`)).length, 0)
    await assert.rejects(valor(db, 'nadie', `public.vacaciones_rango('${CAT}', '2027-01-01', '2027-01-31')`), codigo('42501'))
    await assert.rejects(valor(db, null, `public.vacaciones_rango('${CAT}', '2027-01-01', '2027-01-31')`, [], { rol: 'anon' }), e => /permission denied/i.test(e.message))
    await assert.rejects(valor(db, 'tec', `public.vacaciones_rango('${CAT}', '2027-02-01', '2027-01-01')`), codigo('22023'))

    // Bloqueo en la base: asistencia, carga de entrenamiento y sesión física de entrenamiento.
    await assert.rejects(hacer(db, 'tec', SQL_ASIST(J.ana, D1)), bloqueado)
    await assert.rejects(hacer(db, 'pf', SQL_ASIST(J.ana, D2)), bloqueado)
    await assert.rejects(hacer(db, 'coord', SQL_BLOQUE(CAT, D1)), bloqueado)
    await assert.rejects(hacer(db, 'pf', SQL_FISICA(J.ana, D1, 'entrenamiento')), bloqueado)
    // Fuera del rango, sí.
    await hacer(db, 'tec', SQL_ASIST(J.ana, FUERA))
    await hacer(db, 'coord', SQL_BLOQUE(CAT, FUERA))
    await hacer(db, 'pf', SQL_FISICA(J.ana, FUERA, 'entrenamiento'))
    // Un partido y el bienestar no se bloquean (datos personales y de estadística).
    await hacer(db, 'pf', SQL_FISICA(J.ana, D1, 'partido'))
    await hacer(db, 'tec', `insert into public.bienestar (jugador_id, fecha, sueno) values ('${J.ana}', '${D1}', 3)`)
    // Cambiar o borrar lo del día bloqueado tampoco: se carga como postgres (sin sesión) y se intenta tocar como usuario.
    await db.exec(SQL_ASIST(J.bea, D1))
    await assert.rejects(hacer(db, 'tec', `update public.asistencias set estado = 'tarde' where jugador_id = '${J.bea}'`), bloqueado)
    await assert.rejects(hacer(db, 'tec', `delete from public.asistencias where jugador_id = '${J.bea}'`), bloqueado)
    // Mover una asistencia de un día libre a uno bloqueado: también.
    await hacer(db, 'tec', SQL_ASIST(J.cami, FUERA))
    await assert.rejects(hacer(db, 'tec', `update public.asistencias set fecha = '${D1}' where jugador_id = '${J.cami}'`), bloqueado)
    // La pausa común (no vacaciones) de SUB16 no bloquea nada.
    await hacer(db, 'coord', SQL_ASIST(J.rita, '2027-02-03'))
    await hacer(db, 'tec', SQL_ASIST(J.ana, '2027-02-03'))
    // Vacaciones solo de una categoría: no bloquean a las otras.
    await db.exec(`delete from public.avisos_pausas`)
    await db.exec(`insert into public.avisos_pausas (categoria_id, desde, hasta, motivo, tipo) values ('${SUB16}', '${D1}', '${D2}', 'Vacaciones', 'vacaciones')`)
    await hacer(db, 'tec', SQL_ASIST(J.dora, D1))
    await assert.rejects(hacer(db, 'coord', SQL_ASIST(J.rita, D1)), bloqueado)
    // Borrar una jugadora con asistencias en un día bloqueado (cascada) funciona.
    await db.exec(`delete from public.avisos_pausas`)
    await db.exec(`insert into public.avisos_pausas (categoria_id, desde, hasta, motivo, tipo) values (null, '${D1}', '${D2}', 'Vacaciones', 'vacaciones')`)
    await hacer(db, 'coord', `delete from public.jugadores where id = '${J.bea}'`)
    assert.equal(await n(db, `select count(*) from public.asistencias where jugador_id = '${J.bea}'`), 0)

    // Reversión: la base vuelve igual que antes (sin la columna ni el bloqueo).
    await db.exec(`delete from public.avisos_pausas`)
    await db.exec(`delete from public.asistencias; delete from public.sesiones_fisicas; delete from public.entrenamiento_bloques`)
    await db.exec(reversion)
    assert.equal(await foto(db), antes)
    await assert.rejects(db.exec(reversion), /No hay respaldo/)
    await hacer(db, 'tec', SQL_ASIST(J.ana, D1))
    await hacer(db, 'coord', `select public.avisos_crear_pausa(null, '${D1}', '${D2}', 'Vacaciones')`)
  } finally { await db.close() }
})

test('la migración aborta si falta un requisito y no deja nada', async () => {
  const db = await crearBase()
  try {
    // Sin avisos aplicados (no existe avisos_pausas).
    const antes = await foto(db)
    await assert.rejects(db.exec(cambio), /Faltan requisitos/)
    assert.equal(await foto(db), antes)
  } finally { await db.close() }
})
