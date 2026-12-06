(function () {
  var btnInstalar = document.getElementById("btn-instalar");
  var ayudaIOS = document.getElementById("ayuda-ios");
  var eventoDiferido = null;

  var yaInstalada =
    window.matchMedia("(display-mode: standalone)")
      .matches || navigator.standalone === true;

  function mostrarBoton(visible) {
    if (btnInstalar) btnInstalar.hidden = !visible;
  }

  // ----- Android / Chrome -----
  window.addEventListener(
    "beforeinstallprompt",
    function (event) {
      event.preventDefault();
      eventoDiferido = event;
      if (!yaInstalada) mostrarBoton(true);
    },
  );

  if (btnInstalar) {
    btnInstalar.addEventListener("click", function () {
      if (!eventoDiferido) return;
      eventoDiferido.prompt();
      eventoDiferido.userChoice
        .then(function (r) {
          console.log(
            "Resultado de instalación:",
            r.outcome,
          );
        })
        .catch(function (error) {
          console.error(
            "Error en el flujo de instalación:",
            error,
          );
        })
        .finally(function () {
          eventoDiferido = null;
          mostrarBoton(false);
        });
    });
  }

  window.addEventListener("appinstalled", function () {
    eventoDiferido = null;
    mostrarBoton(false);
    if (ayudaIOS) ayudaIOS.hidden = true;
  });

  // ----- iOS / Safari: instalación manual -----
  var esIOS =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1); // iPadOS

  if (esIOS && !yaInstalada && ayudaIOS) {
    ayudaIOS.hidden = false;
  }
})();
