(function (root) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var avisosTimer;
  var modalPendiente = null;
  var trabajos = [];
  var pantallaMovil = window.matchMedia('(max-width: 760px)');

  function toast(texto, tipo) {
    clearTimeout(avisosTimer);
    $('mensaje').className = 'toast ' + (tipo || '');
    $('mensaje-titulo').textContent = tipo === 'info' ? 'Información del dispositivo' : 'Listo';
    $('mensaje-icono').textContent = tipo === 'info' ? 'i' : '✓';
    $('mensaje-texto').textContent = texto;
    $('mensaje').hidden = false;
    avisosTimer = setTimeout(function () { $('mensaje').hidden = true; }, tipo === 'info' ? 10000 : 6500);
  }

  function modal(opciones) {
    if (modalPendiente) {
      modalPendiente.resolve(null);
      modalPendiente = null;
    }
    $('dialog-titulo').textContent = opciones.titulo;
    $('dialog-texto').textContent = opciones.texto;
    $('dialog-etiqueta').textContent = opciones.etiqueta || 'REVISA ESTE DATO';
    $('dialog-icono').textContent = opciones.icono || '!';
    $('dialog-aceptar').textContent = opciones.boton || 'Entendido';
    $('dialog-cancelar').textContent = opciones.cancelar || 'Volver';
    $('dialog-cancelar').hidden = !opciones.cancelar;
    $('dialog-edicion').hidden = !opciones.calificacion;
    if (opciones.calificacion) $('dialog-calificacion').value = opciones.calificacion;
    var promesa = new Promise(function (resolve) {
      modalPendiente = { resolve: resolve, accion: opciones.accion };
    });
    if (!$('ui-dialog').open) $('ui-dialog').showModal();
    if (opciones.calificacion) $('dialog-calificacion').focus();
    else $('dialog-aceptar').focus();
    return promesa;
  }

  $('dialog-aceptar').addEventListener('click', function () {
    var pendiente = modalPendiente;
    modalPendiente = null;
    var valor = $('dialog-calificacion').value;
    $('ui-dialog').close();
    // La acción ocurre en el propio clic, también si abre una cámara en Safari.
    if (pendiente && pendiente.accion) pendiente.accion();
    if (pendiente) pendiente.resolve({ confirmado: true, calificacion: valor });
  });
  function cancelarModal() {
    var pendiente = modalPendiente;
    modalPendiente = null;
    $('ui-dialog').close();
    if (pendiente) pendiente.resolve(null);
  }
  $('dialog-cancelar').addEventListener('click', cancelarModal);
  $('ui-dialog').addEventListener('cancel', function (event) { event.preventDefault(); cancelarModal(); });
  $('cerrar-mensaje').addEventListener('click', function () { $('mensaje').hidden = true; });

  function iniciarCarga(texto) {
    var trabajo = { texto: texto };
    trabajos.push(trabajo);
    pintarCargas();
    return function () {
      trabajos = trabajos.filter(function (item) { return item !== trabajo; });
      pintarCargas();
    };
  }
  function pintarCargas() {
    $('estado-carga').hidden = !trabajos.length;
    $('estado-carga-texto').textContent = trabajos.length ? trabajos[trabajos.length - 1].texto : '';
  }
  function etiquetaCampo(campo) {
    if (campo.type === 'radio') return campo.closest('fieldset').querySelector('legend');
    return document.querySelector('label[for="' + campo.id + '"]') || campo.closest('label');
  }
  function actualizarRequeridos(formulario) {
    Array.from(formulario.elements).forEach(function (campo) {
      if (!campo.id && campo.type !== 'radio') return;
      var etiqueta = etiquetaCampo(campo);
      if (!etiqueta) return;
      var requerido = campo.required;
      if (campo.type === 'radio') requerido = Array.from(formulario.elements).some(function (otro) { return otro.type === 'radio' && otro.name === campo.name && otro.required; });
      var marca = etiqueta.querySelector('.required-mark');
      if (requerido && !marca) {
        marca = document.createElement('span');
        marca.className = 'required-mark';
        marca.setAttribute('aria-hidden', 'true');
        marca.textContent = '*';
        etiqueta.append(marca);
      }
      if (marca) marca.hidden = !requerido;
    });
  }
  function validarFormulario(formulario) {
    var invalido = Array.from(formulario.elements).find(function (campo) { return campo.willValidate && !campo.checkValidity(); });
    if (!invalido) return true;
    var etiqueta = etiquetaCampo(invalido);
    var nombre = etiqueta ? etiqueta.textContent.replaceAll('*', '').trim() : 'este campo';
    var detalle = invalido.validity.valueMissing ? 'Completa «' + nombre + '». Los campos con * son obligatorios.' : 'Revisa «' + nombre + '». ' + invalido.validationMessage;
    invalido.setAttribute('aria-invalid', 'true');
    modal({
      titulo: invalido.validity.valueMissing ? 'Falta un dato obligatorio' : 'Hay un dato incorrecto',
      texto: detalle, boton: 'Completar este campo',
      accion: function () { invalido.focus(); invalido.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    });
    return false;
  }
  document.querySelectorAll('form').forEach(function (formulario) {
    actualizarRequeridos(formulario);
    formulario.addEventListener('input', function (event) {
      if (event.target.willValidate && event.target.checkValidity()) event.target.removeAttribute('aria-invalid');
    });
  });
  function botonCargando(button, texto) {
    var original = button.innerHTML;
    var nombre = button.textContent.trim();
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.setAttribute('aria-label', texto);
    button.replaceChildren();
    var spinner = document.createElement('span');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var etiqueta = document.createElement('span');
    etiqueta.textContent = texto;
    button.append(spinner, etiqueta);
    return function () {
      button.innerHTML = original;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.setAttribute('aria-label', nombre);
    };
  }

  function cerrarMenu(devolverFoco) {
    $('sidebar').classList.remove('abierto');
    $('menu-fondo').hidden = true;
    $('abrir-menu').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-abierto');
    $('sidebar').inert = pantallaMovil.matches;
    if (devolverFoco && pantallaMovil.matches) $('abrir-menu').focus();
  }
  function abrirMenu() {
    $('sidebar').inert = false;
    $('sidebar').classList.add('abierto');
    $('menu-fondo').hidden = false;
    $('abrir-menu').setAttribute('aria-expanded', 'true');
    document.body.classList.add('menu-abierto');
    $('cerrar-menu').focus();
  }
  $('abrir-menu').addEventListener('click', abrirMenu);
  $('cerrar-menu').addEventListener('click', function () { cerrarMenu(true); });
  $('menu-fondo').addEventListener('click', function () { cerrarMenu(true); });
  pantallaMovil.addEventListener('change', function () { cerrarMenu(false); });
  document.addEventListener('keydown', function (event) {
    if (!$('sidebar').classList.contains('abierto') || !pantallaMovil.matches) return;
    if (event.key === 'Escape') { cerrarMenu(true); return; }
    if (event.key === 'Tab') {
      var controles = Array.from($('sidebar').querySelectorAll('a, button')).filter(function (node) { return node.getClientRects().length; });
      var primero = controles[0], ultimo = controles[controles.length - 1];
      if (event.shiftKey && document.activeElement === primero) { event.preventDefault(); ultimo.focus(); }
      else if (!event.shiftKey && document.activeElement === ultimo) { event.preventDefault(); primero.focus(); }
    }
  });
  cerrarMenu(false);
  root.UI = { toast: toast, modal: modal, iniciarCarga: iniciarCarga, botonCargando: botonCargando, cerrarMenu: cerrarMenu, actualizarRequeridos: actualizarRequeridos, validarFormulario: validarFormulario };
})(window);
