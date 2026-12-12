// FIW478 — Imagens por RMN (2026.2) · Item 1.h [opcional]: Ruído complexo no espaço k e validação empírica de C3
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.spin_echo_ss || !D.sequences.spin_echo_short_te || !D.phantoms || !D.phantoms.gm_wm_half_9x9) {
    const el = document.getElementById("h1-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-1h");
  if (!root) return;

  const TISSUES = D.tissues.tissues;
  const PH_HALF9 = E.renderPhantom(D.phantoms.gm_wm_half_9x9, 9, TISSUES);
  const SEQ_SHORT_SS = R.makeSteadyStateSeq(D.sequences.spin_echo_short_te);

  const PROTOS = [
    { id: "dp_opt", short: "DP 26/4s", seq: D.sequences.spin_echo_ss, TE: 26, TR: 4000, tauRo: 12 },
    { id: "dp_long", short: "DP 26/8s", seq: D.sequences.spin_echo_ss, TE: 26, TR: 8000, tauRo: 12 },
    { id: "t1_short", short: "T₁ 6/315", seq: SEQ_SHORT_SS, TE: 6, TR: 315, tauRo: 3 },
    { id: "t1_c3", short: "T₁ 22/300", seq: D.sequences.spin_echo_ss, TE: 22, TR: 300, tauRo: 12 },
    { id: "t1_c2", short: "T₁ 22/450", seq: D.sequences.spin_echo_ss, TE: 22, TR: 450, tauRo: 12 },
    { id: "t2_c1", short: "T₂ 200/4s", seq: D.sequences.spin_echo_ss, TE: 200, TR: 4000, tauRo: 12 },
  ];

  // Pré-simula os espaços k sem ruído dos 6 protocolos em N=9 (< 30 ms)
  const BASE_DATA = PROTOS.map((p) => {
    const S = E.compile(p.seq, { TE: p.TE, TR: p.TR, spoiler: true }, "pt", 9);
    const sim = E.simulate(S, PH_HALF9.M0, { T1: PH_HALF9.T1, T2: PH_HALF9.T2 });
    const rec0 = R.reconstruct(sim);
    const sc0 = R.tissueStats(rec0.image, PH_HALF9.label, "gm").mean;
    const sb0 = R.tissueStats(rec0.image, PH_HALF9.label, "wm").mean;
    const c3 = Math.abs(sc0 - sb0) / Math.sqrt(p.TR / 1000);
    return {
      ...p,
      sim,
      C1: Math.max(sc0 / sb0, sb0 / sc0),
      C2: Math.abs(sc0 - sb0),
      C3: c3,
      C3bw: c3 * Math.sqrt(p.tauRo / 12),
    };
  });

  const state = {
    sigmaK: 0.60,
    tTotal: 152,
    seed: 42,
    mode: "single", // "single" | "mc100"
    bwModel: "bw",  // "bw" (σ ∝ √BW) | "fixed" (banda fixa)
    results: [],
  };

  const cvImgs = document.getElementById("cv-1h-imgs");
  const cvCorr = document.getElementById("cv-1h-corr");
  const readout = document.getElementById("h1-readout");
  const banner = document.getElementById("h1-banner");
  const slSigma = document.getElementById("h1-sigma");
  const slTotal = document.getElementById("h1-ttotal");
  const btnRedraw = document.getElementById("h1-redraw");
  const btnMC = document.getElementById("h1-mc");
  const bwBtns = Array.from(root.querySelectorAll(".h1-bw"));

  function evalTrial(base, sigmaK, tTotalS, rng) {
    const tMs = tTotalS * 1000;
    const nAvg = Math.max(1, Math.floor((tMs - base.TR) / (9 * base.TR)));
    const bwScale = state.bwModel === "bw" ? Math.sqrt(12 / base.tauRo) : 1;
    const sigEff = (sigmaK * bwScale) / Math.sqrt(nAvg);
    const sComp = sigEff / Math.SQRT2;
    const noisy = base.sim.samples.map((s) => {
      const [z1, z2] = R.randnPair(rng);
      return { ...s, re: s.re + sComp * z1, im: s.im + sComp * z2 };
    });
    const rec = R.reconstruct(base.sim, noisy);
    const gmS = R.tissueStats(rec.image, PH_HALF9.label, "gm");
    const wmS = R.tissueStats(rec.image, PH_HALF9.label, "wm");
    const pooled = Math.sqrt(0.5 * (gmS.variance + wmS.variance));
    const cnr = pooled > 1e-12 ? Math.abs(gmS.mean - wmS.mean) / pooled : 0;
    const cnrTh = base.C2 / (sigEff / (Math.SQRT2 * 9));
    return { nAvg, rec, cnr, cnrTh };
  }

  function computeExperiment() {
    const rng = R.makePrng(state.seed);
    const trialsCount = state.mode === "mc100" ? 100 : 1;
    state.results = BASE_DATA.map((b) => {
      let sumCnr = 0;
      let sumSq = 0;
      let firstTrial = null;
      for (let t = 0; t < trialsCount; t++) {
        const res = evalTrial(b, state.sigmaK, state.tTotal, rng);
        if (t === 0) firstTrial = res;
        sumCnr += res.cnr;
        sumSq += res.cnr * res.cnr;
      }
      const meanCnr = sumCnr / trialsCount;
      const stdCnr = trialsCount > 1 ? Math.sqrt(Math.max(0, sumSq / trialsCount - meanCnr * meanCnr)) : 0;
      return {
        ...b,
        nAvg: firstTrial.nAvg,
        img: firstTrial.rec.image,
        cnrShown: meanCnr,
        cnrStd: stdCnr,
        cnrTh: firstTrial.cnrTh,
      };
    });
  }

  function spearman(xs, ys) {
    const rank = (arr) => {
      const idx = arr.map((_, i) => i).sort((a, b) => arr[a] - arr[b]);
      const r = new Array(arr.length);
      idx.forEach((v, k) => (r[v] = k));
      return r;
    };
    const rx = rank(xs);
    const ry = rank(ys);
    const mx = rx.reduce((s, v) => s + v, 0) / rx.length;
    const my = ry.reduce((s, v) => s + v, 0) / ry.length;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < rx.length; i++) {
      num += (rx[i] - mx) * (ry[i] - my);
      dx += (rx[i] - mx) ** 2;
      dy += (ry[i] - my) ** 2;
    }
    return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
  }

  function renderImgs() {
    const cssW = R.getInnerWidth(cvImgs, 880);
    const compact = cssW < 640;
    const { ctx, w } = R.setupCanvas(cvImgs, cssW, compact ? 370 : 210);
    const cols = compact ? 3 : 6;
    const gap = 12;
    const tile = Math.min(112, Math.floor((w - 28 - gap * (cols - 1)) / cols));
    const startX = Math.max(8, Math.round((w - (cols * tile + (cols - 1) * gap)) / 2));

    state.results.forEach((r, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (tile + gap);
      const y = 32 + row * (tile + 62);

      ctx.fillStyle = "#0f172a";
      ctx.font = '700 10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(r.short, x + tile / 2, y - 16);
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#475569";
      ctx.fillText(`N_méd = ${r.nAvg}`, x + tile / 2, y - 5);

      let vmax = 0.08;
      for (let i = 0; i < r.img.length; i++) {
        if (r.img[i] > vmax) vmax = r.img[i];
      }
      R.drawGrayGrid(ctx, r.img, 9, x, y, tile, vmax * 0.96, true);

      ctx.font = '700 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = idx === 0 ? "#065f46" : "#0f172a";
      ctx.fillText(`CNR = ${r.cnrShown.toFixed(2)}`, x + tile / 2, y + tile + 14);
      const c3Val = state.bwModel === "bw" ? r.C3bw : r.C3;
      const c3Lbl = state.bwModel === "bw" ? "C₃'" : "C₃";
      ctx.font = '9px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#0284c7";
      ctx.fillText(`${c3Lbl}=${c3Val.toFixed(4)}`, x + tile / 2, y + tile + 27);
    });
  }

  function renderCorr() {
    const cssW = R.getInnerWidth(cvCorr, 880);
    const stacked1 = cssW < 520;
    const grid2x2 = !stacked1 && cssW < 820;
    const canvasH = stacked1 ? 660 : grid2x2 ? 410 : 246;
    const { ctx, w, h } = R.setupCanvas(cvCorr, cssW, canvasH);

    const cnrs = state.results.map((r) => r.cnrShown);
    const defs = [
      { key: "C1", title: "C₁ = máx(SC/SB, SB/SC)", col: "#64748b" },
      { key: "C2", title: "C₂ = |SC − SB| (M₀)", col: "#d97706" },
      { key: "C3", title: "C₃ = |SC−SB|/√TR (fixa)", col: "#9333ea" },
      { key: "C3bw", title: "C₃' = C₃√(τ_Ro/12) (√BW)", col: "#0284c7" },
    ];

    const yMax = Math.max(2.5, ...cnrs) * 1.18;
    const panelW = stacked1
      ? w - 68
      : grid2x2
        ? Math.floor((w - 104) / 2)
        : Math.floor((w - 138) / 4);
    const panelH = stacked1 ? 115 : grid2x2 ? 138 : h - 74;

    defs.forEach((def, idx) => {
      const col = stacked1 ? 0 : grid2x2 ? idx % 2 : idx;
      const row = stacked1 ? idx : grid2x2 ? Math.floor(idx / 2) : 0;
      const px = stacked1
        ? 48
        : grid2x2
          ? 48 + col * (panelW + 38)
          : 48 + idx * (panelW + 26);
      const py = stacked1
        ? 28 + idx * 160
        : grid2x2
          ? 28 + row * 195
          : 34;

      const xs = state.results.map((r) => r[def.key]);
      const isLineTarget = (state.bwModel === "bw" && def.key === "C3bw") || (state.bwModel === "fixed" && def.key === "C3");
      const xMin = def.key === "C3" || def.key === "C3bw" ? 0 : Math.min(...xs) * 0.92;
      const xMax = Math.max(...xs) * 1.12;
      const toX = (v) => px + ((v - xMin) / Math.max(1e-9, xMax - xMin)) * panelW;
      const toY = (v) => py + panelH - (v / yMax) * panelH;

      ctx.strokeStyle = "rgba(15,23,42,0.1)";
      for (let g = 0; g <= 4; g++) {
        const yy = toY((g / 4) * yMax);
        ctx.beginPath();
        ctx.moveTo(px, yy);
        ctx.lineTo(px + panelW, yy);
        ctx.stroke();
        if (col === 0) {
          ctx.fillStyle = "#475569";
          ctx.font = '9px "IBM Plex Mono", monospace';
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillText(((g / 4) * yMax).toFixed(1), px - 5, yy);
        }
      }

      if (isLineTarget) {
        let sxx = 0, sxy = 0;
        for (let i = 0; i < xs.length; i++) {
          sxx += xs[i] * xs[i];
          sxy += xs[i] * cnrs[i];
        }
        const slope = sxx > 0 ? sxy / sxx : 0;
        ctx.save();
        ctx.strokeStyle = "#be185d";
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(toX(0), toY(0));
        ctx.lineTo(toX(xMax), toY(slope * xMax));
        ctx.stroke();
        ctx.restore();
      }

      state.results.forEach((r) => {
        const x = toX(r[def.key]);
        const y = toY(r.cnrShown);
        ctx.fillStyle = def.col;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      const rho = spearman(cnrs, xs);
      ctx.strokeStyle = "#475569";
      ctx.strokeRect(px, py, panelW, panelH);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = '700 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = rho > 0.9 ? "#065f46" : "#991b1b";
      ctx.fillText(`Spearman ρ = ${rho.toFixed(3)}`, px + panelW / 2, py - 9);

      ctx.font = '600 9px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#0f172a";
      ctx.fillText(def.title, px + panelW / 2, py + panelH + 17);
    });
  }

  function render() {
    computeExperiment();
    renderImgs();
    renderCorr();

    const cnrs = state.results.map((r) => r.cnrShown);
    const rhoC1 = spearman(cnrs, state.results.map((r) => r.C1));
    const rhoC2 = spearman(cnrs, state.results.map((r) => r.C2));
    const rhoC3 = spearman(cnrs, state.results.map((r) => r.C3));
    const rhoC3bw = spearman(cnrs, state.results.map((r) => r.C3bw));
    const modeLabel = state.mode === "mc100" ? "média de 100 realizações MC" : `sorteio único (seed=${state.seed})`;
    const bwLabel = state.bwModel === "bw" ? "σ ∝ √BW" : "banda fixa";

    readout.textContent =
      `σ₀ = ${state.sigmaK.toFixed(2)} · T_total = ${state.tTotal} s · ${bwLabel} · ${modeLabel} · ρ(C₁)=${rhoC1.toFixed(2)}, ρ(C₂)=${rhoC2.toFixed(2)}, ρ(C₃)=${rhoC3.toFixed(2)}, ρ(C₃')=${rhoC3bw.toFixed(2)}`;
    if (state.bwModel === "bw") {
      banner.innerHTML =
        `<strong>Modelo realista (σ ∝ √BW, ${modeLabel}):</strong> como o protocolo <code>6/315</code> reduz a leitura de <code>12 ms</code> para <code>3 ms</code> (banda <code>4×</code> maior ⇒ <code>σ_k = 2·σ₀</code>), seu <code>CNR</code> cai de ~4,5 para <code>${state.results[2].cnrShown.toFixed(2)}</code> (empatando com <code>T₂ 200/4000 = ${state.results[5].cnrShown.toFixed(2)}</code>), enquanto o ótimo DP <code>(26/4000)</code> lidera com <code>${state.results[0].cnrShown.toFixed(2)}</code>. O critério corrigido <strong><code>C₃' = C₃√(τ_Ro/12)</code></strong> prevê o ranking (Spearman <code>ρ = ${rhoC3bw.toFixed(3)}</code> vs. <code>C₃ = ${rhoC3.toFixed(3)}</code>, <code>C₂ = ${rhoC2.toFixed(3)}</code>, <code>C₁ = ${rhoC1.toFixed(3)}</code>).`;
    } else {
      banner.innerHTML =
        `<strong>Referência banda fixa (${modeLabel}):</strong> assumindo <code>σ_k = σ₀</code> constante (ignorando o custo de ruído em <code>τ_Ro = 3 ms</code>), o protocolo <code>T₁ curto (6/315, ${state.results[2].nAvg} médias)</code> sobe artificialmente para <code>CNR = ${state.results[2].cnrShown.toFixed(2)}</code> (vencendo <code>T₂ 200/4000 = ${state.results[5].cnrShown.toFixed(2)}</code>) e <code>C₃</code> atinge <code>ρ = ${rhoC3.toFixed(3)}</code> (<code>C₃' = ${rhoC3bw.toFixed(3)}</code>). Alterne para <strong><code>σ ∝ √BW</code></strong> para ver o efeito físico da largura de banda.`;
    }
    bwBtns.forEach((b) => b.classList.toggle("active", b.dataset.bw === state.bwModel));
  }

  slSigma.addEventListener("input", () => {
    state.sigmaK = Number(slSigma.value);
    render();
  });
  slTotal.addEventListener("input", () => {
    state.tTotal = Number(slTotal.value);
    render();
  });
  btnRedraw.addEventListener("click", () => {
    state.mode = "single";
    state.seed = (state.seed + 137) % 10000;
    render();
  });
  btnMC.addEventListener("click", () => {
    state.mode = state.mode === "mc100" ? "single" : "mc100";
    btnMC.classList.toggle("active", state.mode === "mc100");
    render();
  });
  bwBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.bwModel = b.dataset.bw === "fixed" ? "fixed" : "bw";
      render();
    })
  );

  window.addEventListener("resize", () => {
    renderImgs();
    renderCorr();
  });
  render();
})();
