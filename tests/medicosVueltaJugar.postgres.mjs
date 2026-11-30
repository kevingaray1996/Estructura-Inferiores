// Médicos · Etapa 2: vuelta a jugar por etapas (fase_retorno, fecha_fase, impide_jugar). Migración, verificación y
// reversión sobre el esquema real, en PostgreSQL WASM en memoria. Nunca toca la base real. Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'

const { PGlite } = await import(pathToFileURL(process.env.PLANIFICACION_PG_PATH || join(tmpdir(), 'comunicaciones-planificacion-pg/node_modules/@electric-sql/pglite/dist/index.js')).href)
const leer = r => readFileSync(new URL('../' + r, import.meta.url), 'utf8').replace(/^﻿/, '')
const esquema = leer('supabase/esquema/esquema_real.sql')
const cambio = leer('supabase/migrations/20261129120000_medicos_vuelta_jugar.sql')
const reversion = leer('supabase/rollback/20261129120000_medicos_vuelta_jugar.sql')
const verificacion = leer('supabase/verification/20261129_medicos_vuelta_jugar.sql')

const CAT = '10000000-0000-4000-8000-000000000001'
const U = { admin: '00000000-0000-4000-8000-000000000001', pf: 'a0000000-0000-4000-8000-000000000002', tec: 'a0000000-0000-4000-8000-000000000003' }
const MAIL = { admin: 'admin@club.test', pf: 'pf@club.test', tec: 'tec@club.test' }
const J1 = 'b0000000-0000-4000-8000-000000000001'
const F_VIEJA = 'f0000000-0000-4000-8000-000000000001'
const F_MAPA = 'f0000000-0000-4000-8000-000000000002'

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
    grant all on storage.objects, storage.buckets to anon, authenticated, service_role;`)
  await db.exec(esquema.split('\n').filter(l => !l.startsWith('CREATE EXTENSION')).join('\n').replaceAll(' MAINTAIN,', ''))
  await db.exec(`
    insert into public.categorias (id, nombre, orden, es_reserva) values ('${CAT}','Cuarta',1,false);
    insert into auth.users (id, email) values ('${U.admin}', '${MAIL.admin}'), ('${U.pf}', '${MAIL.pf}'), ('${U.tec}', '${MAIL.tec}');
    insert into public.perfiles (email, nombre, rol, categoria_id) values ('${MAIL.admin}','Admin','coordinacion',null),
      ('${MAIL.pf}','Prepa','preparador_fisico',null), ('${MAIL.tec}','Técnica','tecnico','${CAT}');
    insert into public.jugadores (id, nombre, apellido, categoria_id) values ('${J1}','Ana','Prueba','${CAT}');
    insert into public.fichas_medicas (id, jugador_id, fecha, descripcion) values ('${F_VIEJA}', '${J1}', '2026-03-01', 'Registro anterior');
    insert into public.fichas_medicas (id, jugador_id, fecha, zona_corporal, lateralidad, tipo_incidencia, estado_seguimiento, recuperado)
      values ('${F_MAPA}', '${J1}', '2026-10-01', 'rodilla', 'derecha', 'lesion_informada', 'seguimiento', false);`)
  return db
}

async function como(db, quien, sql, params, { confirmar = false } = {}) {
  await db.exec('BEGIN')
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U[quien], email: MAIL[quien], role: 'authenticated' })])
    await db.exec('SET LOCAL ROLE authenticated')
    const r = await db.query(sql, params)
    await db.exec(confirmar ? 'COMMIT' : 'ROLLBACK')
    return r
  } catch (e) { await db.exec('ROLLBACK'); throw e }
}
const codigo = c => e => { assert.equal(e.code, c, e.message); return true }

test('un solo DO en migración, reversión y verificación, con lock_timeout y sin BEGIN/COMMIT ni tablas temporales', () => {
  for (const [nombre, sql] of [['migración', cambio], ['reversión', reversion], ['verificación', verificacion]]) {
    const sinComentarios = sql.replace(/--[^\n]*/g, '')
    assert.equal((sinComentarios.match(/^DO \$/gm) || []).length, 1, nombre)
    assert.doesNotMatch(sinComentarios, /^\s*(BEGIN|COMMIT)\s*;/mi, nombre)
    assert.doesNotMatch(sinComentarios, /TEMP(ORARY)? TABLE/i, nombre)
    assert.match(sinComentarios, /set_config\('lock_timeout', '5s', true\)/, nombre)
  }
})

test('se aplica sin cambiar los registros, pasa la verificación y no se aplica dos veces', async () => {
  const db = await crearBase()
  const antes = (await db.query('select * from public.fichas_medicas order by id')).rows
  await db.exec(cambio)
  const despues = (await db.query('select * from public.fichas_medicas order by id')).rows
  assert.equal(despues.length, antes.length)
  despues.forEach((f, i) => {
    for (const [campo, valor] of Object.entries(antes[i])) assert.deepEqual(f[campo], valor, campo)
    assert.equal(f.fase_retorno, null); assert.equal(f.fecha_fase, null); assert.equal(f.impide_jugar, false)
  })
  await db.exec(verificacion)
  await assert.rejects(db.exec(cambio), /Ya está aplicada/)
})

test('reglas: etapa solo en registros del mapa, con fecha, no anterior al inicio y de la lista', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await db.query(`update public.fichas_medicas set fase_retorno = 'kinesiologia', fecha_fase = '2026-10-05', impide_jugar = true where id = $1`, [F_MAPA])
  await assert.rejects(db.query(`update public.fichas_medicas set fase_retorno = 'reposo', fecha_fase = null where id = $1`, [F_MAPA]), codigo('23514'))
  await assert.rejects(db.query(`update public.fichas_medicas set fase_retorno = 'inventada', fecha_fase = '2026-10-05' where id = $1`, [F_MAPA]), codigo('23514'))
  await assert.rejects(db.query(`update public.fichas_medicas set fecha_fase = '2026-09-01' where id = $1`, [F_MAPA]), codigo('23514'))
  await assert.rejects(db.query(`update public.fichas_medicas set fase_retorno = 'reposo', fecha_fase = '2026-03-02' where id = $1`, [F_VIEJA]), codigo('23514'))
  // impide_jugar sí se puede marcar en un registro anterior (sin zona).
  await db.query(`update public.fichas_medicas set impide_jugar = true where id = $1`, [F_VIEJA])
})

test('permisos sin cambios: Coordinación y Preparación Física cargan la etapa; la técnica no ve; anon nada', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  const actualizar = `update public.fichas_medicas set fase_retorno = 'vuelta_parcial', fecha_fase = '2026-10-10' where id = '${F_MAPA}' returning revision`
  assert.equal((await como(db, 'admin', actualizar, [], { confirmar: true })).rows.length, 1)
  assert.equal((await como(db, 'pf', actualizar, [], { confirmar: true })).rows.length, 1)
  assert.equal((await como(db, 'tec', 'select id from public.fichas_medicas')).rows.length, 0)
  assert.equal((await como(db, 'tec', actualizar)).rows.length, 0)
  await db.exec('set role anon')
  try { await assert.rejects(db.query('select count(*) from public.fichas_medicas'), codigo('42501')) } finally { await db.exec('reset role') }
})

test('reversión: frena si hay datos cargados; con la base sin usar deja todo como antes', async () => {
  const db = await crearBase()
  await assert.rejects(db.exec(reversion), /No hay respaldo/)
  await db.exec(cambio)
  await db.query(`update public.fichas_medicas set impide_jugar = true where id = $1`, [F_MAPA])
  await assert.rejects(db.exec(reversion), /No se tocó nada/)
  await db.query(`update public.fichas_medicas set impide_jugar = false where id = $1`, [F_MAPA])
  await db.exec(reversion)
  const columnas = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'fichas_medicas'
    and column_name in ('fase_retorno','fecha_fase','impide_jugar')`)).rows
  assert.equal(columnas.length, 0)
  assert.equal((await db.query('select count(*)::int n from public.fichas_medicas')).rows[0].n, 2)
  await db.exec(cambio)
})
