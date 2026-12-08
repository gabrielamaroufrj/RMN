// FIW478 — Imagens por RMN (2026.2) · Item 0.b: O eco é uma amostra de Fourier
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, square_air).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.sequences || !D.sequences.spin_echo || !D.phantoms || !D.phantoms.square_air) {
    const el = document.getElementById("b0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA ausente/desatualizado em sec0b.");
    return;
  }

  const N = 5;
  const NP = N * N;
  const HALF = (N - 1) / 2;
  const EPS = (22 * Math.PI) / 180;

  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.square_air, N, TISSUES);
  const SEQ_DEF = D.sequences.spin_echo;
  const PARAMS = E.paramDefaults(SEQ_DEF);
  const SCHED = E.compile(SEQ_DEF, PARAMS, "pt", N);
  const SIM = E.simulate(SCHED, PH.M0, { T1: PH.T1, T2: PH.T2 });

  // Ecos centrais (kx = 0) das 5 repetições
  const ECHOES = {};
  for (const s of SIM.samples) {
    if (s.kx === 0) {
      ECHOES[s.ky] = s;
    }
  }
  const ECHO_DC = ECHOES[0];
  const S00_MAG = Math.hypot(ECHO_DC.re, ECHO_DC.im);
  const M_ECHO_SS = Math.hypot(
    SIM.Mx[ECHO_DC.idx * NP + 12],
    SIM.My[ECHO_DC.idx * NP + 12]
  );

  // Paleta idêntica ao MRIsim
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

  function drawArrow(ctx, x0, y0, x1, y1, color, w, halo) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1.2) return;
    const hl = Math.min(7.5, len * 0.55);
    const hw = hl * 0.5;
    const ux = dx / len;
    const uy = dy / len;
    ctx.save();
    ctx.setLineDash([]);
    ctx.lineJoin = "round";
    const pass = (col, lw, headStroke) => {
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1 - ux * hl * 0.6, y1 - uy * hl * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw);
      ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw);
      ctx.closePath();
      ctx.fill();
      if (headStroke) {
        ctx.lineWidth = headStroke;
        ctx.stroke();
      }
    };
    if (halo) pass(halo, w + 1.8, 1.6);
    pass(color, w, 0);
    ctx.restore();
  }

  function theoRatio(ky) {
    return (1 + 2 * Math.cos((2 * Math.PI * ky) / N)) / 3;
  }

  function initItem0bAnim() {
    const root = document.getElementById("anim-0b");
    if (!root) return;

    const state = {
      ky: -2.0,
      playing: false,
      speed: 1,
      cellMode: "phase",
      phaseClock: 0.05, // inicia pausado no 1o eco (TR 1, ky = -2)
      lastTs: null,
      scrubbing: false,
    };

    const cvMatrix = document.getElementById("cv-0b-matrix");
    const cvPhasor = document.getElementById("cv-0b-phasor");
    const cvFourier = document.getElementById("cv-0b-fourier");
    const slider = document.getElementById("b0-slider");
    const btnPlay = document.getElementById("b0-play");
    const btnReset = document.getElementById("b0-reset");
    const selMode = document.getElementById("b0-mode");
    const readoutKy = document.getElementById("b0-ky-readout");
    const banner = document.getElementById("b0-banner");
    const jumpBtns = Array.from(root.querySelectorAll(".b0-jump"));

    // Cronograma suave pelos 5 ecos (-2, -1, 0, +1, +2) com pausa de 1.3s em cada inteiro
    const STOPS = [-2, -1, 0, 1, 2];
    const DWELL = 1.3;
    const SLIDE = 0.85;
    const SEG_LEN = DWELL + SLIDE;
    const CYCLE_LEN = STOPS.length * SEG_LEN;

    function clockToKy(clk) {
      const c = ((clk % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
      const idx = Math.floor(c / SEG_LEN);
      const local = c - idx * SEG_LEN;
      if (local <= DWELL) return STOPS[idx];
      const u = (local - DWELL) / SLIDE;
      const smooth = u * u * (3 - 2 * u);
      if (idx === STOPS.length - 1) {
        return STOPS[idx] + smooth * (STOPS[0] - STOPS[idx]);
      }
      return STOPS[idx] + smooth * (STOPS[idx + 1] - STOPS[idx]);
    }

    function kyToClock(kyTarget) {
      const idx = STOPS.indexOf(Math.round(kyTarget));
      if (idx >= 0) return idx * SEG_LEN + 0.1;
      return 0;
    }

    // Inicia em ky = -2 para percorrer na ordem das repetições (TR 1 -> TR 5)
    state.phaseClock = 0.05;
    state.ky = -2;

    function getCurrentField(ky) {
      const kRound = Math.round(ky);
      const isExactInt = Math.abs(ky - kRound) < 0.025 && kRound >= -2 && kRound <= 2;
      if (isExactInt) {
        const smp = ECHOES[kRound];
        const idx = smp.idx;
        const mxArr = new Float64Array(NP);
        const myArr = new Float64Array(NP);
        const mzArr = new Float64Array(NP);
        for (let p = 0; p < NP; p++) {
          mxArr[p] = SIM.Mx[idx * NP + p];
          myArr[p] = SIM.My[idx * NP + p];
          mzArr[p] = SIM.Mz[idx * NP + p];
        }
        return {
          exactInt: kRound,
          shot: smp.shot,
          mxArr,
          myArr,
          mzArr,
          sRe: smp.re,
          sIm: smp.im,
          isFirstShot: smp.shot === 0,
        };
      }

      // Interpolação analítica fiel ao modelo entre os ecos inteiros (regime estacionário)
      const mxArr = new Float64Array(NP);
      const myArr = new Float64Array(NP);
      const mzArr = new Float64Array(NP);
      let sRe = 0;
      let sIm = 0;
      for (let p = 0; p < NP; p++) {
        if (PH.M0[p] <= 0) continue;
        const q = E.pixelXY(p, N);
        const ph = (-2 * Math.PI * ky * q.y) / N;
        mxArr[p] = M_ECHO_SS * Math.cos(ph);
        myArr[p] = M_ECHO_SS * Math.sin(ph);
        mzArr[p] = SIM.Mz[ECHO_DC.idx * NP + p];
        sRe += mxArr[p];
        sIm += myArr[p];
      }
      return {
        exactInt: null,
        shot: null,
        mxArr,
        myArr,
        mzArr,
        sRe,
        sIm,
        isFirstShot: false,
      };
    }

    function updateBanner(field) {
      const ky = state.ky;
      const deg = Math.round((360 * ky) / N);
      const ratioSigned = field.sRe / S00_MAG;
      const theo = theoRatio(ky);

      jumpBtns.forEach((b) => {
        const val = Number(b.dataset.ky);
        b.classList.toggle("active", field.exactInt === val);
      });

      if (field.exactInt === 0) {
        banner.innerHTML = `<strong>TR 3 · k_y = 0 (eco central):</strong> todas as 3 linhas ativas estão em fase <code>0°</code> (vermelho) e somam construtivamente → <strong>S(0, 0) = +1,000</strong> (componente DC, <code>último: S(0, 0) = ${(S00_MAG / SIM.Smax).toFixed(3)} ∠ 0°</code>).`;
      } else if (field.exactInt === -1 || field.exactInt === 1) {
        const trNum = field.shot + 1;
        const kStr = field.exactInt > 0 ? "+1" : "−1";
        banner.innerHTML = `<strong>TR ${trNum} · k_y = ${kStr}:</strong> as linhas <code>y = ±1</code> giram <code>∓72°</code>; suas componentes verticais (<code>±i sen 72°</code>) se anulam e cada uma projeta <code>cos 72° ≈ +0,309</code> em <code>+x</code> → razão medida <strong>+${ratioSigned.toFixed(4)}</strong> (idêntica a <code>(1+√5)/6</code>).`;
      } else if (field.exactInt === 2) {
        banner.innerHTML = `<strong>TR 5 · k_y = +2:</strong> as linhas <code>y = ±1</code> giram <code>∓144°</code> (<code>cos 144° ≈ −0,809</code>); juntas elas somam <code>−1,618</code>, superando a linha central (<code>+1</code>) → a resultante inverte para <code>−x</code> (<strong>fase 180°</strong>, ciano no espaço k) com razão <strong>${ratioSigned.toFixed(4)}</strong>.`;
      } else if (field.exactInt === -2) {
        banner.innerHTML = `<strong>TR 1 · k_y = −2 (desvio de 0.d):</strong> a geometria de fases é a mesma de <code>k_y = +2</code> (resultante negativa em <strong>180°</strong>), porém com amplitude <strong>28,2% maior</strong> (<code>${ratioSigned.toFixed(4)}</code> vs. teórico estacionário <code>${theo.toFixed(4)}</code>) porque a 1ª repetição parte de <code>M_z = M₀</code>.`;
      } else {
        banner.innerHTML = `<strong>Varredura contínua em k_y = ${ky >= 0 ? "+" : "−"}${Math.abs(ky).toFixed(2)}:</strong> cada linha horizontal recebe fase <code>−2π k_y y / 5</code> (passo de <code>${deg > 0 ? "+" : ""}${deg}°</code> por pixel em y). Razão teórica estacionária: <code>${theo >= 0 ? "+" : ""}${theo.toFixed(4)}</code>.`;
      }
    }

    function drawSphere(ctx, cx, cy, R, mx, my, mz, m0, m0max) {
      const se = Math.sin(EPS);
      const ce = Math.cos(EPS);
      const proj = (x, y, z) => [cx + R * x, cy - R * (y * se + z * ce)];
      const c = R / 0.4;
      let halo = null;

      if (state.cellMode === "density") {
        const g = Math.round(255 * (0.1 + 0.9 * Math.min(1, m0)));
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.beginPath();
        ctx.roundRect(cx - c / 2 + 1, cy - c / 2 + 1, c - 2, c - 2, 5);
        ctx.fill();
        halo = g < 140 ? "rgba(255,255,255,0.65)" : "rgba(0,0,0,0.3)";
      } else {
        const mt = Math.hypot(mx, my);
        const a = 0.5 * Math.sqrt(Math.min(1, mt / m0max));
        if (a > 0.01) {
          ctx.fillStyle = mixColor(Math.atan2(my, mx), a);
          ctx.beginPath();
          ctx.roundRect(cx - c / 2 + 1, cy - c / 2 + 1, c - 2, c - 2, 5);
          ctx.fill();
        }
      }

      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "#8b5cf6";
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, 2 * Math.PI);
      ctx.stroke();

      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      const [zx0, zy0] = proj(0, 0, -1);
      const [zx1, zy1] = proj(0, 0, 1);
      ctx.moveTo(zx0, zy0);
      ctx.lineTo(zx1, zy1);
      ctx.stroke();

      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(cx, cy, R, R * se, 0, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, R, R * se, 0, 0, Math.PI);
      ctx.stroke();

      const [tx, ty] = proj(mx, my, mz);
      const [px, py] = proj(mx, my, 0);
      const [lx, ly] = proj(0, 0, mz);
      ctx.strokeStyle = halo ? (halo.startsWith("rgba(255") ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.45)") : "#526074";
      ctx.lineWidth = 0.9;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
      ctx.moveTo(tx, ty);
      ctx.lineTo(lx, ly);
      ctx.stroke();
      ctx.setLineDash([]);

      drawArrow(ctx, cx, cy, px, py, "#1d5fd1", 1.5, halo);
      drawArrow(ctx, cx, cy, lx, ly, "#1d5fd1", 1.5, halo);
      drawArrow(ctx, cx, cy, tx, ty, "#d62828", 2.1, halo);
    }

    function renderMatrix(field) {
      const boxW = getInnerWidth(cvMatrix, 380);
      const side = Math.min(boxW, 404);
      const padLeft = 24;
      const padRight = 58;
      const padTop = 14;
      const padBottom = 22;
      const cell = (side - padLeft - padRight) / N;
      const W = side;
      const H = Math.round(padTop + cell * N + padBottom);
      const { ctx } = setupCanvas(cvMatrix, W, H);
      const m0max = Math.max(...PH.M0);

      // Eixos x e y
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let v = -HALF; v <= HALF; v++) {
        ctx.fillText(String(v), padLeft + (v + HALF + 0.5) * cell, padTop + N * cell + padBottom / 2);
        ctx.fillText(String(v), padLeft / 2, padTop + (HALF - v + 0.5) * cell);
      }
      ctx.font = 'italic 12px "IBM Plex Sans", sans-serif';
      ctx.fillText("x", padLeft + N * cell + 8, padTop + N * cell + padBottom / 2);
      ctx.fillText("y", padLeft / 2, padTop + 4);

      // Matriz 5x5
      for (let p = 0; p < NP; p++) {
        const j = p % N;
        const l = Math.floor(p / N);
        drawSphere(
          ctx,
          padLeft + (j + 0.5) * cell,
          padTop + (l + 0.5) * cell,
          0.4 * cell,
          field.mxArr[p],
          field.myArr[p],
          field.mzArr[p],
          PH.M0[p],
          m0max
        );
      }

      // Rótulos de fase à direita de cada linha ativa (y = +1, 0, -1)
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (const yRow of [1, 0, -1]) {
        const rowIdx = HALF - yRow;
        const yc = padTop + (rowIdx + 0.5) * cell;
        let deg = Math.round((-360 * state.ky * yRow) / N);
        if (deg === 0) deg = 0;
        const txt = deg === 0 ? "0°" : `${deg > 0 ? "+" : "−"}${Math.abs(deg)}°`;
        ctx.fillStyle = yRow === 0 ? "#c2185b" : "#1d4f91";
        ctx.fillText(`φ=${txt}`, padLeft + N * cell + 6, yc);
      }
    }

    function renderPhasor(field) {
      const boxW = getInnerWidth(cvPhasor, 340);
      const { ctx, w, h } = setupCanvas(cvPhasor, boxW, Math.min(370, Math.max(300, boxW * 0.90)));
      const telemetryH = 74;
      const planeH = h - telemetryH;
      const cx = w * 0.5;
      const cy = planeH * 0.52;
      const Rmax = Math.min(w * 0.40, planeH * 0.41);
      const scale = Rmax / S00_MAG;

      // Vetores das 3 linhas ativas (y = +1, 0, -1)
      const rowDefs = [
        { yVal: 1, col: "#0891b2", lbl: "y = +1" },
        { yVal: 0, col: "#d62828", lbl: "y = 0" },
        { yVal: -1, col: "#d4701c", lbl: "y = −1" },
      ];
      const rowVecs = rowDefs.map((rd) => {
        const rowIdx = HALF - rd.yVal;
        let sx = 0;
        let sy = 0;
        for (let colIdx = 1; colIdx <= 3; colIdx++) {
          const p = rowIdx * N + colIdx;
          sx += field.mxArr[p];
          sy += field.myArr[p];
        }
        return { ...rd, sx, sy };
      });

      // Eixos e círculo unitário de S(0, 0)
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - Rmax * 1.1, cy);
      ctx.lineTo(cx + Rmax * 1.1, cy);
      ctx.moveTo(cx, cy - Rmax * 1.05);
      ctx.lineTo(cx, cy + Rmax * 1.05);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(cx, cy, Rmax, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "left";
      ctx.fillText("S(0,0)", cx + Rmax * 0.72, cy - Rmax * 0.74);

      // Cadeia cabeça-com-cauda L_{+1} -> L_0 -> L_{-1}
      let curX = cx;
      let curY = cy;
      const isCollinear = Math.abs(state.ky) < 0.05;
      const yOffsets = isCollinear ? [-11, -4, 3] : [0, 0, 0];

      rowVecs.forEach((rv, k) => {
        const nx = curX + rv.sx * scale;
        const ny = curY - rv.sy * scale;
        const yOff = yOffsets[k];
        drawArrow(ctx, curX, curY + yOff, nx, ny + yOff, rv.col, 2.2, "rgba(255,255,255,0.85)");
        curX = nx;
        curY = ny;
      });

      // Resultante S(0, ky)
      const sMag = Math.hypot(field.sRe, field.sIm);
      const sOff = isCollinear ? 11 : (Math.abs(state.ky) > 1.85 ? 9 : 0);
      if (sMag > 0.02) {
        drawArrow(
          ctx,
          cx,
          cy + sOff,
          cx + field.sRe * scale,
          cy - field.sIm * scale + sOff,
          "#131b26",
          3.2,
          "rgba(255,255,255,0.85)"
        );
      }

      // Em TR 1 (ky = -2), marca a previsão menor do estado estacionário para destacar 0.d
      if (field.isFirstShot) {
        const xTheo = cx + theoRatio(-2) * Rmax;
        const lblY = Math.min(planeH - 12, cy + Math.max(54, Rmax * 0.62));
        ctx.save();
        ctx.strokeStyle = "#c2185b";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(xTheo, cy - 6);
        ctx.lineTo(xTheo, cy + 12);
        ctx.stroke();

        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(xTheo, cy + 13);
        ctx.lineTo(xTheo, lblY - 12);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '600 10.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#c2185b";
        ctx.textAlign = "center";
        ctx.fillText("estacionário (−0,206)", xTheo, lblY);
        ctx.restore();
      }

      // Legenda no topo
      ctx.font = '500 11.5px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.fillStyle = "#0891b2";
      ctx.fillText("● y=+1", 8, 14);
      ctx.fillStyle = "#d62828";
      ctx.fillText("● y=0", 68, 14);
      ctx.fillStyle = "#d4701c";
      ctx.fillText("● y=−1", 122, 14);
      ctx.fillStyle = "#131b26";
      ctx.fillText("➜ S", 180, 14);

      // Bloco de telemetria no rodapé do painel
      const ty0 = planeH + 14;
      const kyLabel = field.exactInt !== null ? String(field.exactInt) : state.ky.toFixed(2);
      const sNorm = sMag / S00_MAG;
      const sSignRatio = field.sRe / S00_MAG;
      const theo = theoRatio(state.ky);
      let phDeg = Math.round((Math.atan2(field.sIm, field.sRe) * 180) / Math.PI);
      if (Math.abs(phDeg) === 180) phDeg = 180;
      if (Object.is(phDeg, -0)) phDeg = 0;
      const normSmax = (sMag / SIM.Smax).toFixed(3);

      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 12, w - 16, 62, 6);
      ctx.fill();

      ctx.font = '600 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      const prefix = field.exactInt !== null ? "último: " : "interp.: ";
      ctx.fillText(`${prefix}S(0, ${kyLabel}) = ${normSmax} ∠ ${phDeg}°`, 16, ty0 + 6);

      ctx.font = w < 360 ? '11px "IBM Plex Mono", monospace' : '12px "IBM Plex Mono", monospace';
      ctx.fillStyle = field.isFirstShot ? "#c2185b" : "#1d4f91";
      const theoTag = w < 350 ? "teór." : "teórico";
      ctx.fillText(
        `S/S(0,0) = ${sSignRatio >= 0 ? "+" : ""}${sSignRatio.toFixed(4)}  (${theoTag}: ${theo >= 0 ? "+" : ""}${theo.toFixed(4)})`,
        16,
        ty0 + 30
      );
    }

    function renderFourierAndKspace(field) {
      const boxW = getInnerWidth(cvFourier, 720);
      const { ctx, w, h } = setupCanvas(cvFourier, boxW, 240);

      // Divisão: esquerda gráfico S(0,ky)/S(0,0); direita coluna central kx = 0 do espaço k
      const rightPanelW = Math.min(185, Math.max(138, w * 0.24));
      const padL = 56;
      const padR = rightPanelW + 24;
      const padT = 24;
      const padB = 34;
      const pw = Math.max(180, w - padL - padR);
      const ph = h - padT - padB;

      const kMin = -2.25;
      const kMax = 2.25;
      const yMin = -0.38;
      const yMax = 1.14;
      const toX = (k) => padL + ((k - kMin) / (kMax - kMin)) * pw;
      const toY = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * ph;

      // Região negativa sombreada (fase 180°)
      ctx.fillStyle = "rgba(8, 145, 178, 0.06)";
      ctx.fillRect(padL, toY(0), pw, toY(yMin) - toY(0));

      // Eixos e linha zero
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, padT + ph);
      ctx.lineTo(padL + pw, padT + ph);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(padL, toY(0));
      ctx.lineTo(padL + pw, toY(0));
      ctx.stroke();
      ctx.restore();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "right";
      ctx.fillText("+1.0", padL - 6, toY(1.0) + 4);
      ctx.fillText("+0.5", padL - 6, toY(0.5) + 4);
      ctx.fillText("0.0", padL - 6, toY(0.0) + 4);
      ctx.fillText("−0.2", padL - 6, toY(-0.2) + 4);

      ctx.font = '600 11px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#0891b2";
      ctx.textAlign = "center";
      ctx.fillText("sinal negativo (fase 180° · ciano)", toX(0.35), toY(yMin) - 6);

      // Curva teórica contínua (1 + 2 cos(2 pi ky / 5)) / 3
      ctx.strokeStyle = "#1d4f91";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const STEPS = 180;
      for (let i = 0; i <= STEPS; i++) {
        const k = kMin + ((kMax - kMin) * i) / STEPS;
        const v = theoRatio(k);
        if (i === 0) ctx.moveTo(toX(k), toY(v));
        else ctx.lineTo(toX(k), toY(v));
      }
      ctx.stroke();

      // Pontos reais do SeqEngine
      for (const ky of [-2, -1, 0, 1, 2]) {
        const smp = ECHOES[ky];
        const ratio = smp.re / S00_MAG;
        const px = toX(ky);
        const py = toY(ratio);
        const isFirst = smp.shot === 0;
        ctx.fillStyle = isFirst ? "#c2185b" : "#1d4f91";
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (isFirst) {
          const pyTheo = toY(theoRatio(-2));
          ctx.save();
          ctx.setLineDash([2, 2]);
          ctx.strokeStyle = "#c2185b";
          ctx.beginPath();
          ctx.moveTo(px, pyTheo);
          ctx.lineTo(px, py);
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = "#c2185b";
          ctx.beginPath();
          ctx.arc(px, pyTheo, 3.8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '600 10.5px "IBM Plex Sans", sans-serif';
          ctx.textAlign = "left";
          ctx.fillText("1ª rep. (0.d): −0,264", px + 9, py + 4);
        }
      }

      // Eixo X
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      for (const ky of [-2, -1, 0, 1, 2]) {
        ctx.fillText(ky > 0 ? `+${ky}` : String(ky), toX(ky), padT + ph + 16);
      }
      ctx.fillText("k_y (1/FOV)", padL + pw / 2, padT + ph + 30);

      // Cursor vertical e ponto atual
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(toX(state.ky), padT);
      ctx.lineTo(toX(state.ky), padT + ph);
      ctx.stroke();

      const curRatio = field.sRe / S00_MAG;
      ctx.fillStyle = "#c2185b";
      ctx.beginPath();
      ctx.arc(toX(state.ky), toY(curRatio), 6, 0, Math.PI * 2);
      ctx.fill();

      // ---- Coluna kx = 0 do espaço k (5 células: ky = +2 no topo até -2 na base)
      const kxBoxX = w - rightPanelW + 6;
      ctx.font = '600 11.5px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "center";
      ctx.fillText("Espaço k (kₓ = 0)", kxBoxX + (rightPanelW - 14) / 2, 13);

      const cellSize = Math.min(34, Math.floor((ph - 8) / N));
      const colX = kxBoxX + 26;
      const topY = padT + (ph - N * cellSize) / 2;

      for (let row = 0; row < N; row++) {
        const ky = HALF - row;
        const smp = ECHOES[ky];
        const sMag = Math.hypot(smp.re, smp.im);
        const sPh = Math.atan2(smp.im, smp.re);
        const a = Math.sqrt(Math.min(1, sMag / SIM.Smax));
        const y0 = topY + row * cellSize;

        ctx.fillStyle = mixColor(sPh, a);
        ctx.fillRect(colX, y0 + 1, cellSize, cellSize - 2);

        const isSel = Math.abs(state.ky - ky) < 0.35;
        ctx.strokeStyle = isSel ? "#c2185b" : "#cbd5e1";
        ctx.lineWidth = isSel ? 2.4 : 1;
        ctx.strokeRect(colX, y0 + 1, cellSize, cellSize - 2);

        ctx.font = '11px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#526074";
        ctx.textAlign = "right";
        ctx.fillText(ky > 0 ? `+${ky}` : String(ky), colX - 5, y0 + cellSize / 2 + 4);

        ctx.textAlign = "left";
        ctx.fillStyle = isSel ? "#c2185b" : "#334155";
        ctx.font = `${isSel ? "700" : "500"} 11px "IBM Plex Mono", monospace`;
        ctx.fillText(`${(sMag / SIM.Smax).toFixed(3)}`, colX + cellSize + 7, y0 + cellSize / 2 + 4);
      }
    }

    function renderAll() {
      const field = getCurrentField(state.ky);
      const trText = field.exactInt !== null ? `TR ${field.shot + 1} · ` : "";
      readoutKy.textContent = `${trText}k_y = ${state.ky >= 0 ? "+" : "−"}${Math.abs(state.ky).toFixed(2)}`;
      slider.value = state.ky.toFixed(2);
      updateBanner(field);
      renderMatrix(field);
      renderPhasor(field);
      renderFourierAndKspace(field);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnReset.addEventListener("click", () => {
      state.phaseClock = 0.05;
      state.ky = -2;
      setPlaying(true);
      renderAll();
    });
    slider.addEventListener("input", () => {
      setPlaying(false);
      state.ky = Number(slider.value);
      state.phaseClock = kyToClock(state.ky);
      renderAll();
    });
    selMode.addEventListener("change", () => {
      state.cellMode = selMode.value;
      renderAll();
    });
    root.querySelectorAll(".b0-speed").forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        root.querySelectorAll(".b0-speed").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    jumpBtns.forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.ky = Number(b.dataset.ky);
        state.phaseClock = kyToClock(state.ky);
        renderAll();
      });
    });

    function scrubFromPointer(ev) {
      const rect = cvFourier.getBoundingClientRect();
      const rightPanelW = Math.min(185, Math.max(138, rect.width * 0.24));
      const padL = 56;
      const padR = rightPanelW + 24;
      const pw = Math.max(180, rect.width - padL - padR);
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / pw));
      state.ky = Math.max(-2, Math.min(2, -2.25 + frac * 4.5));
      state.phaseClock = kyToClock(state.ky);
      renderAll();
    }
    cvFourier.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvFourier.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvFourier.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvFourier.addEventListener("pointerup", () => { state.scrubbing = false; });
    cvFourier.addEventListener("pointercancel", () => { state.scrubbing = false; });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.phaseClock = (state.phaseClock + dt * state.speed) % CYCLE_LEN;
          state.ky = clockToKy(state.phaseClock);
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

  const ctrl0b = initItem0bAnim();
  window.addEventListener("resize", () => {
    if (ctrl0b) ctrl0b.renderAll();
  });
})();
