// FIW478 — Imagens por RMN (2026.2) · Item 0.e: Tempo de aquisição e Fast Spin Echo
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, fast_spin_echo, square_air).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.sequences || !D.sequences.fast_spin_echo || !D.phantoms || !D.phantoms.square_air) {
    const el = document.getElementById("e0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA.sequences.fast_spin_echo ausente em sec0e.");
    return;
  }

  const ESP_DEF = 26;
  const TISSUES = D.tissues.tissues;
  const T2_GM = TISSUES.gm.T2;
  const FSE_DEF = D.sequences.fast_spin_echo;
  const SQ_DEF = D.phantoms.square_air;

  const CACHE = new Map();

  function getFseData(N, order) {
    const key = `${N}_${order}`;
    if (CACHE.has(key)) return CACHE.get(key);

    const NP = N * N;
    const HALF = (N - 1) / 2;
    const PH = E.renderPhantom(SQ_DEF, N, TISSUES);
    const P = Object.assign({}, E.paramDefaults(FSE_DEF), { ESP: ESP_DEF, order });
    const S = E.compile(FSE_DEF, P, "pt", N);
    const sim = E.simulate(S, PH.M0, { T1: PH.T1, T2: PH.T2 });

    // Reconstrução iDFT 2D e cálculo de resíduo idênticos ao lab_page_template_v1.html (MRIsim)
    const c00 = sim.samples.find((s) => s.kx === 0 && s.ky === 0);
    const phi0 = c00 && Math.hypot(c00.re, c00.im) > 1e-12 * sim.Smax ? Math.atan2(c00.im, c00.re) : 0;
    const c0 = Math.cos(phi0);
    const s0 = Math.sin(phi0);

    const Smap = new Map();
    for (const s of sim.samples) {
      Smap.set(s.kx + "," + s.ky, {
        re: s.re * c0 + s.im * s0,
        im: s.im * c0 - s.re * s0,
      });
    }
    const get = (kx, ky) => Smap.get(kx + "," + ky) || { re: 0, im: 0 };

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

    const full = new Float64Array(NP);
    for (const m of modes) {
      const amp = Math.hypot(m.Z.re, m.Z.im) / NP;
      const ph = Math.atan2(m.Z.im, m.Z.re);
      for (let p = 0; p < NP; p++) {
        const q = E.pixelXY(p, N);
        full[p] += amp * Math.cos((2 * Math.PI * (m.kx * q.x + m.ky * q.y)) / N + ph);
      }
    }
    const mag = full.map(Math.abs);
    const vmax = Math.max(1e-9, ...mag);

    const ref = new Float64Array(NP);
    if (c00) {
      for (let p = 0; p < NP; p++) {
        ref[p] = Math.hypot(sim.Mx[c00.idx * NP + p], sim.My[c00.idx * NP + p]);
      }
    }
    const refmax = Math.max(1e-9, ...ref);

    let num = 0;
    let den = 0;
    for (let p = 0; p < NP; p++) {
      num += mag[p] * ref[p];
      den += ref[p] * ref[p];
    }
    const cScale = den > 0 && num !== 0 ? num / den : 1;

    const resid = new Float64Array(NP);
    let rmax = 0;
    for (let p = 0; p < NP; p++) {
      resid[p] = (mag[p] / cScale - ref[p]) / refmax;
      rmax = Math.max(rmax, Math.abs(resid[p]));
    }

    const rawEchoes = sim.samples.filter((s) => s.kx === 0).sort((a, b) => a.t - b.t);
    const weightByKy = new Map();
    const echoes = rawEchoes.map((s, i) => {
      const TE_i = (i + 1) * ESP_DEF;
      const weight = Math.exp(-TE_i / T2_GM);
      const item = {
        echoIdx: i + 1,
        t: s.t,
        TE: TE_i,
        ky: s.ky,
        magNorm: Math.hypot(s.re, s.im) / sim.Smax,
        weight,
      };
      weightByKy.set(s.ky, item);
      return item;
    });

    const T_train = N * ESP_DEF;
    const out = {
      N,
      NP,
      HALF,
      order,
      S,
      sim,
      echoes,
      weightByKy,
      TEeff: S.ctx0.TEeff,
      T_train,
      tEndVis: T_train + 16,
      ratioFirstLast: Math.exp(((N - 1) * ESP_DEF) / T2_GM),
      mag,
      vmax,
      ref,
      refmax,
      cScale,
      resid,
      rmax,
    };
    CACHE.set(key, out);
    return out;
  }

  // Paleta de cores idêntica ao MRIsim
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s /= 100;
    l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }

  function phaseRGB(phi) {
    let h = (phi / (2 * Math.PI)) % 1;
    if (h < 0) h += 1;
    return hsl2rgb(h * 360, 85, 46);
  }

  function mixColor(phi, a) {
    const c = phaseRGB(phi);
    const rgb = c.map((ch) => Math.round(255 + a * (ch - 255)));
    return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }

  function residColor(v) {
    const t = Math.max(-1, Math.min(1, v / 0.50));
    const base = [241, 245, 249];
    const target = t >= 0 ? [194, 24, 91] : [29, 95, 209];
    const a = Math.abs(t);
    const rgb = base.map((b, k) => Math.round(b + a * (target[k] - b)));
    return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }

  function fmtSignedInt(v) {
    const r = Math.round(v);
    if (r === 0) return "0";
    return (r > 0 ? "+" : "−") + Math.abs(r);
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

  function drawTagPill(ctx, text, x, y, color, align, fontSpec) {
    ctx.save();
    ctx.font = fontSpec || '600 10.5px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(text).width;
    const padX = 5;
    const boxH = 15;
    let bx = x - tw / 2 - padX;
    if (align === "left") bx = x - padX;
    else if (align === "right") bx = x - tw - padX;
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.beginPath();
    ctx.roundRect(bx, y - 11, tw + padX * 2, boxH, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = align || "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  const ORDER_LABELS = {
    linear: "linear (−H → +H)",
    centric: "centro primeiro",
    centerLast: "centro por último",
  };

  function initItem0eAnim() {
    const root = document.getElementById("anim-0e");
    if (!root) return;

    const state = {
      N: 5,
      order: "linear",
      progress: 1.0,
      playing: false,
      speed: 1,
      lastTs: null,
      scrubbing: false,
    };

    const cvTrain = document.getElementById("cv-0e-train");
    const cvKspace = document.getElementById("cv-0e-kspace");
    const cvRecon = document.getElementById("cv-0e-recon");
    const btnPlay = document.getElementById("e0-play");
    const btnReset = document.getElementById("e0-reset");
    const selOrder = document.getElementById("e0-order");
    const readout = document.getElementById("e0-readout");
    const banner = document.getElementById("e0-banner");
    const nBtns = Array.from(root.querySelectorAll(".e0-n-btn"));
    const speedBtns = Array.from(root.querySelectorAll(".e0-speed"));

    function getActiveEcho(data, tCur) {
      let cur = data.echoes[0];
      for (const e of data.echoes) {
        if (e.t <= tCur + 1e-6) cur = e;
      }
      return cur;
    }

    function updateBanner(data, curEcho) {
      const pctLast = (Math.exp(-data.T_train / T2_GM) * 100).toFixed(1);
      const resPct = (data.rmax * 100).toFixed(2);
      if (data.order === "linear") {
        banner.innerHTML = `<strong>Ordem linear (N = ${data.N}, T_trem = ${data.T_train} ms):</strong> os ecos decaem monotonicamente de <code>k_y = −${data.HALF}</code> até <code>+${data.HALF}</code> (último eco com apenas <strong>${pctLast}%</strong> do sinal inicial; razão 1º/último = <strong>${data.ratioFirstLast.toFixed(1)}×</strong>). Essa assimetria e atenuação filtram o espaço k ao longo de <code>y</code>, gerando borramento vertical e resíduo máximo de <strong>${resPct}%</strong>.`;
      } else if (data.order === "centric") {
        banner.innerHTML = `<strong>Ordem centro primeiro (TE_ef = ${data.TEeff} ms, N = ${data.N}):</strong> o 1º eco adquire o centro <code>k_y = 0</code> no pico da envoltória (<code>|S|/S_max = ${curEcho.ky === 0 ? curEcho.magNorm.toFixed(3) : data.weightByKy.get(0).magNorm.toFixed(3)}</code>), enquanto as altas frequências <code>k_y = ±${data.HALF}</code> ficam nos últimos ecos (<strong>${pctLast}%</strong>). O filtro <code>W(k_y)</code> passa-baixa borra fortemente as bordas em <code>y</code> (resíduo <strong>${resPct}%</strong>).`;
      } else {
        banner.innerHTML = `<strong>Ordem centro por último (TE_ef = ${data.TEeff} ms, N = ${data.N}):</strong> as bordas <code>±k_y</code> são adquiridas cedo e o centro <code>k_y = 0</code> cai no último eco (<strong>${pctLast}%</strong>), transformando <code>W(k_y)</code> em um filtro passa-alta que realça bordas e causa <em>ringing</em> severo em <code>y</code> (resíduo <strong>${resPct}%</strong>).`;
      }
    }

    function renderEchoTrain(data, tCur, curEcho) {
      const boxW = getInnerWidth(cvTrain, 400);
      const { ctx, w, h } = setupCanvas(cvTrain, boxW, 356);
      const { N, echoes, T_train, TEeff, tEndVis, ratioFirstLast } = data;

      const telemetryH = 66;
      const padL = 42;
      const padR = 14;
      const padT = 22;
      const padB = 28;
      const pw = Math.max(180, w - padL - padR);
      const plotH = h - telemetryH - padT - padB;

      const toX = (t) => padL + (t / tEndVis) * pw;
      const toY = (v) => padT + (1 - Math.max(0, Math.min(1.04, v)) / 1.08) * plotH;

      // Grades horizontais
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (const gv of [0, 0.5, 1.0]) {
        ctx.beginPath();
        ctx.moveTo(padL, toY(gv));
        ctx.lineTo(padL + pw, toY(gv));
        ctx.stroke();
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, padT + plotH);
      ctx.lineTo(padL + pw, padT + plotH);
      ctx.stroke();

      ctx.font = '10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("1.0", padL - 6, toY(1.0));
      ctx.fillText("0.5", padL - 6, toY(0.5));
      ctx.fillText("0.0", padL - 6, toY(0.0));

      // Envoltória T2 teórica e^(-t/T2)
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#2e7d2a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const STEPS = 120;
      for (let i = 0; i <= STEPS; i++) {
        const t = 4.5 + ((tEndVis - 4.5) * i) / STEPS;
        const env = Math.exp(-(t - 4.5) / T2_GM);
        if (i === 0) ctx.moveTo(toX(t), toY(env));
        else ctx.lineTo(toX(t), toY(env));
      }
      ctx.stroke();
      ctx.restore();

      drawTagPill(ctx, "envoltória e^(−t/T₂)", padL + pw - 4, padT + 10, "#2e7d2a", "right");

      // Barras dos ecos (peso W(ky) translúcido + sinal real |S|/Smax sólido)
      const slotW = Math.max(4, Math.min(26, (pw / (N + 1)) * 0.60));
      const y0 = toY(0);

      for (const e of echoes) {
        const cx = toX(e.t);
        const bx = cx - slotW / 2;
        const isActive = e.echoIdx === curEcho.echoIdx;
        const isCenter = e.ky === 0;
        const acquired = tCur >= e.t - 1e-6;

        ctx.save();
        ctx.globalAlpha = acquired ? 1.0 : 0.35;

        // Barra externa = peso T2 W(ky) = e^(-TE_n/T2)
        const yW = toY(e.weight);
        ctx.fillStyle = isActive ? "rgba(194, 24, 91, 0.16)" : isCenter ? "rgba(46, 125, 42, 0.16)" : "rgba(43, 90, 168, 0.14)";
        ctx.fillRect(bx, yW, slotW, y0 - yW);
        ctx.strokeStyle = isActive ? "#c2185b" : isCenter ? "#2e7d2a" : "rgba(43, 90, 168, 0.55)";
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, yW, slotW, y0 - yW);

        // Barra interna = |S(0, ky)| / Smax real
        const yM = toY(e.magNorm);
        ctx.fillStyle = isActive ? "#c2185b" : isCenter ? "#2e7d2a" : "#2b5aa8";
        ctx.fillRect(bx + 1, yM, Math.max(2, slotW - 2), y0 - yM);

        ctx.restore();
      }

      // Eixo X (números de eco esparsos quando N >= 13)
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const stepTick = N <= 9 ? 1 : 2;
      for (const e of echoes) {
        if ((e.echoIdx - 1) % stepTick === 0 || e.echoIdx === N) {
          ctx.fillText(String(e.echoIdx), toX(e.t), padT + plotH + 15);
        }
      }
      ctx.textAlign = "right";
      ctx.fillText("eco", padL - 6, padT + plotH + 15);

      // Cursor vertical
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(toX(tCur), padT);
      ctx.lineTo(toX(tCur), padT + plotH + 2);
      ctx.stroke();

      // Telemetria no rodapé
      const ty0 = h - telemetryH + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 370 ? '600 10.6px "IBM Plex Mono", monospace' : '600 11.4px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(
        `T_trem=${T_train}ms · TE_ef=${TEeff}ms · 1º/últ=${ratioFirstLast.toFixed(1)}×`,
        16,
        ty0 + 9
      );

      ctx.font = w < 370 ? '10.6px "IBM Plex Mono", monospace' : '11.2px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#c2185b";
      ctx.fillText(
        `Eco ${curEcho.echoIdx}/${N} (k_y=${fmtSignedInt(curEcho.ky)}): W=${curEcho.weight.toFixed(3)} · |S|/Smax=${curEcho.magNorm.toFixed(3)}`,
        16,
        ty0 + 33
      );
    }

    function renderKspaceAndFilter(data, tCur, curEcho) {
      const boxW = getInnerWidth(cvKspace, 360);
      const { ctx, w, h } = setupCanvas(cvKspace, boxW, 356);
      const { N, NP, HALF, sim, weightByKy, T_train, order } = data;

      const telemetryH = 66;
      const padLeft = 28;
      const gapMid = 14;
      const padRight = 14;
      const filterW = Math.min(130, Math.max(82, Math.round((w - padLeft) * 0.34)));
      const maxGridW = w - padLeft - gapMid - filterW - padRight;
      const maxGridH = h - telemetryH - 54;
      const cell = Math.max(7, Math.floor(Math.min(maxGridW, maxGridH) / N));
      const grid = cell * N;
      const gx0 = padLeft;
      const gy0 = 26 + Math.round((Math.min(205, maxGridH) - grid) * 0.35);
      const fx0 = gx0 + grid + gapMid;

      const px = (kx) => gx0 + (kx + N / 2) * cell;
      const py = (ky) => gy0 + (N / 2 - ky) * cell;

      // Títulos das colunas
      ctx.font = '600 11px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`Espaço k (${N}×${N})`, gx0 + grid / 2, 14);
      ctx.fillText("Filtro W(k_y)", fx0 + filterW / 2, 14);

      // Matriz k-space
      ctx.fillStyle = "#eff2f6";
      ctx.fillRect(gx0, gy0, grid, grid);

      for (const s of sim.samples) {
        if (s.t <= tCur + 1e-6) {
          const mag = Math.hypot(s.re, s.im);
          const a = Math.sqrt(Math.min(1, mag / sim.Smax));
          ctx.fillStyle = mixColor(Math.atan2(s.im, s.re), a);
          ctx.fillRect(px(s.kx - 0.5), py(s.ky + 0.5), cell + 0.3, cell + 0.3);
        }
      }

      if (N <= 9) {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 0.8;
        for (let q = 0; q <= N; q++) {
          ctx.beginPath();
          ctx.moveTo(gx0 + q * cell, gy0);
          ctx.lineTo(gx0 + q * cell, gy0 + grid);
          ctx.moveTo(gx0, gy0 + q * cell);
          ctx.lineTo(gx0 + grid, gy0 + q * cell);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1;
        ctx.strokeRect(gx0, gy0, grid, grid);
      }

      // Eixos do espaço k
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textBaseline = "middle";
      const ticks = N <= 5 ? [-2, -1, 0, 1, 2] : [-HALF, 0, HALF];
      ctx.textAlign = "right";
      for (const ky of ticks) {
        ctx.fillText(fmtSignedInt(ky), gx0 - 4, py(ky));
      }
      ctx.textAlign = "center";
      for (const kx of ticks) {
        ctx.fillText(fmtSignedInt(kx), px(kx), gy0 + grid + 11);
      }

      // Barras horizontais alinhadas linha a linha mostrando W(ky) = exp(-TE/T2)
      const barAvail = N <= 9 ? filterW - 34 : filterW - 6;
      for (let r = 0; r < N; r++) {
        const ky = HALF - r;
        const item = weightByKy.get(ky);
        const yRow = gy0 + r * cell;
        const isActive = curEcho && curEcho.ky === ky;
        const isZero = ky === 0;

        ctx.fillStyle = "#eff2f6";
        ctx.fillRect(fx0, yRow + 1, barAvail, Math.max(2, cell - 2));

        if (item) {
          const bw = Math.max(2, item.weight * barAvail);
          ctx.fillStyle = isActive ? "#c2185b" : isZero ? "#2e7d2a" : "#2b5aa8";
          ctx.fillRect(fx0, yRow + 1, bw, Math.max(2, cell - 2));

          if (N <= 9) {
            ctx.font = '10px "IBM Plex Mono", monospace';
            ctx.fillStyle = isActive ? "#c2185b" : "#334155";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(item.weight.toFixed(2), fx0 + barAvail + 4, yRow + cell / 2);
          }
        }
      }

      if (N > 9) {
        ctx.font = '10px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#64748b";
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.fillText("0", fx0, gy0 + grid + 11);
        ctx.textAlign = "right";
        ctx.fillText("1.0", fx0 + barAvail, gy0 + grid + 11);
      }

      // Destaque da linha ky ativa no espaço k
      if (curEcho) {
        ctx.strokeStyle = "#c2185b";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(gx0 + 0.5, py(curEcho.ky + 0.5) + 0.5, grid - 1, Math.max(3, cell - 1));
      }

      // Telemetria no rodapé
      const ty0 = h - telemetryH + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 360 ? '600 10.6px "IBM Plex Mono", monospace' : '600 11.4px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`Ordem: ${ORDER_LABELS[order]} · ${NP} amostras`, 16, ty0 + 9);

      const lastFrac = (Math.exp(-T_train / T2_GM) * 100).toFixed(1);
      ctx.font = w < 360 ? '10.6px "IBM Plex Mono", monospace' : '11.2px "IBM Plex Mono", monospace';
      ctx.fillStyle = Number(lastFrac) < 10 ? "#c2185b" : "#1d4f91";
      ctx.fillText(`Último eco (${T_train} ms): e^(−T_trem/T₂) = ${lastFrac}%`, 16, ty0 + 33);
    }

    function renderReconstruction(data) {
      const boxW = getInnerWidth(cvRecon, 720);
      const { ctx, w, h } = setupCanvas(cvRecon, boxW, 260);
      const { N, NP, mag, vmax, ref, refmax, resid, rmax, cScale } = data;

      const marginX = 14;
      const colW = (w - marginX * 2) / 3;
      const grid = Math.min(168, colW - 28);
      const cell = grid / N;
      const gy0 = 32;

      const panels = [
        { title: "1. Imagem ideal (k = 0)", sub: `bordas nítidas em x e y (${N}×${N})`, type: "ideal" },
        { title: "2. Reconstruída FSE (2D iDFT)", sub: `x nítido · borramento ao longo de y`, type: "recon" },
        { title: "3. Resíduo FSE (|I|/c − ideal)", sub: `máx. = ${(rmax * 100).toFixed(2)}% (c = ${cScale.toFixed(3)})`, type: "resid" },
      ];

      panels.forEach((pInfo, colIdx) => {
        const cxPanel = marginX + (colIdx + 0.5) * colW;
        const gx0 = Math.round(cxPanel - grid / 2);

        ctx.font = '600 12px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = "#131b26";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(pInfo.title, cxPanel, 18);

        for (let p = 0; p < NP; p++) {
          const j = p % N;
          const l = Math.floor(p / N);
          const x0 = gx0 + j * cell;
          const y0 = gy0 + l * cell;

          if (pInfo.type === "ideal") {
            const g = Math.round(255 * (0.1 + 0.9 * (ref[p] / refmax)));
            ctx.fillStyle = `rgb(${g},${g},${g})`;
          } else if (pInfo.type === "recon") {
            const g = Math.round(255 * (0.1 + 0.9 * (mag[p] / vmax)));
            ctx.fillStyle = `rgb(${g},${g},${g})`;
          } else {
            ctx.fillStyle = residColor(resid[p]);
          }

          if (N <= 9) {
            ctx.beginPath();
            ctx.roundRect(x0 + 0.8, y0 + 0.8, cell - 1.6, cell - 1.6, 3);
            ctx.fill();
            if (pInfo.type === "resid") {
              ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
              ctx.lineWidth = 0.7;
              ctx.stroke();
            }
          } else {
            ctx.fillRect(x0, y0, cell + 0.4, cell + 0.4);
          }
        }

        if (N > 9) {
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 1;
          ctx.strokeRect(gx0, gy0, grid, grid);
        }

        ctx.font = colW < 220 ? '10px "IBM Plex Mono", monospace' : '11px "IBM Plex Mono", monospace';
        ctx.fillStyle = pInfo.type === "resid" ? "#c2185b" : "#526074";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(pInfo.sub, cxPanel, gy0 + grid + 20);
      });

      // Barra de legenda do resíduo na base direita
      const barW = Math.min(grid, 140);
      const bx0 = Math.round(marginX + 2.5 * colW - barW / 2);
      const by0 = gy0 + grid + 30;
      const grad = ctx.createLinearGradient(bx0, 0, bx0 + barW, 0);
      grad.addColorStop(0, "rgb(29,95,209)");
      grad.addColorStop(0.5, "rgb(241,245,249)");
      grad.addColorStop(1, "rgb(194,24,91)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx0, by0, barW, 8, 3);
      ctx.fill();
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textBaseline = "middle";
      ctx.textAlign = "right";
      ctx.fillText("−50%", bx0 - 4, by0 + 4);
      ctx.textAlign = "left";
      ctx.fillText("+50%", bx0 + barW + 4, by0 + 4);
    }

    function renderAll() {
      const data = getFseData(state.N, state.order);
      const tCur = state.progress * data.tEndVis;
      const curEcho = getActiveEcho(data, tCur);

      readout.textContent = `N = ${data.N} · T_trem = ${data.T_train} ms · 1º/últ = ${data.ratioFirstLast.toFixed(1)}× · resíduo ${(data.rmax * 100).toFixed(1)}%`;
      nBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.n) === state.N));

      updateBanner(data, curEcho);
      renderEchoTrain(data, tCur, curEcho);
      renderKspaceAndFilter(data, tCur, curEcho);
      renderReconstruction(data);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => {
      if (!state.playing && state.progress >= 0.995) state.progress = 0;
      setPlaying(!state.playing);
    });
    btnReset.addEventListener("click", () => {
      state.progress = 0;
      setPlaying(true);
      renderAll();
    });
    nBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.N = Number(b.dataset.n);
        renderAll();
      });
    });
    selOrder.addEventListener("change", () => {
      state.order = selOrder.value;
      renderAll();
    });
    speedBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        speedBtns.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });

    function scrubFromPointer(ev) {
      const rect = cvTrain.getBoundingClientRect();
      const padL = 42;
      const padR = 14;
      const pw = Math.max(180, rect.width - padL - padR);
      state.progress = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / pw));
      renderAll();
    }

    cvTrain.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvTrain.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvTrain.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvTrain.addEventListener("pointerup", () => { state.scrubbing = false; });
    cvTrain.addEventListener("pointercancel", () => { state.scrubbing = false; });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.progress = (state.progress + dt * state.speed * 0.16) % 1.0;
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

    return { renderAll };
  }

  const ctrl0e = initItem0eAnim();
  window.addEventListener("resize", () => {
    if (ctrl0e) ctrl0e.renderAll();
  });
})();
