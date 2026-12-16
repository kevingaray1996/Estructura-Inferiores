import { ANALISIS as A, textoAnalisis } from '../../appearance/analisis'
import { AMARILLO } from '../../utils/analisis/estilos'
import { Boton, Campo } from './PiezasAnalisis'
import { CRITERIO_DESPEJE, ZONAS, resultadoAlCambiarSegunCatalogo } from '../../utils/analisis/constantesAnalisis'
import CanchaInteractiva from './CanchaInteractiva'
import PlaylistAnalisis from './PlaylistAnalisis'
import TramosSinAcciones from './TramosSinAcciones'
import { direccionDeLaAccion, referenciaVerificada, zonaEvento as zonaEfectivaEvento, zonaTactica } from '../../utils/orientacionAnalisis'
import { etiquetaDe } from '../../utils/analisis/catalogoAcciones'
import { faltanMarcas } from '../../utils/analisis/eventosPartido'
import { nombreJugadora } from '../../utils/analisis/formato'
import { resultadoImplicito } from '../../utils/analisis/completitud'
import { tieneCoordenadasExactas } from '../../utils/analisis/coordenadasCancha'

// Pieza de AnalisisSection.jsx: dibuja esta parte de la pantalla. Los datos y funciones le llegan por props.
export default function PestanaAcciones({
  abrirDibujo,
  abrirEdicionEvento,
  abrirExportar,
  accesoEditor,
  bloqueoEscritura,
  catalogo,
  citaciones,
  clipDeAccion,
  cola,
  dibujosApi,
  edicionEvento,
  eliminarEvento,
  etiquetaTipo,
  eventosDelPartido,
  eventosPartido,
  fueraDeCancha,
  guardando,
  guardarEdicionEvento,
  inputClass,
  inputStyle,
  irAlSegundo,
  jugadoras,
  marcasPartido,
  mostrarEdicionEvento,
  opcionesEdicion,
  opcionesTipo,
  partidoActual,
  pedirAgregarAPlaylist,
  pestanaPanel,
  playlist,
  puedeDibujar,
  puedeEditarPlaylists,
  resultadoAnteriorEdicion,
  resumenDestinatarias,
  scouting,
  setEdicionEvento,
  setMostrarEdicionEvento,
  setPestanaPanel,
  setRecargaDestinatarias,
  setSegundoIr,
  videoListo,
}) {
  return (
    <div role="tabpanel" id="az-panel-playlist" aria-labelledby="az-pestana-playlist" hidden={pestanaPanel !== 'playlist'} className="az-panel-cuerpo">
      <PlaylistAnalisis
        pl={playlist}
        partido={partidoActual}
        total={eventosPartido.length}
        marcas={marcasPartido}
        fueraDeCancha={fueraDeCancha}
        faltanMarcas={eventosDelPartido.cargando || eventosDelPartido.error ? [] : faltanMarcas(marcasPartido)}
        onIrAPartido={() => setPestanaPanel('partido')}
        catalogo={catalogo}
        citaciones={citaciones}
        jugadoras={jugadoras}
        detalles={resumenDestinatarias.detalles}
        cargandoDetalles={resumenDestinatarias.cargando}
        errorDetalles={resumenDestinatarias.error}
        onReintentarDetalles={() => setRecargaDestinatarias((n) => n + 1)}
        puedeEditar={accesoEditor && !bloqueoEscritura}
        videoListo={videoListo}
        onEditarTodo={(ev) => {
          abrirEdicionEvento(ev)
          setTimeout(() => document.getElementById('az-edicion-evento')?.scrollIntoView({ block: 'start' }), 0)
        }}
        onEliminar={eliminarEvento}
        onDescartar={(id) => cola.descartar(id)}
        onAgregarAPlaylist={puedeEditarPlaylists ? pedirAgregarAPlaylist : null}
        onDibujar={puedeDibujar ? (ev) => abrirDibujo(clipDeAccion(ev)) : null}
        onExportar={puedeDibujar ? (ev) => { const c = clipDeAccion(ev); if (c) abrirExportar({ titulo: etiquetaDe(catalogo, c.tipo), clips: [c] }) } : null}
        tieneDibujos={(id) => dibujosApi.tiene(id, false)}
        antesDeLaLista={<>
    {mostrarEdicionEvento && (
      <form
        id="az-edicion-evento"
        onSubmit={guardarEdicionEvento}
        className="mb-5 space-y-4 rounded-lg border p-4"
        style={{ backgroundColor: A.fondo, borderColor: AMARILLO }}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">Editar acción</h3>
          <button
            type="button"
            onClick={() => setMostrarEdicionEvento(false)}
            className="text-sm"
            style={{ color: A.secundario }}
          >
            Cerrar ×
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="Acción">
            <select
              className={inputClass}
              style={inputStyle}
              value={edicionEvento.tipo}
              onChange={(e) => setEdicionEvento((a) => ({
                ...a,
                tipo: e.target.value,
                resultado: resultadoAlCambiarSegunCatalogo(catalogo, e.target.value, a.resultado),
              }))}
            >
              {opcionesTipo(edicionEvento.tipo).map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
              ))}
            </select>
          </Campo>

          <Campo label="Jugadora">
            <select
              className={inputClass}
              style={inputStyle}
              value={edicionEvento.jugador_id}
              onChange={(e) => setEdicionEvento((a) => ({
                ...a,
                jugador_id: e.target.value,
              }))}
            >
              <option value="">Sin jugadora</option>
              {jugadoras.map((j) => (
                <option key={j.id} value={j.id}>
                  {nombreJugadora(j)}
                </option>
              ))}
            </select>
          </Campo>

          <Campo label="Tiempo (segundos)">
            <input
              className={inputClass}
              style={inputStyle}
              type="number"
              min="0"
              step="1"
              required
              value={edicionEvento.segundo}
              onChange={(e) => setEdicionEvento((a) => ({
                ...a,
                segundo: e.target.value,
              }))}
            />
          </Campo>

          <Campo label="Tiempo del partido">
            <select className={inputClass} style={inputStyle} value={edicionEvento.periodo} onChange={(e) => setEdicionEvento((a) => ({ ...a, periodo: Number(e.target.value) }))}>
              <option value={1}>Primer tiempo</option>
              <option value={2}>Segundo tiempo</option>
            </select>
          </Campo>

          <Campo label="Zona">
            <select
              className={inputClass}
              style={inputStyle}
              value={zonaEfectivaEvento(edicionEvento, partidoActual) || ''}
              disabled={referenciaVerificada(edicionEvento) && tieneCoordenadasExactas(edicionEvento)}
              onChange={(e) => setEdicionEvento((a) => ({
                ...a,
                zona: e.target.value,
              }))}
            >
              <option value="">Pendiente de completar</option>
              {ZONAS.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </Campo>

          {opcionesEdicion.length > 0 && (
            <Campo label="Resultado">
              <select
                className={inputClass}
                style={inputStyle}
                value={resultadoImplicito(edicionEvento.tipo, catalogo) ?? edicionEvento.resultado}
                required={edicionEvento.tipo === 'Despeje'}
                onChange={(e) => setEdicionEvento((a) => ({
                  ...a,
                  resultado: e.target.value,
                }))}
              >
                {!resultadoImplicito(edicionEvento.tipo, catalogo) && <option value="" disabled={edicionEvento.tipo === 'Despeje'}>Pendiente de completar</option>}
                {/* Un valor cargado antes que ya no está entre las opciones se muestra, para no cambiarlo sin aviso. */}
                {resultadoAnteriorEdicion && <option value={resultadoAnteriorEdicion}>{resultadoAnteriorEdicion} (valor anterior)</option>}
                {opcionesEdicion.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              {edicionEvento.tipo === 'Despeje' && <p className="mt-2 text-xs" style={{ color: A.secundario }}>{CRITERIO_DESPEJE}</p>}
            </Campo>
          )}

          <Campo label="Observaciones">
            <input
              className={inputClass}
              style={inputStyle}
              value={edicionEvento.observaciones}
              onChange={(e) => setEdicionEvento((a) => ({
                ...a,
                observaciones: e.target.value,
              }))}
              placeholder="Detalle..."
            />
          </Campo>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-medium" style={{ color: A.texto }}>Ubicación exacta en cancha</label>
            <span className="text-xs" style={{ color: A.secundario }}>
              {edicionEvento.coordenada_x != null && edicionEvento.coordenada_y != null
                ? `X ${edicionEvento.coordenada_x}% · Y ${edicionEvento.coordenada_y}%`
                : 'Sin ubicación exacta'}
            </span>
          </div>
          <CanchaInteractiva
            etiquetaTipo={etiquetaTipo}
            interactiva
            direccion={referenciaVerificada(edicionEvento) ? edicionEvento.direccion_captura : null}
            coordenadas={edicionEvento.coordenada_x != null && edicionEvento.coordenada_y != null
              ? { x: Number(edicionEvento.coordenada_x), y: Number(edicionEvento.coordenada_y) }
              : null}
            onSelect={(punto) => setEdicionEvento((a) => ({
              ...a,
              coordenada_x: punto.x,
              coordenada_y: punto.y,
              // Acciones viejas: con la dirección del partido en ese tiempo.
              zona: zonaTactica(punto.x, punto.y, direccionDeLaAccion(a, partidoActual)) || a.zona,
            }))}
          />
          {(edicionEvento.coordenada_x != null || edicionEvento.coordenada_y != null) && (
            <button type="button" className="text-xs font-bold" style={{ color: textoAnalisis(AMARILLO) }} onClick={() => setEdicionEvento((a) => ({ ...a, coordenada_x: null, coordenada_y: null }))}>Quitar ubicación exacta</button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Boton submit disabled={bloqueoEscritura || guardando}>
            {guardando ? 'Guardando...' : 'Guardar cambios'}
          </Boton>
          <Boton
            secundario
            onClick={() => setMostrarEdicionEvento(false)}
          >
            Cancelar
          </Boton>
        </div>
      </form>
    )}

    {!scouting && <TramosSinAcciones eventos={eventosPartido} marcas={marcasPartido} puedeIr={videoListo} onIr={(segundoTramo) => { setSegundoIr(String(segundoTramo)); irAlSegundo(segundoTramo) }} />}
        </>}
      />
    </div>
  )
}
