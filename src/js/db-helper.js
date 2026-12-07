(function (root) {
  'use strict';
  var DB_NAME = 'eventlogix-operacion';
  var DB_VERSION = 1;
  var ACCESOS = 'outbox_accesos';
  var LOGISTICA = 'outbox_logistica_encuestas';
  var opening;

  function abrir() {
    if (opening) return opening;
    opening = new Promise(function (resolve, reject) {
      var request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        var db = request.result;
        [['padron_asistentes', 'folioBoleto'], ['proveedores_logistica', 'idProveedor'],
          [ACCESOS, 'folioCheckIn'], [LOGISTICA, 'folioRegistro'], ['configuracion', 'clave']]
          .forEach(function (definition) {
            if (!db.objectStoreNames.contains(definition[0])) {
              var store = db.createObjectStore(definition[0], { keyPath: definition[1] });
              if (definition[0].indexOf('outbox_') === 0) {
                store.createIndex('estatusSync', 'estatusSync');
              }
              if (definition[0] === ACCESOS) store.createIndex('folioBoleto', 'folioBoleto');
            }
          });
      };
      request.onerror = function () { opening = null; reject(request.error); };
      request.onblocked = function () { console.warn('Cierra otras pestañas para actualizar IndexedDB.'); };
      request.onsuccess = function () {
        var db = request.result;
        db.onversionchange = function () { db.close(); opening = null; };
        resolve(db);
      };
    });
    return opening;
  }

  // La promesa termina al confirmar TODA la transacción, no al terminar un request.
  function transaccion(stores, mode, work) {
    return abrir().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(stores, mode);
        var result;
        var failure;
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { failure = failure || tx.error; };
        tx.onabort = function () { reject(failure || tx.error || new Error('Transacción cancelada')); };
        function abort(error) { failure = error; tx.abort(); }
        try { work(tx, function (value) { result = value; }, abort); }
        catch (error) { abort(error); }
      });
    });
  }

  function listar(store) {
    return transaccion([store], 'readonly', function (tx, done) {
      tx.objectStore(store).getAll().onsuccess = function (event) { done(event.target.result); };
    });
  }
  function obtenerConfig(clave) {
    return transaccion(['configuracion'], 'readonly', function (tx, done) {
      tx.objectStore('configuracion').get(clave).onsuccess = function (event) {
        done(event.target.result ? event.target.result.valor : null);
      };
    });
  }
  function guardarConfig(clave, valor) {
    return transaccion(['configuracion'], 'readwrite', function (tx) {
      tx.objectStore('configuracion').put({ clave: clave, valor: valor });
    });
  }
  function guardarCatalogos(eventos, asistentes, proveedores) {
    return transaccion(['configuracion', 'padron_asistentes', 'proveedores_logistica'], 'readwrite', function (tx) {
      tx.objectStore('configuracion').put({ clave: 'eventos', valor: eventos });
      tx.objectStore('configuracion').put({ clave: 'catalogosActualizados', valor: new Date().toISOString() });
      // Conserva fotografías locales cuando el servidor aún no recibió el acceso.
      asistentes.forEach(function (persona) {
        var store = tx.objectStore('padron_asistentes');
        store.get(persona.folioBoleto).onsuccess = function (event) {
          var previo = event.target.result;
          var copia = Object.assign({}, persona);
          if (!copia.fotoCredencialBase64 && previo) copia.fotoCredencialBase64 = previo.fotoCredencialBase64;
          store.put(copia);
        };
      });
      proveedores.forEach(function (proveedor) { tx.objectStore('proveedores_logistica').put(proveedor); });
    });
  }
  function guardarAcceso(registro) {
    return transaccion([ACCESOS, 'padron_asistentes', 'configuracion'], 'readwrite', function (tx, done, abort) {
      var padron = tx.objectStore('padron_asistentes');
      padron.get(registro.folioBoleto).onsuccess = function (event) {
        var persona = event.target.result;
        tx.objectStore(ACCESOS).getAll().onsuccess = function (eventAccesos) {
          var registros = eventAccesos.target.result;
          tx.objectStore('configuracion').get('eventos').onsuccess = function (eventEventos) {
            var eventos = eventEventos.target.result ? eventEventos.target.result.valor : [];
            var problema = root.Reglas.validarAcceso(registro, persona, registros, eventos);
            if (problema) { abort(new Error(problema)); return; }
            var nuevo = Object.assign({}, registro, { estatusSync: 'pendiente' });
            tx.objectStore(ACCESOS).add(nuevo);
            padron.put(Object.assign({}, persona || registro.asistente, {
              folioBoleto: registro.folioBoleto, yaIngreso: true,
              timestampIngreso: registro.timestampIngreso, idSala: registro.idSala,
              fotoCredencialBase64: registro.fotoGafeteBase64 || (persona && persona.fotoCredencialBase64) || ''
            }));
            done(nuevo);
          };
        };
      };
    });
  }
  function guardarLogistica(registro) {
    return transaccion([LOGISTICA], 'readwrite', function (tx, done) {
      var nuevo = Object.assign({}, registro, { estatusSync: 'pendiente' });
      tx.objectStore(LOGISTICA).add(nuevo);
      done(nuevo);
    });
  }
  function actualizarEstado(store, id, respuesta) {
    return transaccion([store, 'padron_asistentes'], 'readwrite', function (tx, done, abort) {
      if (['sincronizado', 'duplicado_bloqueado'].indexOf(respuesta.estatus) === -1) {
        abort(new Error(respuesta.error || 'El servidor no confirmó el registro')); return;
      }
      var objectStore = tx.objectStore(store);
      objectStore.get(id).onsuccess = function (event) {
        var registro = event.target.result;
        if (!registro || registro.estatusSync !== 'pendiente') return;
        registro.estatusSync = respuesta.estatus;
        registro.horaPrevia = respuesta.horaPrevia || null;
        registro.mensajeServidor = respuesta.error || '';
        registro.sincronizadoEn = new Date().toISOString();
        objectStore.put(registro);
        if (store === ACCESOS && respuesta.estatus === 'duplicado_bloqueado') {
          var padron = tx.objectStore('padron_asistentes');
          padron.get(registro.folioBoleto).onsuccess = function (personaEvent) {
            var persona = personaEvent.target.result;
            if (!persona) return;
            persona.yaIngreso = !!respuesta.horaPrevia;
            persona.timestampIngreso = respuesta.horaPrevia || null;
            if (!respuesta.horaPrevia) persona.idSala = null;
            padron.put(persona);
          };
        }
        done(registro);
      };
    });
  }
  function modificarPendiente(store, id, cambio, eliminar) {
    return transaccion([store, 'padron_asistentes', 'configuracion'], 'readwrite', function (tx, done, abort) {
      tx.objectStore('configuracion').get('syncLock').onsuccess = function (lockEvent) {
        var lock = lockEvent.target.result;
        if (lock && lock.valor.hasta > Date.now()) {
          abort(new Error('Espera a que termine la sincronización para corregir la encuesta.')); return;
        }
        tx.objectStore(store).get(id).onsuccess = function (event) {
        var registro = event.target.result;
        if (!registro || registro.estatusSync !== 'pendiente') {
          abort(new Error('Solo se pueden modificar registros pendientes.')); return;
        }
        // Los accesos afectan padrón y aforo: no se editan ni eliminan desde la bandeja.
        if (store !== LOGISTICA || registro.tipoRegistro !== 'encuesta_salida') {
          abort(new Error('Solo las encuestas pendientes permiten corrección individual.')); return;
        }
        if (eliminar) tx.objectStore(store).delete(id);
        else {
          var nota = Number(cambio.calificacionEstrellas);
          if (!Number.isInteger(nota) || nota < 1 || nota > 5) { abort(new Error('Calificación de 1 a 5.')); return; }
          registro.calificacionEstrellas = nota;
          tx.objectStore(store).put(registro);
        }
        done(registro);
        };
      };
    });
  }
  // Lease compartido por pestañas y SW; además el servidor es idempotente por folio.
  function tomarCandado(owner) {
    return transaccion(['configuracion'], 'readwrite', function (tx, done) {
      var store = tx.objectStore('configuracion');
      store.get('syncLock').onsuccess = function (event) {
        var lock = event.target.result;
        if (lock && lock.valor.hasta > Date.now()) { done(false); return; }
        store.put({ clave: 'syncLock', valor: { owner: owner, hasta: Date.now() + 60000 } });
        done(true);
      };
    });
  }
  function soltarCandado(owner) {
    return transaccion(['configuracion'], 'readwrite', function (tx) {
      var store = tx.objectStore('configuracion');
      store.get('syncLock').onsuccess = function (event) {
        if (event.target.result && event.target.result.valor.owner === owner) store.delete('syncLock');
      };
    });
  }
  root.EventDB = {
    abrir: abrir, listar: listar, obtenerConfig: obtenerConfig, guardarConfig: guardarConfig,
    guardarCatalogos: guardarCatalogos, guardarAcceso: guardarAcceso, guardarLogistica: guardarLogistica,
    actualizarEstado: actualizarEstado, modificarPendiente: modificarPendiente,
    tomarCandado: tomarCandado, soltarCandado: soltarCandado,
    ACCESOS: ACCESOS, LOGISTICA: LOGISTICA
  };
})(typeof self !== 'undefined' ? self : globalThis);
