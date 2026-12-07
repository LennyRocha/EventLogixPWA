(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var estado = { eventos: [], asistentes: [], proveedores: [], retrato: '', evidencia: '', coordenadas: null, manual: false, tipoFoto: 'retrato' };
  var registroSW;
  var syncManual = null;
  var canal = 'BroadcastChannel' in window ? new BroadcastChannel('eventlogix-outbox') : null;
  function mensaje(texto, tipo) {
    if (tipo === 'error') { error(new Error(texto)); return; }
    UI.toast(texto, tipo);
  }
  function error(problema) {
    var texto = problema.message || String(problema);
    var opciones = { titulo: 'No se pudo completar', texto: texto };
    if (texto.indexOf('Boleto no encontrado') !== -1) {
      var folio = $('folio').value.trim().toUpperCase();
      opciones = {
        titulo: 'Boleto no encontrado',
        texto: 'No encontramos el folio ' + folio + ' en los datos de este dispositivo. Revisa que esté bien escrito o registra a la persona en sitio.',
        boton: 'Registrar en sitio', cancelar: 'Revisar boleto',
        accion: function () { navegar('puerta', 'alta_sitio'); $('nombre').focus(); }
      };
    } else if (texto.indexOf('Acceso bloqueado') !== -1) {
      opciones.titulo = 'Este boleto ya fue utilizado';
      opciones.etiqueta = 'ACCESO BLOQUEADO';
    } else if (texto.indexOf('Sala llena') !== -1) {
      opciones.titulo = 'Esta sala ya está llena';
      opciones.boton = 'Elegir otra sala';
      opciones.accion = function () { $('sala').focus(); $('sala').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    } else if (texto.indexOf('Captura el retrato') !== -1) {
      opciones.titulo = 'Falta la fotografía del gafete';
      opciones.boton = 'Volver al registro';
      opciones.accion = function () { $('abrir-retrato').focus(); };
    } else if (texto.indexOf('foto de evidencia') !== -1) {
      opciones.titulo = 'La entrega necesita evidencia';
      opciones.boton = 'Volver a la entrega';
      opciones.accion = function () { $('abrir-evidencia').focus(); };
    }
    UI.modal(opciones);
  }
  function indicador() { $('red').textContent = navigator.onLine ? 'En línea' : 'Sin conexión'; $('red').className = navigator.onLine ? 'pill' : 'pill offline'; }
  function ocupado(button, work) {
    if (button.disabled) return Promise.resolve();
    var texto = button.dataset.cargando || 'Guardando…';
    var restaurar = UI.botonCargando(button, texto);
    var terminar = UI.iniciarCarga(texto);
    return Promise.resolve().then(work).catch(error).finally(function () { restaurar(); terminar(); });
  }
  function opcion(select, value, label) { var option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option); }
  function llenarCatalogos() {
    return Promise.all([EventDB.obtenerConfig('eventos'), EventDB.listar('padron_asistentes'), EventDB.listar('proveedores_logistica'), EventDB.obtenerConfig('catalogosActualizados')])
      .then(function (datos) {
        estado.eventos = datos[0] || []; estado.asistentes = datos[1]; estado.proveedores = datos[2];
        var salaAnterior = $('sala').value, puertaAnterior = $('puerta').value, proveedorAnterior = $('proveedor').value;
        $('sala').replaceChildren(); $('puerta').replaceChildren(); $('proveedor').replaceChildren();
        opcion($('sala'), '', 'Selecciona una sala'); opcion($('puerta'), '', 'Selecciona puerta'); opcion($('proveedor'), '', 'Selecciona proveedor');
        Reglas.salas(estado.eventos).forEach(function (s) { opcion($('sala'), s.idSala, s.nombreSala + ' · cupo ' + s.cupoMaximo); });
        estado.eventos.forEach(function (e) { e.puertasAcceso.forEach(function (p) { opcion($('puerta'), p.idPuerta, p.nombrePuerta); }); });
        $('agenda-proveedores').replaceChildren();
        estado.proveedores.forEach(function (p) {
          opcion($('proveedor'), p.idProveedor, p.empresa);
          var fila = Tablero.texto('div', '', 'fila'); fila.append(Tablero.texto('strong', p.empresa), Tablero.texto('p', p.horaPactada + ' · ' + p.cantidadPactada + ' unidades · ' + p.recursoEntregado), Tablero.texto('small', p.contacto)); $('agenda-proveedores').append(fila);
        });
        $('sala').value = salaAnterior; $('puerta').value = puertaAnterior; $('proveedor').value = proveedorAnterior;
        if (estado.eventos[0]) { $('evento-nombre').textContent = estado.eventos[0].nombreEvento; $('evento-sede').textContent = estado.eventos[0].fecha + ' · ' + estado.eventos[0].sede; }
        $('catalogos-fecha').textContent = datos[3] ? 'Última descarga: ' + new Date(datos[3]).toLocaleString('es-MX') : 'Aún no hay padrón descargado.';
        $('preparacion').hidden = !!estado.eventos.length;
        $('padron-estado').textContent = estado.eventos.length ? 'Padrón disponible' : 'Sin padrón';
      });
  }
  function descargar() {
    return Promise.all([EventAPI.get('eventos', true), EventAPI.get('asistentes', true), EventAPI.get('proveedores', true)])
      .then(function (datos) { return EventDB.guardarCatalogos(datos[0], datos[1], datos[2]); })
      .then(function () { return llenarCatalogos(); }).then(function () { return Tablero.actualizar(); })
      .then(function () { mensaje('Padrón, salas, agenda y proveedores disponibles sin conexión.'); });
  }
  function renderizarColaOutbox() {
    return Promise.all([EventDB.listar(EventDB.ACCESOS), EventDB.listar(EventDB.LOGISTICA)])
      .then(function (listas) {
        var todos = listas[0].concat(listas[1]).sort(function (a, b) { return (b.timestampIngreso || b.timestampRegistro).localeCompare(a.timestampIngreso || a.timestampRegistro); });
        var pendientes = todos.filter(function (r) { return r.estatusSync === 'pendiente'; }).length;
        $('resumen-cola').textContent = todos.length + ' registros · ' + pendientes + ' pendientes'; $('cola').replaceChildren();
        var bloqueados = todos.filter(function (r) { return r.estatusSync === 'duplicado_bloqueado'; }).length;
        $('pendientes-menu').textContent = pendientes + bloqueados;
        $('pendientes-menu').hidden = !(pendientes + bloqueados);
        $('estado-dispositivo').textContent = bloqueados ? 'Hay registros por revisar' : (pendientes ? pendientes + ' envíos pendientes' : 'Datos locales protegidos');
        $('estado-dispositivo-detalle').textContent = pendientes ? 'Se enviarán cuando haya conexión.' : 'Puedes seguir operando sin red.';
        var filtro = $('filtro-cola').value;
        var visibles = todos.filter(function (r) { return filtro === 'todos' || r.estatusSync === filtro; });
        visibles.forEach(function (r) {
          var fila = Tablero.texto('div', '', 'fila'); var id = r.folioCheckIn || r.folioRegistro;
          var etiquetas = { pendiente: 'Pendiente de envío', sincronizado: 'Enviado al servidor', duplicado_bloqueado: 'Requiere atención' };
          fila.append(Tablero.texto('strong', r.folioBoleto || (r.tipoRegistro === 'encuesta_salida' ? 'Encuesta · ' + r.calificacionEstrellas + ' ★' : 'Entrega · ' + r.idProveedor)), Tablero.texto('p', new Date(r.timestampIngreso || r.timestampRegistro).toLocaleString('es-MX')), Tablero.texto('span', etiquetas[r.estatusSync], 'estado ' + r.estatusSync), Tablero.texto('p', 'Referencia: ' + id, 'nota'));
          if (r.horaPrevia) fila.append(Tablero.texto('p', 'Ingreso previo: ' + new Date(r.horaPrevia).toLocaleString('es-MX'), 'nota'));
          if (r.mensajeServidor) fila.append(Tablero.texto('p', r.mensajeServidor, 'nota'));
          if (r.tipoRegistro === 'encuesta_salida' && r.estatusSync === 'pendiente') {
            ['Corregir', 'Eliminar'].forEach(function (accion) {
              var button = Tablero.texto('button', accion, 'secundario'); button.type = 'button';
              button.addEventListener('click', function () {
                UI.modal({
                  titulo: accion === 'Corregir' ? 'Corregir esta opinión' : '¿Eliminar esta opinión?',
                  texto: accion === 'Corregir' ? 'Puedes ajustar su calificación porque todavía no se ha enviado al servidor.' : 'Se eliminará únicamente esta encuesta pendiente. Esta acción no se puede deshacer.',
                  boton: accion === 'Corregir' ? 'Guardar calificación' : 'Eliminar encuesta',
                  cancelar: 'Cancelar', calificacion: accion === 'Corregir' ? r.calificacionEstrellas : null
                }).then(function (respuesta) {
                  if (!respuesta) return;
                  ocupado(button, function () { return EventDB.modificarPendiente(EventDB.LOGISTICA, id, { calificacionEstrellas: respuesta.calificacion }, accion === 'Eliminar').then(refrescarLocal).then(function () { mensaje(accion === 'Corregir' ? 'Calificación actualizada.' : 'Encuesta eliminada.'); }); });
                });
              }); fila.append(button);
            });
          }
          $('cola').append(fila);
        });
        if (!visibles.length) {
          var vacio = Tablero.texto('div', '', 'queue-empty');
          vacio.append(Tablero.texto('strong', todos.length ? 'No hay registros en esta categoría' : 'Todo listo para comenzar'), Tablero.texto('p', todos.length ? 'Prueba otro filtro para ver los demás envíos.' : 'Los accesos, entregas y encuestas que captures aparecerán aquí.'));
          $('cola').append(vacio);
        }
      });
  }
  function refrescarLocal() {
    return Promise.all([renderizarColaOutbox(), llenarCatalogos(), Tablero.renderizar()]);
  }
  function sincronizarEnPagina(manual) {
    return EventSync.sincronizarPendientes().then(function (resumen) {
      if (resumen.sincronizados || resumen.bloqueados) mensaje('Enviados: ' + resumen.sincronizados + '. Por revisar: ' + resumen.bloqueados + '.');
      else if (manual) mensaje('No hay envíos pendientes. Todo está al día.');
      if (canal) canal.postMessage('actualizar');
      return refrescarLocal();
    }).catch(function (problema) { return refrescarLocal().then(function () { throw problema; }); });
  }
  function solicitarSync(manual) {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      return navigator.serviceWorker.ready.then(function (reg) {
        if (manual && reg.active) {
          return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () {
              syncManual = null;
              reject(new Error('El envío está tardando. Tus registros siguen guardados; consulta sus estados en Sincronización.'));
            }, 35000);
            syncManual = {
              terminar: function (problema) { clearTimeout(timer); syncManual = null; if (problema) reject(problema); else resolve(); }
            };
            reg.active.postMessage({ tipo: 'SINCRONIZAR' });
          });
        }
        return reg.sync.register(EventSync.TAG);
      });
    }
    if (navigator.onLine || manual) return sincronizarEnPagina(manual);
    return Promise.resolve();
  }
  function despuesDeGuardar() {
    if (canal) canal.postMessage('actualizar');
    return refrescarLocal().then(function () {
      // El dato ya está confirmado en IDB aunque el registro de sync falle.
      solicitarSync(false).catch(function (e) { mensaje('Guardado localmente. Envío pendiente: ' + e.message, 'info'); });
    });
  }
  function limpiarRetrato() {
    estado.retrato = '';
    $('retrato-listo').hidden = true;
    $('retrato-preview').removeAttribute('src');
  }
  function abrirCamara(tipo) {
    estado.tipoFoto = tipo;
    $('camara-titulo').textContent = tipo === 'retrato' ? 'Retrato para gafete' : 'Evidencia de recepción';
    $('camara-estado').textContent = 'Abriendo cámara…'; $('tomar-foto').disabled = true;
    $('camara-cargando').hidden = false;
    $('camara-dialog').showModal();
    // La llamada ocurre directamente en el clic de aceptación.
    CameraHelper.abrir($('camara-video'), tipo === 'retrato' ? 'user' : 'environment').then(function () {
      $('camara-estado').textContent = 'Encuadra la imagen y captura.'; $('tomar-foto').disabled = false;
    }).catch(function (e) { $('camara-estado').textContent = 'No se pudo abrir la cámara: ' + e.message + '. Revisa los permisos del sitio.'; })
      .finally(function () { $('camara-cargando').hidden = true; });
  }
  function cerrarCamara() { CameraHelper.detener(); $('camara-dialog').close(); }
  function puertaSeleccionada() {
    var puertas = estado.eventos.reduce(function (list, e) { return list.concat(e.puertasAcceso); }, []);
    return puertas.find(function (p) { return p.idPuerta === $('puerta').value; });
  }
  function activarManual(texto) {
    estado.coordenadas = null; estado.manual = true; $('plan-b').hidden = false; $('ubicacion-estado').textContent = texto;
    $('anden').required = true;
    UI.actualizarRequeridos($('form-entrega'));
  }
  function cambiarModo(modo, sugerido, reiniciar) {
    var cambio = $('metodo').value !== modo;
    var alta = modo === 'alta_sitio';
    $('metodo').value = modo;
    $('alta-datos').hidden = !alta;
    $('nombre').required = alta;
    $('correo').required = alta;
    $('folio').readOnly = alta;
    $('buscar-boleto').hidden = alta;
    $('modo-padron').setAttribute('aria-pressed', String(!alta));
    $('modo-sitio').setAttribute('aria-pressed', String(alta));
    $('form-acceso-titulo').textContent = alta ? 'Registrar un asistente nuevo' : 'Validar boleto';
    $('form-acceso-descripcion').textContent = alta ? 'Captura sus datos y genera un gafete en este momento.' : 'Busca a la persona en el padrón del evento.';
    $('paso-persona').textContent = alta ? 'Datos del nuevo asistente' : 'Identifica al asistente';
    $('folio-label').textContent = alta ? 'Folio del nuevo asistente' : 'Folio del boleto';
    $('folio-ayuda').textContent = alta ? 'Este folio quedará asociado a su credencial digital.' : 'Escribe el folio que aparece en su boleto.';
    $('foto-obligatoria').textContent = alta ? 'Obligatoria *' : 'Si no tiene retrato';
    UI.actualizarRequeridos($('form-acceso'));
    if (cambio || reiniciar || sugerido) {
      $('folio').value = alta ? (sugerido || 'SITIO-' + crypto.randomUUID().slice(0, 8).toUpperCase()) : '';
      $('nombre').value = ''; $('correo').value = '';
      $('boleto-resultado').hidden = true;
      limpiarRetrato();
    }
  }
  function navegar(vista, modo, sugerido) {
    CameraHelper.detener();
    if (vista === 'puerta') cambiarModo(modo || 'padron_local', sugerido);
    document.querySelectorAll('.vista').forEach(function (section) { section.hidden = section.id !== 'vista-' + vista; });
    document.querySelectorAll('[data-vista]').forEach(function (b) {
      var activo = b.dataset.vista === vista;
      b.classList.toggle('activo', activo);
      if (activo) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var paginas = {
      puerta: ['CONTROL DE ACCESO', 'Acreditación', 'Elige boleto del padrón o registro en sitio y sigue los tres pasos.'],
      proveedores: ['LOGÍSTICA DEL EVENTO', 'Proveedores', 'Recibe entregas y registra su condición con evidencia.'],
      encuesta: ['EXPERIENCIA DEL ASISTENTE', 'Encuesta de salida', 'Una opinión rápida, lista para la siguiente persona.'],
      tablero: ['SEGUIMIENTO EN TIEMPO REAL', 'Tablero del evento', 'Consulta la ocupación de salas y la satisfacción del evento.'],
      bandeja: ['CONTROL DE ENVÍOS', 'Sincronización', 'Todos los registros de este equipo y su estado de envío.'],
      configuracion: ['PREPARACIÓN DEL EQUIPO', 'Configuración', 'Conecta el servidor y prepara los datos para trabajar sin red.']
    };
    $('pagina-etiqueta').textContent = paginas[vista][0];
    $('pagina-titulo').textContent = paginas[vista][1];
    $('ruta-actual').textContent = paginas[vista][1];
    $('pagina-descripcion').textContent = paginas[vista][2];
    document.title = paginas[vista][1] + ' · EventLogix';
    UI.cerrarMenu(false);
    $('pagina-titulo').focus({ preventScroll: true });
    if (vista === 'tablero') ocupado($('actualizar-tablero'), Tablero.actualizar);
    if (vista === 'bandeja') renderizarColaOutbox().catch(error);
  }
  function buscarBoleto() {
    var folio = $('folio').value.trim().toUpperCase();
    if (!folio) {
      UI.modal({ titulo: 'Escribe el folio del boleto', texto: 'Este campo es obligatorio. Captura el folio para buscar a la persona en el padrón.', boton: 'Escribir boleto', accion: function () { $('folio').focus(); } });
      return Promise.resolve();
    }
    if (!estado.eventos.length) { prepararPrimero(); return Promise.resolve(); }
    return Promise.all([EventDB.listar('padron_asistentes'), EventDB.listar(EventDB.ACCESOS)]).then(function (datos) {
      estado.asistentes = datos[0];
      var persona = datos[0].find(function (p) { return p.folioBoleto === folio; });
      if (!persona) throw new Error('Boleto no encontrado. Usa el registro en sitio.');
      var previo = datos[1].find(function (r) { return r.folioBoleto === folio && r.estatusSync !== 'duplicado_bloqueado'; });
      if (persona.yaIngreso || previo) {
        var hora = previo ? previo.timestampIngreso : persona.timestampIngreso;
        throw new Error('Acceso bloqueado: este boleto ingresó el ' + (hora ? new Date(hora).toLocaleString('es-MX') : 'turno actual') + '.');
      }
      $('persona-nombre').textContent = persona.nombreCompleto;
      $('persona-datos').textContent = persona.tipoPase.toUpperCase() + ' · ' + persona.correo;
      $('boleto-resultado').hidden = false;
      $('foto-obligatoria').textContent = persona.fotoCredencialBase64 ? 'Ya tiene retrato' : 'Obligatoria *';
    });
  }
  function prepararPrimero() {
    UI.modal({ titulo: 'Primero prepara el padrón', texto: 'Este dispositivo aún no tiene los datos del evento. Conecta el servidor y descarga el padrón antes de registrar accesos o entregas.', boton: 'Ir a configuración', cancelar: 'Volver', accion: function () { navegar('configuracion'); } });
  }
  document.querySelectorAll('[data-vista]').forEach(function (button) {
    button.addEventListener('click', function () { navegar(button.dataset.vista, button.dataset.modo); });
  });
  $('modo-padron').addEventListener('click', function () { navegar('puerta', 'padron_local'); });
  $('modo-sitio').addEventListener('click', function () { navegar('puerta', 'alta_sitio'); $('nombre').focus(); });
  $('ayuda-registro').addEventListener('click', function () { navegar('puerta', 'alta_sitio'); $('nombre').focus(); });
  $('ir-configuracion').addEventListener('click', function () { navegar('configuracion'); });
  $('metodo').addEventListener('change', function () { navegar('puerta', $('metodo').value); });
  $('buscar-boleto').addEventListener('click', function () { ocupado(this, buscarBoleto); });
  $('folio').addEventListener('keydown', function (event) { if (event.key === 'Enter' && $('metodo').value === 'padron_local') { event.preventDefault(); ocupado($('buscar-boleto'), buscarBoleto); } });
  $('folio').addEventListener('input', function () { limpiarRetrato(); $('boleto-resultado').hidden = true; });
  $('filtro-cola').addEventListener('change', function () { renderizarColaOutbox().catch(error); });
  $('abrir-retrato').addEventListener('click', function () { abrirCamara('retrato'); });
  $('abrir-evidencia').addEventListener('click', function () { abrirCamara('evidencia'); });
  $('cerrar-camara').addEventListener('click', cerrarCamara);
  $('camara-dialog').addEventListener('cancel', function () { CameraHelper.detener(); });
  $('tomar-foto').addEventListener('click', function () {
    try {
      var foto = CameraHelper.fotografiar($('camara-video'), estado.tipoFoto);
      if (estado.tipoFoto === 'retrato') { estado.retrato = foto; $('retrato-preview').src = foto; $('retrato-listo').hidden = false; }
      else { estado.evidencia = foto; $('evidencia-preview').src = foto; $('evidencia-preview').hidden = false; }
      cerrarCamara();
    } catch (e) { $('camara-estado').textContent = e.message; }
  });
  $('form-acceso').addEventListener('submit', function (event) {
    event.preventDefault();
    if (!estado.eventos.length) { prepararPrimero(); return; }
    if (!UI.validarFormulario(event.target)) return;
    var folio = $('folio').value.trim().toUpperCase();
    var registro = { folioCheckIn: crypto.randomUUID(), folioBoleto: folio, idSala: $('sala').value,
      timestampIngreso: new Date().toISOString(), fotoGafeteBase64: estado.retrato, metodoValidacion: $('metodo').value };
    var persona = estado.asistentes.find(function (p) { return p.folioBoleto === folio; });
    if (registro.metodoValidacion === 'alta_sitio') {
      registro.asistente = { folioBoleto: folio, nombreCompleto: $('nombre').value.trim(), correo: $('correo').value.trim(), tipoPase: $('pase').value, fotoCredencialBase64: estado.retrato };
      persona = registro.asistente;
    }
    ocupado(event.submitter, function () {
      return EventDB.guardarAcceso(registro).then(function () {
        $('gafete-nombre').textContent = persona.nombreCompleto; $('gafete-pase').textContent = persona.tipoPase.toUpperCase(); $('gafete-folio').textContent = folio;
        $('gafete-foto').src = registro.fotoGafeteBase64 || persona.fotoCredencialBase64; $('gafete-hora').textContent = new Date(registro.timestampIngreso).toLocaleString('es-MX');
        $('codigo-visual').replaceChildren();
        Array.from(folio + registro.folioCheckIn.slice(0, 12)).forEach(function (c) { var barra = document.createElement('span'); barra.style.width = (c.charCodeAt(0) % 4 + 1) + 'px'; $('codigo-visual').append(barra); });
        $('credencial').hidden = false; $('sin-credencial').hidden = true; mensaje('Acceso registrado y gafete emitido.');
        document.querySelector('.preview-heading .eyebrow').textContent = 'ÚLTIMO GAFETE GENERADO';
        $('form-acceso').reset();
        cambiarModo(registro.metodoValidacion, null, true);
        $('boleto-resultado').hidden = true;
        return despuesDeGuardar();
      });
    });
  });
  $('proveedor').addEventListener('change', function () {
    var p = estado.proveedores.find(function (p) { return p.idProveedor === $('proveedor').value; });
    $('proveedor-detalle').textContent = p ? p.recursoEntregado + ' · Pactado: ' + p.cantidadPactada + ' · ' + p.horaPactada : '';
    estado.evidencia = ''; $('evidencia-preview').hidden = true;
    actualizarAvisoEvidencia();
  });
  function actualizarAvisoEvidencia() {
    var proveedor = estado.proveedores.find(function (p) { return p.idProveedor === $('proveedor').value; });
    var cantidad = $('cantidad').value;
    $('aviso-evidencia').hidden = !(proveedor && ($('condicion').value !== 'completa' || (cantidad !== '' && Number(cantidad) < proveedor.cantidadPactada)));
  }
  $('cantidad').addEventListener('input', actualizarAvisoEvidencia);
  $('condicion').addEventListener('change', actualizarAvisoEvidencia);
  $('puerta').addEventListener('change', function () {
    estado.coordenadas = null; estado.manual = false; $('anden').value = ''; $('plan-b').hidden = true; $('ubicacion-estado').textContent = 'Sin ubicación registrada.';
    $('anden').required = false;
    UI.actualizarRequeridos($('form-entrega'));
    var puerta = puertaSeleccionada(); if (puerta && puerta.esInteriorSinGPS) activarManual('Muelle interior: indica el andén físico. No se requiere GPS.');
  });
  $('usar-manual').addEventListener('click', function () { activarManual('Plan B: indica el andén o puerta física.'); });
  $('obtener-ubicacion').addEventListener('click', function () {
    var puerta = puertaSeleccionada(); if (!puerta) { mensaje('Selecciona primero la puerta de descarga.', 'error'); return; }
    if (puerta.esInteriorSinGPS) { activarManual('Muelle techado: utiliza el andén físico.'); return; }
    var restaurarUbicacion = UI.botonCargando($('obtener-ubicacion'), 'Buscando ubicación…');
    var terminarUbicacion = UI.iniciarCarga('Buscando ubicación…');
    $('ubicacion-estado').textContent = 'Buscando ubicación…';
    GeoHelper.obtener({ enableHighAccuracy: false }).then(function (coords) {
      // No atribuye la fuente a GPS: accuracy es un margen de error, no el tipo de sensor.
      estado.coordenadas = coords; estado.manual = false; $('plan-b').hidden = true;
      $('anden').required = false;
      UI.actualizarRequeridos($('form-entrega'));
      var metros = GeoHelper.distancia(coords, { lat: puerta.latitudRef, lng: puerta.longitudRef });
      $('ubicacion-estado').textContent = 'Margen de error: ±' + Math.round(coords.precisionMetros) + ' m · Distancia al muelle: ' + Math.round(metros) + ' m. ' + (coords.precisionMetros <= 100 ? 'Buena precisión.' : 'Ubicación aproximada; puedes usar el Plan B.') + (metros > 100 ? ' Se marcará fuera de zona de descarga.' : ' Dentro de zona.');
    }).catch(function (e) { activarManual(e.message); }).finally(function () { restaurarUbicacion(); terminarUbicacion(); });
  });
  $('form-entrega').addEventListener('submit', function (event) {
    event.preventDefault();
    if (!estado.eventos.length) { prepararPrimero(); return; }
    if (!UI.validarFormulario(event.target)) return;
    var proveedor = estado.proveedores.find(function (p) { return p.idProveedor === $('proveedor').value; }); var puerta = puertaSeleccionada();
    var registro = { folioRegistro: crypto.randomUUID(), tipoRegistro: 'recepcion_proveedor', timestampRegistro: new Date().toISOString(), idProveedor: $('proveedor').value, idPuerta: $('puerta').value,
      cantidadRecibida: Number($('cantidad').value), condicionEntrega: $('condicion').value, coordenadasPuerta: estado.coordenadas,
      andenManual: estado.manual ? $('anden').value.trim() : '', evidenciaFotoBase64: estado.evidencia, responsableRecepcion: $('responsable').value.trim() };
    var problema = Reglas.validarEntrega(registro, proveedor, puerta); if (problema) { mensaje(problema, 'error'); return; }
    registro.distanciaMetros = registro.coordenadasPuerta ? GeoHelper.distancia(registro.coordenadasPuerta, { lat: puerta.latitudRef, lng: puerta.longitudRef }) : null;
    registro.validacionZona = estado.manual ? 'validacion_manual' : (registro.distanciaMetros > 100 ? 'fuera_zona_descarga' : 'dentro_zona_descarga');
    ocupado(event.submitter, function () { return EventDB.guardarLogistica(registro).then(function () {
      $('form-entrega').reset(); estado.evidencia = ''; $('evidencia-preview').hidden = true; estado.coordenadas = null; estado.manual = false; $('plan-b').hidden = true; $('ubicacion-estado').textContent = 'Sin ubicación registrada.'; $('proveedor-detalle').textContent = '';
      $('aviso-evidencia').hidden = true;
      $('anden').required = false;
      UI.actualizarRequeridos($('form-entrega'));
      mensaje('Recepción firmada. Zona: ' + registro.validacionZona.replaceAll('_', ' ') + '.'); return despuesDeGuardar();
    }); });
  });
  $('form-encuesta').addEventListener('submit', function (event) {
    event.preventDefault();
    if (!UI.validarFormulario(event.target)) return;
    var nota = Number(new FormData(event.target).get('estrellas'));
    ocupado(event.submitter, function () { return EventDB.guardarLogistica({ folioRegistro: crypto.randomUUID(), tipoRegistro: 'encuesta_salida', timestampRegistro: new Date().toISOString(), calificacionEstrellas: nota }).then(function () {
      $('form-encuesta').reset(); $('gracias').textContent = '¡Gracias! Tu opinión quedó guardada. La siguiente persona ya puede responder.'; return despuesDeGuardar();
    }); });
  });
  $('descargar').addEventListener('click', function () { ocupado(this, descargar); });
  $('descargar-config').addEventListener('click', function () { ocupado(this, descargar); });
  $('actualizar-tablero').addEventListener('click', function () { ocupado(this, Tablero.actualizar); });
  $('sincronizar').addEventListener('click', function () { ocupado(this, function () { return solicitarSync(true); }); });
  $('form-api').addEventListener('submit', function (event) {
    event.preventDefault();
    if (!UI.validarFormulario(event.target)) return;
    ocupado(event.submitter, function () {
      var url = EventAPI.normalizarURL($('api-url').value.trim());
      return EventAPI.base().then(function (anterior) {
        return Promise.all([EventDB.listar(EventDB.ACCESOS), EventDB.listar(EventDB.LOGISTICA)]).then(function (listas) {
          if (anterior !== url && listas[0].concat(listas[1]).length) throw new Error('No cambies de servidor con registros de otro evento en este dispositivo.');
          return EventDB.guardarConfig('apiBase', url);
        });
      }).then(function () { mensaje('Dirección guardada. Pulsa Descargar datos del evento para preparar este equipo.'); });
    });
  });
  window.addEventListener('online', function () {
    indicador();
    if (!('SyncManager' in window)) solicitarSync(false).catch(error);
  });
  window.addEventListener('offline', indicador);
  window.addEventListener('pagehide', function () { CameraHelper.detener(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { CameraHelper.detener(); if ($('camara-dialog').open) $('camara-dialog').close(); }
    else refrescarLocal().catch(error);
  });
  if (canal) canal.onmessage = function () { refrescarLocal().catch(error); };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (event) {
      if (!event.data) return;
      if (event.data.tipo === 'APP_ACTUALIZADA' && event.data.version !== document.body.dataset.version) {
        $('actualizacion-disponible').hidden = false;
        return;
      }
      if (event.data.tipo === 'OUTBOX_ACTUALIZADO' || event.data.tipo === 'OUTBOX_ERROR') {
        refrescarLocal().then(function () { return Tablero.actualizar(); }).catch(function (e) { mensaje(e.message, 'info'); });
        var fueManual = !!syncManual;
        if (syncManual) syncManual.terminar(event.data.tipo === 'OUTBOX_ERROR' ? new Error('No se pudo completar el envío: ' + event.data.resumen.mensaje + '. Tus registros siguen guardados.') : null);
        if (event.data.tipo === 'OUTBOX_ERROR') mensaje('Los registros siguen guardados. Envío pendiente: ' + event.data.resumen.mensaje, 'info');
        else if (event.data.resumen.sincronizados || event.data.resumen.bloqueados) mensaje('Sincronización: ' + event.data.resumen.sincronizados + ' enviados y ' + event.data.resumen.bloqueados + ' por revisar.');
        else if (fueManual) mensaje('No hay envíos pendientes. Todo está al día.');
      }
    });
    registroSW = navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(function (e) { mensaje('No se pudo preparar el modo offline: ' + e.message, 'info'); return null; });
  } else registroSW = Promise.resolve(null);
  indicador();
  $('recargar-app').addEventListener('click', function () { window.location.href = './actualizar.html'; });
  $('sync-soporte').textContent = 'SyncManager' in window ? 'Este navegador permite enviar registros en segundo plano. También puedes iniciar un envío desde Sincronización.' : 'Mantén la aplicación abierta para enviar los registros al recuperar internet. También puedes usar Sincronizar ahora.';
  // Inicio: recuperar primero IndexedDB; nunca se solicitan cámara ni ubicación aquí.
  var terminarInicio = UI.iniciarCarga('Preparando dispositivo…');
  EventDB.abrir().then(refrescarLocal).then(function () { return EventAPI.base(); }).then(function (url) {
    if (!$('api-url').value) $('api-url').value = url;
    if (!estado.eventos.length && navigator.onLine) return descargar();
  }).then(function () { return registroSW; }).then(function () {
    if ('SyncManager' in window && 'serviceWorker' in navigator) solicitarSync(false).catch(function (e) { console.warn(e.message); });
    else if (navigator.onLine) sincronizarEnPagina().catch(function (e) { mensaje('Tus datos siguen disponibles. Envío pendiente: ' + e.message, 'info'); });
  }).catch(function (e) { mensaje('No se pudieron actualizar los datos: ' + e.message + ' Revisa Configuración.', 'info'); }).finally(terminarInicio);
})();
