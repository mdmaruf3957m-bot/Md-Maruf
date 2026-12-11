(() => {
  const style = document.createElement('style');
  style.textContent = 'input:focus, textarea:focus, select:focus { outline: 2px solid #3b82f6 !important; outline-offset: 2px !important; }';
  (document.head || document.documentElement).appendChild(style);
})();