const CACHE_STATIC = "app-static-v1";
const CACHE_DYNAMIC = "app-dynamic-v1";
const DYNAMIC_LIMIT = 20; // Límite máximo de elementos en caché dinámica
const TTL_12_HORAS = 60 * 60 * 12; // Tiempo de vida en segundos (12 horas)
const TTL_24_HORAS = TTL_12_HORAS * 2;

const STATIC_FILES = [
  "./",
  "./index.html",
  "./main.css",
  "./app.js",
  "./manifest.json",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./src/js/install.js",
];

/**
 * Listener de eventos del Service Worker
 */
self.addEventListener("install", (event) => {
  console.log("[SW] Service Worker instalado");
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_STATIC).then((cache) => {
      return cache.addAll(STATIC_FILES);
    }),
  );
});

self.addEventListener("activate", (event) => {
  console.log("[SW] Service Worker activado");
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (
            cacheName !== CACHE_STATIC &&
            cacheName !== CACHE_DYNAMIC
          ) {
            console.log("[SW] Limpiando cache antigua");
            return caches.delete(cacheName);
          }
        }),
      );
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (
    url.origin === location.origin &&
    !url.pathname.includes("/api/")
  ) {
    console.log(
      "[SW] Ruta estática local detectada. Aplicando cacheFirstEvolucionado para:",
      url.href,
    );
    event.respondWith(
      cacheFirstEvolucionado(
        event.request,
        url.includes("asistentes")
          ? TTL_12_HORAS
          : TTL_24_HORAS,
        0,
      ),
    );
    return;
  }

  if (url.hostname.includes("fakestoreapi.com")) {
    console.log(
      "[SW] Ruta API detectada. Aplicando networkFirstEvolucionado para:",
      url.href,
    );
    event.respondWith(
      networkFirstEvolucionado(event.request),
    );
    return;
  }
});

self.addEventListener("sync", (event) => {
  console.log(
    "[SW-Sync] Evento sync disparado con etiqueta:",
    event.tag,
  );

  if (event.tag === "sync-reportes") {
    event.waitUntil(
      console.log(
        "[SW-Sync] Sincronizando reportes pendientes...",
      ),
    );
  }
});

/**
 * Mantenimiento de caché limitado: elimina el recurso más antiguo si se supera el límite de elementos
 */
function limpiarCacheLimitado(nombreCache, maxElementos) {
  return caches.open(nombreCache).then((cache) => {
    return cache.keys().then((keys) => {
      if (keys.length > maxElementos) {
        return cache
          .delete(keys[0])
          .then(() =>
            limpiarCacheLimitado(nombreCache, maxElementos),
          );
      }
    });
  });
}

function crearRespuestaConTimestamp(respuestaOriginal) {
  // 1. Copiar las cabeceras originales de la respuesta
  const nuevasCabeceras = new Headers(
    respuestaOriginal.headers,
  );

  // 2. Inyectar nuestra cabecera personalizada con la fecha/hora actual
  nuevasCabeceras.append(
    "x-sw-timestamp",
    Date.now().toString(),
  );

  // 3. Leer el cuerpo de la respuesta como Blob y reconstruir el objeto Response
  return respuestaOriginal.blob().then((cuerpoBlob) => {
    return new Response(cuerpoBlob, {
      status: respuestaOriginal.status,
      statusText: respuestaOriginal.statusText,
      headers: nuevasCabeceras,
    });
  });
}

function esRespuestaFresca(respuesta, maxSegundos) {
  if (!respuesta) return false;

  // Extraer nuestra cabecera personalizada
  const timestampGuardado = respuesta.headers.get(
    "x-sw-timestamp",
  );
  if (!timestampGuardado) return false; // Si no tiene el timestamp inyectado, se considera obsoleta

  const fechaGuardada = parseInt(timestampGuardado, 10);
  const fechaActual = Date.now();
  const diferenciaSegundos =
    (fechaActual - fechaGuardada) / 1000;

  console.log(
    `[SW] Edad del recurso inyectado: ${diferenciaSegundos.toFixed(1)}s (Máximo permitido: ${maxSegundos}s)`,
  );

  return diferenciaSegundos < maxSegundos;
}

/**
 * Patrones
 */
function cacheFirst(request, TTL_MAX_SECONDS) {
  return caches.match(request).then((respuestaCache) => {
    if (
      respuestaCache &&
      esRespuestaFresca(respuestaCache, TTL_MAX_SECONDS)
    ) {
      return respuestaCache;
    }

    console.log(
      "[SW] Recurso no disponible o expirado. Solicitando a la red:",
      request.url,
    );

    return fetch(request).then((respuestaRed) => {
      return crearRespuestaConTimestamp(respuestaRed).then(
        (respuestaConTimestamp) => {
          return caches.open(CACHE_STATIC).then((cache) => {
            cache.put(
              request,
              respuestaConTimestamp.clone(),
            );
            return respuestaConTimestamp;
          });
        },
      );
    });
  });
}

function networkFirst(request) {
  return fetch(request)
    .then((respuestaRed) => {
      if (respuestaRed.status === 200) {
        return crearRespuestaConTimestamp(
          respuestaRed,
        ).then((respuestaConTimestamp) => {
          return caches
            .open(CACHE_DYNAMIC)
            .then((cache) => {
              cache.put(
                request,
                respuestaConTimestamp.clone(),
              );
              limpiarCacheLimitado(
                CACHE_DYNAMIC,
                DYNAMIC_LIMIT,
              );
              return respuestaConTimestamp;
            });
        });
      }
      return respuestaRed;
    })
    .catch(() => {
      console.warn(
        "[SW] Falla de red. Verificando respaldo en caché con TTL inyectado...",
      );

      return caches
        .match(request)
        .then((respuestaCache) => {
          if (
            respuestaCache &&
            esRespuestaFresca(
              respuestaCache,
              TTL_MAX_SECONDS,
            )
          ) {
            return respuestaCache;
          }

          return new Response(
            JSON.stringify({
              error: true,
              mensaje:
                "La conexión falló y los datos locales han expirado o no existen.",
            }),
            {
              headers: {
                "Content-Type": "application/json",
              },
            },
          );
        });
    });
}
