const capacidesPWA = {
  serviceWorker: "serviceWorker" in navigator,
  cacheAPI: "caches" in window,
  indexedDB: "indexedDB" in window,
  pushNotifications: "PushManager" in window,
  webBluetooth: "bluetooth" in navigator,
  storage: "storage" in navigator,
  sync: "SyncManager" in window,
  camara: !!(
    navigator.mediaDevices &&
    navigator.mediaDevices.getUserMedia
  ),
};

if (capacidesPWA.serviceWorker) {
  console.log("Service worker disponible");
  navigator.serviceWorker
    .register("./sw.js")
    .then((registro) => {
      console.log(
        "Service worker registrado. Scope:",
        registro.scope,
      );
    })
    .catch((error) => {
      console.error(
        "No se pudo registrar el service worker:",
        error,
      );
    });
} else {
  console.log("Service worker no disponible");
}
