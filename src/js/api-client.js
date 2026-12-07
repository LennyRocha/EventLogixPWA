(function (root) {
  'use strict';
  var API_PREDETERMINADA = 'https://eventlogixapi.onrender.com';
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
    // La primera consulta puede tardar mientras arranca el servidor de Render.
    var espera = opciones.method === 'POST' ? 25000 : 90000;
    var timer = setTimeout(function () { controller.abort(); }, espera);
    return fetch(base + '/api/' + ruta, Object.assign({}, opciones, { signal: controller.signal }))
      .then(function (response) {
        var contexto = '/api/' + ruta + ' (HTTP ' + response.status + '): ';
        return response.json().catch(function (error) {
          if (error.name === 'AbortError') throw error;
          throw new Error(contexto + 'El servidor no devolvió JSON válido.');
        }).then(function (body) {
          if (!response.ok || !body || !body.ok) {
            throw new Error(contexto + ((body && body.error && body.error.mensaje) || 'La API rechazó la operación.'));
          }
          if (ruta === 'metricas' && body.data && !body.data.generadoEn) {
            return Object.assign({}, body.data, { generadoEn: body.timestamp });
          }
          return body.data;
        });
      }).catch(function (error) {
        if (error.name === 'AbortError') throw new Error('Se agotó el tiempo de espera para /api/' + ruta + '. Vuelve a intentarlo.');
        throw error;
      }).finally(function () { clearTimeout(timer); });
  }
  function base() {
    return root.EventDB.obtenerConfig('apiBase').then(function (valor) {
      return valor ? normalizarURL(valor) : API_PREDETERMINADA;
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
