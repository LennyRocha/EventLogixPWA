(function (root) {
  'use strict';
  function salas(eventos) { return eventos.reduce(function (list, evento) { return list.concat(evento.salas); }, []); }
  function aforo(sala, registros) {
    var conocidos = sala.foliosCheckIn || [];
    return sala.aforoActual + registros.filter(function (r) {
      return r.idSala === sala.idSala && r.estatusSync !== 'duplicado_bloqueado' && conocidos.indexOf(r.folioCheckIn) === -1;
    }).length;
  }
  function validarAcceso(registro, persona, registros, eventos) {
    var previo = registros.find(function (r) { return r.folioBoleto === registro.folioBoleto && r.estatusSync !== 'duplicado_bloqueado'; });
    if (previo || (persona && persona.yaIngreso)) {
      var hora = previo ? previo.timestampIngreso : persona.timestampIngreso;
      return 'Acceso bloqueado: este boleto ingresó el ' + (hora ? new Date(hora).toLocaleString('es-MX') : 'turno actual (registro del padrón)') + '.';
    }
    if (!persona && registro.metodoValidacion !== 'alta_sitio') return 'Boleto no encontrado. Usa el registro en sitio.';
    if (persona && registro.metodoValidacion === 'alta_sitio') return 'Ese folio ya pertenece al padrón. Usa Boleto del padrón.';
    if (!persona && (!registro.asistente || !registro.asistente.nombreCompleto.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registro.asistente.correo))) return 'Captura nombre y correo válidos.';
    var todas = salas(eventos);
    var sala = todas.find(function (s) { return s.idSala === registro.idSala; });
    if (!sala) return 'Selecciona una sala válida y descarga el padrón antes de operar offline.';
    if (aforo(sala, registros) >= sala.cupoMaximo) {
      var alternativa = todas.find(function (s) { return s.idSala !== sala.idSala && aforo(s, registros) < s.cupoMaximo; });
      return 'Sala llena. ' + (alternativa ? 'Redirige a ' + alternativa.nombreSala + '.' : 'No hay salas con lugares disponibles.');
    }
    if ((registro.metodoValidacion === 'alta_sitio' || !persona.fotoCredencialBase64) && !registro.fotoGafeteBase64) return 'Captura el retrato con consentimiento antes de acreditar.';
    return null;
  }
  function validarEntrega(registro, proveedor, puerta) {
    if (!proveedor || !puerta) return 'Selecciona proveedor y puerta de descarga.';
    if (!Number.isInteger(registro.cantidadRecibida) || registro.cantidadRecibida < 0) return 'La cantidad debe ser un entero de cero o más.';
    if (['completa', 'incompleta', 'danada'].indexOf(registro.condicionEntrega) === -1) return 'Selecciona la condición de entrega.';
    if ((registro.condicionEntrega !== 'completa' || registro.cantidadRecibida < proveedor.cantidadPactada) && !registro.evidenciaFotoBase64) return 'La incidencia requiere al menos una foto de evidencia con cámara trasera.';
    if (!registro.coordenadasPuerta && !registro.andenManual) return 'Obtén la ubicación o indica el andén físico mediante el Plan B.';
    if (puerta.esInteriorSinGPS && !registro.andenManual) return 'El muelle interior requiere el número de andén físico.';
    return null;
  }
  root.Reglas = { salas: salas, aforo: aforo, validarAcceso: validarAcceso, validarEntrega: validarEntrega };
})(typeof self !== 'undefined' ? self : globalThis);
