// FIW478 — Imagens por RMN (2026.2) · Item 0.d: Estado estacionário
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, square_air).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.sequences || !D.sequences.spin_echo || !D.phantoms || !D.phantoms.square_air) {
    const el = document.getElementById("d0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA ausente/desatualizado em sec0d.");
    return;
  }

  const N = 5;
  const NP = N * N;
  const HALF = (N - 1) / 2;
  const TE_DEF = 32;
  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.square_air, N, TISSUES);
  const M0_GM = PH.M0[12];
  const T1_GM = PH.T1[12];
  const SEQ_BASE = D.sequences.spin_echo;

  const CACHE = new Map();

  function getSimData(TR, useDummy) {
    const key = `${TR}_${useDummy ? 1 : 0}`;
    if (CACHE.has(key)) return CACHE.get(key);

    const seqDef = JSON.parse(JSON.stringify(SEQ_BASE));
    if (useDummy) {
      // 1 repetição inicial sem ADC (técnica do item 1.e) para atingir estado estacionário antes de k_y = -2
      seqDef.shots = "N + 1";
      seqDef.shotVars = { step: "pe[max(0, n - 1)]" };
      for (const ev of seqDef.events) {
        if (ev.type === "adc") ev.if = "n > 0";
      }
    }

    const P = Object.assign({}, E.paramDefaults(seqDef), { TE: TE_DEF, TR, spoiler: 1 });
    const S = E.compile(seqDef, P, "pt", N);
    const sim = E.simulate(S, PH.M0, { T1: PH.T1, T2: PH.T2 });

    // Reconstrução iDFT 2D e cálculo do resíduo idênticos ao lab_page_template_v1.html (MRIsim)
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

    const cM2 = sim.samples.find((s) => s.kx === 0 && s.ky === -2);
    const cP2 = sim.samples.find((s) => s.kx === 0 && s.ky === 2);
    const magM2 = Math.hypot(cM2.re, cM2.im);
    const magP2 = Math.hypot(cP2.re, cP2.im);

    const f1Exact = 1 - 2 * Math.exp(-(TR - TE_DEF / 2) / T1_GM) + Math.exp(-TR / T1_GM);
    const f1Simple = 1 - Math.exp(-TR / T1_GM);

    const out = {
      TR,
      useDummy,
      S,
      sim,
      cM2,
      cP2,
      c00,
      magM2,
      magP2,
      pgM2: (magM2 / sim.Smax).toFixed(3),
      pgP2: (magP2 / sim.Smax).toFixed(3),
      ratioExact: magM2 / magP2,
      f1Exact,
      f1Simple,
      m0divMzExact: 1 / f1Exact,
      m0divMzSimple: 1 / f1Simple,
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
    const t = Math.max(-1, Math.min(1, v / 0.35));
    const base = [241, 245, 249];
    const target = t >= 0 ? [194, 24, 91] : [29, 95, 209];
    const a = Math.abs(t);
    const rgb = base.map((b, k) => Math.round(b + a * (target[k] - b)));
    return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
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

  function initItem0dAnim() {
    const root = document.getElementById("anim-0d");
    if (!root) return;

    const state = {
      TR: 500,
      useDummy: false,
      progress: 1.0, // inicia completo e pausado ao carregar; "Reproduzir" reinicia o ciclo
      playing: false,
      speed: 1,
      lastTs: null,
      scrubbing: false,
    };

    const cvMz = document.getElementById("cv-0d-mz");
    const cvKspace = document.getElementById("cv-0d-kspace");
    const cvRecon = document.getElementById("cv-0d-recon");
    const btnPlay = document.getElementById("d0-play");
    const btnReset = document.getElementById("d0-reset");
    const trSlider = document.getElementById("d0-tr-slider");
    const chkDummy = document.getElementById("d0-dummy");
    const readout = document.getElementById("d0-readout");
    const banner = document.getElementById("d0-banner");
    const trBtns = Array.from(root.querySelectorAll(".d0-tr-btn"));
    const speedBtns = Array.from(root.querySelectorAll(".d0-speed"));

    function updateBanner(data) {
      const ratioStr = data.ratioExact.toFixed(4);
      const resPct = (data.rmax * 100).toFixed(2);
      if (data.useDummy) {
        banner.innerHTML = `<strong>Com 1 dummy scan (TR = ${data.TR} ms):</strong> a repetição extra inicial (sem ADC) consome <code>M_z = M₀</code> e leva todos os disparos adquiridos ao mesmo patamar estacionário <code>f₁ = ${data.f1Exact.toFixed(4)}</code>. Assim <code>|S(0, −2)| = |S(0, +2)| = ${data.pgM2}</code> (razão <strong>1,0000×</strong>) e o resíduo máximo despenca para <strong>${resPct}%</strong>.`;
      } else {
        banner.innerHTML = `<strong>TR = ${data.TR} ms (sem dummy scan):</strong> a 1ª repetição (<code>k_y = −2</code>) parte de <code>M_z = M₀</code> enquanto as repetições 2–5 partem de <code>M_z(TR⁻) = ${data.f1Exact.toFixed(4)} M₀</code>. Isso amplifica a linha <code>k_y = −2</code> por <code>M₀/M_z = <strong>${ratioStr}×</strong></code> (<code>${data.pgM2}</code> vs. <code>${data.pgP2}</code> na página), gerando faixas horizontais de <strong>${resPct}%</strong> no resíduo.`;
      }
    }

    function renderMzChart(data, tCur) {
      const boxW = getInnerWidth(cvMz, 400);
      const { ctx, w, h } = setupCanvas(cvMz, boxW, 352);
      const { S, sim, f1Exact, f1Simple, ratioExact, pgM2, pgP2 } = data;

      const telemetryH = 66;
      const padL = 42;
      const padR = 14;
      const padT = 20;
      const padB = 28;
      const pw = Math.max(180, w - padL - padR);
      const plotH = h - telemetryH - padT - padB;

      const yMin = -0.06;
      const yMax = 1.08;
      const toX = (t) => padL + (t / S.tEnd) * pw;
      const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * plotH;

      // Faixa de destaque da 1ª repetição
      const wShot0 = toX(S.TR) - padL;
      ctx.fillStyle = state.useDummy ? "rgba(46, 125, 42, 0.07)" : "rgba(194, 24, 91, 0.07)";
      ctx.fillRect(padL, padT, wShot0, plotH);

      // Grades horizontais (0, 0.5, 1.0)
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (const gv of [0, 0.5, 1.0]) {
        ctx.beginPath();
        ctx.moveTo(padL, toY(gv));
        ctx.lineTo(padL + pw, toY(gv));
        ctx.stroke();
      }

      // Eixos principais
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

      // Linha tracejada do estado estacionário f1
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#1d4f91";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(padL, toY(f1Exact));
      ctx.lineTo(padL + pw, toY(f1Exact));
      ctx.stroke();
      ctx.restore();

      const lblY = f1Exact > 0.78 ? toY(f1Exact) + 14 : toY(f1Exact) - 7;
      drawTagPill(ctx, `estacionário f₁ = ${f1Exact.toFixed(3)}`, padL + pw - 4, lblY, "#1d4f91", "right");

      // Curva exata Mz(t) / M0 do centro do quadrado (pixel p = 12)
      ctx.strokeStyle = "#1f4e9a";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (let i = 0; i < sim.times.length; i++) {
        const pxT = toX(sim.times[i]);
        const pyM = toY(sim.Mz[i * NP + 12] / M0_GM);
        if (i === 0) ctx.moveTo(pxT, pyM);
        else ctx.lineTo(pxT, pyM);
      }
      ctx.stroke();

      // Marcadores nos disparos de 90° e rótulos das repetições no eixo X
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (let n = 0; n < S.shots.length; n++) {
        const sh = S.shots[n];
        const vPre = n === 0 ? 1.0 : f1Exact;
        const xShot = toX(sh.T0 + 2.0);
        const yShot = toY(vPre);
        const isFirstAcq = (!state.useDummy && n === 0) || (state.useDummy && n === 1);
        ctx.fillStyle = !state.useDummy && n === 0 ? "#c2185b" : state.useDummy && n === 0 ? "#2e7d2a" : "#1d4f91";
        ctx.beginPath();
        ctx.arc(xShot, yShot, isFirstAcq || n === 0 ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const xMid = toX(sh.T0 + S.TR * 0.5);
        let lbl = "";
        if (state.useDummy) {
          lbl = n === 0 ? "dummy" : `ky=${sh.ctx.step === 0 ? "0" : -sh.ctx.step > 0 ? "+" + -sh.ctx.step : "−" + Math.abs(-sh.ctx.step)}`;
        } else {
          const kyVal = -sh.ctx.step;
          lbl = `TR${n + 1}(${kyVal > 0 ? "+" + kyVal : kyVal < 0 ? "−" + Math.abs(kyVal) : "0"})`;
        }
        ctx.fillStyle = !state.useDummy && n === 0 ? "#c2185b" : state.useDummy && n === 0 ? "#2e7d2a" : "#526074";
        ctx.fillText(lbl, xMid, padT + plotH + 16);
      }

      // Cursor de tempo atual
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(toX(tCur), padT);
      ctx.lineTo(toX(tCur), padT + plotH + 2);
      ctx.stroke();

      // Bloco de telemetria
      const ty0 = h - telemetryH + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 370 ? '600 10.8px "IBM Plex Mono", monospace' : '600 11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = state.useDummy ? "#2e7d2a" : "#c2185b";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`|S(0,−2)|/|S(0,+2)| = ${ratioExact.toFixed(4)}  (pág: ${pgM2}/${pgP2})`, 16, ty0 + 9);

      ctx.font = w < 370 ? '10.6px "IBM Plex Mono", monospace' : '11.2px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#1d4f91";
      ctx.fillText(
        `M₀/M_z exato = ${data.m0divMzExact.toFixed(4)} · simples = ${data.m0divMzSimple.toFixed(4)}`,
        16,
        ty0 + 33
      );
    }

    function renderKspaceCompare(data, tCur) {
      const boxW = getInnerWidth(cvKspace, 360);
      const { ctx, w, h } = setupCanvas(cvKspace, boxW, 352);
      const { sim, magM2, magP2, pgM2, pgP2, ratioExact } = data;

      const cell = Math.min(33, Math.floor((w - 120) / N));
      const grid = cell * N;
      const gx0 = Math.round((w - grid) / 2);
      const gy0 = 14;

      const px = (kx) => gx0 + (kx + N / 2) * cell;
      const py = (ky) => gy0 + (N / 2 - ky) * cell;

      ctx.fillStyle = "#eff2f6";
      ctx.fillRect(gx0, gy0, grid, grid);

      for (const s of sim.samples) {
        if (s.t <= tCur + 1e-6) {
          const mag = Math.hypot(s.re, s.im);
          const a = Math.sqrt(Math.min(1, mag / sim.Smax));
          ctx.fillStyle = mixColor(Math.atan2(s.im, s.re), a);
          ctx.fillRect(px(s.kx - 0.5), py(s.ky + 0.5), cell, cell);
        }
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      for (let q = 0; q <= N; q++) {
        ctx.beginPath();
        ctx.moveTo(gx0 + q * cell, gy0);
        ctx.lineTo(gx0 + q * cell, gy0 + grid);
        ctx.moveTo(gx0, gy0 + q * cell);
        ctx.lineTo(gx0 + grid, gy0 + q * cell);
        ctx.stroke();
      }

      // Destaque das linhas ky = +2 e ky = -2
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = "#1d4f91";
      ctx.strokeRect(gx0 + 1, gy0 + 1, grid - 2, cell - 2);
      ctx.strokeStyle = state.useDummy ? "#2e7d2a" : "#c2185b";
      ctx.strokeRect(gx0 + 1, gy0 + (N - 1) * cell + 1, grid - 2, cell - 2);

      // Ticks e rótulos laterais
      ctx.font = '10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let ky = -HALF; ky <= HALF; ky++) {
        const s = ky > 0 ? `+${ky}` : ky < 0 ? `−${Math.abs(ky)}` : "0";
        ctx.fillText(s, gx0 - 6, gy0 + (HALF - ky + 0.5) * cell);
      }
      ctx.textAlign = "center";
      for (let kx = -HALF; kx <= HALF; kx++) {
        ctx.fillText(kx > 0 ? `+${kx}` : kx < 0 ? `−${Math.abs(kx)}` : "0", px(kx), gy0 + grid + 11);
      }
      ctx.font = 'italic 10.5px "IBM Plex Sans", sans-serif';
      ctx.fillText("kₓ", gx0 + grid + 10, gy0 + grid + 11);

      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillStyle = "#1d4f91";
      ctx.fillText("k_y=+2", gx0 + grid + 7, gy0 + cell * 0.5);
      ctx.fillStyle = state.useDummy ? "#2e7d2a" : "#c2185b";
      ctx.fillText("k_y=−2", gx0 + grid + 7, gy0 + (N - 0.5) * cell);

      // Barras comparativas |S(0, -2)| vs |S(0, +2)|
      const barY0 = gy0 + grid + 26;
      const barLeft = 78;
      const barRightPad = 78;
      const barMaxW = Math.max(80, w - barLeft - barRightPad);
      const normM2 = magM2 / sim.Smax;
      const normP2 = magP2 / sim.Smax;
      const scaleMax = Math.max(0.16, normM2, normP2);

      const drawBar = (yBar, lbl, valNorm, valStr, color, acquired) => {
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = color;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(lbl, barLeft - 8, yBar + 8);

        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.roundRect(barLeft, yBar, barMaxW, 16, 4);
        ctx.fill();

        const bw = Math.max(4, (valNorm / scaleMax) * barMaxW);
        ctx.fillStyle = color;
        ctx.globalAlpha = acquired ? 0.92 : 0.42;
        ctx.beginPath();
        ctx.roundRect(barLeft, yBar, bw, 16, 4);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.textAlign = "left";
        ctx.fillStyle = "#131b26";
        ctx.fillText(valStr, barLeft + barMaxW + 8, yBar + 8);
      };

      drawBar(
        barY0,
        "k_y = −2",
        normM2,
        pgM2,
        state.useDummy ? "#2e7d2a" : "#c2185b",
        tCur >= data.cM2.t - 1e-6
      );
      drawBar(
        barY0 + 24,
        "k_y = +2",
        normP2,
        pgP2,
        "#1d4f91",
        tCur >= data.cP2.t - 1e-6
      );

      // Bloco de telemetria
      const ty0 = h - 66 + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 360 ? '600 11px "IBM Plex Mono", monospace' : '600 11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`Ecos centrais: S(0,−2)=${pgM2} · S(0,+2)=${pgP2}`, 16, ty0 + 9);

      ctx.font = w < 360 ? '10.8px "IBM Plex Mono", monospace' : '11.2px "IBM Plex Mono", monospace';
      ctx.fillStyle = state.useDummy ? "#2e7d2a" : "#c2185b";
      const tag = state.useDummy ? "estado estacionário (sem resíduo)" : "excesso na 1ª repetição";
      ctx.fillText(`Razão = ${ratioExact.toFixed(2)}× · ${tag}`, 16, ty0 + 33);
    }

    function renderReconstruction(data) {
      const boxW = getInnerWidth(cvRecon, 720);
      const { ctx, w, h } = setupCanvas(cvRecon, boxW, 256);
      const { mag, vmax, ref, refmax, resid, rmax, cScale } = data;

      const marginX = 14;
      const colW = (w - marginX * 2) / 3;
      const cell = Math.min(31, Math.floor((colW - 26) / N));
      const grid = cell * N;
      const gy0 = 32;

      const panels = [
        { title: "1. Imagem ideal (k = 0)", sub: "quadrado 3×3 uniforme = 1,00", type: "ideal" },
        { title: "2. Reconstruída (2D iDFT)", sub: `y=0: ${(mag[12] / refmax).toFixed(2)} · y=±1: ${(mag[7] / refmax).toFixed(2)} · y=±2: ${(mag[2] / refmax).toFixed(2)}`, type: "recon" },
        { title: "3. Resíduo (|I|/c − ideal)", sub: `máx. = ${(rmax * 100).toFixed(2)}% (c = ${cScale.toFixed(3)})`, type: "resid" },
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

          ctx.beginPath();
          ctx.roundRect(x0 + 1, y0 + 1, cell - 2, cell - 2, 4);
          ctx.fill();

          if (pInfo.type === "resid") {
            ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
            ctx.lineWidth = 0.8;
            ctx.stroke();

            // Valores numéricos na coluna central x = 0 para evidenciar as faixas em y
            if (j === 2 && cell >= 22) {
              const pct = Math.round(resid[p] * 100);
              const txt = Math.abs(resid[p]) < 0.005 ? "0%" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
              ctx.font = '600 9.5px "IBM Plex Mono", monospace';
              ctx.fillStyle = Math.abs(resid[p]) > 0.14 ? "#ffffff" : "#1e293b";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(txt, x0 + cell / 2, y0 + cell / 2);
            }
          }
        }

        // Subtítulo abaixo de cada grade
        ctx.font = '11px "IBM Plex Mono", monospace';
        ctx.fillStyle = pInfo.type === "resid" ? (data.useDummy ? "#2e7d2a" : "#c2185b") : "#526074";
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
      ctx.fillText("−35%", bx0 - 4, by0 + 4);
      ctx.textAlign = "left";
      ctx.fillText("+35%", bx0 + barW + 4, by0 + 4);
    }

    function renderAll() {
      const data = getSimData(state.TR, state.useDummy);
      const tCur = state.progress * data.S.tEnd;

      readout.textContent = `TR = ${data.TR} ms · razão ${data.ratioExact.toFixed(2)}× · resíduo ${(data.rmax * 100).toFixed(1)}%`;
      trSlider.value = String(data.TR);
      trBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.tr) === data.TR));

      updateBanner(data);
      renderMzChart(data, tCur);
      renderKspaceCompare(data, tCur);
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
    trSlider.addEventListener("input", () => {
      state.TR = Number(trSlider.value);
      renderAll();
    });
    trBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.TR = Number(b.dataset.tr);
        renderAll();
      });
    });
    chkDummy.addEventListener("change", () => {
      state.useDummy = chkDummy.checked;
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
      const rect = cvMz.getBoundingClientRect();
      const padL = 42;
      const padR = 14;
      const pw = Math.max(180, rect.width - padL - padR);
      state.progress = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / pw));
      renderAll();
    }

    cvMz.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvMz.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvMz.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvMz.addEventListener("pointerup", () => { state.scrubbing = false; });
    cvMz.addEventListener("pointercancel", () => { state.scrubbing = false; });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.progress = (state.progress + dt * state.speed * 0.14) % 1.0;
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

  const ctrl0d = initItem0dAnim();
  window.addEventListener("resize", () => {
    if (ctrl0d) ctrl0d.renderAll();
  });
})();
