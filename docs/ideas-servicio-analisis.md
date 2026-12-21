# Idea pendiente: servicio de análisis de video para terceros

Proyecto aparte del Club Comunicaciones, pero que se apoya en la misma plataforma. Nada de esto está hecho todavía.
Se retoma cuando la detección automática funcione bien para el club.

## La idea

Ofrecer el análisis de partidos como servicio remoto a otros clubes y a videoanalistas independientes
(sin club). El cliente sube su partido y recibe el análisis: posiciones, mapa de calor, vista 2D y, más adelante,
pases y pérdidas propuestos automáticamente para que el analista los confirme.

## Base técnica (prueba de diciembre 2026)

- Detección de jugadoras, equipos y pelota con YOLOX (licencia Apache 2.0, se puede cobrar el servicio).
  **No usar YOLOv8 de Ultralytics**: su licencia (AGPL-3.0) obliga a publicar el código o a pagar licencia comercial.
- Resultados: jugadoras y equipos muy bien; pelota en ~50 % de los cuadros; conteo de pases todavía incompleto.
- Falta: procesar con placa de video, detector de pelota entrenado con fútbol (datos públicos + clips propios),
  seguimiento de jugadoras más robusto y pasar posiciones a metros de cancha.
- El código de la prueba está en `deteccion-futbol.zip` (se le pasó al ingeniero que colabora).

## Qué hay que resolver antes de ofrecerlo

1. **Costo por partido:** procesar necesita computadora con placa de video (propia o alquilada en la nube por hora).
   Medir cuánto cuesta un partido antes de ponerle precio.
2. **Varios clientes en la misma app:** hoy la plataforma está hecha para un solo club. Hace falta separar los
   datos de cada cliente (que nadie vea lo de otro), cuentas, planes y cobros. Planificarlo de entrada, no parchearlo.
3. **Menores de edad:** si se filman inferiores, permisos y privacidad de los videos desde el principio.
4. **Competencia:** Veo, Hudl, Wyscout, Metrica. Diferencial posible: precio, idioma, fútbol femenino y trato
   directo con el analista.

## Orden sugerido

1. Que funcione bien para Comunicaciones (con el ingeniero: placa de video y entrenamiento del detector).
2. Medir costo y tiempo de procesar un partido completo.
3. Diseñar la versión para terceros.
