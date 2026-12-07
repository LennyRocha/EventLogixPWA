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
