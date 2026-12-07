(function (root) {
  'use strict';
  function normalizarURL(valor) {
    var url = new URL(valor);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].indexOf(url.hostname) !== -1)) {
      throw new Error('Usa una API HTTPS, o localhost para desarrollo.');
    }
    if (url.username || url.password || url.search || url.hash) throw new Error('Introduce solo la URL base de la API.');
    return url.href.replace(/\/$/, '').replace(/\/api$/, '');
  }
  function peticion(base, ruta, opciones) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 12000);
    return fetch(base + '/api/' + ruta, Object.assign({}, opciones, { signal: controller.signal }))
      .then(function (response) {
        return response.json().then(function (body) {
          if (!response.ok || !body.ok) throw new Error((body.error && body.error.mensaje) || 'La API rechazó la operación.');
          return body.data;
        });
      }).finally(function () { clearTimeout(timer); });
  }
  function base() {
    return root.EventDB.obtenerConfig('apiBase').then(function (valor) {
      if (valor) return valor;
      if (['localhost', '127.0.0.1'].indexOf(root.location.hostname) !== -1) return 'http://localhost:3000';
      throw new Error('Configura la dirección HTTPS del servidor en Conexión.');
    });
  }
  function get(ruta, refrescar) {
    return base().then(function (url) { return peticion(url, ruta, refrescar ? { cache: 'reload' } : {}); });
  }
  function post(ruta, registros) {
    return base().then(function (url) {
      return peticion(url, ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(registros) });
    });
  }
  root.EventAPI = { normalizarURL: normalizarURL, base: base, get: get, post: post };
})(typeof self !== 'undefined' ? self : globalThis);
