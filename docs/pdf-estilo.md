# PDF: estilo único y contenido

Rama `pdf-estilo-nuevo` (las 6 etapas hechas; falta pasar a `main`). Rediseño de todos los PDF de la app con un estilo moderno y común, y revisión de qué
información muestra cada uno. Las muestras aprobadas se hicieron con jsPDF y Barlow, con datos inventados
(informe de wellness de 3 páginas y perfil de la jugadora de 3 páginas).

## Decisiones (29/11/2026)

- **Una sola base:** `src/utils/pdf/estilo.js`. Los generadores arman su contenido con sus piezas y no dibujan
  encabezados ni pies propios.
- **Colores:** negro `#0b0b0a` y amarillo `#f4c400` del club (los de `apariencia.css`; antes los PDF usaban otro
  amarillo), blanco y grises. Rojo y verde solo para semáforo, alertas y tendencias, siempre con una palabra al
  lado (se entiende también impreso en blanco y negro).
- **Letras:** Barlow Condensed (títulos y números grandes) y Barlow (texto). Si no se pueden bajar, Helvetica.
- **Portada negra** con franja amarilla en diagonal, solo en los PDF de varias páginas.
- **Encabezado** en cada página: banda negra con el escudo, el nombre del documento y la categoría, y una línea
  amarilla. **Pie:** «Club Comunicaciones · …», fecha de generación y «Página n de N». La portada no lleva pie.
- **Tarjetas** con número grande y su referencia (por ejemplo, la de la categoría) en la nota.
- **Tablas:** encabezado negro, filas alternadas, números a la derecha, fila final de total o promedio en amarillo
  claro; si no entran, siguen en otra página repitiendo el encabezado.
- **Gráficos:** línea negra con área amarilla suave, referencia punteada y último valor marcado; barras amarillas
  contra el período anterior en gris.
- **Sin datos:** una sola línea en lugar de una sección vacía. **Pocos datos:** aviso «!» al lado del número.
- **Escudo achicado** (240 px) para que el PDF pese poco.
- **Perfil de la jugadora en dos versiones:** deportiva (se puede compartir; sin salud) y completa (suma médico,
  nutrición y psicología; «CONFIDENCIAL» en cada pie).
- **Informe de partido:** se cambian solo portada, encabezado y pie (el resto sigue el boceto).
- **Evaluaciones e Informes automáticos** dejan de imprimirse desde el navegador y pasan a la misma base.

## Qué muestra cada PDF (regla general)

- Cada número con una referencia: categoría, posición o período anterior.
- Nada de tablas largas día por día cuando alcanza un resumen.
- Goles oficiales y goles del video nunca se suman.
- Con menos de 180 minutos o menos de 10 acciones, el número se muestra con aviso de pocos datos (misma regla
  que la pantalla de Rendimiento).

### Perfil de la jugadora

1. Portada: foto, nombre, posición, dorsal, edad, pie hábil, desde cuándo está en el club y los 4 números de la
   temporada.
2. Resumen: tarjetas de temporada y físico con la referencia de la categoría; «Dónde se destaca» (3 mejores
   puestos en el ranking de la categoría); «Dónde tiene más margen» (los peores); minutos partido a partido.
3. Rendimiento en el video: cada métrica con su barra, marca del promedio de la categoría y de su posición, y
   cambio contra la 1.ª rueda; mapa de acciones.
4. Físico, compromiso (asistencia, evaluaciones) y trayectoria. En la versión completa, al final, médico,
   nutrición y psicología.

## Etapas

0. Base común (`estilo.js`, escudo achicado, tests `tests/pdfEstilo.test.mjs`). **Hecha.**
1. Los 8 de Físico: Wellness, RPE, CMJ y Semáforo (de una jugadora y de la categoría). **Hecha:** cada uno en una
   página; qué muestran en `src/utils/pdf/contenidoFisico.js` (tests `tests/pdfFisico.test.mjs`). Las de la categoría
   ordenan de más a menos urgente; cada estado lleva su regla al pie; el de carga muestra la escala del ACWR con
   sus zonas; el de CMJ, el gráfico de todas las mediciones y las últimas 10 contra la anterior.
2. Plantel, citación (y su imagen), estadísticas de la temporada y asistencia. **Hecha:** qué muestran en
   `src/utils/pdf/contenidoPlanilla.js` (tests `tests/pdfPlanilla.test.mjs`). Plantel: la misma lista de la pantalla, por
   línea, con dorsal, estado y minutos/goles. Citación: una hoja con titulares, cancha, suplentes y cuerpo técnico; la
   imagen usa los colores y la letra del club. Estadísticas: líderes, G+A cada 90 (con 180 minutos o más) y total.
   Asistencia: porcentaje como en el perfil, orden de menor a mayor y grilla día por día.
3. Perfil de la jugadora (versiones deportiva y completa, con las comparaciones de Rendimiento). **Hecha:** qué muestra
   en `src/utils/pdf/contenidoPerfil.js` (tests `tests/pdfPerfil.test.mjs`). El cartel elige la versión (arranca en la
   deportiva y ahí bloquea salud). Comparaciones del video sobre los partidos analizados de la temporada; «cada 90
   minutos» sobre los analizados que jugó cada una (el cálculo de la app no da la tasa si falta un partido). «Dónde se
   destaca»: tercio de arriba de la categoría; «más margen»: tercio de abajo. El mapa usa las coordenadas como se
   cargaron (la dirección de ataque no está normalizada, igual que en la pantalla).
4. Evaluaciones e Informes automáticos. **Hecha:** ya no se imprimen desde el navegador. Cálculos de Evaluaciones
   en `src/utils/evaluaciones.js` (los mismos de la pantalla), PDF en `generarEvaluacionesPDF.js` (informe de una
   jugadora y resumen del plantel) y `generarInformeAutomaticoPDF.js` (la misma tabla de la pantalla, con totales).
   Tests `tests/pdfInformes.test.mjs`.
5. Informe de partido: portada, encabezado y pie. **Hecha:** negro del club, franja amarilla en la portada y pie
   con la fecha de generación y «Página n de 5». El resto sigue el boceto.

Cada etapa en esta rama (o una nueva), con tests y control de que compile; a `main` solo con OK.
