# EventLogix PWA

## App Shell y versionamiento

`sw.js` precarga los archivos existentes de la aplicación con rutas relativas.
El App Shell usa Cache First sin vencimiento por tiempo: HTML, estilos, iconos
y JavaScript siguen disponibles sin red después de una instalación completa.

Las cachés se separan en:

- `eventlogix-static-v1`: archivos de la interfaz.
- `eventlogix-data-v1`: datos de consulta de la API.
- `eventlogix-dynamic-v1`: métricas del tablero.

Al publicar cambios en los archivos precargados, se incrementa la versión del
caché estático en `sw.js`. La activación elimina únicamente las versiones antiguas
que comienzan con `eventlogix-`; conserva las cachés de otras aplicaciones.

`STATIC_FILES` debe incluir cada nuevo módulo o vista que se integre. Las rutas
listadas deben existir: un archivo faltante impide completar el precaché.

Los datos de API y las escrituras POST se tratan por separado del App Shell.
Solo se interceptan peticiones GET.

## Estrategias para la API

| Ruta GET | Estrategia | Vencimiento |
| --- | --- | --- |
| `/api/eventos` (incluye salas y puertas) | Cache First | 24 horas |
| `/api/proveedores` | Cache First | 24 horas |
| `/api/asistentes` | Cache First | 12 horas |
| `/api/metricas` | Network First | Respaldo con la última respuesta guardada |

El enrutamiento reconoce el pathname de la petición. Sirve con el backend local
y con una API publicada que conserve estas rutas. Cada clave de caché conserva
la URL completa, incluido su servidor y sus parámetros.

Las respuestas correctas se guardan con `x-sw-timestamp`, en milisegundos.
Al cumplirse el TTL se intenta renovar el dato por red. Si no hay red y el dato
venció, se devuelve HTTP 503 con `error.codigo: "DATOS_VENCIDOS"`; no se presenta
un padrón vencido como si estuviera vigente. Sin una copia previa también se
responde con un error JSON 503 en el mismo formato `{ ok, data, error, timestamp }`
del backend. Las respuestas HTTP de error no se guardan.

Las métricas intentan la red en cada consulta y recuperan su caché si falla la
conexión o el servidor devuelve un estado de error. Su fecha de almacenamiento
se puede consultar en `x-sw-timestamp` para distinguir el respaldo de un dato
recién obtenido. Esa respuesta es una instantánea del servidor; el tablero debe
combinarla con los movimientos locales según sus reglas de aforo.

## Límite FIFO y cuota

La caché dinámica admite como máximo **30 peticiones distintas**. Si se supera
ese límite, se elimina la primera de `cache.keys()` y se repite la comprobación
hasta respetarlo. Consultar muchas veces la misma URL actualiza su respuesta,
no crea treinta copias del mismo reporte. Los parámetros de consulta sí forman
parte de la clave.

Si una escritura falla con `QuotaExceededError`, se elimina la métrica dinámica
más antigua y se reintenta una sola vez. Este procedimiento no borra el padrón,
los archivos de la interfaz ni IndexedDB. Si aun así no se puede guardar,
se registra la advertencia en la consola y se entrega la respuesta de red al
usuario. Esa respuesta no queda garantizada para una consulta offline posterior.
El precaché debe completarse para que el nuevo Service Worker se instale.

## Comprobación en DevTools

1. Abre la PWA por HTTP local o HTTPS y recarga una vez después de la instalación
   para que el Service Worker controle la página. No se registra desde `file://`.
2. En Application, Cache Storage, revisa `eventlogix-static-v1`. Debe contener
   todos los archivos de `STATIC_FILES`.
3. Desde una pestaña controlada por el SW consulta la API, por ejemplo:

   ```js
   fetch("http://localhost:3000/api/asistentes")
     .then((respuesta) => respuesta.json())
     .then(console.log);
   ```

   Este ejemplo es para la prueba local. Con la PWA en GitHub Pages, usa la URL
   HTTPS del backend publicado y conserva la ruta `/api/asistentes`.
4. Revisa `eventlogix-data-v1` y la cabecera `x-sw-timestamp`. Pon Network en
   Offline y repite: la consulta debe funcionar mientras su TTL siga vigente.
5. Repite con `/api/metricas`: online consulta siempre la red y offline devuelve
   la última copia. Sin copia previa devuelve el error JSON con HTTP 503.
6. Para verificar FIFO, ejecuta desde una pestaña local controlada por el SW:

   ```js
   Promise.all(Array.from({ length: 35 }, (_, numero) => {
     return fetch("http://localhost:3000/api/metricas?prueba=" + numero);
   })).then(() => {
     return caches.open("eventlogix-dynamic-v1");
   }).then((cache) => cache.keys()).then((peticiones) => {
     console.log(peticiones.length, peticiones.map((peticion) => peticion.url));
   });
   ```

   Deben quedar como máximo 30 entradas. Las antiguas se expulsan por orden de
   inserción, que puede variar con el tiempo de respuesta de peticiones paralelas.
