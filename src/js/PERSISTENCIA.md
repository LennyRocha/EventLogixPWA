# IndexedDB y API

Base `eventlogix-operacion`, versión 1. Se crea en `onupgradeneeded`.

| Object Store | Clave | Uso |
|---|---|---|
| padron_asistentes | folioBoleto | Padrón y fotografías disponibles offline |
| proveedores_logistica | idProveedor | Proveedores y cantidades pactadas |
| outbox_accesos | folioCheckIn | Ingresos y sus estados de sincronización |
| outbox_logistica_encuestas | folioRegistro | Recepciones y encuestas |
| configuracion | clave | Eventos/salas, fecha de descarga, URL API y candado de sincronización |

Los outboxes tienen índice `estatusSync`; accesos además tiene `folioBoleto`.
Cada escritura se resuelve en `tx.oncomplete` y rechaza al abortar. La validación y el alta de acceso comparten una transacción `readwrite` con padrón y eventos: dos pestañas no pueden aprobar simultáneamente el mismo boleto ni la última plaza.

Todo registro se guarda primero como `pendiente`, incluso con internet. Después se intenta enviarlo; así una caída entre captura y respuesta no pierde información. Un reenvío conserva el folio y el servidor responde de forma idempotente.

Solo se permite corregir/eliminar individualmente encuestas pendientes. Los registros `sincronizado` y `duplicado_bloqueado` son inmutables desde la aplicación. Las transiciones de estado se realizan únicamente tras la respuesta de la API.

La URL del backend se guarda en IndexedDB para que pueda leerla también el Service Worker. En desarrollo usa `http://localhost:3000`; en GitHub Pages hay que indicar la URL HTTPS del backend desplegado. No contiene credenciales.
