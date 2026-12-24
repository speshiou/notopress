const LIGHT_THEMES = new Set(['lofi', 'nord', 'corporate', 'light']);
const DARK_THEMES = new Set(['business', 'night', 'dark', 'dim']);

function getPairedTheme(theme) {
  if (theme === 'lofi' || theme === 'business') return { light: 'lofi', dark: 'business' };
  if (theme === 'nord' || theme === 'night') return { light: 'nord', dark: 'night' };
  if (theme === 'corporate' || theme === 'dark') return { light: 'corporate', dark: 'dark' };
  if (theme === 'light' || theme === 'dim') return { light: 'light', dark: 'dim' };
  return { light: 'lofi', dark: 'business' };
}

export function mount({ root }) {
  const buttons = Array.from(root.querySelectorAll('[data-ts-theme]'));
  const resetBtn = root.querySelector('[data-ts-reset]');
  const statusEl = root.querySelector('[data-ts-status]');
  const snippetEl = root.querySelector('[data-ts-snippet] code');
  const html = document.documentElement;

  const defaultLight = html.dataset.lightTheme || 'lofi';
  const defaultDark = html.dataset.darkTheme || 'business';

  function syncUi() {
    const active = html.dataset.theme || defaultLight;
    for (const btn of buttons) {
      const isSelected = btn.dataset.tsTheme === active;
      btn.setAttribute('aria-pressed', String(isSelected));
    }
    const scheme = DARK_THEMES.has(active) ? 'dark' : 'light';
    if (statusEl) {
      statusEl.innerHTML = `Active theme: <code>${active}</code> · ${scheme} scheme`;
    }
    if (snippetEl) {
      const pair = getPairedTheme(active);
      snippetEl.textContent = `"theme": { "light": "${pair.light}", "dark": "${pair.dark}", "customCssPath": "theme.css" }`;
    }
  }

  function applyTheme(themeName) {
    if (!LIGHT_THEMES.has(themeName) && !DARK_THEMES.has(themeName)) return;
    html.dataset.theme = themeName;
    try {
      if (themeName === defaultLight || themeName === defaultDark) {
        localStorage.setItem('np-theme', themeName);
      } else {
        localStorage.removeItem('np-theme');
      }
    } catch {
      // Storage may be unavailable in restricted contexts.
    }
    syncUi();
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.tsTheme || defaultLight);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      try {
        localStorage.removeItem('np-theme');
      } catch {
        // Ignore storage errors.
      }
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      html.dataset.theme = prefersDark ? defaultDark : defaultLight;
      syncUi();
    });
  }

  const observer = new MutationObserver(syncUi);
  observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });

  syncUi();

  return {
    updateTheme() {
      syncUi();
    },
  };
}
