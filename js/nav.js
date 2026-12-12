// FIW478 — Imagens por RMN (2026.2) · Controle de drop-downs do Índice do Projeto
(function () {
  "use strict";

  const sidebar = document.querySelector("aside.sidebar");
  if (!sidebar) return;

  const groups = Array.from(sidebar.querySelectorAll("details.nav-group"));
  const toggleBtn = document.getElementById("nav-toggle-all");

  function syncToggleButton() {
    if (!toggleBtn || groups.length === 0) return;
    const allOpen = groups.every((g) => g.open);
    toggleBtn.textContent = allOpen ? "Recolher tudo" : "Expandir tudo";
    toggleBtn.setAttribute("aria-expanded", allOpen ? "true" : "false");
  }

  function openForHash(hash) {
    if (!hash || hash.charAt(0) !== "#") return;
    for (const g of groups) {
      for (const a of g.querySelectorAll("a[href]")) {
        if (a.getAttribute("href") === hash) {
          g.open = true;
          break;
        }
      }
    }
    syncToggleButton();
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const nextState = !groups.every((g) => g.open);
      for (const g of groups) g.open = nextState;
      syncToggleButton();
    });
  }

  for (const g of groups) {
    g.addEventListener("toggle", syncToggleButton);
  }

  window.addEventListener("hashchange", () => openForHash(window.location.hash));
  openForHash(window.location.hash);
  syncToggleButton();
})();
