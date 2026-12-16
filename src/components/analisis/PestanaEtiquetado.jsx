import { ANALISIS as A, textoAnalisis } from '../../appearance/analisis'
import { AMARILLO } from '../../utils/analisis/estilos'
import { AyudaAtajos, IndicadorAtajos } from './AtajosEtiquetado'
import { Boton, Campo } from './PiezasAnalisis'
import BotoneraColectiva from './BotoneraColectiva'
import { BotonesGol, CartelMarcador, FilaTarjetaCambio } from './MarcadorBotonera'
import { CRITERIO_DESPEJE, ZONAS, resultadoAlCambiarSegunCatalogo } from '../../utils/analisis/constantesAnalisis'
import CanchaInteractiva from './CanchaInteractiva'
import ZonaVentanaAnalisis from '../ZonaVentanaAnalisis'
import { formatearTiempo, nombreJugadora } from '../../utils/analisis/formato'
import { guardarAtajos, mostrarTecla } from '../../utils/analisis/atajos'
import { mensajeError } from '../../utils/mensajesError'
import { opcionesResultado as opcionesResultadoCatalogo } from '../../utils/analisis/catalogoAcciones'
import { resultadoImplicito } from '../../utils/analisis/completitud'
import { zonaTactica } from '../../utils/orientacionAnalisis'

// Pieza de AnalisisSection.jsx: dibuja esta parte de la pantalla. Los datos y funciones le llegan por props.
export default function PestanaEtiquetado({
  TiempoVideo,
  abrirMarcador,
  accesoEditor,
  accionDeshacible,
  atajos,
  atajosBotonera,
  atajosBotoneraColectiva,
  ayudaAtajos,
  bloqueoEscritura,
  botonera,
  botoneraColectiva,
  botoneraEnUso,
  busquedaJugadora,
  cambiarAtajos,
  cambiarAtajosColectiva,
  cambiarUnToque,
  capturaBloqueada,
  cartelMarcador,
  catalogo,
  cerrarMarcador,
  citaciones,
  cola,
  colaConError,
  colaRechazadas,
  comandoPendiente,
  coordenadasAccion,
  deshacerUltimaAccion,
  direccionAtaqueActual,
  elegirModoBotonera,
  enCanchaCartel,
  encabezadoVentana,
  equiposPartido,
  estadoAtajos,
  etiquetaTipo,
  grabacionColectiva,
  guardando,
  guardandoMarcador,
  guardarEvento,
  guardarMarcador,
  iluminado,
  inputClass,
  inputStyle,
  jugadorId,
  jugadorasVisibles,
  marcasPartido,
  modoConsulta,
  observaciones,
  opcionesTipo,
  partidoActual,
  partidoId,
  periodoActual,
  periodoAutomatico,
  pestanaPanel,
  registrarAccionRapida,
  registroIncierto,
  relojVideo,
  resultado,
  scouting,
  segundo,
  setAyudaAtajos,
  setBusquedaJugadora,
  setCoordenadasAccion,
  setEligiendoTecla,
  setJugadorId,
  setObservaciones,
  setPeriodoActual,
  setResultado,
  setSegundo,
  setSinTeclaPorMarcador,
  setTiempoAutomatico,
  setTipo,
  setZona,
  sinTeclaPorMarcador,
  tiempoAutomatico,
  tipo,
  tipoRapido,
  tocarAccion,
  tocarColectiva,
  tomarTiempoActual,
  unToque,
  ventanas,
  videoListo,
  zona,
}) {
  return (
    <div role="tabpanel" id="az-panel-etiquetado" aria-labelledby="az-pestana-etiquetado" hidden={pestanaPanel !== 'etiquetado'} className="az-panel-cuerpo">
      {ventanas.modo === 'botonera' && <p className="az-nota">La botonera está abierta en la otra ventana.</p>}
      <ZonaVentanaAnalisis tipo="botonera" ventana={ventanas} encabezado={encabezadoVentana}>
      <div>
      <div className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="az-titulo">Etiquetado rápido</h2>
          <div className="az-segmento" role="group" aria-label="Tiempo que estás etiquetando"
            title={periodoAutomatico ? 'Automático: sale de las marcas del partido' : undefined}>
            {[[1, '1T'], [2, '2T']].map(([valor, texto]) => (
              <button key={valor} type="button" aria-pressed={periodoActual === valor} disabled={periodoAutomatico} onClick={() => setPeriodoActual(valor)}
                title={valor === 1 ? 'Primer tiempo' : 'Segundo tiempo'}>
                {texto}
              </button>
            ))}
          </div>
        </div>
        {periodoAutomatico && <p className="az-nota-corta">El 1T / 2T se toma solo de las marcas del partido.</p>}
        <p className="mt-2 text-sm" style={{ color: A.secundario }}>
          {botoneraEnUso === 'colectiva'
            ? `Momentos que duran, desde ${equiposPartido.analizado}. La tecla abre el momento y la misma tecla o Enter lo cierra.`
            : unToque
              ? 'Tocá una acción y se guarda al instante, sin jugadora. La completás después, en la revisión.'
              : '1. Elegí una acción. 2. Elegí la jugadora. 3. Completá el resultado cuando revises el evento.'}
        </p>
      </div>

      {!accesoEditor || modoConsulta ? (
        <p className="text-sm" style={{ color: A.secundario }}>
          Solo coordinación puede registrar acciones.
        </p>
      ) : (
        <>
          <div className="az-segmento col-selector" role="group" aria-label="Botonera">
            <button type="button" aria-pressed={botoneraEnUso === 'colectiva'} onClick={() => elegirModoBotonera('colectiva')}>Colectiva</button>
            <button type="button" aria-pressed={botoneraEnUso === 'individual'} disabled={scouting}
              title={scouting ? 'En scouting, por ahora, solo la botonera colectiva' : undefined}
              onClick={() => { grabacionColectiva.cerrarTodas(); elegirModoBotonera('individual') }}>Individual</button>
          </div>
          {botoneraEnUso === 'individual' && <button
            type="button"
            role="switch"
            aria-checked={unToque}
            onClick={cambiarUnToque}
            className="mb-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm font-bold"
            style={{
              backgroundColor: unToque ? A.seleccion : A.fondo,
              borderColor: unToque ? AMARILLO : A.borde,
              color: A.texto,
            }}
          >
            <span>Marcar sin jugadora (un toque)</span>
            <span
              className="rounded-md px-2 py-1 text-xs font-black"
              style={unToque
                ? { backgroundColor: 'var(--ui-acento)', color: 'var(--ui-texto-sobre-acento)' }
                : { backgroundColor: A.control, color: A.secundario }}
            >
              {unToque ? 'Activado' : 'Apagado'}
            </span>
          </button>}

          <IndicadorAtajos estado={estadoAtajos} onAyuda={() => setAyudaAtajos((abierta) => !abierta)} />

          {botoneraEnUso === 'colectiva' ? (
            <BotoneraColectiva
              tipos={botoneraColectiva}
              atajos={atajosBotoneraColectiva}
              abiertas={grabacionColectiva.abiertas.filter((g) => g.partidoId === partidoId)}
              reloj={relojVideo}
              etiquetaDe={etiquetaTipo}
              deshabilitado={capturaBloqueada && !grabacionColectiva.abiertas.length}
              iluminado={iluminado}
              onTocar={tocarColectiva}
            />
          ) : <>
          <div className="az-botonera">
            {botonera.map((accion) => {
              const activa = tipoRapido === accion.nombre
              const tecla = atajosBotonera[accion.nombre]

              return (
                <button
                  key={accion.nombre}
                  type="button"
                  data-tipo-rapido={accion.nombre}
                  title={tecla ? `${etiquetaTipo(accion.nombre)} (tecla ${mostrarTecla(tecla)})` : etiquetaTipo(accion.nombre)}
                  aria-keyshortcuts={tecla || undefined}
                  disabled={unToque && capturaBloqueada}
                  onClick={() => tocarAccion(accion.nombre)}
                  className={`az-boton-accion${iluminado?.tipo === accion.nombre ? ' et-iluminado' : ''}`}
                  data-activa={activa ? 'si' : undefined}
                  style={{ '--az-color-accion': accion.color }}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="az-boton-icono" style={{ color: accion.colorTexto }}>
                      {accion.icono}
                    </span>
                    {tecla && <kbd className="et-tecla" aria-hidden="true">{mostrarTecla(tecla)}</kbd>}
                  </span>
                  <span className="az-boton-texto">
                    {accion.corto}
                  </span>
                </button>
              )
            })}
            <BotonesGol onBoton={abrirMarcador} deshabilitado={capturaBloqueada || guardandoMarcador} activo={cartelMarcador?.tipo} />
          </div>
          <FilaTarjetaCambio onBoton={abrirMarcador} deshabilitado={capturaBloqueada || guardandoMarcador} activo={cartelMarcador?.tipo} />

          {cartelMarcador && (
            <CartelMarcador key={`${cartelMarcador.tipo}-${cartelMarcador.segundo}`} cartel={cartelMarcador} marcas={marcasPartido}
              citaciones={citaciones} enCancha={enCanchaCartel} partido={partidoActual} periodo={cartelMarcador.periodo}
              guardando={guardandoMarcador} onGuardar={guardarMarcador} onCancelar={() => cerrarMarcador(cartelMarcador.reanudar)} />
          )}

          {sinTeclaPorMarcador.length > 0 && (
            <p className="et-alerta-cola" role="status">
              <span>G, Y y X ahora son del marcador (gol, tarjeta y cambio): {sinTeclaPorMarcador.map((a) => `«${etiquetaTipo(a)}»`).join(', ')} {sinTeclaPorMarcador.length === 1 ? 'quedó' : 'quedaron'} sin tecla. Ponele otra con «?».</span>
              <button type="button" className="et-boton" onClick={() => { guardarAtajos(atajos); setSinTeclaPorMarcador([]) }}>Entendido</button>
            </p>
          )}
          </>}

          {(colaConError.length > 0 || colaRechazadas.length > 0) && (
            <div className="et-alerta-cola" role="alert">
              {colaConError.length > 0 && (
                <span>
                  {colaConError.length === 1 ? '1 acción sin guardar' : `${colaConError.length} acciones sin guardar`} por la conexión. Se reintenta sola; no cierres Análisis.
                </span>
              )}
              {colaConError.length > 0 && (
                <button type="button" className="et-boton" onClick={() => cola.reintentarAhora()}>Reintentar ahora</button>
              )}
              {colaRechazadas.length > 0 && (
                <span>
                  {colaRechazadas.length === 1 ? '1 acción no se pudo guardar' : `${colaRechazadas.length} acciones no se pudieron guardar`}: {mensajeError(colaRechazadas[0]._error, 'guardar la acción')} Revisalas en la lista de acciones.
                </span>
              )}
            </div>
          )}

          {ayudaAtajos && (
            <AyudaAtajos
              tipos={(botoneraEnUso === 'colectiva' ? botoneraColectiva : botonera).map((a) => ({ codigo: a.nombre, etiqueta: a.corto }))}
              mapa={botoneraEnUso === 'colectiva' ? atajosBotoneraColectiva : atajosBotonera}
              onCambiar={botoneraEnUso === 'colectiva' ? cambiarAtajosColectiva : cambiarAtajos}
              onCerrar={() => setAyudaAtajos(false)}
              onEligiendo={setEligiendoTecla}
            />
          )}

          {accionDeshacible && (
            <button
              type="button"
              disabled={bloqueoEscritura || guardando}
              onClick={deshacerUltimaAccion}
              className="mt-3 min-h-11 w-full rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-40"
              style={{ backgroundColor: A.fondo, borderColor: A.borde, color: A.texto }}
            >
              ↶ Deshacer {etiquetaTipo(accionDeshacible.tipo)} · {formatearTiempo(accionDeshacible.segundo)}
            </button>
          )}

          {tipoRapido && !unToque && (
            <div
              className="mt-4 rounded-lg border p-3"
              style={{
                backgroundColor: A.fondo,
                borderColor: AMARILLO,
              }}
            >
              <p className="text-sm font-bold">
                Acción seleccionada: {etiquetaTipo(tipoRapido)}
              </p>
              <p className="mt-1 text-xs" style={{ color: A.secundario }}>
                Tiempo: <TiempoVideo reloj={relojVideo} /> · Elegí una
                convocada para guardar el evento.
              </p>

              <Campo label="Buscar jugadora por nombre o dorsal">
                <input
                  className={`${inputClass} mt-3`}
                  style={inputStyle}
                  value={busquedaJugadora}
                  onChange={(e) => setBusquedaJugadora(e.target.value)}
                  placeholder="Nombre, apellido o dorsal..."
                />
              </Campo>

              <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                <button
                  type="button"
                  disabled={capturaBloqueada}
                  onClick={() => registrarAccionRapida(tipoRapido, null)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-dashed p-2 text-left text-sm font-bold disabled:opacity-40"
                  style={{ backgroundColor: A.fondo, borderColor: A.borde }}
                >
                  Guardar sin jugadora
                  <span className="text-xs font-normal" style={{ color: A.secundario }}>se completa después</span>
                </button>
                {jugadorasVisibles.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={capturaBloqueada}
                    onClick={() =>
                      registrarAccionRapida(tipoRapido, c.jugador_id)
                    }
                    className="flex w-full items-center gap-3 rounded-lg border p-2 text-left hover:border-yellow-400 disabled:opacity-40"
                    style={{
                      backgroundColor: A.control,
                      borderColor: A.borde,
                    }}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black"
                      style={{
                        backgroundColor: 'var(--ui-acento)',
                        color: 'var(--ui-texto-sobre-acento)',
                      }}
                    >
                      {c.dorsal ?? '—'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">
                        {nombreJugadora(c.jugadora)}
                      </span>
                      <span className="text-xs" style={{ color: A.secundario }}>
                        {c.titular ? 'Titular' : 'Suplente'}
                      </span>
                    </span>
                    <span style={{ color: textoAnalisis(AMARILLO) }}>＋</span>
                  </button>
                ))}

                {jugadorasVisibles.length === 0 && (
                  <p className="py-3 text-sm" style={{ color: A.secundario }}>
                    No hay convocadas que coincidan con la búsqueda.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="my-5 border-t" style={{ borderColor: A.borde }} />

          <details>
            <summary className="cursor-pointer text-sm font-bold">
              Registro manual / acción detallada
            </summary>

            <form onSubmit={guardarEvento} className="mt-4 space-y-4">
              <Campo label="Acción">
                <select
                  className={inputClass}
                  style={inputStyle}
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value)
                    setResultado((actual) => resultadoAlCambiarSegunCatalogo(catalogo, e.target.value, actual))
                  }}
                >
                  {opcionesTipo(tipo).map((t) => (
                    <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
                  ))}
                </select>
              </Campo>

              <Campo label="Jugadora">
                <select
                  className={inputClass}
                  style={inputStyle}
                  value={jugadorId}
                  onChange={(e) => setJugadorId(e.target.value)}
                >
                  <option value="">Sin jugadora asignada</option>
                  {citaciones.map((c) => (
                    <option key={c.id} value={c.jugador_id}>
                      {c.dorsal ?? '—'} · {nombreJugadora(c.jugadora)}
                    </option>
                  ))}
                </select>
              </Campo>

              <label className="flex items-center gap-2 text-sm" style={{ color: A.texto }}>
                <input type="checkbox" checked={tiempoAutomatico}
                  onChange={(e) => setTiempoAutomatico(e.target.checked)} />
                Capturar automáticamente el tiempo del video al guardar
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label={tiempoAutomatico ? 'Tiempo de referencia (automático al guardar)' : 'Tiempo en segundos (manual)'}>
                  <input
                    className={inputClass}
                    style={inputStyle}
                    type="number"
                    min="0"
                    step="1"
                    value={segundo}
                    onChange={(e) => setSegundo(e.target.value)}
                    disabled={tiempoAutomatico && videoListo}
                    required
                  />
                  <p className="mt-1 text-xs" style={{ color: A.secundario }}>
                    {formatearTiempo(segundo)}
                  </p>
                </Campo>

                {opcionesResultadoCatalogo(catalogo, tipo).length > 0 && (
                  <Campo label="Resultado">
                    <select
                      className={inputClass}
                      style={inputStyle}
                      value={resultadoImplicito(tipo, catalogo) ?? resultado}
                      required={tipo === 'Despeje'}
                      onChange={(e) => setResultado(e.target.value)}
                    >
                      {opcionesResultadoCatalogo(catalogo, tipo).map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                    {tipo === 'Despeje' && <p className="mt-2 text-xs" style={{ color: A.secundario }}>{CRITERIO_DESPEJE}</p>}
                  </Campo>
                )}
              </div>

              {!tiempoAutomatico && (
                <Boton secundario disabled={!videoListo} onClick={tomarTiempoActual}>
                  Tomar tiempo del video
                </Boton>
              )}
              {tiempoAutomatico && (
                <p className="text-xs" style={{ color: A.secundario }}>
                  Tiempo actual del video: <TiempoVideo reloj={relojVideo} />. Se capturará al guardar.
                  Si necesitás corregirlo, desactivá la captura automática.
                </p>
              )}

              <Campo label="Zona de cancha">
                <select
                  className={inputClass}
                  style={inputStyle}
                  value={coordenadasAccion ? zonaTactica(coordenadasAccion.x, coordenadasAccion.y, direccionAtaqueActual) || zona : zona}
                  disabled={Boolean(coordenadasAccion)}
                  onChange={(e) => setZona(e.target.value)}
                >
                  {ZONAS.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </Campo>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-medium" style={{ color: A.texto }}>Ubicación exacta en cancha (opcional)</label>
                  <span className="text-xs" style={{ color: A.secundario }}>
                    {coordenadasAccion ? `X ${coordenadasAccion.x}% · Y ${coordenadasAccion.y}%` : 'Tocá la cancha para ubicar la acción'}
                  </span>
                </div>
                <CanchaInteractiva
                  etiquetaTipo={etiquetaTipo}
                  interactiva
                  direccion={direccionAtaqueActual}
                  coordenadas={coordenadasAccion}
                  onSelect={(punto) => {
                    setCoordenadasAccion(punto)
                    setZona(zonaTactica(punto.x, punto.y, direccionAtaqueActual) || zona)
                  }}
                />
                <div className="flex justify-between gap-2">
                  <p className="text-xs" style={{ color: A.secundario }}>La ubicación se guarda junto con la acción.</p>
                  {coordenadasAccion && <button type="button" className="text-xs font-bold" style={{ color: textoAnalisis(AMARILLO) }} onClick={() => setCoordenadasAccion(null)}>Quitar ubicación</button>}
                </div>
              </div>

              <Campo label="Observaciones">
                <textarea
                  className={inputClass}
                  style={inputStyle}
                  rows={2}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Detalle opcional..."
                />
              </Campo>

              <Boton submit disabled={bloqueoEscritura || guardando || registroIncierto || !ventanas.conectado || (tiempoAutomatico && comandoPendiente)}>
                {guardando ? 'Guardando...' : 'Registrar acción'}
              </Boton>
            </form>
          </details>
        </>
      )}
      </div>
      </ZonaVentanaAnalisis>
    </div>
  )
}
