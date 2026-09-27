// Aplica el tema guardado antes del primer render para evitar el "flash".
try {
  var t = localStorage.getItem('walden:theme')
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t
} catch (e) {}
