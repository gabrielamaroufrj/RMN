// FIW478 — Imagens por RMN (2026.2) · Item 1.g: Fast Spin Echo (T2) vs Spin Echo (T2)
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.spin_echo_ss || !D.sequences.fast_spin_echo || !D.phantoms || !D.phantoms.brain) {
    const el = document.getElementById("g1-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-1g");
  if (!root) return;

  const TISSUES = D.tissues.tissues;
  const PH_15 = E.renderPhantom(D.phantoms.brain, 15, TISSUES);
  const PH_9 = E.renderPhantom(D.phantoms.brain, 9, TISSUES);
  const CACHE = new Map();

  const state = {
    N: 15,
    seTE: 200,
    ESP: 26,
    order: "linear",
    gain: 1,
  };

  const cvImgs = document.getElementById("cv-1g-imgs");
  const cvFilter = document.getElementById("cv-1g-filter");
  const cvProfile = document.getElementById("cv-1g-profile");
  const readout = document.getElementById("g1-readout");
  const banner = document.getElementById("g1-banner");
  const slESP = document.getElementById("g1-esp");
  const nBtns = Array.from(root.querySelectorAll(".g1-n"));
  const seteBtns = Array.from(root.querySelectorAll(".g1-sete"));
  const orderBtns = Array.from(root.querySelectorAll(".g1-order"));
  const gainBtns = Array.from(root.querySelectorAll(".g1-gain"));

  function getPair(N, seTE, ESP, order) {
    const key = `${N}_${seTE}_${ESP}_${order}`;
    if (CACHE.has(key)) return CACHE.get(key);
    const ph = N === 15 ? PH_15 : PH_9;

    const sSE = E.compile(D.sequences.spin_echo_ss, { TE: seTE, TR: 4000, spoiler: true }, "pt", N);
    const recSE = R.reconstruct(E.simulate(sSE, ph.M0, { T1: ph.T1, T2: ph.T2 }));

    const sFSE = E.compile(D.sequences.fast_spin_echo, { ESP, order }, "pt", N);
    const recFSE = R.reconstruct(E.simulate(sFSE, ph.M0, { T1: ph.T1, T2: ph.T2 }));

    const teEff = sFSE.ctx0.TEeff;
    const pe = sFSE.ctx0.pe;
    const echoTimes = [];
    for (let i = 0; i < N; i++) echoTimes.push((i + 1) * ESP);

    const colMid = Math.floor(N / 2);
    const profSE = [];
    const profFSE = [];
    for (let row = 0; row < N; row++) {
      profSE.push(Math.abs(recSE.image[row * N + colMid]));
      profFSE.push(Math.abs(recFSE.image[row * N + colMid]));
    }

    const keys = N === 15 ? ["csf", "lesion", "fat", "gm", "wm", "bone"] : ["csf", "lesion", "fat", "gm", "wm"];
    const meansSE = {};
    const meansFSE = {};
    for (const k of keys) {
      meansSE[k] = R.tissueStats(recSE.image, ph.label, k).mean;
      meansFSE[k] = R.tissueStats(recFSE.image, ph.label, k).mean;
    }

    const out = { N, ph, sSE, recSE, sFSE, recFSE, teEff, pe, echoTimes, profSE, profFSE, meansSE, meansFSE };
    CACHE.set(key, out);
    return out;
  }

  function renderImages(d) {
    const cssW = R.getInnerWidth(cvImgs, 440);
    const { ctx, w } = R.setupCanvas(cvImgs, cssW, 245);
    const gap = 12;
    const tile = Math.min(132, Math.floor((w - 24 - gap * 2) / 3));
    const startX = Math.max(8, Math.round((w - (tile * 3 + gap * 2)) / 2));
    const topY = 42;

    let vmax = 1e-6;
    for (let i = 0; i < d.recSE.image.length; i++) {
      vmax = Math.max(vmax, Math.abs(d.recSE.image[i]), Math.abs(d.recFSE.image[i]));
    }

    ctx.fillStyle = "#0f172a";
    ctx.font = '700 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(`Comparação direta no Cérebro (N = ${d.N})`, startX, 18);

    const speedup = d.sSE.tEnd / d.sFSE.tEnd;
    ctx.fillStyle = "#065f46";
    ctx.font = '700 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillText(`Aceleração ${speedup.toFixed(1)}×`, startX + tile * 3 + gap * 2, 18);

    const headers = [`SE (TE=${state.seTE})`, `FSE (TE_ef=${d.teEff})`, `Resíduo FSE (×${state.gain})`];
    ctx.font = '600 9.5px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = "#475569";
    ctx.textAlign = "center";
    headers.forEach((hTxt, i) => ctx.fillText(hTxt, startX + i * (tile + gap) + tile / 2, topY - 8));

    R.drawGrayGrid(ctx, d.recSE.image, d.N, startX, topY, tile, vmax, true);
    R.drawGrayGrid(ctx, d.recFSE.image, d.N, startX + tile + gap, topY, tile, vmax, true);
    R.drawDivResidualGrid(ctx, d.recFSE.residual, d.N, startX + (tile + gap) * 2, topY, tile, state.gain, Math.max(0.08, d.recFSE.maxAbsRes));

    ctx.textAlign = "center";
    ctx.font = '600 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = "#0f172a";
    ctx.fillText(
      `T_acq: SE = ${(d.sSE.tEnd / 1000).toFixed(1)} s  vs  FSE = ${d.sFSE.tEnd.toFixed(1)} ms`,
      w / 2,
      topY + tile + 17
    );
    ctx.fillStyle = "#475569";
    ctx.fillText(
      `Líquor: ${d.meansSE.csf.toFixed(3)} → ${d.meansFSE.csf.toFixed(3)} · SC/SB: ${(d.meansSE.gm / d.meansSE.wm).toFixed(2)}× → ${(d.meansFSE.gm / Math.max(1e-4, d.meansFSE.wm)).toFixed(2)}× · res FSE: ${(d.recFSE.maxAbsRes * 100).toFixed(1)}%`,
      w / 2,
      topY + tile + 34
    );
  }

  function renderFilter(d) {
    const cssW = R.getInnerWidth(cvFilter, 440);
    const { ctx, w, h } = R.setupCanvas(cvFilter, cssW, 245);
    const px = 46;
    const py = 30;
    const pw = w - px - 18;
    const ph = h - py - 42;
    const HALF = (d.N - 1) / 2;

    // Monta par (ky, tempo do eco) ordenado por ky crescente [-HALF .. +HALF]
    const byKy = [];
    for (let i = 0; i < d.pe.length; i++) {
      byKy.push({ ky: d.pe[i], te: d.echoTimes[i] });
    }
    byKy.sort((a, b) => a.ky - b.ky);

    const toX = (ky) => px + ((ky + HALF) / Math.max(1, 2 * HALF)) * pw;
    const toY = (v) => py + ph - v * ph;

    ctx.strokeStyle = "rgba(15,23,42,0.1)";
    for (const v of [0, 0.25, 0.5, 0.75, 1.0]) {
      const y = toY(v);
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(v.toFixed(2), px - 6, y);
    }

    // Linha ky = 0
    ctx.save();
    ctx.strokeStyle = "#0f172a";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(0), py);
    ctx.lineTo(toX(0), py + ph);
    ctx.stroke();
    ctx.restore();

    const curves = [
      { k: "csf", lbl: "Líquor", col: "#2457c5" },
      { k: "gm", lbl: "SC", col: "#475569" },
      { k: "wm", lbl: "SB", col: "#0284c7" },
    ];
    curves.forEach((c) => {
      const T2 = TISSUES[c.k].T2;
      ctx.strokeStyle = c.col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      byKy.forEach((pt, idx) => {
        const wVal = Math.exp(-pt.te / T2);
        const x = toX(pt.ky);
        const y = toY(wVal);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      byKy.forEach((pt) => {
        const wVal = Math.exp(-pt.te / T2);
        ctx.fillStyle = c.col;
        ctx.beginPath();
        ctx.arc(toX(pt.ky), toY(wVal), 3.1, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    ctx.strokeStyle = "#475569";
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = "#334155";
    ctx.font = '9.5px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    [-HALF, -Math.floor(HALF / 2), 0, Math.floor(HALF / 2), HALF].forEach((ky) => {
      ctx.fillText(String(ky), toX(ky), py + ph + 5);
    });
    ctx.font = '600 10px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = "#0f172a";
    ctx.fillText(`Filtro W(k_y) = exp(−TE(k_y)/T₂) · ordem "${state.order}" (ky=0 → TE_ef = ${d.teEff} ms)`, px + pw / 2, py + ph + 21);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#2457c5"; ctx.fillText("━ Líquor", px, 17);
    ctx.fillStyle = "#475569"; ctx.fillText("━ SC", px + 68, 17);
    ctx.fillStyle = "#0284c7"; ctx.fillText("━ SB", px + 114, 17);
  }

  function renderProfile(d) {
    const cssW = R.getInnerWidth(cvProfile, 880);
    const { ctx, w, h } = R.setupCanvas(cvProfile, cssW, 205);
    const px = 48;
    const py = 28;
    const pw = w - px - 20;
    const ph = h - py - 40;
    const HALF = (d.N - 1) / 2;

    const maxV = Math.max(0.2, ...d.profSE, ...d.profFSE) * 1.12;
    const toX = (i) => px + (i / Math.max(1, d.N - 1)) * pw;
    const toY = (v) => py + ph - (v / maxV) * ph;

    ctx.strokeStyle = "rgba(15,23,42,0.1)";
    for (let i = 0; i <= 4; i++) {
      const v = (i / 4) * maxV;
      const y = toY(v);
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(v.toFixed(2), px - 6, y);
    }

    const drawCurve = (arr, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = toX(i);
        const y = toY(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      arr.forEach((v, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(toX(i), toY(v), 3.6, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    drawCurve(d.profSE, "#be185d");
    drawCurve(d.profFSE, "#0284c7");

    ctx.strokeStyle = "#475569";
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = "#334155";
    ctx.font = '9.5px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i < d.N; i += d.N > 11 ? 2 : 1) {
      ctx.fillText(String(i - HALF), toX(i), py + ph + 5);
    }

    ctx.font = '600 10px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = "#0f172a";
    ctx.fillText("Perfil na coluna central (x = 0) ao longo de y: borramento na direção de fase + salto do líquor (sem saturação T₁)", px + pw / 2, py + ph + 21);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#be185d"; ctx.fillText(`━ Spin Echo (TE=${state.seTE}, TR=4000)`, px, 16);
    ctx.fillStyle = "#0284c7"; ctx.fillText(`━ FSE ${state.order} (ESP=${state.ESP}, TE_ef=${d.teEff})`, px + 230, 16);
  }

  function render() {
    const d = getPair(state.N, state.seTE, state.ESP, state.order);
    renderImages(d);
    renderFilter(d);
    renderProfile(d);

    const speedup = d.sSE.tEnd / d.sFSE.tEnd;
    readout.textContent =
      `N = ${d.N} · SE(TE=${state.seTE}, TR=4000: ${(d.sSE.tEnd / 1000).toFixed(1)} s) vs FSE(${state.order}, ESP=${state.ESP}, TE_ef=${d.teEff}: ${d.sFSE.tEnd.toFixed(1)} ms) · ${speedup.toFixed(1)}× mais rápido`;
    const t1Csf = TISSUES.csf.T1;
    const f1Csf = 1 - 2 * Math.exp(-(4000 - state.seTE / 2) / t1Csf) + Math.exp(-4000 / t1Csf);
    banner.innerHTML =
      `<strong>Por que muda mesmo com T_E,ef ≈ T_E?</strong> (1) No FSE de disparo único (<code>M_z = M₀</code> sem repetições anteriores) não há saturação parcial entre <code>T_R</code>s — o líquor (<code>T₁ = ${t1Csf} ms</code>) parte de <code>M₀</code> inteiro em vez do estado estacionário <code>f₁ ≈ ${f1Csf.toFixed(3).replace(".", ",")}</code> do SE, saltando de <code>${d.meansSE.csf.toFixed(3)}</code> para <code>${d.meansFSE.csf.toFixed(3)}</code>. (2) O decaimento <code>T₂</code> ao longo dos <code>${d.N}</code> ecos aplica o filtro <code>W(k_y)</code>, quebrando a simetria conjugada e gerando borramento em <code>y</code> (resíduo <code>${(d.recFSE.maxAbsRes * 100).toFixed(2)}%</code> vs <code>${(d.recSE.maxAbsRes * 100).toFixed(3)}%</code>).`;

    nBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.n) === state.N));
    seteBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.sete) === state.seTE));
    orderBtns.forEach((b) => b.classList.toggle("active", b.dataset.order === state.order));
    gainBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.gain) === state.gain));
    slESP.value = String(state.ESP);
  }

  nBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.N = Number(b.dataset.n);
      if (state.N === 9) {
        state.seTE = 140;
        state.ESP = 28;
        state.order = "linear";
      } else {
        state.seTE = 200;
        state.ESP = 26;
        state.order = "linear";
      }
      render();
    })
  );
  seteBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.seTE = Number(b.dataset.sete);
      render();
    })
  );
  orderBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.order = b.dataset.order;
      render();
    })
  );
  gainBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.gain = Number(b.dataset.gain);
      render();
    })
  );
  slESP.addEventListener("input", () => {
    state.ESP = Number(slESP.value);
    render();
  });

  window.addEventListener("resize", render);
  render();
})();
