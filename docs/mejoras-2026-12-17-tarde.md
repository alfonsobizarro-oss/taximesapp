# Mejoras 2026-12-17 tarde (aprobadas por Alfonso: 1, 4 y 5)

1. **Avisos push de verdad**: tarjeta «Avisos en este móvil» con estado
   (instalada / permiso / registrada en servidor), resincronización automática
   de la suscripción si el servidor no la tiene, botón «Probar aviso ahora»
   (acción `push.test`, solo a uno mismo, 1/min, exige suscripción) y guía
   iPhone/Android. El envío ya existía en la Edge Function tras el commit.
4. **Incidencia en 10 segundos**: en Incidencias, escaneo con cámara usando
   BarcodeDetector/TextDetector si el móvil lo soporta (Android Chrome);
   fallback siempre disponible: teclear flota/matrícula/licencia con
   autocompletado de coches de alta y apertura del formulario ya rellenado.
   iOS Safari no expone esos detectores: allí manda el fallback.
5. **Turno sin delegado**: `alerts.sync` (al abrir y cada 15 min) avisa una
   sola vez por periodo día 06:00–18:00 / noche 18:00–06:00 si ya empezó o
   empieza en 12 h y ningún delegado activo lo cubre. Aviso interno + push a
   root/admin/delegados (`target:'all'`), nunca a reservation, dedupe por
   fecha+tipo. Un admin apuntado no cubre el turno de delegado.
