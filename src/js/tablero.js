(function (root) {
  'use strict';
  var globales = null;
  function texto(tag, value, className) {
    var node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function renderizar() {
    return Promise.all([EventDB.obtenerConfig('eventos'), EventDB.listar(EventDB.ACCESOS), EventDB.listar(EventDB.LOGISTICA)])
      .then(function (datos) {
        var eventos = datos[0] || [], accesos = datos[1], logistica = datos[2];
        var pendientes = accesos.concat(logistica).filter(function (r) { return r.estatusSync === 'pendiente'; }).length;
        var opiniones = logistica.filter(function (r) { return r.tipoRegistro === 'encuesta_salida' && r.estatusSync !== 'duplicado_bloqueado'; });
        var media = opiniones.length ? opiniones.reduce(function (n, r) { return n + r.calificacionEstrellas; }, 0) / opiniones.length : 0;
        var cards = document.getElementById('indicadores'); cards.replaceChildren();
        [['Ingresos globales', globales ? globales.totalAccesos : '—'], ['Pendientes locales', pendientes],
          ['Encuestas globales', globales ? globales.totalEncuestas : '—'], ['Satisfacción global', globales ? globales.promedioEstrellas + ' / 5' : '—']].forEach(function (item) {
          var card = texto('div', '', 'indicador'); card.append(texto('small', item[0]), texto('strong', item[1])); cards.append(card);
        });
        var salas = document.getElementById('aforo-salas'); salas.replaceChildren();
        Reglas.salas(eventos).forEach(function (sala) {
          var numero = Reglas.aforo(sala, accesos);
          var fila = texto('div', '', 'fila');
          var progress = document.createElement('progress'); progress.max = sala.cupoMaximo; progress.value = numero;
          fila.append(texto('strong', sala.nombreSala), texto('p', numero + ' / ' + sala.cupoMaximo + ' lugares'), progress);
          salas.append(fila);
        });
        if (!eventos.length) salas.append(texto('p', 'Descarga el padrón para consultar las salas.'));
        salas.append(texto('p', 'Aforo de la última descarga más registros locales aún no incluidos en ella. Sin red, otros dispositivos pueden ocupar lugares; el servidor revalida al sincronizar.', 'nota'));
        salas.append(texto('p', 'Opiniones en este dispositivo: ' + opiniones.length + ' · Promedio local: ' + media.toFixed(1) + ' / 5', 'nota'));
        var agenda = document.getElementById('agenda-evento'); agenda.replaceChildren();
        eventos.forEach(function (evento) {
          agenda.append(texto('h3', evento.nombreEvento), texto('p', evento.fecha + ' · ' + evento.sede));
          (evento.agenda || []).forEach(function (actividad) {
            var fila = texto('div', '', 'fila'); fila.append(texto('strong', actividad.hora + ' · ' + actividad.titulo), texto('p', actividad.sala)); agenda.append(fila);
          });
        });
      });
  }
  function actualizar() {
    return EventAPI.get('metricas').then(function (metricas) {
      globales = metricas;
      document.getElementById('metricas-fecha').textContent = 'Resumen del servidor: ' + new Date(metricas.generadoEn).toLocaleString('es-MX') + '. Puede provenir de caché si la red falla.';
      return renderizar();
    }).catch(function (error) {
      document.getElementById('metricas-fecha').textContent = 'Sin resumen global disponible: ' + error.message + ' Se muestran los datos locales.';
      return renderizar();
    });
  }
  root.Tablero = { renderizar: renderizar, actualizar: actualizar, texto: texto };
})(window);
