// FIW478 — Imagens por RMN (2026.2) · Item 0.g: Ponderações (T2, T1 e DP no cérebro)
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
    const el = document.getElementById("g0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA.phantoms.brain ausente em sec0g.");
    return;
  }

  const N = 15;
  const NP = N * N;
  const HALF = (N - 1) / 2;

  const TE_MIN = 22;
  const TE_MAX = 200;
  const TE_STEP = 2;
  const TR_MIN = 100;
  const TR_MAX = 4000;
  const TR_STEP = 50;

  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.brain, N, TISSUES);
  const SEQ_DEF = D.sequences.spin_echo;
  const PARAMS_BASE = E.paramDefaults(SEQ_DEF);

  const SIGNAL_KEYS = ["csf", "lesion", "fat", "gm", "wm"];
  const BAR_KEYS = ["csf", "lesion", "fat", "gm", "wm", "bone"];
  const DISPLAY_META = {
    csf: { label: "Líquor", short: "Líquor", color: "#2457c5" },
    lesion: { label: "Lesão", short: "Lesão", color: "#d8413c" },
    fat: { label: "Gordura", short: "Gordura", color: "#d99b1e" },
    gm: { label: "Subst. cinzenta", short: "SC", color: "#64748b" },
    wm: { label: "Subst. branca", short: "SB", color: "#3b82c4" },
    bone: { label: "Osso cortical", short: "Osso", color: "#a89f8d" },
    air: { label: "Ar", short: "Ar", color: "#0f172a" },
  };

  const PRESETS = {
    t2: { id: "t2", TE: 140, TR: 4000, badge: "T₂", name: "Ponderação T₂" },
    dp: { id: "dp", TE: 22, TR: 4000, badge: "DP", name: "Ponderação DP" },
    iso: { id: "iso", TE: 22, TR: 1050, badge: "Iso", name: "SC = SB (T₁↔DP)" },
    t1: { id: "t1", TE: 22, TR: 500, badge: "T₁", name: "Ponderação T₁" },
  };
  const TOUR_NODES = [PRESETS.t2, PRESETS.dp, PRESETS.iso, PRESETS.t1];

  const RECON_CACHE = new Map();

  function snapTE(v) {
    return Math.max(TE_MIN, Math.min(TE_MAX, Math.round(v / TE_STEP) * TE_STEP));
  }

  function snapTR(v) {
    return Math.max(TR_MIN, Math.min(TR_MAX, Math.round(v / TR_STEP) * TR_STEP));
  }

  function f1Factor(t, TE, TR) {
    if (TR <= TE / 2) return 0;
    const raw = 1 - 2 * Math.exp(-(TR - TE / 2) / t.T1) + Math.exp(-TR / t.T1);
    return Math.max(0, raw);
  }

  function calcTissueSignal(tk, TE, TR) {
    const t = TISSUES[tk];
    if (!t || t.pd === 0 || TR <= TE / 2) return 0;
    return t.pd * f1Factor(t, TE, TR) * Math.exp(-TE / t.T2);
  }

  function getTissueSignals(TE, TR) {
    const sigs = {};
    for (const k of BAR_KEYS) sigs[k] = calcTissueSignal(k, TE, TR);
    let brightest = "csf";
    let darkest = "csf";
    for (const k of SIGNAL_KEYS) {
      if (sigs[k] > sigs[brightest]) brightest = k;
      if (sigs[k] < sigs[darkest]) darkest = k;
    }
    const maxSig = Math.max(1e-9, sigs[brightest]);
    const ratioGmWm = sigs.wm > 1e-12 ? sigs.gm / sigs.wm : Infinity;
    const gmWmDiffPct = (Math.abs(sigs.gm - sigs.wm) / maxSig) * 100;
    const bonePct = (sigs.bone / maxSig) * 100;

    let regimeId = "mista";
    if (brightest === "csf") regimeId = "t2";
    else if (darkest === "csf" && TR <= 1250 && TE <= 56) regimeId = "t1";
    else if (TE <= 50 && TR >= 1600) regimeId = "dp";

    return { sigs, brightest, darkest, maxSig, ratioGmWm, gmWmDiffPct, bonePct, regimeId };
  }

  function getIdealGrid(TE, TR, info) {
    const out = new Float64Array(NP);
    for (let p = 0; p < NP; p++) {
      const lbl = PH.label[p];
      out[p] = info.sigs[lbl] || 0;
    }
    return { grid: out, vmax: info.maxSig, isRecon: false };
  }

  function getReconGrid(TE, TR) {
    const key = TE + "_" + TR;
    if (RECON_CACHE.has(key)) return RECON_CACHE.get(key);

    const P = Object.assign({}, PARAMS_BASE, { TE, TR });
    const sched = E.compile(SEQ_DEF, P, "pt", N);
    const sim = E.simulate(sched, PH.M0, { T1: PH.T1, T2: PH.T2 });

    const c00 = sim.samples.find((s) => s.kx === 0 && s.ky === 0);
    const phi0 =
      c00 && Math.hypot(c00.re, c00.im) > 1e-12 * sim.Smax
        ? Math.atan2(c00.im, c00.re)
        : 0;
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
    const res = { grid: mag, vmax, isRecon: true };
    RECON_CACHE.set(key, res);
    return res;
  }

  // Pré-computa curva exata S_SC(TE, TR) == S_SB(TE, TR) no plano (TE, TR)
  function computeIsoContrastCurve() {
    const pts = [];
    for (let TE = TE_MIN; TE <= 106; TE += 2) {
      let lo = Math.max(TR_MIN, TE + 10);
      let hi = TR_MAX;
      const f = (TR) => calcTissueSignal("gm", TE, TR) - calcTissueSignal("wm", TE, TR);
      const flo = f(lo);
      const fhi = f(hi);
      if (flo <= 0 && fhi >= 0) {
        for (let it = 0; it < 22; it++) {
          const mid = 0.5 * (lo + hi);
          if (f(mid) < 0) lo = mid;
          else hi = mid;
        }
        pts.push({ TE, TR: 0.5 * (lo + hi) });
      }
    }
    return pts;
  }

  const ISO_CURVE = computeIsoContrastCurve();

  // Pré-renderiza o mapa de regiões em canvas offscreen para 60 fps fluidos
  function buildMapBackdrop(pw, ph) {
    const w = Math.max(80, Math.round(pw));
    const h = Math.max(80, Math.round(ph));
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const octx = off.getContext("2d");
    const img = octx.createImageData(w, h);
    const data = img.data;

    for (let py = 0; py < h; py++) {
      const TR = TR_MAX - (py / Math.max(1, h - 1)) * (TR_MAX - TR_MIN);
      for (let px = 0; px < w; px++) {
        const TE = TE_MIN + (px / Math.max(1, w - 1)) * (TE_MAX - TE_MIN);
        const sCsf = calcTissueSignal("csf", TE, TR);
        const sFat = calcTissueSignal("fat", TE, TR);
        const sLes = calcTissueSignal("lesion", TE, TR);
        const sGm = calcTissueSignal("gm", TE, TR);
        const sWm = calcTissueSignal("wm", TE, TR);
        const maxOther = Math.max(sFat, sLes, sGm, sWm);
        const minOther = Math.min(sFat, sLes, sGm, sWm);

        let r = 236,
          g = 247,
          b = 244; // DP (esverdeado suave)
        if (TR <= TE / 2 + 1) {
          r = 241;
          g = 245;
          b = 249;
        } else if (sCsf > maxOther) {
          // Líquor é o mais brilhante -> T2
          r = 219;
          g = 232;
          b = 252;
        } else if (sCsf < minOther) {
          // Líquor é o mais escuro -> T1
          r = 253;
          g = 239;
          b = 216;
        }
        const idx = (py * w + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    return off;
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

  function initItem0gAnim() {
    const root = document.getElementById("anim-0g");
    if (!root) return;

    const state = {
      TE: PRESETS.t2.TE,
      TR: PRESETS.t2.TR,
      view: "ideal",
      playing: false,
      speed: 1,
      tourClock: 0,
      lastTs: null,
      scrubbing: false,
    };

    const DWELL = 1.4;
    const SLIDE = 1.6;
    const SEG_LEN = DWELL + SLIDE;
    const CYCLE_LEN = TOUR_NODES.length * SEG_LEN;

    const cvMap = document.getElementById("cv-0g-map");
    const cvBrain = document.getElementById("cv-0g-brain");
    const cvCurves = document.getElementById("cv-0g-curves");
    const btnPlay = document.getElementById("g0-play");
    const btnReset = document.getElementById("g0-reset");
    const slTE = document.getElementById("g0-te");
    const slTR = document.getElementById("g0-tr");
    const selView = document.getElementById("g0-view");
    const readout = document.getElementById("g0-readout");
    const banner = document.getElementById("g0-banner");
    const presetBtns = Array.from(root.querySelectorAll(".g0-preset"));
    const speedBtns = Array.from(root.querySelectorAll(".g0-speed"));

    let cachedBackdrop = { pw: 0, ph: 0, canvas: null };

    function clockToParams(clk) {
      const c = ((clk % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
      const idx = Math.floor(c / SEG_LEN);
      const local = c - idx * SEG_LEN;
      const a = TOUR_NODES[idx];
      const b = TOUR_NODES[(idx + 1) % TOUR_NODES.length];
      if (local <= DWELL) return { TE: a.TE, TR: a.TR };
      const tRaw = (local - DWELL) / SLIDE;
      const tSmooth = tRaw * tRaw * (3 - 2 * tRaw);
      return {
        TE: snapTE(a.TE + tSmooth * (b.TE - a.TE)),
        TR: snapTR(a.TR + tSmooth * (b.TR - a.TR)),
      };
    }

    function updateBanner(info, imgData) {
      const rStr = info.ratioGmWm.toFixed(2).replace(".", ",");
      const diffStr = info.gmWmDiffPct.toFixed(1).replace(".", ",");
      const modeTag = imgData.isRecon
        ? "reconstrução 2D completa (iDFT)"
        : "mapa de estado estacionário";

      if (info.brightest === "csf") {
        banner.innerHTML =
          `<strong>Ponderação T₂ (T_E longo = ${state.TE} ms, T_R longo = ${state.TR} ms):</strong> o <strong>líquor</strong> (<code>T₂ = 2000 ms</code>) quase não decai e lidera em brilho (<code>100%</code>), acima da lesão (<code>${Math.round((info.sigs.lesion / info.maxSig) * 100)}%</code>) e da gordura (<code>${Math.round((info.sigs.fat / info.maxSig) * 100)}%</code>), com <code>SC &gt; SB</code> (${rStr}×) — ${modeTag}.`;
      } else if (info.gmWmDiffPct < 1.8) {
        banner.innerHTML =
          `<strong>Transição T₁ ↔ DP · SC ≈ SB (T_E = ${state.TE} ms, T_R = ${state.TR} ms):</strong> ponto de contraste quase nulo onde a recuperação <code>T₁</code> mais rápida da SB (<code>850 ms</code>) compensa a maior <code>DP</code> e <code>T₂</code> da SC (<code>SC/SB = ${rStr}</code>, diferença de apenas <code>${diffStr}%</code>).`;
      } else if (info.darkest === "csf") {
        banner.innerHTML =
          `<strong>Ponderação T₁ (T_E curto = ${state.TE} ms, T_R curto = ${state.TR} ms):</strong> o <strong>líquor</strong> (<code>T₁ = 4000 ms</code>) recupera pouco e vira o <strong>mais escuro</strong> entre os tecidos com sinal (<code>${Math.round((info.sigs.csf / info.maxSig) * 100)}%</code>), enquanto a gordura (<code>100%</code>) e a <code>SB &gt; SC</code> se destacam — ${modeTag}.`;
      } else {
        banner.innerHTML =
          `<strong>Ponderação DP — Densidade de Prótons (T_E curto = ${state.TE} ms, T_R = ${state.TR} ms):</strong> reduz tanto a perda <code>T₂</code> quanto o peso <code>T₁</code>; SC (<code>${Math.round((info.sigs.gm / info.maxSig) * 100)}%</code>) e SB (<code>${Math.round((info.sigs.wm / info.maxSig) * 100)}%</code>) ficam claras e próximas (<code>SC/SB = ${rStr}</code>), com líquor intermediário (<code>${Math.round((info.sigs.csf / info.maxSig) * 100)}%</code>) — ${modeTag}.`;
      }
    }

    function renderMap() {
      const cssW = getInnerWidth(cvMap, 470);
      const { ctx, w, h } = setupCanvas(cvMap, cssW, 360);

      const px = 48;
      const py = 24;
      const pw = Math.max(180, w - px - 18);
      const ph = Math.max(160, h - py - 68);

      const toX = (TE) => px + ((TE - TE_MIN) / (TE_MAX - TE_MIN)) * pw;
      const toY = (TR) => py + ph - ((TR - TR_MIN) / (TR_MAX - TR_MIN)) * ph;

      // Backdrop cacheado das 3 regiões
      if (
        !cachedBackdrop.canvas ||
        cachedBackdrop.pw !== Math.round(pw) ||
        cachedBackdrop.ph !== Math.round(ph)
      ) {
        cachedBackdrop = {
          pw: Math.round(pw),
          ph: Math.round(ph),
          canvas: buildMapBackdrop(pw, ph),
        };
      }
      ctx.drawImage(cachedBackdrop.canvas, px, py, pw, ph);

      // Grade sutil
      ctx.strokeStyle = "rgba(100, 116, 139, 0.22)";
      ctx.lineWidth = 0.8;
      for (const t of [40, 80, 120, 160, 200]) {
        const x = toX(t);
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x, py + ph);
        ctx.stroke();
      }
      for (const r of [500, 1000, 2000, 3000, 4000]) {
        const y = toY(r);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
      }

      // Curva exata de contraste nulo SC = SB
      if (ISO_CURVE.length > 1) {
        ctx.save();
        ctx.strokeStyle = "#0e8a72";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ISO_CURVE.forEach((pt, i) => {
          const x = toX(pt.TE);
          const y = toY(pt.TR);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Caminho fechado do tour automático
      ctx.save();
      ctx.strokeStyle = "rgba(71, 85, 105, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      TOUR_NODES.forEach((nd, i) => {
        const x = toX(nd.TE);
        const y = toY(nd.TR);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Rótulos limpos das zonas físicas
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = "#1e40af";
      ctx.fillText("T₂ · Líquor +brilhante", toX(136), toY(3200));
      ctx.fillStyle = "#0f766e";
      ctx.fillText("DP · SC ≈ SB", toX(54), toY(2550));
      ctx.fillStyle = "#92400e";
      ctx.fillText("T₁ · Líquor +escuro", toX(118), toY(360));

      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#0f766e";
      ctx.fillText("curva SC = SB", toX(82), toY(1200));

      // Pinos dos presets
      TOUR_NODES.forEach((nd) => {
        const x = toX(nd.TE);
        const y = toY(nd.TR);
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#1e293b";
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        const dx = nd.TE > 120 ? -8 : 8;
        const dy = nd.TR > 3500 ? 12 : nd.TR < 600 ? -8 : 3;
        ctx.textAlign = nd.TE > 120 ? "right" : "left";
        ctx.fillText(nd.badge, x + dx, y + dy);
      });

      // Cursor ativo (TE, TR)
      const cx = toX(state.TE);
      const cy = toY(state.TR);
      ctx.save();
      ctx.strokeStyle = "rgba(194, 24, 91, 0.5)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, py);
      ctx.lineTo(cx, py + ph);
      ctx.moveTo(px, cy);
      ctx.lineTo(px + pw, cy);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#c2185b";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Borda e eixos
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#475569";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (const r of [100, 1000, 2000, 3000, 4000]) {
        ctx.fillText(String(r), px - 6, toY(r));
      }
      ctx.save();
      ctx.translate(13, py + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillStyle = "#334155";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText("TR (ms)", 0, 0);
      ctx.restore();

      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "center";
      ctx.fillStyle = "#475569";
      for (const t of [22, 60, 100, 140, 180, 200]) {
        ctx.fillText(String(t), toX(t), py + ph + 14);
      }
      ctx.fillStyle = "#334155";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText("TE (ms)", px + pw / 2, py + ph + 28);

      // Legenda de cores centralizada dinamicamente abaixo do eixo X
      const legY = py + ph + 44;
      const legItems = [
        { c: "#dbe8fc", s: "#2457c5", txt: "T₂ (Líquor máx)" },
        { c: "#ecf7f4", s: "#0e8a72", txt: "DP (SC≈SB)" },
        { c: "#fdefd8", s: "#b45309", txt: "T₁ (Líquor mín)" },
      ];
      ctx.font = '500 9px "IBM Plex Mono", monospace';
      const gap = 14;
      const totalLegW = legItems.reduce(
        (acc, it, idx) => acc + 14 + ctx.measureText(it.txt).width + (idx < legItems.length - 1 ? gap : 0),
        0
      );
      let lx = Math.max(12, Math.round(px + (pw - totalLegW) / 2));
      legItems.forEach((it) => {
        ctx.fillStyle = it.c;
        ctx.fillRect(lx, legY - 8, 10, 10);
        ctx.strokeStyle = it.s;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx, legY - 8, 10, 10);
        ctx.fillStyle = "#334155";
        ctx.textAlign = "left";
        ctx.fillText(it.txt, lx + 14, legY);
        lx += 14 + ctx.measureText(it.txt).width + gap;
      });

      cvMap._geom = { px, py, pw, ph };
    }

    function renderBrain(info, imgData) {
      const cssW = getInnerWidth(cvBrain, 440);
      const { ctx, w, h } = setupCanvas(cvBrain, cssW, 360);

      // Layout superior: imagem 15x15 à esquerda + mini-mapa anatômico e legenda à direita
      const sideW = Math.min(130, Math.max(96, Math.round(w * 0.34)));
      const maxMain = Math.min(228, w - sideW - 36);
      const cell = Math.max(8, Math.floor(maxMain / N));
      const gridPx = cell * N;
      const gx0 = 14;
      const gy0 = 26;

      ctx.fillStyle = "#334155";
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(
        imgData.isRecon ? "Imagem reconstruída 15×15" : "Imagem Spin Echo 15×15",
        gx0 + gridPx / 2,
        15
      );

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const p = r * N + c;
          const v = Math.min(1, Math.max(0, imgData.grid[p] / Math.max(1e-9, imgData.vmax)));
          const g = Math.round(v * 255);
          ctx.fillStyle = `rgb(${g},${g},${g})`;
          ctx.fillRect(gx0 + c * cell, gy0 + r * cell, cell, cell);
        }
      }
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(gx0, gy0, gridPx, gridPx);

      // Coluna anatômica direita
      const ax0 = gx0 + gridPx + 18;
      const miniCell = Math.max(4, Math.floor(Math.min(sideW - 8, 92) / N));
      const miniPx = miniCell * N;
      const mx0 = ax0 + Math.max(0, Math.round((w - ax0 - 12 - miniPx) / 2));

      ctx.fillStyle = "#475569";
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("Anatomia (7 tecidos)", mx0 + miniPx / 2, 15);

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const p = r * N + c;
          const lbl = PH.label[p];
          const tk = TISSUES[lbl];
          ctx.fillStyle = tk ? tk.color : "#000000";
          ctx.fillRect(mx0 + c * miniCell, gy0 + r * miniCell, miniCell, miniCell);
        }
      }
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1;
      ctx.strokeRect(mx0, gy0, miniPx, miniPx);

      // Legenda vertical dos tecidos
      const legX = ax0 + 2;
      let ly = gy0 + miniPx + 16;
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      for (const k of ["fat", "bone", "csf", "gm", "wm", "lesion"]) {
        const meta = DISPLAY_META[k];
        const sw = TISSUES[k].color;
        ctx.fillStyle = sw;
        ctx.fillRect(legX, ly - 8, 9, 9);
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 0.7;
        ctx.strokeRect(legX, ly - 8, 9, 9);
        ctx.fillStyle = "#334155";
        ctx.textAlign = "left";
        ctx.fillText(meta.short, legX + 14, ly);
        ly += 15;
      }

      // Cartão inferior compacto (3 linhas legíveis dentro da largura)
      const cardY = Math.max(gy0 + gridPx, ly) + 12;
      const cardH = Math.max(58, h - cardY - 8);
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, cardY, w - 24, cardH, 6);
      ctx.fill();
      ctx.stroke();

      const brightMeta = DISPLAY_META[info.brightest];
      const darkMeta = DISPLAY_META[info.darkest];
      const darkPct = Math.round((info.sigs[info.darkest] / info.maxSig) * 100);
      const gmPct = Math.round((info.sigs.gm / info.maxSig) * 100);
      const wmPct = Math.round((info.sigs.wm / info.maxSig) * 100);

      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillStyle = brightMeta.color;
      ctx.fillText(`+Brilhante: ${brightMeta.short} (100%)`, 22, cardY + 18);

      ctx.fillStyle = "#334155";
      ctx.fillText(`+Escuro (sinal>0): ${darkMeta.short} (${darkPct}%)  ·  Osso = 0%`, 22, cardY + 36);

      ctx.fillStyle = "#0f172a";
      ctx.fillText(
        `SC=${gmPct}% vs SB=${wmPct}%  ·  razão ${info.ratioGmWm.toFixed(2).replace(".", ",")}× (Δ ${info.gmWmDiffPct.toFixed(1).replace(".", ",")}%)`,
        22,
        cardY + 54
      );

      if (cardH >= 80) {
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.fillText(
          `S_pico = ${info.maxSig.toFixed(3)}·M₀  ·  TE=${state.TE} ms, TR=${state.TR} ms`,
          22,
          cardY + 73
        );
      }
    }

    function renderCurves(info) {
      const cssW = getInnerWidth(cvCurves, 920);
      const narrow = cssW < 700;
      const cssH = narrow ? 420 : 258;
      const { ctx, w, h } = setupCanvas(cvCurves, cssW, cssH);

      if (!narrow) {
        const z1X = 14;
        const z1W = Math.round(w * 0.36);
        const z2X = z1X + z1W + 38;
        const gapMid = 34;
        const plotW = Math.max(135, Math.floor((w - z2X - gapMid - 14) / 2));
        const z3X = z2X + plotW + gapMid;

        drawBarsZone(ctx, info, z1X, 34, z1W, h - 52);
        drawT1Zone(ctx, z2X, 34, plotW, h - 70);
        drawT2Zone(ctx, z3X, 34, plotW, h - 70);
      } else {
        drawBarsZone(ctx, info, 14, 28, w - 28, 165);
        const plotW = Math.max(115, Math.floor((w - 86) / 2));
        drawT1Zone(ctx, 40, 228, plotW, 145);
        drawT2Zone(ctx, 40 + plotW + 34, 228, plotW, 145);
      }
    }

    function drawBarsZone(ctx, info, bx, by, bw, bh) {
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("Sinal normalizado por tecido (rel. ao pico)", bx, by - 12);

      const sorted = [...BAR_KEYS].sort((a, b) => info.sigs[b] - info.sigs[a]);
      const rowH = Math.min(28, bh / sorted.length);
      const labelW = 62;
      const valW = 52;
      const barMaxW = Math.max(50, bw - labelW - valW - 10);

      sorted.forEach((k, idx) => {
        const y = by + idx * rowH + 3;
        const meta = DISPLAY_META[k];
        const frac = info.sigs[k] / info.maxSig;
        const pct = Math.round(frac * 100);
        const isBright = k === info.brightest;

        ctx.fillStyle = isBright ? "#0f172a" : "#475569";
        ctx.font = (isBright ? "700 " : "500 ") + '10px "IBM Plex Mono", monospace';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(meta.short, bx, y + (rowH - 8) / 2);

        const trackX = bx + labelW;
        const trackH = Math.max(11, rowH - 10);
        ctx.fillStyle = "#f1f5f9";
        ctx.fillRect(trackX, y, barMaxW, trackH);

        ctx.fillStyle = meta.color;
        ctx.fillRect(trackX, y, Math.max(frac > 1e-4 ? 2 : 0, frac * barMaxW), trackH);

        if (isBright) {
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.1;
          ctx.strokeRect(trackX, y, frac * barMaxW, trackH);
        }

        ctx.fillStyle = "#334155";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.fillText(`${pct}%`, bx + bw, y + trackH / 2);
      });
      ctx.textBaseline = "alphabetic";
    }

    function drawT1Zone(ctx, px, py, pw, ph) {
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("Recuperação T₁: f₁(TR) = M_z/M₀", px + pw / 2, py - 12);

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px, py, pw, ph);

      const toX = (t) => px + (t / TR_MAX) * pw;
      const toY = (v) => py + ph - v * ph;

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.9;
      for (const f of [0, 0.5, 1.0]) {
        const y = toY(f);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(Math.round(f * 100) + "%", px - 4, y);
      }
      ctx.textBaseline = "alphabetic";

      for (const k of ["fat", "wm", "gm", "lesion", "csf"]) {
        const t = TISSUES[k];
        ctx.strokeStyle = DISPLAY_META[k].color;
        ctx.lineWidth = k === "gm" || k === "wm" || k === "csf" ? 2.1 : 1.4;
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const trVal = (i / 60) * TR_MAX;
          const v = trVal <= state.TE / 2 ? 0 : f1Factor(t, state.TE, trVal);
          const x = toX(trVal);
          const y = toY(v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      const cx = toX(state.TR);
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, py);
      ctx.lineTo(cx, py + ph);
      ctx.stroke();

      for (const k of ["fat", "wm", "gm", "lesion", "csf"]) {
        const v = f1Factor(TISSUES[k], state.TE, state.TR);
        ctx.fillStyle = DISPLAY_META[k].color;
        ctx.beginPath();
        ctx.arc(cx, toY(v), 3.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#475569";
      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      for (const trTick of [0, 1000, 2000, 3000, 4000]) {
        ctx.fillText(String(trTick), toX(trTick), py + ph + 13);
      }
      ctx.fillStyle = "#c2185b";
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.fillText(`TR = ${state.TR} ms`, px + pw / 2, py + ph + 27);
    }

    function drawT2Zone(ctx, px, py, pw, ph) {
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("Decaimento T₂: S(TE) em M₀", px + pw / 2, py - 12);

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px, py, pw, ph);

      const toX = (t) => px + (t / TE_MAX) * pw;
      const toY = (v) => py + ph - v * ph;

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.9;
      for (const f of [0, 0.5, 1.0]) {
        const y = toY(f);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(f.toFixed(1), px - 4, y);
      }
      ctx.textBaseline = "alphabetic";

      for (const k of ["fat", "lesion", "csf", "gm", "wm"]) {
        const t = TISSUES[k];
        ctx.strokeStyle = DISPLAY_META[k].color;
        ctx.lineWidth = k === "gm" || k === "wm" || k === "csf" ? 2.1 : 1.4;
        ctx.beginPath();
        for (let i = 0; i <= 50; i++) {
          const teVal = (i / 50) * TE_MAX;
          const v = calcTissueSignal(k, teVal, state.TR);
          const x = toX(teVal);
          const y = toY(Math.min(1, v));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      const cx = toX(state.TE);
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, py);
      ctx.lineTo(cx, py + ph);
      ctx.stroke();

      for (const k of ["fat", "lesion", "csf", "gm", "wm"]) {
        const v = calcTissueSignal(k, state.TE, state.TR);
        ctx.fillStyle = DISPLAY_META[k].color;
        ctx.beginPath();
        ctx.arc(cx, toY(Math.min(1, v)), 3.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#475569";
      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      for (const teTick of [0, 50, 100, 150, 200]) {
        ctx.fillText(String(teTick), toX(teTick), py + ph + 13);
      }
      ctx.fillStyle = "#c2185b";
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.fillText(`TE = ${state.TE} ms`, px + pw / 2, py + ph + 27);
    }

    function renderAll() {
      const info = getTissueSignals(state.TE, state.TR);
      const useRecon = state.view === "recon" && !state.playing && !state.scrubbing;
      const key = state.TE + "_" + state.TR;
      const imgData =
        useRecon || (state.view === "recon" && RECON_CACHE.has(key))
          ? getReconGrid(state.TE, state.TR)
          : getIdealGrid(state.TE, state.TR, info);

      const labelMap = {
        t2: "T₂",
        t1: "T₁",
        dp: "DP",
        mista: "Mista",
      };
      const tag = info.gmWmDiffPct < 1.8 ? "SC≈SB" : labelMap[info.regimeId];
      readout.textContent = `TE = ${state.TE} ms · TR = ${state.TR} ms · ${tag} · SC/SB = ${info.ratioGmWm.toFixed(2)}`;

      slTE.value = String(state.TE);
      slTR.value = String(state.TR);
      presetBtns.forEach((b) => {
        const p = PRESETS[b.dataset.preset];
        b.classList.toggle("active", p && p.TE === state.TE && p.TR === state.TR);
      });

      updateBanner(info, imgData);
      renderMap();
      renderBrain(info, imgData);
      renderCurves(info);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => {
      const nextPlay = !state.playing;
      setPlaying(nextPlay);
      if (!nextPlay && state.view === "recon") renderAll();
    });

    btnReset.addEventListener("click", () => {
      state.tourClock = 0;
      state.TE = PRESETS.t2.TE;
      state.TR = PRESETS.t2.TR;
      setPlaying(true);
      renderAll();
    });

    slTE.addEventListener("input", () => {
      setPlaying(false);
      state.scrubbing = true;
      state.TE = snapTE(Number(slTE.value));
      renderAll();
    });
    slTE.addEventListener("change", () => {
      state.scrubbing = false;
      renderAll();
    });

    slTR.addEventListener("input", () => {
      setPlaying(false);
      state.scrubbing = true;
      state.TR = snapTR(Number(slTR.value));
      renderAll();
    });
    slTR.addEventListener("change", () => {
      state.scrubbing = false;
      renderAll();
    });

    selView.addEventListener("change", () => {
      state.view = selView.value;
      renderAll();
    });

    presetBtns.forEach((b) => {
      b.addEventListener("click", () => {
        const idx = TOUR_NODES.findIndex((x) => x.id === b.dataset.preset);
        const p = PRESETS[b.dataset.preset];
        if (!p) return;
        setPlaying(false);
        state.TE = p.TE;
        state.TR = p.TR;
        if (idx >= 0) state.tourClock = idx * SEG_LEN;
        renderAll();
      });
    });

    speedBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        speedBtns.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });

    function scrubMapFromPointer(ev) {
      const rect = cvMap.getBoundingClientRect();
      const geom = cvMap._geom || { px: 48, py: 24, pw: rect.width - 66, ph: rect.height - 92 };
      const fx = Math.max(0, Math.min(1, (ev.clientX - rect.left - geom.px) / Math.max(1, geom.pw)));
      const fy = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top - geom.py) / Math.max(1, geom.ph)));
      state.TE = snapTE(TE_MIN + fx * (TE_MAX - TE_MIN));
      state.TR = snapTR(TR_MIN + fy * (TR_MAX - TR_MIN));
      renderAll();
    }

    cvMap.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvMap.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubMapFromPointer(ev);
    });
    cvMap.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubMapFromPointer(ev);
    });
    cvMap.addEventListener("pointerup", () => {
      if (state.scrubbing) {
        state.scrubbing = false;
        if (state.view === "recon") renderAll();
      }
    });
    cvMap.addEventListener("pointercancel", () => {
      if (state.scrubbing) {
        state.scrubbing = false;
        if (state.view === "recon") renderAll();
      }
    });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.tourClock = (state.tourClock + dt * state.speed) % CYCLE_LEN;
          const pos = clockToParams(state.tourClock);
          state.TE = pos.TE;
          state.TR = pos.TR;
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

  const ctrl0g = initItem0gAnim();
  window.addEventListener("resize", () => {
    if (ctrl0g) ctrl0g.renderAll();
  });
})();
