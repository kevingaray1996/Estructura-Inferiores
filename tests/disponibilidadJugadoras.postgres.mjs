// Disponibilidad para entrenar: migración, verificación, reversión y permisos sobre el esquema real, en PostgreSQL WASM
// en memoria. Nunca toca la base real. Datos inventados.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'

const { PGlite } = await import(pathToFileURL(process.env.PLANIFICACION_PG_PATH || join(tmpdir(), 'comunicaciones-planificacion-pg/node_modules/@electric-sql/pglite/dist/index.js')).href)
const leer = r => readFileSync(new URL('../' + r, import.meta.url), 'utf8').replace(/^﻿/, '')
const esquema = leer('supabase/esquema/esquema_real.sql')
const previas = ['supabase/migrations/20261114120000_pizarra_etapa_c.sql', 'supabase/migrations/20261116120000_cuentas_jugadoras_etapa1.sql'].map(leer)
const cambio = leer('supabase/migrations/20261130120000_disponibilidad_jugadoras.sql')
const reversion = leer('supabase/rollback/20261130120000_disponibilidad_jugadoras.sql')
const verificacion = leer('supabase/verification/20261130_disponibilidad_jugadoras.sql')

const CAT = '10000000-0000-4000-8000-000000000001'
const U = { coord: '00000000-0000-4000-8000-000000000001', tec: 'a0000000-0000-4000-8000-000000000002', med: 'a0000000-0000-4000-8000-000000000003',
  pf: 'a0000000-0000-4000-8000-000000000004', jug: 'a0000000-0000-4000-8000-000000000005', otro: 'a0000000-0000-4000-8000-000000000006' }
const MAIL = { coord: 'coord@club.test', tec: 'tec@club.test', med: 'med@club.test', pf: 'pf@club.test', jug: 'jug@club.test', otro: 'otro@club.test' }
const J1 = 'b0000000-0000-4000-8000-000000000001'
const J2 = 'b0000000-0000-4000-8000-000000000002'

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
    drop policy "Biblioteca select autenticados" on storage.objects; drop policy "Biblioteca insert autenticados" on storage.objects;
    drop policy "Biblioteca update autenticados" on storage.objects; drop policy "Biblioteca delete autenticados" on storage.objects;
    CREATE POLICY "Biblioteca subir segun rol" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'Biblioteca' AND (
        (name ~ '^(jugadores|escudos|entrenamientos|videos)/[^/]+$' AND public.mi_rol() IN ('coordinacion', 'tecnico'))
        OR (name ~ '^staff/[^/]+$' AND public.mi_rol() = 'coordinacion')));
    insert into public.categorias (id, nombre, orden, es_reserva) values ('${CAT}','Primera División',1,false);
    insert into auth.users (id, email) values ${Object.keys(U).map(k => `('${U[k]}', '${MAIL[k]}')`).join(', ')};
    insert into public.perfiles (email, nombre, rol, categoria_id) values ('${MAIL.coord}','Coord','coordinacion',null),
      ('${MAIL.tec}','Técnico','tecnico','${CAT}'), ('${MAIL.med}','Médica','medico',null), ('${MAIL.pf}','PF','preparador_fisico',null);
    insert into public.jugadores (id, nombre, apellido, categoria_id) values ('${J1}','Ana','Alvarez','${CAT}'), ('${J2}','Bea','Benitez','${CAT}');`)
  for (const sql of previas) await db.exec(sql)
  await db.exec(`insert into public.cuentas_jugadoras (jugador_id, usuario_id, email) values ('${J1}', '${U.jug}', '${MAIL.jug}');`)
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
const n = async (db, sql, params) => Number((await db.query(sql, params)).rows[0].n)
const alta = (nivel = 'limitada', extra = '') => [`insert into public.disponibilidad_jugadoras (jugador_id, nivel, nota ${extra ? ', vuelta_estimada' : ''}) values ($1, $2, 'sin contacto' ${extra ? `, '${extra}'` : ''}) returning nivel`, [J1, nivel]]

test('un solo DO en migración, reversión y verificación, con lock_timeout y sin BEGIN/COMMIT ni tablas temporales', () => {
  for (const [nombre, sql] of [['migración', cambio], ['reversión', reversion], ['verificación', verificacion]]) {
    const sinComentarios = sql.replace(/--[^\n]*/g, '')
    assert.equal((sinComentarios.match(/^DO \$/gm) || []).length, 1, nombre)
    assert.doesNotMatch(sinComentarios, /^\s*(BEGIN|COMMIT)\s*;/mi, nombre)
    assert.doesNotMatch(sinComentarios, /TEMP(ORARY)? TABLE/i, nombre)
    assert.match(sinComentarios, /set_config\('lock_timeout', '5s', true\)/, nombre)
  }
})

test('se aplica, pasa la verificación y no se aplica dos veces', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await db.exec(verificacion)
  await assert.rejects(db.exec(cambio), /Ya está aplicada/)
  assert.equal(await n(db, `select count(*) n from public.disponibilidad_jugadoras`), 0)
})

test('reglas de la tabla: niveles, nota corta, normal sin vuelta; la base sella el cambio de nivel', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await db.query(...alta('no_entrena'))
  const f = (await db.query(`select nivel_anterior, cambio_en, actualizado_en from public.disponibilidad_jugadoras`)).rows[0]
  assert.equal(f.nivel_anterior, null)
  await assert.rejects(db.query(`insert into public.disponibilidad_jugadoras (jugador_id, nivel) values ($1, 'otro')`, [J2]), e => e.code === '23514')
  await assert.rejects(db.query(`insert into public.disponibilidad_jugadoras (jugador_id, nivel, nota) values ($1, 'limitada', $2)`, [J2, 'x'.repeat(141)]), e => e.code === '23514')
  await assert.rejects(db.query(`insert into public.disponibilidad_jugadoras (jugador_id, nivel, vuelta_estimada) values ($1, 'normal', '2026-12-10')`, [J2]), e => e.code === '23514')
  // Cambiar solo la nota no mueve el nivel anterior ni la fecha del cambio.
  await db.query(`update public.disponibilidad_jugadoras set nota = 'otra nota'`)
  const igual = (await db.query(`select nivel_anterior, cambio_en from public.disponibilidad_jugadoras`)).rows[0]
  assert.equal(igual.nivel_anterior, null)
  assert.equal(String(igual.cambio_en), String(f.cambio_en))
  // Cambiar el nivel deja el anterior.
  await db.query(`update public.disponibilidad_jugadoras set nivel = 'aparte'`)
  assert.equal((await db.query(`select nivel_anterior from public.disponibilidad_jugadoras`)).rows[0].nivel_anterior, 'no_entrena')
  // Se borra la jugadora: se va su disponibilidad.
  await db.query(`delete from public.jugadores where id = $1`, [J1])
  assert.equal(await n(db, `select count(*) n from public.disponibilidad_jugadoras`), 0)
})

test('permisos: escriben coordinación, médico y preparador físico; el técnico lee pero no escribe; jugadoras y otros roles, nada', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  for (const quien of ['coord', 'med', 'pf']) {
    await como(db, quien, ...alta('limitada'), { confirmar: false })
  }
  await como(db, 'coord', ...alta('limitada'), { confirmar: true })
  for (const quien of ['coord', 'tec', 'med', 'pf']) {
    assert.equal(Number((await como(db, quien, `select count(*) n from public.disponibilidad_jugadoras`)).rows[0].n), 1, `${quien} lee`)
  }
  await assert.rejects(como(db, 'tec', ...alta('limitada').map((x, i) => (i === 1 ? [J2, 'limitada'] : x))), e => e.code === '42501')
  assert.equal((await como(db, 'tec', `update public.disponibilidad_jugadoras set nivel = 'normal' returning 1`)).rows.length, 0, 'El técnico no modifica')
  assert.equal((await como(db, 'tec', `delete from public.disponibilidad_jugadoras returning 1`)).rows.length, 0, 'El técnico no borra')
  assert.equal(Number((await como(db, 'otro', `select count(*) n from public.disponibilidad_jugadoras`)).rows[0].n), 0, 'Una cuenta sin perfil de staff no lee')
  assert.equal(Number((await como(db, 'jug', `select count(*) n from public.disponibilidad_jugadoras`)).rows[0].n), 0, 'Una cuenta de jugadora no lee')
  await assert.rejects(como(db, 'jug', ...alta('normal').map((x, i) => (i === 1 ? [J2, 'normal'] : x))), e => e.code === '42501')
  await db.exec('BEGIN; SET LOCAL ROLE anon')
  await assert.rejects(db.query(`select * from public.disponibilidad_jugadoras`), /permission denied/)
  await db.exec('ROLLBACK')
})

test('reversión: no corre si hay datos; con datos y permiso, borra todo', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await db.query(...alta('limitada'))
  await assert.rejects(db.exec(reversion), /1 disponibilidades cargadas/)
  await db.exec(`delete from public.disponibilidad_jugadoras`)
  await db.exec(reversion)
  assert.equal((await db.query(`select to_regclass('public.disponibilidad_jugadoras') t`)).rows[0].t, null)
  assert.equal((await db.query(`select to_regclass('seguridad_privado.respaldo_disponibilidad_jugadoras') t`)).rows[0].t, null)
  await db.exec(cambio)
  await db.exec(verificacion)
})
