// Privacy Shield Mobile MV3 Content Script
(() => {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    ['utm_source', 'utm_medium', 'utm_campaign', 'fbclid', 'gclid'].forEach((p) => {
      if (url.searchParams.has(p)) { url.searchParams.delete(p); changed = true; }
    });
    if (changed) window.history.replaceState({}, '', url.toString());
  } catch {}
})();