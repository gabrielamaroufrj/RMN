// Utilitários compartilhados de reconstrução DFT, estatística de tecidos e
// desenho em canvas para os itens (1.e), (1.f), (1.g) e (1.h).
// Espelha mrisim/recon.py em precisão de dupla precisão no navegador.

(function () {
  "use strict";

  function steadyEcho(tissue, TE, TR) {
    if (!tissue || tissue.pd === 0 || TR <= TE / 2) return 0;
    const mzPre = tissue.pd * (1 - 2 * Math.exp(-(TR - TE / 2) / tissue.T1) + Math.exp(-TR / tissue.T1));
    return Math.max(0, mzPre) * Math.exp(-TE / tissue.T2);
  }

  function makeSteadyStateSeq(seqDef) {
    const d = JSON.parse(JSON.stringify(seqDef));
    d.shots = "N + 1";
    d.shotVars = { step: "pe[floor(max(0, n - 1))]" };
    for (const ev of d.events) {
      if (ev.type === "adc") ev.if = "n > 0";
    }
    return d;
  }

  function reconstruct(sim, samplesOverride) {
    const N = sim.N;
    const NP = N * N;
    const HALF = (N - 1) / 2;
    const samples = samplesOverride || sim.samples;

    const isCenter = (s) => s.kx === 0 && s.ky === 0;
    const s00 = samples.find(isCenter) || sim.samples.find(isCenter) || null;
    const mag00 = s00 ? Math.hypot(s00.re, s00.im) : 0;
    const phase0 = s00 && mag00 > 1e-12 * Math.max(sim.Smax || 0, 1e-300) ? Math.atan2(s00.im, s00.re) : 0;
    const c0 = Math.cos(phase0);
    const s0 = Math.sin(phase0);

    const table = new Map();
    for (const s of samples) {
      table.set(s.kx + "," + s.ky, {
        re: s.re * c0 + s.im * s0,
        im: s.im * c0 - s.re * s0,
      });
    }
    const get = (kx, ky) => table.get(kx + "," + ky) || { re: 0, im: 0 };

    const reps = [];
    for (let kx = -HALF; kx <= HALF; kx++) {
      for (let ky = -HALF; ky <= HALF; ky++) {
        if (kx > 0 || (kx === 0 && ky > 0)) reps.push([kx, ky]);
      }
    }
    const modes = [{ kx: 0, ky: 0, Z: get(0, 0) }];
    for (const [kx, ky] of reps) {
      const a = get(kx, ky);
      const b = get(-kx, -ky);
      modes.push({ kx, ky, Z: { re: a.re + b.re, im: a.im - b.im } });
    }

    const image = new Float64Array(NP);
    for (const m of modes) {
      const amp = Math.hypot(m.Z.re, m.Z.im) / NP;
      const ph = m.Z.re !== 0 || m.Z.im !== 0 ? Math.atan2(m.Z.im, m.Z.re) : 0;
      for (let p = 0; p < NP; p++) {
        const col = p % N;
        const row = Math.floor(p / N);
        const x = col - HALF;
        const y = HALF - row;
        image[p] += amp * Math.cos((2 * Math.PI * (m.kx * x + m.ky * y)) / N + ph);
      }
    }

    const ideal = new Float64Array(NP);
    if (s00) {
      const base = s00.idx * NP;
      for (let p = 0; p < NP; p++) {
        ideal[p] = Math.hypot(sim.Mx[base + p], sim.My[base + p]);
      }
    }

    let den = 0;
    let num = 0;
    let maxIdeal = 0;
    for (let p = 0; p < NP; p++) {
      const magP = Math.abs(image[p]);
      den += ideal[p] * ideal[p];
      num += magP * ideal[p];
      if (ideal[p] > maxIdeal) maxIdeal = ideal[p];
    }
    const c = den > 0 && num !== 0 ? num / den : 1;
    const refMax = Math.max(1e-9, maxIdeal);

    const residual = new Float64Array(NP);
    let maxAbsRes = 0;
    let sumSqRes = 0;
    for (let p = 0; p < NP; p++) {
      const r = (Math.abs(image[p]) / c - ideal[p]) / refMax;
      residual[p] = r;
      if (Math.abs(r) > maxAbsRes) maxAbsRes = Math.abs(r);
      sumSqRes += r * r;
    }

    return {
      N,
      image,
      ideal,
      c,
      residual,
      maxAbsRes,
      rmsRes: Math.sqrt(sumSqRes / NP),
      table,
    };
  }

  function tissueStats(arr, labels, key) {
    let sum = 0;
    let count = 0;
    for (let p = 0; p < labels.length; p++) {
      if (labels[p] === key) {
        sum += arr[p];
        count++;
      }
    }
    const mean = count > 0 ? sum / count : 0;
    let varSum = 0;
    for (let p = 0; p < labels.length; p++) {
      if (labels[p] === key) {
        const d = arr[p] - mean;
        varSum += d * d;
      }
    }
    const variance = count > 1 ? varSum / (count - 1) : 0;
    return { count, mean, std: Math.sqrt(variance), variance };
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
    const h = Math.max(80, Math.round(cssH));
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

  function drawGrayGrid(ctx, arr, N, x, y, size, vmax, clampZero) {
    const cell = size / N;
    const scale = Math.max(1e-9, vmax);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const vRaw = arr[row * N + col];
        const v = clampZero ? Math.max(0, vRaw) : Math.abs(vRaw);
        const g = Math.max(0, Math.min(255, Math.round((v / scale) * 255)));
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fillRect(x + col * cell, y + row * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
  }

  function drawDivResidualGrid(ctx, resArr, N, x, y, size, gain, maxRef) {
    const cell = size / N;
    const scale = Math.max(1e-6, maxRef || 0.05);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const v = Math.max(-1, Math.min(1, (resArr[row * N + col] * (gain || 1)) / scale));
        let r = 248, g = 250, b = 252;
        if (v >= 0) {
          r = Math.round(248 + v * (180 - 248));
          g = Math.round(250 + v * (24 - 250));
          b = Math.round(252 + v * (48 - 252));
        } else {
          const av = -v;
          r = Math.round(248 + av * (25 - 248));
          g = Math.round(250 + av * (78 - 250));
          b = Math.round(252 + av * (162 - 252));
        }
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x + col * cell, y + row * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
  }

  function drawKSpaceMagGrid(ctx, samples, N, x, y, size) {
    const HALF = (N - 1) / 2;
    const grid = new Float64Array(N * N);
    let vmax = 1e-9;
    for (const s of samples) {
      const col = Math.round(s.kx + HALF);
      const row = Math.round(HALF - s.ky);
      if (col >= 0 && col < N && row >= 0 && row < N) {
        const m = Math.hypot(s.re, s.im);
        grid[row * N + col] = m;
        if (m > vmax) vmax = m;
      }
    }
    const cell = size / N;
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const norm = Math.log1p(9 * (grid[row * N + col] / vmax)) / Math.log1p(9);
        const r = Math.round(15 + norm * 238);
        const g = Math.round(23 + norm * 165);
        const b = Math.round(42 + norm * 25);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x + col * cell, y + row * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
  }

  function makePrng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (1664525 * s + 1013904223) >>> 0;
      return (s + 0.5) / 4294967296;
    };
  }

  function randnPair(rng) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const r = Math.sqrt(-2 * Math.log(u1));
    const th = 2 * Math.PI * u2;
    return [r * Math.cos(th), r * Math.sin(th)];
  }

  window.RMN_RECON = {
    steadyEcho,
    makeSteadyStateSeq,
    reconstruct,
    tissueStats,
    getInnerWidth,
    setupCanvas,
    drawGrayGrid,
    drawDivResidualGrid,
    drawKSpaceMagGrid,
    makePrng,
    randnPair,
  };
})();
