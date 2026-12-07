(function (root) {
  'use strict';
  function consultarPermiso() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('desconocido');
    return navigator.permissions.query({ name: 'geolocation' })
      .then(function (permiso) { return permiso.state; })
      .catch(function () { return 'desconocido'; });
  }
  // No se antepone una consulta asíncrona: Safari conserva el gesto del clic.
  function obtener(opciones) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error('Ubicación no disponible. Selecciona la puerta manualmente.')); return; }
      navigator.geolocation.getCurrentPosition(function (position) {
        resolve({ lat: position.coords.latitude, lng: position.coords.longitude,
          precisionMetros: position.coords.accuracy, fecha: new Date(position.timestamp).toISOString() });
      }, function (error) {
        var mensajes = { 1: 'Permiso denegado.', 2: 'No se pudo localizar el dispositivo.', 3: 'Se agotó el tiempo de espera (TIMEOUT).' };
        var problema = new Error((mensajes[error.code] || error.message) + ' Selecciona la puerta y el andén manualmente.');
        problema.code = error.code;
        reject(problema);
      }, Object.assign({ enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }, opciones));
    });
  }
  function distancia(a, b) {
    function rad(value) { return value * Math.PI / 180; }
    var dlat = rad(b.lat - a.lat), dlng = rad(b.lng - a.lng);
    var h = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dlng / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  root.GeoHelper = { consultarPermiso: consultarPermiso, obtener: obtener, distancia: distancia };
})(window);
