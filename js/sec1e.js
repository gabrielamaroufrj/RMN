// FIW478 — Imagens por RMN (2026.2) · Item 1.e: Estado estacionário via 1 disparo inicial sem ADC
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.spin_echo || !D.sequences.spin_echo_ss || !D.phantoms || !D.phantoms.square_air || !D.phantoms.brain) {
    const el = document.getElementById("e1-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-1e");
  if (!root) return;

  const TISSUES = D.tissues.tissues;
  const PH_SQ5 = Object.assign({ N: 5 }, E.renderPhantom(D.phantoms.square_air, 5, TISSUES));
  const PH_BR15 = Object.assign({ N: 15 }, E.renderPhantom(D.phantoms.brain, 15, TISSUES));
  const CACHE = new Map();

  const state = {
    phantom: "square5",
    TR: 200,
    gain: 1,
  };

  const cvOrig = document.getElementById("cv-1e-orig");
  const cvSS = document.getElementById("cv-1e-ss");
  const readout = document.getElementById("e1-readout");
  const banner = document.getElementById("e1-banner");
  const slTR = document.getElementById("e1-tr-slider");
  const phBtns = Array.from(root.querySelectorAll(".e1-phantom"));
  const trBtns = Array.from(root.querySelectorAll(".e1-tr"));
  const gainBtns = Array.from(root.querySelectorAll(".e1-gain"));

  function runPair(phKey, TR) {
    const TE = phKey === "square5" ? 32 : 22;
    const key = phKey + "_" + TE + "_" + TR;
    if (CACHE.has(key)) return CACHE.get(key);
    const ph = phKey === "square5" ? PH_SQ5 : PH_BR15;

    const s0 = E.compile(D.sequences.spin_echo, { TE, TR, spoiler: true }, "pt", ph.N);
    const sim0 = E.simulate(s0, ph.M0, { T1: ph.T1, T2: ph.T2 });
    const rec0 = R.reconstruct(sim0);

    const s1 = E.compile(D.sequences.spin_echo_ss, { TE, TR, spoiler: true }, "pt", ph.N);
    const sim1 = E.simulate(s1, ph.M0, { T1: ph.T1, T2: ph.T2 });
    const rec1 = R.reconstruct(sim1);

    const out = { TE, TR, ph, s0, sim0, rec0, s1, sim1, rec1 };
    CACHE.set(key, out);
    return out;
  }

  function renderPanel(cv, titlePrefix, ph, rec, sim, shotsCount, vmaxImg, maxResRef, badgeCol) {
    const cssW = R.getInnerWidth(cv, 440);
    const { ctx, w, h } = R.setupCanvas(cv, cssW, 255);

    const padX = 12;
    const gap = 12;
    const tile = Math.min(132, Math.floor((w - padX * 2 - gap * 2) / 3));
    const startX = Math.max(8, Math.round((w - (tile * 3 + gap * 2)) / 2));
    const topY = 44;

    ctx.fillStyle = "#0f172a";
    ctx.font = '700 11.5px "IBM Plex Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(titlePrefix, startX, 18);

    ctx.fillStyle = badgeCol;
    ctx.font = '700 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillText(`${shotsCount} shots · ${sim.samples.length} amostras`, startX + tile * 3 + gap * 2, 18);

    const titles = ["|Reconstrução|", "Espaço k (log |S|)", `Resíduo (×${state.gain})`];
    ctx.font = '600 9.5px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = "#475569";
    ctx.textAlign = "center";
    titles.forEach((t, i) => {
      ctx.fillText(t, startX + i * (tile + gap) + tile / 2, topY - 8);
    });

    R.drawGrayGrid(ctx, rec.image, ph.N, startX, topY, tile, vmaxImg, false);
    R.drawKSpaceMagGrid(ctx, sim.samples, ph.N, startX + tile + gap, topY, tile);
    R.drawDivResidualGrid(ctx, rec.residual, ph.N, startX + (tile + gap) * 2, topY, tile, state.gain, maxResRef);

    const infoY = topY + tile + 18;
    ctx.textAlign = "center";
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = badgeCol;
    ctx.fillText(
      `máx |res| = ${(rec.maxAbsRes * 100).toFixed(4)}%   ·   RMS = ${(rec.rmsRes * 100).toFixed(4)}%`,
      w / 2,
      infoY
    );
    ctx.fillStyle = "#64748b";
    ctx.font = '9.5px "IBM Plex Sans", sans-serif';
    ctx.fillText(
      shotsCount === ph.N
        ? "1º disparo parte de M_z = M₀ → linha k_y inicial super-intensa (artefato em y)"
        : "n = 0 sem ADC prepara M_z(T_R⁻); apenas decaimento T₂ intra-leitura resta",
      w / 2,
      infoY + 17
    );
  }

  function render() {
    const d = runPair(state.phantom, state.TR);
    let vmaxImg = 1e-9;
    for (let i = 0; i < d.rec0.image.length; i++) {
      const a = Math.abs(d.rec0.image[i]);
      const b = Math.abs(d.rec1.image[i]);
      if (a > vmaxImg) vmaxImg = a;
      if (b > vmaxImg) vmaxImg = b;
    }
    const maxRef = Math.max(0.04, d.rec0.maxAbsRes);

    renderPanel(
      cvOrig,
      `Original (TE=${d.TE}, TR=${d.TR} ms)`,
      d.ph,
      d.rec0,
      d.sim0,
      d.s0.nShots,
      vmaxImg,
      maxRef,
      "#991b1b"
    );
    renderPanel(
      cvSS,
      `Estacionário (spin_echo_ss.json)`,
      d.ph,
      d.rec1,
      d.sim1,
      d.s1.nShots,
      vmaxImg,
      maxRef,
      "#065f46"
    );

    const drop = d.rec0.maxAbsRes / Math.max(1e-12, d.rec1.maxAbsRes);
    readout.textContent =
      `N = ${d.ph.N} · TE = ${d.TE} ms · TR = ${d.TR} ms · Orig: ${(d.rec0.maxAbsRes * 100).toFixed(2)}% → SS: ${(d.rec1.maxAbsRes * 100).toFixed(4)}% (queda ${drop.toFixed(1)}×)`;
    banner.innerHTML =
      `<strong>Estado estacionário atingido em <code>n = 1…${d.ph.N}</code>:</strong> todas as <code>${d.sim1.samples.length}</code> amostras pertencem a <code>shot ≥ 1</code>. O erro máximo cai de <code>${(d.rec0.maxAbsRes * 100).toFixed(2)}%</code> para <code>${(d.rec1.maxAbsRes * 100).toFixed(4)}%</code> (redução de <strong><code>${drop.toFixed(1)}×</code></strong>); clique em <code>×200</code> para visualizar o resíduo residual puramente de decaimento <code>T₂</code> durante a leitura.`;

    phBtns.forEach((b) => b.classList.toggle("active", b.dataset.phantom === state.phantom));
    trBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.tr) === state.TR));
    gainBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.gain) === state.gain));
    slTR.value = String(state.TR);
  }

  phBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.phantom = b.dataset.phantom;
      if (state.phantom === "brain15" && state.TR === 200) state.TR = 500;
      else if (state.phantom === "square5" && state.TR === 500) state.TR = 200;
      render();
    })
  );
  trBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.TR = Number(b.dataset.tr);
      render();
    })
  );
  gainBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.gain = Number(b.dataset.gain);
      render();
    })
  );
  slTR.addEventListener("input", () => {
    state.TR = Number(slTR.value);
    render();
  });

  window.addEventListener("resize", render);
  render();
})();
