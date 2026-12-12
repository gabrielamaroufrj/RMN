// FIW478 — Imagens por RMN (2026.2) · Tema claro/escuro com detecção do sistema e alternador manual
(function () {
  "use strict";

  const STORAGE_KEY = "rmn-theme";
  const mq = window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : { matches: false, addEventListener: null, addListener: null };

  const ICON_MOON =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';

  function getSaved() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === "dark" || v === "light" ? v : null;
    } catch (e) {
      return null;
    }
  }

  function setSaved(val) {
    try {
      if (val === "dark" || val === "light") {
        localStorage.setItem(STORAGE_KEY, val);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      // ignora restrições de armazenamento local
    }
  }

  function effectiveTheme() {
    return getSaved() || (mq.matches ? "dark" : "light");
  }

  const btn = document.getElementById("theme-toggle");

  function syncUI() {
    if (!btn) return;
    const saved = getSaved();
    const theme = effectiveTheme();
    const isDark = theme === "dark";
    const iconSpan = btn.querySelector(".theme-icon");
    const labelSpan = btn.querySelector(".theme-label");

    if (iconSpan) iconSpan.innerHTML = isDark ? ICON_SUN : ICON_MOON;
    if (labelSpan) labelSpan.textContent = isDark ? "Modo claro" : "Modo escuro";

    btn.setAttribute("aria-pressed", isDark ? "true" : "false");
    btn.setAttribute("aria-label", isDark ? "Ativar modo claro" : "Ativar modo escuro");
    btn.title = saved
      ? `Tema ${isDark ? "escuro" : "claro"} (preferência salva · Shift+clique para voltar ao padrão do sistema)`
      : `Tema ${isDark ? "escuro" : "claro"} (padrão do sistema · clique para alternar)`;
  }

  if (btn) {
    btn.addEventListener("click", (e) => {
      if (e.shiftKey) {
        setSaved(null);
        document.documentElement.removeAttribute("data-theme");
      } else {
        const next = effectiveTheme() === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        setSaved(next);
      }
      syncUI();
    });
  }

  function onSystemChange() {
    if (!getSaved()) {
      document.documentElement.removeAttribute("data-theme");
      syncUI();
    }
  }

  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onSystemChange);
  } else if (typeof mq.addListener === "function") {
    mq.addListener(onSystemChange);
  }

  syncUI();
})();
