export function renderMobileHomeHtml(opts: {
  profileId: string;
  profileName: string;
  portal: string;
}): string {
  const safeName = opts.profileName.replace(/[<>&"']/g, (c) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&#39;',
  }[c] || c));

  const portalLabel =
    opts.portal === 'youtube'
      ? 'Video Stream Hub'
      : opts.portal === 'social'
        ? 'Social Feed Portal'
        : opts.portal === 'media'
          ? 'Media Gallery'
          : opts.portal === 'chat'
            ? 'Messaging Web'
            : 'Mobile Start Portal';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=2.0" />
  <title>${safeName} — ${portalLabel}</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: #f8fafc; color: #0f172a; padding: 16px; }
    .brand { text-align: center; margin: 12px 0 16px; }
    .logo { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; }
    .g1 { color: #2563eb; } .g2 { color: #dc2626; } .g3 { color: #eab308; } .g4 { color: #16a34a; }
    .sub { font-size: 12px; color: #64748b; margin-top: 4px; }
    .search-box { display: flex; gap: 6px; margin-bottom: 16px; }
    .search-box input { flex: 1; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 20px; font-size: 14px; outline: none; background: #fff; }
    .search-box input:focus { border-color: #2563eb; }
    .search-box button { padding: 10px 16px; border: none; border-radius: 20px; background: #2563eb; color: #fff; font-weight: 600; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .tile { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; text-decoration: none; color: #1e293b; font-size: 11px; font-weight: 600; }
    .tile:hover { border-color: #2563eb; background: #eff6ff; }
    .dot { width: 32px; height: 32px; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 700; font-size: 14px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; margin-bottom: 12px; }
    .card h3 { margin: 0 0 8px; font-size: 14px; color: #0f172a; }
    .card p { margin: 0 0 10px; font-size: 12px; color: #475569; line-height: 1.4; }
    .field { width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; margin-bottom: 8px; }
    .btn { width: 100%; padding: 9px; border: none; border-radius: 8px; background: #0f172a; color: #fff; font-weight: 600; font-size: 13px; cursor: pointer; }
    .btn-blue { background: #2563eb; }
    .status { font-size: 12px; padding: 8px; border-radius: 8px; background: #f1f5f9; color: #334155; margin-top: 8px; word-break: break-all; }
  </style>
</head>
<body>
  <div class="brand">
    <div class="logo">
      <span class="g1">W</span><span class="g2">e</span><span class="g3">b</span><span class="g1">P</span><span class="g4">o</span><span class="g2">r</span><span class="g1">t</span><span class="g4">a</span><span class="g3">l</span>
    </div>
    <div class="sub">${safeName} &bull; Isolated Session &bull; ${portalLabel}</div>
  </div>

  <form class="search-box" onsubmit="event.preventDefault(); const v = document.getElementById('q').value.trim(); if(!v) return; if(/^https?:\\/\\//i.test(v)) location.href = v; else if(v.includes('.') && !v.includes(' ')) location.href = 'https://' + v; else location.href = 'https://duckduckgo.com/?q=' + encodeURIComponent(v);">
    <input id="q" type="text" placeholder="Search or type URL..." autocomplete="off" />
    <button type="submit">Go</button>
  </form>

  <div class="grid">
    <a class="tile" href="https://www.wikipedia.org"><div class="dot" style="background:#334155">W</div>Wikipedia</a>
    <a class="tile" href="https://news.ycombinator.com"><div class="dot" style="background:#ea580c">Y</div>HackerNews</a>
    <a class="tile" href="https://example.com"><div class="dot" style="background:#2563eb">E</div>Example</a>
    <a class="tile" href="https://duckduckgo.com"><div class="dot" style="background:#16a34a">D</div>DuckDuck</a>
  </div>

  <div class="card">
    <h3>Session Isolation &amp; Auto-Fill Test</h3>
    <p>Test isolated cookies, localStorage, and Saved Credential auto-fill inside this independent browser profile.</p>
    <form id="loginForm" onsubmit="event.preventDefault(); saveSessionTest();">
      <input class="field" id="usernameInput" name="username" type="text" placeholder="Username / Email" />
      <input class="field" id="passwordInput" name="password" type="password" placeholder="Password" />
      <button class="btn btn-blue" type="submit">Save Session Cookie &amp; Storage</button>
    </form>
    <div id="sessionStatus" class="status">Checking isolated storage...</div>
  </div>

  <script>
    function renderStatus() {
      const savedUser = localStorage.getItem('cpmp_test_user');
      const visits = Number(localStorage.getItem('cpmp_visits') || '0');
      const cookies = document.cookie || '(none)';
      document.getElementById('sessionStatus').textContent =
        'Profile: ${safeName} | Visits: ' + visits + ' | Stored User: ' + (savedUser || 'none') + ' | Cookie: ' + cookies;
    }
    const visits = Number(localStorage.getItem('cpmp_visits') || '0') + 1;
    localStorage.setItem('cpmp_visits', String(visits));
    function saveSessionTest() {
      const u = document.getElementById('usernameInput').value || 'guest';
      localStorage.setItem('cpmp_test_user', u);
      document.cookie = 'cpmp_session=' + encodeURIComponent(u + '_${opts.profileId}') + '; path=/; max-age=86400';
      renderStatus();
    }
    renderStatus();
  </script>
</body>
</html>`;
}
