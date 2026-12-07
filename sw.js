const CACHE_STATIC = "eventlogix-static-v1";
const CACHE_DATA = "eventlogix-data-v1";
const CACHE_DYNAMIC = "eventlogix-dynamic-v1";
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

const STATIC_URLS = STATIC_FILES.map((archivo) => {
  return new URL(archivo, self.registration.scope).href;
});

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
            cacheName.startsWith("eventlogix-") &&
            cacheName !== CACHE_STATIC &&
            cacheName !== CACHE_DATA &&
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
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  if (
    url.origin === location.origin &&
    STATIC_URLS.includes(url.origin + url.pathname)
  ) {
    console.log(
      "[SW] App Shell con Cache First:",
      url.href,
    );
    event.respondWith(cacheFirstStatic(event.request));
    return;
  }

  // DATOS DE CONSULTA: CACHE FIRST CON TTL DIFERENCIADO.
  if (
    url.pathname === "/api/eventos" ||
    url.pathname === "/api/proveedores" ||
    url.pathname === "/api/asistentes"
  ) {
    const ttl = url.pathname === "/api/asistentes"
      ? TTL_12_HORAS
      : TTL_24_HORAS;
    event.respondWith(cacheFirst(event.request, ttl));
    return;
  }

  // MÉTRICAS: PRIMERO RED Y, SI FALLA, LA ÚLTIMA RESPUESTA GUARDADA.
  if (url.pathname === "/api/metricas") {
    event.respondWith(networkFirst(event.request));
    return;
  }
});

// APP SHELL SIN TTL: LOS ARCHIVOS SE RENUEVAN AL CAMBIAR LA VERSIÓN.
function cacheFirstStatic(request) {
  return caches.open(CACHE_STATIC).then((cache) => {
    return cache.match(request, { ignoreSearch: true }).then((respuestaCache) => {
      if (respuestaCache) return respuestaCache;
      return fetch(request).then((respuestaRed) => {
        if (!respuestaRed.ok) return respuestaRed;
        return cache.put(request, respuestaRed.clone())
          .catch((error) => console.warn("[SW] No se guardó el recurso estático:", error))
          .then(() => respuestaRed);
      });
    });
  });
}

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
  nuevasCabeceras.set(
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

  const fechaGuardada = Number(timestampGuardado);
  if (!Number.isFinite(fechaGuardada)) return false;
  const fechaActual = Date.now();
  const diferenciaSegundos =
    (fechaActual - fechaGuardada) / 1000;

  console.log(
    `[SW] Edad del recurso inyectado: ${diferenciaSegundos.toFixed(1)}s (Máximo permitido: ${maxSegundos}s)`,
  );

  return diferenciaSegundos >= 0 && diferenciaSegundos < maxSegundos;
}

/**
 * Patrones
 */
function cacheFirst(request, TTL_MAX_SECONDS) {
  return caches.open(CACHE_DATA).then((cache) => {
    return cache.match(request).then((respuestaCache) => {
      if (esRespuestaFresca(respuestaCache, TTL_MAX_SECONDS)) {
        return respuestaCache;
      }
      return fetch(request)
        .then((respuestaRed) => {
          if (!respuestaRed.ok) return respuestaRed;
          return crearRespuestaConTimestamp(respuestaRed).then((respuesta) => {
            return cache.put(request, respuesta.clone())
              .catch((error) => console.warn("[SW] No se guardaron los datos:", error))
              .then(() => respuesta);
          });
        })
        .catch(() => respuestaSinConexion(
          respuestaCache ? "DATOS_VENCIDOS" : "SIN_DATOS_LOCALES",
          respuestaCache
            ? "Los datos locales vencieron y no se pudieron actualizar."
            : "No hay conexión ni datos guardados para esta consulta.",
        ));
    });
  });
}

function networkFirst(request) {
  return caches.open(CACHE_DYNAMIC).then((cache) => {
    return fetch(request)
      .then((respuestaRed) => {
        if (!respuestaRed.ok) {
          return cache.match(request).then((respuestaCache) => {
            return respuestaCache || respuestaRed;
          });
        }
        return crearRespuestaConTimestamp(respuestaRed).then((respuesta) => {
          return cache.put(request, respuesta.clone())
            .catch((error) => console.warn("[SW] No se guardaron las métricas:", error))
            .then(() => limpiarCacheLimitado(CACHE_DYNAMIC, DYNAMIC_LIMIT))
            .then(() => respuesta);
        });
      })
      .catch(() => {
        return cache.match(request).then((respuestaCache) => {
          return respuestaCache || respuestaSinConexion(
            "SIN_METRICAS_LOCALES",
            "No hay conexión ni métricas guardadas del tablero.",
          );
        });
      });
  });
}

// MISMO FORMATO DE RESPUESTA QUE LA API, CON ESTADO HTTP 503.
function respuestaSinConexion(codigo, mensaje) {
  return new Response(JSON.stringify({
    ok: false,
    data: null,
    error: { codigo: codigo, mensaje: mensaje },
    timestamp: new Date().toISOString(),
  }), {
    status: 503,
    headers: { "Content-Type": "application/json" },
  });
}
