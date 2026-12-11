(() => {
  const meta = document.createElement('meta');
  meta.name = 'referrer';
  meta.content = 'strict-origin-when-cross-origin';
  (document.head || document.documentElement).appendChild(meta);
})();