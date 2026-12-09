// FIW478 — Imagens por RMN (2026.2) · Item 1.b: Curvas Mz(t) e |M_perp(t)| (SC e SB)
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, brain).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (
    !E ||
    !D ||
    !D.tissues ||
    !D.sequences ||
    !D.sequences.spin_echo ||
    !D.phantoms ||
    !D.phantoms.brain
  ) {
    const el = document.getElementById("b1-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA ausente/desatualizado em sec1b.");
    return;
  }

  const N = 5;
  const NP = N * N;
  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.brain, N, TISSUES);
  const GM_PX = PH.label.indexOf("gm");
  const WM_PX = PH.label.indexOf("wm");
  const GM = TISSUES.gm;
  const WM = TISSUES.wm;

  const SEQ_DEF = D.sequences.spin_echo;
  const PARAMS_BASE = E.paramDefaults(SEQ_DEF);

  const TE_MIN = 22;
  const TE_MAX = 200;
  const TR_MIN = 100;
  const TR_MAX = 4000;

  const SIM_CACHE = new Map();

  function snapTE(v) {
    return Math.max(TE_MIN, Math.min(TE_MAX, Math.round(v / 2) * 2));
  }

  function minTRForTE(TE) {
    return Math.max(TR_MIN, Math.ceil((TE + 24) / 50) * 50);
  }

  function snapTR(v, TE) {
    const lo = minTRForTE(TE);
    return Math.max(lo, Math.min(TR_MAX, Math.round(v / 50) * 50));
  }

  function analyticMzWithinCycle(tauInCycle, t, TE) {
    const M0 = t.pd;
    const T1 = t.T1;
    if (tauInCycle < TE / 2) {
      return M0 * (1 - Math.exp(-tauInCycle / T1));
    }
    const mz180m = M0 * (1 - Math.exp(-(TE / 2) / T1));
    return M0 - (M0 + mz180m) * Math.exp(-(tauInCycle - TE / 2) / T1);
  }

  function analyticMperpWithinCycle(tauInCycle, t, TE, TR, isFirstShot) {
    const M0 = t.pd;
    const T1 = t.T1;
    const T2 = t.T2;
    if (tauInCycle >= TR - 4.5) return 0;
    const mzStart = isFirstShot
      ? M0
      : Math.max(0, M0 * (1 - 2 * Math.exp(-(TR - TE / 2) / T1) + Math.exp(-TR / T1)));
    return mzStart * Math.exp(-tauInCycle / T2);
  }

  function steadyEchoSignal(t, TE, TR) {
    const mz = t.pd * (1 - 2 * Math.exp(-(TR - TE / 2) / t.T1) + Math.exp(-TR / t.T1));
    return Math.max(0, mz) * Math.exp(-TE / t.T2);
  }

  function getSimBundle(TE, TR) {
    const key = TE + "_" + TR;
    if (SIM_CACHE.has(key)) return SIM_CACHE.get(key);

    const P = Object.assign({}, PARAMS_BASE, { TE, TR });
    const sched = E.compile(SEQ_DEF, P, "pt", N);
    const sim = E.simulate(sched, PH.M0, { T1: PH.T1, T2: PH.T2 });

    const t90Shot0 = sched.shots[0].T0 + 4.5;
    const t90Shot1 = sched.shots[1].T0 + 4.5;
    const t90Shot2 = sched.shots[2].T0 + 4.5;

    // Extrai séries para 2o TR estacionário e para 1o -> 2o TR
    const extractSeries = (tStart, tEnd, isBoth) => {
      const pts = [];
      let maxErr = 0;
      for (let i = 0; i < sim.times.length; i++) {
        const tm = sim.times[i];
        if (tm < tStart - 1e-6 || tm > tEnd + 1e-6) continue;
        const tau = tm - tStart;
        const gmMz = sim.Mz[i * NP + GM_PX];
        const wmMz = sim.Mz[i * NP + WM_PX];
        const gmMp = Math.hypot(sim.Mx[i * NP + GM_PX], sim.My[i * NP + GM_PX]);
        const wmMp = Math.hypot(sim.Mx[i * NP + WM_PX], sim.My[i * NP + WM_PX]);
        pts.push({ tau, gmMz, wmMz, gmMp, wmMp });

        const cycTau = isBoth && tau >= TR ? tau - TR : tau;
        const inRF =
          cycTau < 2.51 ||
          Math.abs(cycTau - TE / 2) < 2.51 ||
          cycTau > TR - 2.51;
        if (!inRF && cycTau < TR - 4.51 && (!isBoth || Math.abs(tau - TR) > 2.51)) {
          const shot0 = isBoth && tau < TR;
          const eMzG = Math.abs(gmMz - analyticMzWithinCycle(cycTau, GM, TE));
          const eMzW = Math.abs(wmMz - analyticMzWithinCycle(cycTau, WM, TE));
          const eMpG = Math.abs(gmMp - analyticMperpWithinCycle(cycTau, GM, TE, TR, shot0));
          const eMpW = Math.abs(wmMp - analyticMperpWithinCycle(cycTau, WM, TE, TR, shot0));
          maxErr = Math.max(maxErr, eMzG, eMzW, eMpG, eMpW);
        }
      }
      return { pts, maxErr };
    };

    const ss = extractSeries(t90Shot1, t90Shot2, false);
    const both = extractSeries(t90Shot0, t90Shot2, true);
    const out = { TE, TR, ss, both };
    SIM_CACHE.set(key, out);
    return out;
  }

  function getInnerWidth(cv, fallback) {
    const parent = cv && cv.parentElement;
    if (!parent) return fallback;
    const cs = window.getComputedStyle(parent);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.max(120, (parent.clientWidth || fallback) - padX);
  }

  function setupCanvas(cv, cssW, cssH) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(120, Math.round(cssW));
    const h = Math.max(100, Math.round(cssH));
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    cv.style.width = w + "px";
    cv.style.height = h + "px";
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function pickSparseMarkers(pts, t0, t1, count) {
    const picked = [];
    const span = t1 - t0;
    let cursor = 0;
    for (let k = 0; k < count; k++) {
      const target = t0 + (k / Math.max(1, count - 1)) * span;
      while (cursor < pts.length - 1 && pts[cursor + 1].tau < target) cursor++;
      if (pts[cursor]) picked.push(pts[cursor]);
    }
    return picked;
  }

  function initItem1bAnim() {
    const root = document.getElementById("anim-1b");
    if (!root) return null;

    const state = {
      TE: 100,
      TR: 800,
      tau: 100, // pousado exatamente no eco TE
      cycleMode: "ss", // "ss" (2o TR) ou "both" (1o -> 2o TR)
      zoom: false,
      playing: false,
      speed: 1,
      lastTs: null,
      scrubbing: false,
    };

    const cvMz = document.getElementById("cv-1b-mz");
    const cvMp = document.getElementById("cv-1b-mperp");
    const btnPlay = document.getElementById("b1-play");
    const btnReset = document.getElementById("b1-reset");
    const slTE = document.getElementById("b1-te");
    const slTR = document.getElementById("b1-tr");
    const selCycle = document.getElementById("b1-cycle");
    const chkZoom = document.getElementById("b1-zoom");
    const readout = document.getElementById("b1-readout");
    const banner = document.getElementById("b1-banner");
    const speedBtns = Array.from(root.querySelectorAll(".b1-speed"));
    const presetBtns = Array.from(root.querySelectorAll(".b1-preset"));

    function windowBounds() {
      const totalMax = state.cycleMode === "both" ? 2 * state.TR : state.TR;
      if (!state.zoom) return { tMin: 0, tMax: totalMax, totalMax };
      const zSpan = Math.min(totalMax, Math.max(state.TE * 2.4, 180));
      return { tMin: 0, tMax: zSpan, totalMax };
    }

    function evalAnalyticAt(tau) {
      if (state.cycleMode === "both") {
        const isFirst = tau < state.TR;
        const cTau = isFirst ? tau : tau - state.TR;
        return {
          gmMz: analyticMzWithinCycle(cTau, GM, state.TE),
          wmMz: analyticMzWithinCycle(cTau, WM, state.TE),
          gmMp: analyticMperpWithinCycle(cTau, GM, state.TE, state.TR, isFirst),
          wmMp: analyticMperpWithinCycle(cTau, WM, state.TE, state.TR, isFirst),
        };
      }
      return {
        gmMz: analyticMzWithinCycle(tau, GM, state.TE),
        wmMz: analyticMzWithinCycle(tau, WM, state.TE),
        gmMp: analyticMperpWithinCycle(tau, GM, state.TE, state.TR, false),
        wmMp: analyticMperpWithinCycle(tau, WM, state.TE, state.TR, false),
      };
    }

    function updateBanner(bundle, errVal) {
      const val = evalAnalyticAt(state.tau);
      const sGm = steadyEchoSignal(GM, state.TE, state.TR);
      const sWm = steadyEchoSignal(WM, state.TE, state.TR);
      const errStr = errVal.toExponential(1).replace("e-0", "e−").replace("e-", "e−");
      const modeDesc =
        state.cycleMode === "both"
          ? `<strong>1º TR → 2º TR</strong> (o 1º ciclo parte de <code>M₀</code>, mas já em <code>τ = ${state.TR} ms</code> o 2º pulso <code>90°</code> entra no mesmo estado estacionário)`
          : `<strong>2º TR estacionário</strong> (erro máximo fórmula × <code>SeqEngine</code> fora das janelas RF de <code>5 ms</code>: <code>${errStr}</code>)`;

      banner.innerHTML =
        `${modeDesc} · em <code>τ = ${state.tau.toFixed(1)} ms</code>: ` +
        `<code>M_z(SC)=${val.gmMz.toFixed(3)}</code>, <code>M_z(SB)=${val.wmMz.toFixed(3)}</code> | ` +
        `no eco <code>T_E=${state.TE} ms</code>: <code>S_SC=${sGm.toFixed(4)}</code> vs. <code>S_SB=${sWm.toFixed(4)}</code>.`;
    }

    function drawSharedChrome(ctx, px, py, pw, ph, bounds, yZero) {
      const toX = (t) => px + ((t - bounds.tMin) / Math.max(1e-6, bounds.tMax - bounds.tMin)) * pw;

      // Faixas visuais de RF (w = 5 ms)
      const rfTimes = [0, state.TE / 2];
      if (state.cycleMode === "both") {
        rfTimes.push(state.TR, state.TR + state.TE / 2, 2 * state.TR);
      } else {
        rfTimes.push(state.TR);
      }
      ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
      rfTimes.forEach((rt) => {
        const a = Math.max(bounds.tMin, rt - 2.5);
        const b = Math.min(bounds.tMax, rt + 2.5);
        if (b > a) {
          ctx.fillRect(toX(a), py, Math.max(2, toX(b) - toX(a)), ph);
        }
      });

      // Linhas verticais de marcos (180°, Eco TE, Spoiler)
      const drawMarkLine = (t, color, dash, label, yOff) => {
        if (t < bounds.tMin || t > bounds.tMax) return;
        const x = toX(t);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x, py + ph);
        ctx.stroke();
        ctx.restore();
        if (label) {
          ctx.fillStyle = color;
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          const align = x > px + pw - 56 ? "right" : "left";
          ctx.textAlign = align;
          ctx.fillText(label, align === "right" ? x - 4 : x + 4, py + yOff);
        }
      };

      drawMarkLine(state.TE / 2, "#64748b", [4, 3], "180°", 12);
      drawMarkLine(state.TE, "#0e8a72", [5, 3], "Eco TE", 24);
      drawMarkLine(state.TR - 4.5, "#b45309", [2, 3], "Spoiler", 12);
      if (state.cycleMode === "both") {
        drawMarkLine(state.TR, "#475569", [5, 3], "2º 90°", 12);
        drawMarkLine(state.TR + state.TE / 2, "#64748b", [4, 3], "", 12);
        drawMarkLine(state.TR + state.TE, "#0e8a72", [5, 3], "Eco 2º TR", 24);
      }

      if (yZero !== null) {
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(px, yZero);
        ctx.lineTo(px + pw, yZero);
        ctx.stroke();
      }

      return toX;
    }

    function renderMzChart(bundle, bounds) {
      const cssW = getInnerWidth(cvMz, 880);
      const { ctx, w, h } = setupCanvas(cvMz, cssW, 285);
      const px = 54;
      const py = 24;
      const pw = Math.max(180, w - px - 18);
      const ph = h - py - 34;

      const yMin = -0.14;
      const yMax = 0.95;
      const toY = (v) => py + ph - ((v - yMin) / (yMax - yMin)) * ph;

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px, py, pw, ph);

      // Grade horizontal
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.9;
      for (const yv of [-0.1, 0.0, 0.25, 0.5, 0.75, 0.9]) {
        const y = toY(yv);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(yv.toFixed(2).replace(".", ","), px - 6, y);
      }
      ctx.textBaseline = "alphabetic";

      const toX = drawSharedChrome(ctx, px, py, pw, ph, bounds, toY(0));

      // Curvas analíticas sólidas
      const nSample = 280;
      const drawAnalytic = (tissue, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= nSample; i++) {
          const tau = bounds.tMin + (i / nSample) * (bounds.tMax - bounds.tMin);
          const cycTau = state.cycleMode === "both" && tau >= state.TR ? tau - state.TR : tau;
          const v = analyticMzWithinCycle(cycTau, tissue, state.TE);
          const x = toX(tau);
          const y = toY(v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawAnalytic(GM, "#1d4f91");
      drawAnalytic(WM, "#c2185b");

      // Traço pontilhado contínuo da simulação (mostra transição visual de 5 ms no RF)
      const simPts = state.cycleMode === "both" ? bundle.both.pts : bundle.ss.pts;
      const drawSimTrace = (prop, color) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([2, 2]);
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        let started = false;
        for (const pt of simPts) {
          if (pt.tau < bounds.tMin || pt.tau > bounds.tMax) continue;
          const x = toX(pt.tau);
          const y = toY(pt[prop]);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };
      drawSimTrace("gmMz", "#1d4f91");
      drawSimTrace("wmMz", "#c2185b");

      // Marcadores amostrados do SeqEngine
      const sparse = pickSparseMarkers(simPts, bounds.tMin, bounds.tMax, 40);
      for (const pt of sparse) {
        const x = toX(pt.tau);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#1d4f91";
        ctx.beginPath();
        ctx.arc(x, toY(pt.gmMz), 3.3, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#c2185b";
        ctx.beginPath();
        ctx.arc(x, toY(pt.wmMz), 3.3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Cursor vertical em state.tau
      if (state.tau >= bounds.tMin && state.tau <= bounds.tMax) {
        const cx = toX(state.tau);
        const curVal = evalAnalyticAt(state.tau);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, py);
        ctx.lineTo(cx, py + ph);
        ctx.stroke();

        ctx.fillStyle = "#1d4f91";
        ctx.beginPath();
        ctx.arc(cx, toY(curVal.gmMz), 4.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#c2185b";
        ctx.beginPath();
        ctx.arc(cx, toY(curVal.wmMz), 4.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      // Eixo X
      ctx.fillStyle = "#475569";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      for (let k = 0; k <= 5; k++) {
        const tv = bounds.tMin + (k / 5) * (bounds.tMax - bounds.tMin);
        ctx.fillText(Math.round(tv) + " ms", toX(tv), py + ph + 15);
      }

      // Legenda compacta no topo direito
      ctx.textAlign = "left";
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#1d4f91";
      ctx.fillText("━━ ○  SC (fórmula × SeqEngine)", px + 8, py - 8);
      ctx.fillStyle = "#c2185b";
      ctx.fillText("━━ ○  SB (fórmula × SeqEngine)", px + 218, py - 8);

      const errVal = state.cycleMode === "both" ? bundle.both.maxErr : bundle.ss.maxErr;
      ctx.textAlign = "right";
      ctx.fillStyle = "#0e8a72";
      ctx.fillText(
        `máx |Δ| = ${errVal.toExponential(1).replace("e-0", "e−").replace("e-", "e−")}`,
        px + pw,
        py - 8
      );

      cvMz._geom = { px, pw, bounds };
    }

    function renderMperpChart(bundle, bounds) {
      const cssW = getInnerWidth(cvMp, 880);
      const { ctx, w, h } = setupCanvas(cvMp, cssW, 265);
      const px = 54;
      const py = 24;
      const pw = Math.max(180, w - px - 18);
      const ph = h - py - 42;

      const yMin = -0.02;
      const yMax = state.cycleMode === "both" ? 0.92 : Math.max(0.32, Math.max(GM.pd, WM.pd) * 0.98);
      const toY = (v) => py + ph - ((v - yMin) / (yMax - yMin)) * ph;

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px, py, pw, ph);

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.9;
      for (let k = 0; k <= 4; k++) {
        const yv = (k / 4) * (yMax - 0.02);
        const y = toY(yv);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(yv.toFixed(2).replace(".", ","), px - 6, y);
      }
      ctx.textBaseline = "alphabetic";

      const toX = drawSharedChrome(ctx, px, py, pw, ph, bounds, toY(0));

      const nSample = 280;
      const drawAnalytic = (tissue, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= nSample; i++) {
          const tau = bounds.tMin + (i / nSample) * (bounds.tMax - bounds.tMin);
          const isFirst = state.cycleMode === "both" && tau < state.TR;
          const cycTau = state.cycleMode === "both" && tau >= state.TR ? tau - state.TR : tau;
          const v = analyticMperpWithinCycle(cycTau, tissue, state.TE, state.TR, isFirst);
          const x = toX(tau);
          const y = toY(v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawAnalytic(GM, "#1d4f91");
      drawAnalytic(WM, "#c2185b");

      const simPts = state.cycleMode === "both" ? bundle.both.pts : bundle.ss.pts;
      const drawSimTrace = (prop, color) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([2, 2]);
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        let started = false;
        for (const pt of simPts) {
          if (pt.tau < bounds.tMin || pt.tau > bounds.tMax) continue;
          const x = toX(pt.tau);
          const y = toY(pt[prop]);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };
      drawSimTrace("gmMp", "#1d4f91");
      drawSimTrace("wmMp", "#c2185b");

      const sparse = pickSparseMarkers(simPts, bounds.tMin, bounds.tMax, 40);
      for (const pt of sparse) {
        const x = toX(pt.tau);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#1d4f91";
        ctx.beginPath();
        ctx.arc(x, toY(pt.gmMp), 3.3, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#c2185b";
        ctx.beginPath();
        ctx.arc(x, toY(pt.wmMp), 3.3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Losango nos ecos estacionários
      const echoTimes = state.cycleMode === "both" ? [state.TR + state.TE] : [state.TE];
      const sGm = steadyEchoSignal(GM, state.TE, state.TR);
      const sWm = steadyEchoSignal(WM, state.TE, state.TR);
      echoTimes.forEach((et) => {
        if (et < bounds.tMin || et > bounds.tMax) return;
        const ex = toX(et);
        for (const [val, col] of [
          [sGm, "#1d4f91"],
          [sWm, "#c2185b"],
        ]) {
          const ey = toY(val);
          ctx.fillStyle = col;
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(ex, ey - 5.5);
          ctx.lineTo(ex + 5.5, ey);
          ctx.lineTo(ex, ey + 5.5);
          ctx.lineTo(ex - 5.5, ey);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      });

      if (state.tau >= bounds.tMin && state.tau <= bounds.tMax) {
        const cx = toX(state.tau);
        const curVal = evalAnalyticAt(state.tau);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, py);
        ctx.lineTo(cx, py + ph);
        ctx.stroke();

        ctx.fillStyle = "#1d4f91";
        ctx.beginPath();
        ctx.arc(cx, toY(curVal.gmMp), 4.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#c2185b";
        ctx.beginPath();
        ctx.arc(cx, toY(curVal.wmMp), 4.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#475569";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      for (let k = 0; k <= 5; k++) {
        const tv = bounds.tMin + (k / 5) * (bounds.tMax - bounds.tMin);
        ctx.fillText(Math.round(tv) + " ms", toX(tv), py + ph + 15);
      }
      ctx.fillStyle = "#334155";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(
        "Tempo relativo τ após o pulso de 90° (ms) · arraste sobre os gráficos",
        px + pw / 2,
        py + ph + 32
      );

      ctx.textAlign = "left";
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#0e8a72";
      ctx.fillText(
        `◆ Eco estacionário (TE=${state.TE} ms): S_SC=${sGm.toFixed(4)} · S_SB=${sWm.toFixed(4)}`,
        px + 8,
        py - 8
      );

      cvMp._geom = { px, pw, bounds };
    }

    function renderAll() {
      state.TE = snapTE(state.TE);
      state.TR = snapTR(state.TR, state.TE);
      const bounds = windowBounds();
      state.tau = Math.max(0, Math.min(bounds.totalMax, state.tau));

      const bundle = getSimBundle(state.TE, state.TR);
      const errVal = state.cycleMode === "both" ? bundle.both.maxErr : bundle.ss.maxErr;
      const sGm = steadyEchoSignal(GM, state.TE, state.TR);
      const sWm = steadyEchoSignal(WM, state.TE, state.TR);

      readout.textContent = `TE = ${state.TE} ms · TR = ${state.TR} ms · τ = ${state.tau.toFixed(0)} ms · S_SC = ${sGm.toFixed(3)} · S_SB = ${sWm.toFixed(3)}`;
      slTE.value = String(state.TE);
      slTR.min = String(minTRForTE(state.TE));
      slTR.value = String(state.TR);
      selCycle.value = state.cycleMode;
      chkZoom.checked = state.zoom;
      presetBtns.forEach((b) => {
        b.classList.toggle(
          "active",
          Number(b.dataset.te) === state.TE && Number(b.dataset.tr) === state.TR
        );
      });

      updateBanner(bundle, errVal);
      renderMzChart(bundle, bounds);
      renderMperpChart(bundle, bounds);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnReset.addEventListener("click", () => {
      state.tau = 0;
      setPlaying(true);
      renderAll();
    });
    slTE.addEventListener("input", () => {
      setPlaying(false);
      state.TE = snapTE(Number(slTE.value));
      state.TR = snapTR(state.TR, state.TE);
      renderAll();
    });
    slTR.addEventListener("input", () => {
      setPlaying(false);
      state.TR = snapTR(Number(slTR.value), state.TE);
      renderAll();
    });
    selCycle.addEventListener("change", () => {
      state.cycleMode = selCycle.value;
      renderAll();
    });
    chkZoom.addEventListener("change", () => {
      state.zoom = chkZoom.checked;
      renderAll();
    });
    speedBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        speedBtns.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    presetBtns.forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.TE = Number(b.dataset.te);
        state.TR = snapTR(Number(b.dataset.tr), state.TE);
        state.tau = state.TE;
        renderAll();
      });
    });

    function attachScrub(cv) {
      const scrub = (ev) => {
        const rect = cv.getBoundingClientRect();
        const g = cv._geom || {
          px: 54,
          pw: Math.max(180, rect.width - 72),
          bounds: windowBounds(),
        };
        const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left - g.px) / Math.max(1, g.pw)));
        state.tau = g.bounds.tMin + frac * (g.bounds.tMax - g.bounds.tMin);
        renderAll();
      };
      cv.addEventListener("pointerdown", (ev) => {
        state.scrubbing = true;
        cv.setPointerCapture(ev.pointerId);
        setPlaying(false);
        scrub(ev);
      });
      cv.addEventListener("pointermove", (ev) => {
        if (state.scrubbing) scrub(ev);
      });
      cv.addEventListener("pointerup", () => {
        state.scrubbing = false;
      });
      cv.addEventListener("pointercancel", () => {
        state.scrubbing = false;
      });
    }
    attachScrub(cvMz);
    attachScrub(cvMp);

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          const bounds = windowBounds();
          const span = Math.max(60, bounds.tMax - bounds.tMin);
          state.tau += dt * state.speed * (span / 6.5);
          if (state.tau > bounds.tMax) state.tau = bounds.tMin;
          renderAll();
        }
        state.lastTs = ts;
      } else {
        state.lastTs = null;
      }
      requestAnimationFrame(tick);
    }

    setPlaying(false);
    renderAll();
    requestAnimationFrame(tick);

    return {
      renderAll,
      inspect(te, tr) {
        setPlaying(false);
        state.TE = snapTE(te);
        state.TR = snapTR(tr, state.TE);
        state.tau = state.TE;
        renderAll();
        root.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    };
  }

  const ctrl1b = initItem1bAnim();
  if (ctrl1b) window.RMN_SEC1B = ctrl1b;
  window.addEventListener("resize", () => {
    if (ctrl1b) ctrl1b.renderAll();
  });
})();
