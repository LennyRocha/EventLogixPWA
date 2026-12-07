(function (root) {
  'use strict';
  var TAG = 'sync-eventlogix';
  function sincronizarPendientes() {
    var owner = 'sync-' + crypto.randomUUID();
    return root.EventDB.tomarCandado(owner).then(function (adquirido) {
      if (!adquirido) throw new Error('Otra sincronización está en curso. Reintenta en unos segundos.');
      var resumen = { sincronizados: 0, bloqueados: 0, errores: [] };
      return Promise.all([root.EventDB.listar(root.EventDB.ACCESOS), root.EventDB.listar(root.EventDB.LOGISTICA)])
        .then(function (listas) {
          var trabajos = [];
          listas.forEach(function (registros, indice) {
            var store = indice === 0 ? root.EventDB.ACCESOS : root.EventDB.LOGISTICA;
            var ruta = indice === 0 ? 'accesos' : 'logistica';
            registros.filter(function (r) { return r.estatusSync === 'pendiente'; }).forEach(function (registro) {
              var id = registro.folioCheckIn || registro.folioRegistro;
              trabajos.push(root.EventAPI.post(ruta, [registro]).then(function (respuestas) {
                var respuesta = respuestas.find(function (r) { return r.folio === id; });
                if (!respuesta) throw new Error('La API no confirmó el folio ' + id);
                return root.EventDB.actualizarEstado(store, id, respuesta).then(function () {
                  if (respuesta.estatus === 'sincronizado') resumen.sincronizados += 1;
                  else resumen.bloqueados += 1;
                });
              }).catch(function (error) { resumen.errores.push(error.message); }));
            });
          });
          // Espera también a las escrituras IDB. Se conservan los éxitos parciales.
          return Promise.all(trabajos);
        }).then(function () {
          if (resumen.errores.length) {
            var error = new Error(resumen.errores[0]);
            error.resumen = resumen;
            throw error;
          }
          return resumen;
        }).finally(function () { return root.EventDB.soltarCandado(owner); });
    });
  }
  root.EventSync = { TAG: TAG, sincronizarPendientes: sincronizarPendientes };
})(typeof self !== 'undefined' ? self : globalThis);

