// Apply the saved theme before first paint (no flash). Kept as a file so the CSP can stay script-src 'self'.
try {
  var t = localStorage.getItem('uxs.theme');
  var dark = t === 'dark' || ((!t || t === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch (e) {
  document.documentElement.dataset.theme = 'light';
}
