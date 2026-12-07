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
