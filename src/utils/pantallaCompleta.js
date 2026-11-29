// Pantalla completa de un elemento propio (no la de YouTube), para que lo que va encima del video —capa que no deja
// tocar YouTube, marca de agua, dibujos— siga ahí y los límites del clip los siga controlando la app.
//
// - Si el navegador deja poner un elemento en pantalla completa (Android, computadoras, iPad), se usa eso: modo 'real'.
// - Si no (iPhone, o el navegador lo rechaza), el elemento se agranda a toda la pantalla con estilos: modo 'simulada'.
// Nunca se usa la pantalla completa del video del sistema (webkitEnterFullscreen del iPhone): trae su propia barra
// para adelantar a cualquier parte del partido.

function pedidoDe(el) {
  return el?.requestFullscreen || el?.webkitRequestFullscreen || null
}

// Elemento que está en pantalla completa real ahora (o null).
export function elementoEnPantallaCompleta(doc = globalThis.document) {
  return doc?.fullscreenElement || doc?.webkitFullscreenElement || null
}

// Intenta la pantalla completa real; si no se puede, devuelve 'simulada'. Nunca tira error.
export async function entrarPantallaCompleta(el, { pantalla = globalThis.window?.screen } = {}) {
  const pedir = pedidoDe(el)
  if (!pedir) return 'simulada'
  try {
    await pedir.call(el, { navigationUI: 'hide' })
  } catch {
    return 'simulada'
  }
  // En Android se puede girar a horizontal estando en pantalla completa. Si no deja, la jugadora gira a mano.
  // No se espera: el botón no tiene que quedar trabado mientras el celular gira.
  try { pantalla?.orientation?.lock?.('landscape')?.catch?.(() => {}) } catch { /* no se puede girar desde la app */ }
  return 'real'
}

// Sale de la pantalla completa real si hay una abierta, y libera el giro. Nunca tira error.
export async function salirPantallaCompleta({ doc = globalThis.document, pantalla = globalThis.window?.screen } = {}) {
  try { pantalla?.orientation?.unlock?.() } catch { /* nada */ }
  if (!elementoEnPantallaCompleta(doc)) return
  const salir = doc.exitFullscreen || doc.webkitExitFullscreen
  try { await salir?.call(doc) } catch { /* ya había salido */ }
}

// Nombres del evento según el navegador (Safari viejo usa el de webkit).
export const EVENTOS_PANTALLA_COMPLETA = ['fullscreenchange', 'webkitfullscreenchange']
