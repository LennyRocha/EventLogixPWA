(function (root) {
  'use strict';
  var stream = null;
  var videoActivo = null;
  var generacion = 0;
  function detener() {
    generacion += 1;
    if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
    stream = null;
    if (videoActivo) { videoActivo.pause(); videoActivo.srcObject = null; }
    videoActivo = null;
  }
  // Invocar únicamente desde el botón de aceptación del pre-permiso.
  function abrir(video, facingMode) {
    detener();
    var turno = generacion;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('La cámara requiere HTTPS y un navegador compatible.'));
    }
    return navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 } }
    }).then(function (captura) {
      if (turno !== generacion) {
        captura.getTracks().forEach(function (track) { track.stop(); });
        throw new Error('Solicitud de cámara cancelada.');
      }
      stream = captura;
      videoActivo = video;
      video.srcObject = captura;
      video.muted = true;
      return video.play().then(function () { return captura; });
    }).catch(function (error) {
      if (turno === generacion) detener();
      throw error;
    });
  }
  function fotografiar(video, tipo) {
    if (!stream || !video.videoWidth) throw new Error('Espera a que aparezca la imagen de la cámara.');
    var maximo = tipo === 'retrato' ? 600 : 800;
    var escala = Math.min(1, maximo / video.videoWidth);
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * escala);
    canvas.height = Math.round(video.videoHeight * escala);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    var foto = canvas.toDataURL('image/jpeg', 0.7);
    detener();
    return foto;
  }
  root.CameraHelper = { abrir: abrir, detener: detener, fotografiar: fotografiar };
})(window);
