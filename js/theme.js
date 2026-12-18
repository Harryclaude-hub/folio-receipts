// Darstellung vor dem ersten Zeichnen setzen (verhindert Aufblitzen). Auto folgt dem System.
try {
  var t = localStorage.getItem('bb_theme');
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
} catch (e) { /* ohne Speicher: Auto */ }
