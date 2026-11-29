// Antes de pintar: tema guardado y portada de bienvenida pendiente
try { if (localStorage.getItem("domi.vault.v1")) { var b = JSON.parse(localStorage.getItem("domi.boot") || "{}"); if (b.theme) document.documentElement.dataset.theme = b.theme; }
  else { var t = JSON.parse(localStorage.getItem("domi.v1") || localStorage.getItem("fosforo.v1") || "{}"); if (t.settings && t.settings.theme) document.documentElement.dataset.theme = t.settings.theme;
  // Bienvenida pendiente: tapar la app desde el primer cuadro para que no se asome
  var fresh = !(t.settings && (t.settings.onboarded || t.settings.name)) && !(t.tx && t.tx.length) && !localStorage.getItem("domi.sync.v1");
  if (fresh || location.hash === "#bienvenida") document.documentElement.classList.add("onb-pending"); } } catch (e) {}
