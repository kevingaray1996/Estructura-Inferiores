// Etapa 6 de Análisis: compartir playlists con jugadoras. Migración, verificación y reversión sobre el esquema real +
// etapas previas (cuentas de jugadoras, avisos, playlists, dibujos), en PostgreSQL WASM en memoria. Nunca toca la base
// real. pg_cron, pg_net y Vault se simulan (como en avisos.postgres.mjs).
// Lo más importante: una jugadora NO lee las tablas de Análisis directo; solo recibe playlists asignadas a ella y
// vigentes; al vencer (o al cerrarse) deja de recibirlas; no ve las notas salvo que se active.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync } from 'node:fs'

const { PGlite } = await import(pathToFileURL(process.env.PLANIFICACION_PG_PATH || join(tmpdir(), 'comunicaciones-planificacion-pg/node_modules/@electric-sql/pglite/dist/index.js')).href)
const leer = r => readFileSync(new URL('../' + r, import.meta.url), 'utf8').replace(/^﻿/, '')
const esquema = leer('supabase/esquema/esquema_real.sql')
const previas = ['20261114120000_pizarra_etapa_c', '20261116120000_cuentas_jugadoras_etapa1', '20261117120000_avisos_etapa2',
  '20261118120000_avisos_ajustes', '20261121120000_eventos_partido_analisis', '20261123120000_consulta_analisis_cuerpo_tecnico',
  '20261124120000_botonera_colectiva', '20261125120000_equipos_clips_playlists', '20261126120000_posesion_tramos',
  '20261127120000_dibujos_clips'].map((n) => leer(`supabase/migrations/${n}.sql`))
const cambio = leer('supabase/migrations/20261128120000_compartir_playlists.sql')
const reversion = leer('supabase/rollback/20261128120000_compartir_playlists.sql')
const verificacion = leer('supabase/verification/20261128_compartir_playlists.sql')

const CAT = '10000000-0000-4000-8000-000000000001', CAT2 = '10000000-0000-4000-8000-000000000002'
const U = { admin: '00000000-0000-4000-8000-000000000001', tec: 'a0000000-0000-4000-8000-000000000002', tec2: 'a0000000-0000-4000-8000-000000000003',
  ana: 'f0000000-0000-4000-8000-000000000001', bea: 'f0000000-0000-4000-8000-000000000002', rita: 'f0000000-0000-4000-8000-000000000003' }
const MAIL = { admin: 'admin@club.test', tec: 'tec@club.test', tec2: 'tec2@club.test', ana: 'ana@jugadoras.test', bea: 'bea@jugadoras.test', rita: 'rita@jugadoras.test' }
const J = { ana: 'b0000000-0000-4000-8000-000000000001', bea: 'b0000000-0000-4000-8000-000000000002', rita: 'b0000000-0000-4000-8000-000000000003' }
const P = 'c0000000-0000-4000-8000-000000000001'
const EV = ['e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002']
const PL = 'd0000000-0000-4000-8000-000000000001', PL2 = 'd0000000-0000-4000-8000-000000000002'
const PC = ['d1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000003']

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
    create schema cron; create schema net; create schema vault;
    create table cron.job (jobid bigserial primary key, schedule text not null, command text not null, jobname text unique,
      username text not null default current_user, active boolean not null default true);
    create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql
      as $$ insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
            on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
    create function cron.unschedule(job_name text) returns boolean language plpgsql as $$
      begin delete from cron.job where jobname = job_name;
        if not found then raise exception 'could not find valid entry for job ''%''', job_name; end if; return true; end $$;
    create table cron.job_run_details (runid bigserial primary key, jobid bigint, command text, status text, start_time timestamptz, end_time timestamptz);
    create table net.llamadas (id bigserial primary key, url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer);
    create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
      headers jsonb default '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds integer default 5000) returns bigint
      language sql as $$ insert into net.llamadas (url, body, params, headers, timeout_milliseconds) values (url, body, params, headers, timeout_milliseconds) returning id $$;
    create table vault.secretos (name text primary key, decrypted_secret text);
    create view vault.decrypted_secrets as select name, decrypted_secret from vault.secretos;
    revoke all on schema cron, net, vault from public;`)
  await db.exec(esquema.split('\n').filter((l) => !l.startsWith('CREATE EXTENSION')).join('\n').replaceAll(' MAINTAIN,', ''))
  await db.exec(`
    drop policy "Biblioteca select autenticados" on storage.objects; drop policy "Biblioteca insert autenticados" on storage.objects;
    drop policy "Biblioteca update autenticados" on storage.objects; drop policy "Biblioteca delete autenticados" on storage.objects;
    CREATE POLICY "Biblioteca subir segun rol" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'Biblioteca' AND (
        (name ~ '^(jugadores|escudos|entrenamientos|videos)/[^/]+$' AND public.mi_rol() IN ('coordinacion', 'tecnico'))
        OR (name ~ '^staff/[^/]+$' AND public.mi_rol() = 'coordinacion')));
    insert into public.categorias (id, nombre, orden, es_reserva) values ('${CAT}','Primera División',1,false), ('${CAT2}','Cuarta',2,false);
    insert into auth.users (id, email) select (x->>'id')::uuid, x->>'email' from jsonb_array_elements('${JSON.stringify(Object.keys(U).map((k) => ({ id: U[k], email: MAIL[k] })))}'::jsonb) x;
    insert into public.perfiles (email, nombre, rol, categoria_id) values ('${MAIL.admin}','Admin','coordinacion',null),
      ('${MAIL.tec}','Técnica','tecnico','${CAT}'), ('${MAIL.tec2}','Técnica 2','tecnico','${CAT2}');
    insert into public.datafem_tablas (id) values (1);
    insert into public.evaluacion_criterios (nombre) values ('Técnica');
    insert into public.analisis_tipos_accion (codigo, etiqueta, etiqueta_boton, ubicacion, grupo) values
      ('Remate','Remate','Remate','opcional','ofensiva'), ('Pérdida','Pérdida','Pérdida','opcional','ofensiva');
    insert into public.jugadores (id, nombre, apellido, categoria_id) values ('${J.ana}','Martina','Gómez','${CAT}'),
      ('${J.bea}','Bea','Benitez','${CAT}'), ('${J.rita}','Rita','Ruiz','${CAT2}');
    insert into public.analisis_partidos (id, categoria_id, rival, video_url) values ('${P}', '${CAT}', 'Estrella del Sur', 'https://youtu.be/abcdefghijk');
    insert into public.analisis_eventos (id, partido_id, jugador_id, segundo, tipo) values
      ('${EV[0]}', '${P}', '${J.ana}', 300, 'Remate'), ('${EV[1]}', '${P}', '${J.bea}', 400, 'Pérdida');`)
  for (const sql of previas) await db.exec(sql)
  await db.exec(`
    insert into public.cuentas_jugadoras (jugador_id, usuario_id, email) values ('${J.ana}', '${U.ana}', '${MAIL.ana}'),
      ('${J.bea}', '${U.bea}', '${MAIL.bea}'), ('${J.rita}', '${U.rita}', '${MAIL.rita}');
    insert into public.analisis_playlists (id, categoria_id, nombre) values ('${PL}', '${CAT}', 'Salidas por abajo'), ('${PL2}', '${CAT}', 'Otra');
    insert into public.analisis_playlist_clips (id, playlist_id, evento_id, orden, nota, con_dibujos) values
      ('${PC[0]}', '${PL}', '${EV[0]}', 0, 'Nota interna: mirá el perfil', true),
      ('${PC[1]}', '${PL}', '${EV[1]}', 1, null, false),
      ('${PC[2]}', '${PL2}', '${EV[0]}', 0, null, true);
    insert into public.analisis_dibujos (evento_id, partido_id, datos) values
      ('${EV[0]}', '${P}', '{"version":1,"objetos":[],"pausas":[{"id":"p1","t":301,"duracion":3}],"subtitulos":[]}'),
      ('${EV[1]}', '${P}', '{"version":1,"objetos":[],"pausas":[],"subtitulos":[{"id":"s1","desde":399,"hasta":401,"texto":"Oculto"}]}');`)
  return db
}

async function como(db, quien, sql, params, { rol = 'authenticated', confirmar = false } = {}) {
  await db.exec('BEGIN')
  try {
    const claims = rol === 'anon' ? { role: 'anon' } : { sub: U[quien], email: MAIL[quien], role: 'authenticated' }
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    await db.exec(`SET LOCAL ROLE ${rol}`)
    const r = await db.query(sql, params)
    await db.exec(confirmar ? 'COMMIT' : 'ROLLBACK')
    return r
  } catch (e) { await db.exec('ROLLBACK'); throw e }
}
const valor = async (db, quien, sql, params, opciones) => (await como(db, quien, `select ${sql} as v`, params, opciones)).rows[0].v
const CLIPS = [
  { id: PC[0], video_id: 'abcdefghijk', inicio: 296, fin: 303, etiqueta: 'Remate', partido: 'vs Estrella del Sur', minuto: "1T 5'" },
  { id: PC[1], video_id: 'abcdefghijk', inicio: 395, fin: 405, etiqueta: 'Pérdida', partido: 'vs Estrella del Sur', minuto: "1T 6'" },
]
const compartir = (db, quien, { jugadoras = [J.ana, J.bea], vence = `now() + interval '7 days'`, notas = false, clips = CLIPS, playlist = PL, confirmar = true } = {}) =>
  valor(db, quien, `public.analisis_compartir_playlist($1, $2::uuid[], ${vence}, $3, $4, true, $5::jsonb)`,
    [playlist, jugadoras, 'Mírenlo antes del jueves', notas, JSON.stringify(clips)], { confirmar })

test('migración, verificación, reversión (frena si hay datos) y se puede volver a aplicar', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await db.exec(verificacion)
  assert.deepEqual((await db.query(`select jobname, schedule, command from cron.job where jobname = 'videos-recordatorio'`)).rows,
    [{ jobname: 'videos-recordatorio', schedule: '7 * * * *', command: 'SELECT analisis_privado.recordar_videos()' }])
  await assert.rejects(db.exec(cambio), /Ya está aplicada/)
  await compartir(db, 'admin')
  await assert.rejects(db.exec(reversion), /Hay 1 playlists compartidas/)
  await db.exec(reversion.replace('v_borrar_datos constant boolean := false', 'v_borrar_datos constant boolean := true'))
  assert.equal((await db.query(`select to_regclass('public.analisis_asignaciones') as t`)).rows[0].t, null)
  assert.equal((await db.query(`select count(*)::int as n from cron.job where jobname = 'videos-recordatorio'`)).rows[0].n, 0)
  // Las playlists y los clips no se tocaron.
  assert.equal((await db.query(`select count(*)::int as n from public.analisis_playlist_clips`)).rows[0].n, 3)
  await db.exec(cambio)
  await db.exec(verificacion)
})

test('una jugadora NO puede leer las tablas de Análisis directo (ni las nuevas) ni escribir en ellas', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await compartir(db, 'admin')
  const tablas = (await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'analisis\\_%' order by 1`)).rows.map((r) => r.relname)
  assert.ok(tablas.includes('analisis_asignaciones') && tablas.includes('analisis_eventos') && tablas.includes('analisis_dibujos'))
  for (const t of tablas) {
    let filas = 0
    try { filas = (await como(db, 'ana', `select count(*)::int as n from public.${t}`)).rows[0].n } catch (e) { assert.match(e.message, /permission denied/, t) }
    assert.equal(filas, 0, `La jugadora ve filas de ${t}`)
  }
  await assert.rejects(como(db, 'ana', `insert into public.analisis_asignacion_vistas (asignacion_id, jugador_id, clip_id) select id, '${J.ana}', '${PC[0]}' from public.analisis_asignaciones`), /permission denied|row-level security/)
  // Una jugadora no puede compartir, ver el seguimiento ni cerrar.
  await assert.rejects(compartir(db, 'ana'), /sin_permiso/)
  await assert.rejects(valor(db, 'ana', `public.analisis_seguimiento_playlist('${PL}')`), /sin_permiso/)
  const id = (await db.query(`select id from public.analisis_asignaciones`)).rows[0].id
  await assert.rejects(valor(db, 'ana', `public.analisis_cerrar_asignacion('${id}')`), /sin_permiso/)
  // anon no puede ni llamar las funciones del portal.
  await assert.rejects(valor(db, 'anon', 'public.portal_videos()', [], { rol: 'anon' }), /permission denied/)
})

test('compartir: solo puede_administrar_analisis(), jugadoras de la categoría, clips de esa playlist y vencimiento válido; deja el aviso', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  await assert.rejects(compartir(db, 'tec'), /sin_permiso/)
  await assert.rejects(compartir(db, 'admin', { jugadoras: [J.ana, J.rita] }), /jugadoras_invalidas/, 'Rita es de otra categoría')
  await assert.rejects(compartir(db, 'admin', { jugadoras: [] }), /jugadoras_invalidas/)
  await assert.rejects(compartir(db, 'admin', { clips: [{ ...CLIPS[0], id: PC[2] }] }), /clips_invalidos/, 'Clip de otra playlist')
  await assert.rejects(compartir(db, 'admin', { clips: [{ ...CLIPS[0], video_id: 'x' }] }), /clips_invalidos/)
  await assert.rejects(compartir(db, 'admin', { clips: [{ ...CLIPS[0], fin: 200 }] }), /clips_invalidos/)
  await assert.rejects(compartir(db, 'admin', { clips: [CLIPS[0], CLIPS[0]] }), /clips_invalidos/)
  await assert.rejects(compartir(db, 'admin', { vence: `now() - interval '1 day'` }), /vencimiento_invalido/)
  await assert.rejects(compartir(db, 'admin', { vence: `now() + interval '90 days'` }), /vencimiento_invalido/)
  const id = await compartir(db, 'admin')
  const a = (await db.query(`select nombre, categoria_id, mostrar_notas, clips, creado_por from public.analisis_asignaciones where id = $1`, [id])).rows[0]
  assert.deepEqual([a.nombre, a.categoria_id, a.mostrar_notas, a.creado_por], ['Salidas por abajo', CAT, false, U.admin])
  // La foto toma de la playlist la acción, la nota y «con dibujos» (no los manda la pantalla).
  assert.deepEqual(a.clips.map((c) => [c.id, c.evento_id, c.nota, c.con_dibujos]), [[PC[0], EV[0], 'Nota interna: mirá el perfil', true], [PC[1], EV[1], null, false]])
  // Aviso push en la cola de avisos, solo a las elegidas.
  const aviso = (await db.query(`select tipo, categoria_id, jugadoras, texto, enviado_por from public.avisos_envios`)).rows
  assert.deepEqual(aviso, [{ tipo: 'manual', categoria_id: CAT, jugadoras: [J.ana, J.bea].sort(), texto: 'Video nuevo del cuerpo técnico: Salidas por abajo', enviado_por: U.admin }])
})

test('portal: la jugadora solo recibe lo suyo y vigente, exactamente los campos necesarios y sin notas si no se activó', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  const id = await compartir(db, 'admin')
  const lista = await valor(db, 'ana', 'public.portal_videos()')
  assert.equal(lista.length, 1)
  assert.deepEqual(Object.keys(lista[0]).sort(), ['clips', 'id', 'mensaje', 'nombre', 'vence_en', 'vistos'])
  assert.deepEqual([lista[0].nombre, lista[0].mensaje, lista[0].clips, lista[0].vistos], ['Salidas por abajo', 'Mírenlo antes del jueves', 2, 0])
  // Rita (otra categoría, no asignada) no recibe nada y no puede abrirla aunque sepa el id.
  assert.deepEqual(await valor(db, 'rita', 'public.portal_videos()'), [])
  await assert.rejects(valor(db, 'rita', `public.portal_video('${id}')`), /ya no está disponible/)
  const v = await valor(db, 'ana', `public.portal_video('${id}')`)
  assert.deepEqual(Object.keys(v).sort(), ['clips', 'id', 'marca', 'mensaje', 'nombre', 'vence_en'])
  assert.equal(v.marca, 'Martina G.')
  assert.deepEqual(Object.keys(v.clips[0]).sort(), ['dibujo', 'fin', 'id', 'inicio', 'rotulo', 'video_id'])
  assert.deepEqual(Object.keys(v.clips[1]).sort(), ['fin', 'id', 'inicio', 'rotulo', 'video_id'], 'El clip «sin dibujos» no manda dibujos')
  assert.equal(v.clips[0].rotulo, "Remate · vs Estrella del Sur · 1T 5'")
  assert.deepEqual(v.clips[0].dibujo.pausas, [{ id: 'p1', t: 301, duracion: 3 }])
  assert.doesNotMatch(JSON.stringify(v), /Nota interna|evento_id|youtu\.be|Bea/, 'Sin notas, ids de acciones, URL del partido ni otras jugadoras')
  // Con «Mostrar notas a las jugadoras», la nota llega.
  const id2 = await compartir(db, 'admin', { notas: true, jugadoras: [J.ana] })
  assert.equal((await valor(db, 'ana', `public.portal_video('${id2}')`)).clips[0].nota, 'Nota interna: mirá el perfil')
})

test('vencimiento y cierre: deja de recibirla y no puede marcar vistas; el seguimiento muestra lo visto', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  const id = await compartir(db, 'admin')
  await como(db, 'ana', `select public.portal_video_visto('${id}', '${PC[0]}')`, [], { confirmar: true })
  await como(db, 'ana', `select public.portal_video_visto('${id}', '${PC[0]}')`, [], { confirmar: true })
  await assert.rejects(como(db, 'ana', `select public.portal_video_visto('${id}', '${PC[2]}')`), /ya no está disponible/, 'Un clip que no es de la asignación')
  await assert.rejects(como(db, 'rita', `select public.portal_video_visto('${id}', '${PC[0]}')`), /ya no está disponible/)
  assert.equal((await valor(db, 'ana', 'public.portal_videos()'))[0].vistos, 1)
  // Seguimiento: coordinación y la técnica de la categoría sí; la de otra categoría no.
  const seg = await valor(db, 'tec', `public.analisis_seguimiento_playlist('${PL}')`)
  assert.equal(seg[0].total, 2)
  assert.deepEqual(seg[0].jugadoras.map((j) => [j.nombre, j.vistos, Boolean(j.ultima)]), [['Bea', 0, false], ['Martina', 1, true]])
  await assert.rejects(valor(db, 'tec2', `public.analisis_seguimiento_playlist('${PL}')`), /sin_permiso/)
  const veces = (await db.query(`select veces from public.analisis_asignacion_vistas`)).rows[0].veces
  assert.equal(veces, 2)

  // Vence (la base deja de devolverla, no alcanza con ocultarla en la pantalla).
  await db.exec(`update public.analisis_asignaciones set vence_en = now() - interval '1 minute' where id = '${id}'`)
  assert.deepEqual(await valor(db, 'ana', 'public.portal_videos()'), [])
  await assert.rejects(valor(db, 'ana', `public.portal_video('${id}')`), /ya no está disponible/)
  await assert.rejects(como(db, 'ana', `select public.portal_video_visto('${id}', '${PC[1]}')`), /ya no está disponible/)
  assert.equal((await valor(db, 'admin', `public.analisis_seguimiento_playlist('${PL}')`))[0].vigente, false)

  // Cerrada antes de tiempo: igual.
  const id2 = await compartir(db, 'admin')
  assert.equal((await valor(db, 'bea', 'public.portal_videos()')).length, 1)
  await assert.rejects(como(db, 'tec', `select public.analisis_cerrar_asignacion('${id2}')`), /sin_permiso/)
  await como(db, 'admin', `select public.analisis_cerrar_asignacion('${id2}')`, [], { confirmar: true })
  assert.deepEqual(await valor(db, 'bea', 'public.portal_videos()'), [])
  // Una cuenta desactivada no ve nada.
  const id3 = await compartir(db, 'admin')
  await db.exec(`update public.cuentas_jugadoras set activa = false where jugador_id = '${J.bea}'`)
  await assert.rejects(valor(db, 'bea', `public.portal_video('${id3}')`), /no está activa/)
})

test('recordatorio: un día antes de vencer, una sola vez, solo a las que no vieron nada', async () => {
  const db = await crearBase()
  await db.exec(cambio)
  const id = await compartir(db, 'admin', { vence: `now() + interval '20 hours'` })
  await compartir(db, 'admin', { vence: `now() + interval '5 days'` })
  await como(db, 'ana', `select public.portal_video_visto('${id}', '${PC[0]}')`, [], { confirmar: true })
  await db.exec('delete from public.avisos_envios')
  assert.equal((await db.query('select analisis_privado.recordar_videos() as n')).rows[0].n, 1)
  const avisos = (await db.query(`select jugadoras, texto from public.avisos_envios`)).rows
  assert.deepEqual(avisos, [{ jugadoras: [J.bea], texto: 'Tu video «Salidas por abajo» vence mañana. Miralo antes.' }])
  assert.equal((await db.query('select analisis_privado.recordar_videos() as n')).rows[0].n, 0, 'No se repite')
  assert.equal((await db.query('select count(*)::int as n from public.avisos_envios')).rows[0].n, 1)
})
