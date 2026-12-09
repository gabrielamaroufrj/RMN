// FIW478 — Imagens por RMN (2026.2) · Item 2.a: Arquitetura da sequência UTE Dual-Echo e trajetória k-space
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.ute_dual_echo) {
    const el = document.getElementById("a2-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-2a");
  if (!root) return;

  const SEQ_UTE = D.sequences.ute_dual_echo;
  const TISSUES = D.tissues.tissues;

  const state = {
    zoom: "subms", // "subms" | "full"
    ky: 7,
    te1: 0.35,
    te2: 2.3,
  };

  const cvDiag = document.getElementById("cv-2a-diag");
  const cvK = document.getElementById("cv-2a-kspace");
  const banner = document.getElementById("a2-banner");
  const readout = document.getElementById("a2-readout");
  const slKy = document.getElementById("a2-ky");
  const slTe1 = document.getElementById("a2-te1");
  const slTe2 = document.getElementById("a2-te2");
  const zoomBtns = Array.from(root.querySelectorAll(".a2-zoom"));

  function compileCurrent() {
    const P = Object.assign({}, E.paramDefaults(SEQ_UTE), {
      TE1: state.te1,
      TE2: state.te2,
      echoMode: "dual",
    });
    return E.compile(SEQ_UTE, P, "pt", 15);
  }

  function renderDiagram(S) {
    const cssW = R.getInnerWidth(cvDiag, 480);
    const { ctx, w } = R.setupCanvas(cvDiag, cssW, 286);
    const tMax = state.zoom === "subms" ? Math.max(3.0, state.te2 + 0.65) : S.TR + 0.5;
    const padL = 72;
    const padR = 16;
    const plotW = Math.max(120, w - padL - padR);
    const xOf = (t) => padL + (t / tMax) * plotW;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 286);

    const shotIdx = 35 + (7 - state.ky); // pe = [+7, ..., -7], aquisição após nPrep=35
    const t0Shot = shotIdx * S.TR;
    const tRF = 0.15;
    const tEcho1 = tRF + state.te1;
    const tRo1 = tEcho1 - 0.15;
    const tEcho2 = tRF + state.te2;
    const tRo2 = tEcho2 - 0.30;
    const tFly = tRo2 - 0.40;

    // Título interno
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 11px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      `Disparo ${shotIdx + 1}/${S.nShots} (após nPrep=35 · ky = ${state.ky >= 0 ? "+" : ""}${state.ky}) · Escala: ${state.zoom === "subms" ? "sub-ms ativa" : "TR completo (30 ms)"}`,
      padL,
      16
    );

    const lanes = [
      { name: "RF (α=28°)", y: 58 },
      { name: "Gpe (y)", y: 108 },
      { name: "Gfe (x)", y: 162 },
      { name: "|M⊥(t)| / M⊥₀", y: 244 },
    ];
    for (const ln of lanes) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, ln.y);
      ctx.lineTo(w - padR, ln.y);
      ctx.stroke();

      ctx.fillStyle = "#334155";
      ctx.font = "600 10px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(ln.name, padL - 8, ln.y + 3);
    }

    function drawBlock(tStart, dur, yBase, height, fill, stroke, label, labelAbove) {
      const x1 = xOf(tStart);
      const x2 = xOf(Math.min(tMax, tStart + dur));
      if (x2 <= padL || x1 >= w - padR) return;
      const bw = Math.max(2, x2 - x1);
      const yTop = height >= 0 ? yBase - height : yBase;
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.1;
      ctx.fillRect(x1, yTop, bw, Math.abs(height));
      ctx.strokeRect(x1, yTop, bw, Math.abs(height));
      if (label && state.zoom === "subms") {
        ctx.fillStyle = stroke;
        ctx.font = "600 9px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        const lx = x1 + bw / 2;
        const ly = labelAbove ? yTop - 4 : yBase + Math.abs(height) + 10;
        ctx.fillText(label, lx, ly);
      }
    }

    // RF 0.10..0.20 ms
    drawBlock(0.10, 0.10, lanes[0].y, 24, "#ef4444", "#991b1b", "28°", true);

    // Gpe pré-fasador 0.20..0.35 ms
    const peFrac = state.ky / 7;
    if (Math.abs(peFrac) > 0.01) {
      drawBlock(0.20, 0.15, lanes[1].y, peFrac * 24, "#fb923c", "#9a3412", `${state.ky >= 0 ? "+" : ""}${state.ky}`, peFrac > 0);
    }

    // Gfe pre (-N/2), Ro1 (+N), Fly (-N), Ro2 (+N)
    drawBlock(0.20, 0.15, lanes[2].y, -22, "#60a5fa", "#1d4ed8", "−N/2", false);
    drawBlock(tRo1, 0.30, lanes[2].y, 24, "#2563eb", "#1e3a8a", "+N (UTE1)", true);
    drawBlock(tFly, 0.30, lanes[2].y, -24, "#6366f1", "#3730a3", "Fly −N", false);
    drawBlock(tRo2, 0.60, lanes[2].y, 14, "#2563eb", "#1e3a8a", "+N (UTE2)", true);

    // ADCs na trilha inferior
    const adcY = lanes[3].y;
    const xU1a = xOf(tRo1), xU1b = xOf(tRo1 + 0.30);
    ctx.fillStyle = "rgba(13, 148, 136, 0.22)";
    ctx.fillRect(xU1a, adcY - 46, Math.max(2, xU1b - xU1a), 46);
    const xU2a = xOf(tRo2), xU2b = xOf(Math.min(tMax, tRo2 + 0.60));
    if (xU2a < w - padR) {
      ctx.fillStyle = "rgba(126, 34, 206, 0.18)";
      ctx.fillRect(xU2a, adcY - 46, Math.max(2, xU2b - xU2a), 46);
    }

    // Spoiler no fim do TR (modo TR completo)
    if (state.zoom === "full") {
      const xs = xOf(S.TR);
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xs, 34);
      ctx.lineTo(xs, 250);
      ctx.stroke();
      ctx.fillStyle = "#991b1b";
      ctx.font = "bold 9.5px 'IBM Plex Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText("Spoiler FLASH (t = 30 ms)", xs - 4, 46);
    }

    // Curvas analíticas |M⊥(t)| / M⊥(0+) desde tRF = 0.15 ms
    function drawDecay(T2, color, dashed) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      const nSteps = 120;
      for (let s = 0; s <= nSteps; s++) {
        const t = tRF + ((tMax - tRF) * s) / nSteps;
        const val = t <= S.TR ? Math.exp(-(t - tRF) / T2) : 0;
        const px = xOf(t);
        const py = adcY - val * 52;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
    drawDecay(TISSUES.gm.T2, "#475569", true);
    drawDecay(TISSUES.bone.T2, "#b45309", false);

    // Marcadores TE1 e TE2
    const retE1 = Math.exp(-state.te1 / TISSUES.bone.T2);
    const retE2 = Math.exp(-state.te2 / TISSUES.bone.T2);
    for (const [tm, col, ret, txt] of [
      [tEcho1, "#0f766e", retE1, `TE₁=${state.te1.toFixed(2)}ms`],
      [tEcho2, "#7e22ce", retE2, `TE₂=${state.te2.toFixed(1)}ms`],
    ]) {
      const xm = xOf(tm);
      if (xm >= padL && xm <= w - padR) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(xm, 28);
        ctx.lineTo(xm, adcY + 4);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = "#b45309";
        ctx.beginPath();
        ctx.arc(xm, adcY - ret * 52, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.font = "bold 9px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText(txt, xm, 30);
      }
    }

    // Eixo de tempo inferior
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, 262);
    ctx.lineTo(w - padR, 262);
    ctx.stroke();
    const ticks = state.zoom === "subms" ? [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0].filter((x) => x <= tMax + 0.01) : [0, 5, 10, 15, 20, 25, 30];
    ctx.fillStyle = "#475569";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    for (const tk of ticks) {
      const xt = xOf(tk);
      ctx.beginPath();
      ctx.moveTo(xt, 262);
      ctx.lineTo(xt, 266);
      ctx.stroke();
      ctx.fillText(tk.toFixed(state.zoom === "subms" ? 1 : 0), xt, 277);
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Tempo no TR [ms] (n=35..49 = shots 36..50)", padL, 258);

    // Mini legenda no canto superior direito da trilha de sinal
    ctx.font = "600 9.2px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "#b45309";
    ctx.fillText(`Osso (T₂=0,4 ms): E1 ${(100 * retE1).toFixed(1)}% · E2 ${(100 * retE2).toFixed(2)}%`, w - padR, 202);
    ctx.fillStyle = "#475569";
    ctx.fillText(`SC (T₂=100 ms): E1 ${(100 * Math.exp(-state.te1 / 100)).toFixed(1)}% · E2 ${(100 * Math.exp(-state.te2 / 100)).toFixed(1)}%`, w - padR, 215);
    void t0Shot;
  }

  function renderKSpace() {
    const cssW = R.getInnerWidth(cvK, 340);
    const { ctx, w } = R.setupCanvas(cvK, cssW, 286);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 286);

    const side = Math.min(208, w - 70);
    const ox = Math.round((w - side) / 2) + 8;
    const oy = 32;
    const xK = (kx) => ox + ((kx + 8) / 16) * side;
    const yK = (ky) => oy + ((8 - ky) / 16) * side;

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 11px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Trajetória 2D no espaço k (unipolar + flyback)", w / 2, 16);

    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, side, side);
    ctx.beginPath();
    ctx.moveTo(xK(-8), yK(0));
    ctx.lineTo(xK(8), yK(0));
    ctx.moveTo(xK(0), yK(-8));
    ctx.lineTo(xK(0), yK(8));
    ctx.stroke();

    // Todas as linhas ky de fundo
    for (let ky = -7; ky <= 7; ky++) {
      ctx.strokeStyle = ky === state.ky ? "#cbd5e1" : "#e2e8f0";
      ctx.lineWidth = ky === state.ky ? 1.2 : 0.7;
      ctx.beginPath();
      ctx.moveTo(xK(-7), yK(ky));
      ctx.lineTo(xK(7), yK(ky));
      ctx.stroke();
    }

    function drawArrow(x1, y1, x2, y2, col, dashed) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 2;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const hl = 6;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - hl * Math.cos(ang - 0.45), y2 - hl * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - hl * Math.cos(ang + 0.45), y2 - hl * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const kyPos = yK(state.ky);
    // Pré-fasador (0,0) -> (-7, ky)
    drawArrow(xK(0), yK(0), xK(-7), kyPos, "#f97316", true);
    // Eco 1 (-7 -> +7) levemente acima
    drawArrow(xK(-7), kyPos - 3.5, xK(7), kyPos - 3.5, "#0d9488", false);
    // Flyback (+7 -> -7) no centro
    drawArrow(xK(7), kyPos, xK(-7), kyPos, "#6366f1", true);
    // Eco 2 (-7 -> +7) levemente abaixo
    drawArrow(xK(-7), kyPos + 3.5, xK(7), kyPos + 3.5, "#7e22ce", false);

    // Centro k=(0,0)
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(xK(0), yK(0), 4, 0, Math.PI * 2);
    ctx.fill();

    // Eixos & legenda
    ctx.fillStyle = "#475569";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("kx ∈ [−7, +7] (ciclos/FOV)", ox + side / 2, oy + side + 15);
    ctx.save();
    ctx.translate(ox - 16, oy + side / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("ky ∈ [−7, +7]", 0, 0);
    ctx.restore();

    ctx.font = "600 9.3px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    const ly = oy + side + 31;
    ctx.fillStyle = "#f97316";
    ctx.fillText("▬ Pré (−N/2, ky)", ox - 8, ly);
    ctx.fillStyle = "#0d9488";
    ctx.fillText("→ Eco 1 UTE1", ox + 86, ly);
    ctx.fillStyle = "#6366f1";
    ctx.fillText("← Flyback (−N)", ox - 8, ly + 13);
    ctx.fillStyle = "#7e22ce";
    ctx.fillText("→ Eco 2 UTE2", ox + 86, ly + 13);
  }

  function update() {
    const S = compileCurrent();
    renderDiagram(S);
    renderKSpace();
    const dte = state.te2 - state.te1;
    const boneRet1 = 100 * Math.exp(-state.te1 / TISSUES.bone.T2);
    const boneRatio = Math.exp(-dte / TISSUES.bone.T2);
    if (readout) {
      readout.textContent = `TE₁=${state.te1.toFixed(2)} ms · TE₂=${state.te2.toFixed(1)} ms · t_active=${S.tActive.toFixed(2)} ms`;
    }
    if (banner) {
      banner.innerHTML =
        `<strong>Snapshot seq. compilada (<code>SeqEngine</code>):</strong> <code>nShots = ${S.nShots}</code> (35 prep + 15 k<sub>y</sub>) · ` +
        `<code>TR = ${S.TR} ms</code> · Osso retenção em <code>TE₁</code> = <strong>${boneRet1.toFixed(1)}%</strong> · ` +
        `Fator entre ecos <code>e<sup>−ΔTE/T₂</sup></code> = <strong>${boneRatio.toExponential(2)}</strong> (<code>ΔTE = ${dte.toFixed(2)} ms</code>).`;
    }
  }

  for (const b of zoomBtns) {
    b.addEventListener("click", () => {
      state.zoom = b.dataset.zoom;
      for (const x of zoomBtns) x.classList.toggle("active", x === b);
      update();
    });
  }
  if (slKy) slKy.addEventListener("input", () => { state.ky = +slKy.value; update(); });
  if (slTe1) slTe1.addEventListener("input", () => {
    state.te1 = +slTe1.value;
    if (state.te2 < state.te1 + 1.25) {
      state.te2 = Number((state.te1 + 1.25).toFixed(1));
      if (slTe2) slTe2.value = state.te2;
    }
    update();
  });
  if (slTe2) slTe2.addEventListener("input", () => {
    state.te2 = Math.max(1.6, +slTe2.value);
    update();
  });

  window.addEventListener("resize", update);
  update();
})();
