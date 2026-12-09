// FIW478 — Imagens por RMN (2026.2) · Item 1.d: Critérios de contraste (C1, C2, C3),
// dois máximos locais (SC > SB vs SB > SC) e redução do TE mínimo (TE = 22 -> 6 -> 0 ms).
// Reutiliza diretamente window.SeqEngine e window.MRISIM_DATA (tissues).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.tissues.tissues || !D.tissues.tissues.gm || !D.tissues.tissues.wm) {
    const el = document.getElementById("d1-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA.tissues ausente em sec1d.");
    return;
  }

  const GM = D.tissues.tissues.gm;
  const WM = D.tissues.tissues.wm;

  const TE_MIN = 0;
  const TE_MAX = 200;
  const TE_STEP = 2;
  const TR_MIN = 50;
  const TR_MAX = 4000;
  const TR_STEP = 5;

  function evalSignal(t, TE, TR) {
    if (TR <= TE / 2) return 0;
    const f1 = Math.max(0, 1 - 2 * Math.exp(-(TR - TE / 2) / t.T1) + Math.exp(-TR / t.T1));
    return t.pd * f1 * Math.exp(-TE / t.T2);
  }

  function evalCriteria(TE, TR) {
    const sc = evalSignal(GM, TE, TR);
    const sb = evalSignal(WM, TE, TR);
    const c1 = sc > 1e-12 && sb > 1e-12 ? Math.max(sc / sb, sb / sc) : NaN;
    const c2 = Math.abs(sc - sb);
    const c3 = TR > 0 ? c2 / Math.sqrt(TR / 1000) : 0;
    return { sc, sb, c1, c2, c3 };
  }

  function compilerOffset(teMin) {
    if (teMin >= 22) return 10.5;
    if (teMin >= 6) return 2.75;
    return 0.5;
  }

  function isCompilable(TE, TR, teMin) {
    return TE >= teMin && TR >= TE + compilerOffset(teMin) - 1e-9;
  }

  function minValidTR(TE, teMin) {
    return Math.max(TR_MIN, Math.ceil((TE + compilerOffset(teMin)) / TR_STEP) * TR_STEP);
  }

  function snapTE(v, minAllowed) {
    const lo = typeof minAllowed === "number" ? minAllowed : TE_MIN;
    return Math.max(lo, Math.min(TE_MAX, Math.round(v / TE_STEP) * TE_STEP));
  }

  function snapTR(v) {
    return Math.max(TR_MIN, Math.min(TR_MAX, Math.round(v / TR_STEP) * TR_STEP));
  }

  function solveNullTR(TE) {
    if (TE > 108.5) return null;
    let lo = Math.max(10, TE + 1);
    let hi = 4500;
    const diff = (TR) => evalSignal(GM, TE, TR) - evalSignal(WM, TE, TR);
    if (diff(lo) > 0 || diff(hi) < 0) return null;
    for (let it = 0; it < 32; it++) {
      const mid = 0.5 * (lo + hi);
      if (diff(mid) < 0) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  const ISO_CURVE = (function () {
    const pts = [];
    for (let TE = 0; TE <= 108; TE += 2) {
      const trNull = solveNullTR(TE);
      if (trNull !== null) pts.push({ TE, TR: trNull });
    }
    return pts;
  })();

  // Ótimos verificados em python/out/otimos_1d.json (precisão float64 MRIsim)
  const OPTIMA = {
    c1: {
      22: { global: { TE: 200, TR: 4000, label: "T₂ (200/4000)" }, local: { TE: 22, TR: 100, label: "T₁ pág. (22/100)" } },
      6:  { global: { TE: 200, TR: 4000, label: "T₂ (200/4000)" }, local: { TE: 6, TR: 50, label: "T₁ curto (6/50)" } },
      0:  { global: { TE: 200, TR: 4000, label: "T₂ (200/4000)" }, local: { TE: 0, TR: 50, label: "T₁ teór. (0/50)" } },
    },
    c2: {
      22: { global: { TE: 26, TR: 4000, label: "DP (26/4000)" }, local: { TE: 22, TR: 450, label: "T₁ pág. (22/450)" } },
      6:  { global: { TE: 26, TR: 4000, label: "DP (26/4000)" }, local: { TE: 6, TR: 535, label: "T₁ curto (6/535)" } },
      0:  { global: { TE: 26, TR: 4000, label: "DP (26/4000)" }, local: { TE: 0, TR: 565, label: "T₁ teór. (0/565)" } },
    },
    c3: {
      22: { global: { TE: 26, TR: 4000, label: "DP pág. (26/4000)" }, local: { TE: 22, TR: 300, label: "T₁ pág. (22/300)" } },
      6:  { global: { TE: 26, TR: 4000, label: "DP pág. (26/4000)" }, local: { TE: 6, TR: 315, label: "T₁ curto (6/315)" } },
      0:  { global: { TE: 26, TR: 4000, label: "DP pág. (26/4000)" }, local: { TE: 0, TR: 325, label: "T₁ teór. (0/325)" } },
    },
  };

  // Curva TE_min -> eficiência C3 T₁ (% do global DP 0.061759) pré-computada
  const SWEEP_CURVE = (function () {
    const refGlobal = evalCriteria(26, 4000).c3;
    const pts = [];
    for (let teMin = 22; teMin >= 0; teMin -= 2) {
      const trNull = solveNullTR(teMin) || 1000;
      let bestC3 = 0;
      let bestTR = 50;
      for (let tr = 50; tr < trNull; tr += 2) {
        const val = evalCriteria(teMin, tr).c3;
        if (val > bestC3) {
          bestC3 = val;
          bestTR = tr;
        }
      }
      pts.push({
        teMin,
        trOpt: bestTR,
        c3: bestC3,
        pctGlobal: (100 * bestC3) / refGlobal,
      });
    }
    return pts;
  })();

  // Mapa de cores Viridis simplificado (t em [0, 1]) para leitura imediata de magnitude
  const VIRIDIS_STOPS = [
    [68, 1, 84],
    [59, 82, 139],
    [33, 145, 140],
    [94, 201, 98],
    [253, 231, 37],
  ];

  function viridisRGB(t) {
    const c = Math.max(0, Math.min(1, t));
    const seg = c * (VIRIDIS_STOPS.length - 1);
    const i = Math.min(VIRIDIS_STOPS.length - 2, Math.floor(seg));
    const f = seg - i;
    const a = VIRIDIS_STOPS[i];
    const b = VIRIDIS_STOPS[i + 1];
    return [
      Math.round(a[0] + f * (b[0] - a[0])),
      Math.round(a[1] + f * (b[1] - a[1])),
      Math.round(a[2] + f * (b[2] - a[2])),
    ];
  }

  function critValFromObj(ev, crit) {
    if (crit === "c1") return ev.c1;
    if (crit === "c2") return ev.c2;
    return ev.c3;
  }

  function critNormMax(crit) {
    if (crit === "c1") return 1.92;
    if (crit === "c2") return 0.124;
    return 0.062;
  }

  function buildHeatmapBackdrop(pw, ph, crit) {
    const w = Math.max(80, Math.round(pw));
    const h = Math.max(80, Math.round(ph));
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const octx = off.getContext("2d");
    const img = octx.createImageData(w, h);
    const data = img.data;
    const vMax = critNormMax(crit);

    for (let py = 0; py < h; py++) {
      const TR = TR_MAX - (py / Math.max(1, h - 1)) * (TR_MAX - TR_MIN);
      for (let px = 0; px < w; px++) {
        const TE = TE_MIN + (px / Math.max(1, w - 1)) * (TE_MAX - TE_MIN);
        const idx = (py * w + px) * 4;
        if (TR < TE + 2.75) {
          const stripe = ((px + py) % 8) < 2 ? 214 : 228;
          data[idx] = stripe;
          data[idx + 1] = stripe + 4;
          data[idx + 2] = stripe + 10;
          data[idx + 3] = 255;
          continue;
        }
        const ev = evalCriteria(TE, TR);
        let tNorm = 0;
        if (crit === "c1") {
          tNorm = Number.isFinite(ev.c1) ? (ev.c1 - 1.0) / (vMax - 1.0) : 0;
        } else {
          tNorm = critValFromObj(ev, crit) / vMax;
        }
        const rgb = viridisRGB(Math.pow(Math.max(0, Math.min(1, tNorm)), 0.85));
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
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

  function formatCritVal(val, crit) {
    if (!Number.isFinite(val)) return "—";
    if (crit === "c1") return val.toFixed(3).replace(".", ",") + "×";
    if (crit === "c2") return val.toFixed(4).replace(".", ",") + " M₀";
    return val.toFixed(4).replace(".", ",") + " M₀/√s";
  }

  function initItem1dExplorer() {
    const root = document.getElementById("anim-1d");
    if (!root) return null;

    const state = {
      crit: "c3",
      teMin: 22,
      TE: 26,
      TR: 4000,
      scrubbing: false,
    };

    const cvMap = document.getElementById("cv-1d-map");
    const cvProfile = document.getElementById("cv-1d-profile");
    const cvCompare = document.getElementById("cv-1d-compare");
    const slTE = document.getElementById("d1-te");
    const slTR = document.getElementById("d1-tr");
    const btnSend = document.getElementById("d1-send-1b");
    const readout = document.getElementById("d1-readout");
    const banner = document.getElementById("d1-banner");
    const critBtns = Array.from(root.querySelectorAll(".d1-crit"));
    const teMinBtns = Array.from(root.querySelectorAll(".d1-temin"));
    const jumpBtns = Array.from(root.querySelectorAll(".d1-jump"));

    const caches = {
      c1: { pw: 0, ph: 0, canvas: null },
      c2: { pw: 0, ph: 0, canvas: null },
      c3: { pw: 0, ph: 0, canvas: null },
    };

    function critLabel(crit) {
      if (crit === "c1") return "C₁ = máx(SC/SB, SB/SC)";
      if (crit === "c2") return "C₂ = |SC − SB|";
      return "C₃ = |SC − SB|/√TR";
    }

    function updateBanner(ev) {
      const winner =
        Math.abs(ev.sc - ev.sb) < 0.002
          ? "empate (vale nulo SC ≈ SB)"
          : ev.sc > ev.sb
            ? "SC > SB (ramo DP / T₂)"
            : "SB > SC (2º máximo T₁)";
      const valStr = formatCritVal(critValFromObj(ev, state.crit), state.crit);
      const compilable = isCompilable(state.TE, state.TR, state.teMin);
      if (!compilable) {
        banner.innerHTML =
          `<strong>Fora da faixa compilável atual (T_E,mín = ${state.teMin} ms):</strong> em <code>(${state.TE}, ${state.TR}) ms</code> há sobreposição RF/gradiente ou <code>T_R &lt; T_E + ${compilerOffset(state.teMin)} ms</code>.`;
        banner.style.borderColor = "#b45309";
        banner.style.background = "#fffbeb";
        return;
      }
      banner.style.borderColor = "#d8e0e8";
      banner.style.background = "#f8fafc";

      const gOpt = OPTIMA[state.crit][state.teMin].global;
      const lOpt = OPTIMA[state.crit][state.teMin].local;
      const gVal = formatCritVal(critValFromObj(evalCriteria(gOpt.TE, gOpt.TR), state.crit), state.crit);
      const lVal = formatCritVal(critValFromObj(evalCriteria(lOpt.TE, lOpt.TR), state.crit), state.crit);
      const pageWarn = state.TE >= 22 && state.TR < 100
        ? " · <em>abaixo de TR = 100 ms da grade padrão, mas compilável até TE + 10,5 ms</em>"
        : "";
      banner.innerHTML =
        `<strong>${critLabel(state.crit)} = ${valStr}</strong> em <code>(${state.TE}, ${state.TR}) ms</code> · <strong>${winner}</strong>${pageWarn}. Ótimo global (<code>SC&gt;SB</code>): <code>${gOpt.label} = ${gVal}</code>; 2º máximo local (<code>SB&gt;SC</code>): <code>${lOpt.label} = ${lVal}</code>.`;
    }

    function renderMapCanvas() {
      const cssW = getInnerWidth(cvMap, 440);
      const { ctx, w, h } = setupCanvas(cvMap, cssW, 360);

      const px = 48;
      const py = 24;
      const pw = Math.max(170, w - px - 18);
      const ph = Math.max(160, h - py - 74);
      const toX = (TE) => px + ((TE - TE_MIN) / (TE_MAX - TE_MIN)) * pw;
      const toY = (TR) => py + ph - ((TR - TR_MIN) / (TR_MAX - TR_MIN)) * ph;

      const cache = caches[state.crit];
      if (!cache.canvas || cache.pw !== Math.round(pw) || cache.ph !== Math.round(ph)) {
        cache.pw = Math.round(pw);
        cache.ph = Math.round(ph);
        cache.canvas = buildHeatmapBackdrop(pw, ph, state.crit);
      }
      ctx.drawImage(cache.canvas, px, py, pw, ph);

      // Véu semi-opaco para TE < state.teMin (inacessível na sequência selecionada)
      if (state.teMin > 0) {
        const blockW = Math.max(0, toX(state.teMin) - px);
        ctx.save();
        ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
        ctx.fillRect(px, py, blockW, ph);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(px, py, blockW, ph);
        ctx.clip();
        for (let y = py - blockW; y < py + ph + blockW; y += 9) {
          ctx.moveTo(px, y);
          ctx.lineTo(px + blockW, y + blockW);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Grade sutil
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 0.7;
      for (const t of [40, 80, 120, 160]) {
        const x = toX(t);
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x, py + ph);
        ctx.stroke();
      }
      for (const r of [1000, 2000, 3000]) {
        const y = toY(r);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
      }

      // Linhas verticais de referência TE = 22 e TE = 6
      const drawVRef = (teVal, col, dash) => {
        const x = toX(teVal);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.3;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x, py + ph);
        ctx.stroke();
        ctx.restore();
      };
      drawVRef(22, "#f8fafc", [4, 3]);
      if (state.teMin <= 6) drawVRef(6, "#fbbf24", [2, 3]);

      // Curva do vale nulo (SC = SB) separando os dois máximos locais
      if (ISO_CURVE.length > 1) {
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ISO_CURVE.forEach((pt, i) => {
          const x = toX(pt.TE);
          const y = toY(pt.TR);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.6;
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

      // Marcadores dos ótimos (Global ★ e 2º Local ◆)
      const gOpt = OPTIMA[state.crit][state.teMin].global;
      const lOpt = OPTIMA[state.crit][state.teMin].local;

      const drawStar = (cx, cy, r, fill, stroke) => {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r : r * 0.45;
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          const x = cx + Math.cos(ang) * rad;
          const y = cy + Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      };

      const drawDiamond = (cx, cy, r, fill, stroke) => {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      };

      drawStar(toX(gOpt.TE), toY(gOpt.TR), 7.5, "#f43f5e", "#ffffff");
      drawDiamond(toX(lOpt.TE), toY(lOpt.TR), 6.2, "#38bdf8", "#0f172a");

      // Pílulas de região sem sobreposição
      const drawBadge = (txt, x, y, col) => {
        ctx.save();
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(txt).width;
        const clampedX = Math.max(px + tw / 2 + 6, Math.min(px + pw - tw / 2 - 6, x));
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.beginPath();
        ctx.roundRect(clampedX - tw / 2 - 5, y - 10, tw + 10, 14, 3);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(txt, clampedX, y);
        ctx.restore();
      };

      drawBadge("SC > SB (DP / T₂)", toX(132), toY(2750), "#7f1d1d");
      drawBadge("SB > SC (T₁)", toX(Math.max(26, state.teMin + 24)), toY(280), "#0c4a6e");
      drawBadge("TE≥" + state.teMin, toX(state.teMin) + 22, py + 14, "#1e293b");

      // Mira do cursor
      const mx = toX(state.TE);
      const my = toY(state.TR);
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(mx, py);
      ctx.lineTo(mx, py + ph);
      ctx.moveTo(px, my);
      ctx.lineTo(px + pw, my);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#c2185b";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 5.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Eixos e moldura
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#334155";
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const t of [0, 40, 80, 120, 160, 200]) {
        ctx.fillText(String(t), toX(t), py + ph + 5);
      }
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (const r of [50, 1000, 2000, 3000, 4000]) {
        ctx.fillText(String(r), px - 6, toY(r));
      }

      ctx.font = '600 10.5px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#0f172a";
      ctx.fillText("T_E (ms)", px + pw / 2, py + ph + 21);

      ctx.save();
      ctx.translate(13, py + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("T_R (ms)", 0, 0);
      ctx.restore();

      // Barra de legenda de cores (Viridis) no rodapé do mapa
      const barY = h - 22;
      const barW = Math.min(230, pw - 20);
      const barX = px + (pw - barW) / 2;
      for (let i = 0; i < barW; i++) {
        const rgb = viridisRGB(i / Math.max(1, barW - 1));
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(barX + i, barY, 1.5, 9);
      }
      ctx.strokeStyle = "#64748b";
      ctx.strokeRect(barX, barY, barW, 9);
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#334155";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(state.crit === "c1" ? "1,00×" : "0", barX - 6, barY + 4.5);
      ctx.textAlign = "left";
      ctx.fillText(formatCritVal(critNormMax(state.crit), state.crit), barX + barW + 6, barY + 4.5);
    }

    function renderProfileCanvas() {
      const cssW = getInnerWidth(cvProfile, 440);
      const { ctx, w, h } = setupCanvas(cvProfile, cssW, 360);

      const px = 54;
      const py = 28;
      const pw = Math.max(160, w - px - 18);
      const ph = Math.max(160, h - py - 68);
      const toX = (TR) => px + ((TR - TR_MIN) / (TR_MAX - TR_MIN)) * pw;

      const minTRc = Math.max(TR_MIN, state.TE + compilerOffset(state.teMin));
      const trNull = solveNullTR(state.TE);

      // Calcula perfil completo C_k(TR) em TE = state.TE para escalar eixo Y
      const samples = [];
      let yMaxData = state.crit === "c1" ? 1.25 : state.crit === "c2" ? 0.025 : 0.035;
      let peakSB = null;
      let peakSC = null;

      for (let TR = TR_MIN; TR <= TR_MAX; TR += 5) {
        if (TR < minTRc - 1e-6) continue;
        const ev = evalCriteria(state.TE, TR);
        const val = critValFromObj(ev, state.crit);
        if (!Number.isFinite(val)) continue;
        samples.push({ TR, val, sc: ev.sc, sb: ev.sb });
        if (val > yMaxData) yMaxData = val;
        if (ev.sb > ev.sc) {
          if (!peakSB || val > peakSB.val) peakSB = { TR, val };
        } else if (ev.sc > ev.sb) {
          if (!peakSC || val > peakSC.val) peakSC = { TR, val };
        }
      }

      const yMin = state.crit === "c1" ? 1.0 : 0.0;
      const yMax = state.crit === "c1"
        ? Math.max(1.25, Math.min(2.05, yMaxData * 1.1))
        : yMaxData * 1.14;
      const toY = (v) => py + ph - ((v - yMin) / Math.max(1e-9, yMax - yMin)) * ph;

      // Fundos de ramo (SB > SC à esquerda do nulo; SC > SB à direita)
      if (minTRc > TR_MIN) {
        ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
        ctx.fillRect(px, py, Math.max(0, toX(Math.min(TR_MAX, minTRc)) - px), ph);
      }
      if (trNull !== null && trNull > minTRc && trNull < TR_MAX) {
        const xStart = toX(Math.max(TR_MIN, minTRc));
        const xNull = toX(trNull);
        ctx.fillStyle = "rgba(14, 165, 233, 0.08)";
        ctx.fillRect(xStart, py, Math.max(0, xNull - xStart), ph);
        ctx.fillStyle = "rgba(194, 24, 91, 0.06)";
        ctx.fillRect(xNull, py, Math.max(0, px + pw - xNull), ph);
      } else {
        ctx.fillStyle = "rgba(194, 24, 91, 0.06)";
        ctx.fillRect(toX(minTRc), py, Math.max(0, px + pw - toX(minTRc)), ph);
      }

      // Grade horizontal
      ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
      ctx.lineWidth = 0.8;
      const nTicks = 4;
      for (let i = 0; i <= nTicks; i++) {
        const v = yMin + (i / nTicks) * (yMax - yMin);
        const y = toY(v);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#475569";
        ctx.font = '9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(state.crit === "c1" ? v.toFixed(2).replace(".", ",") + "×" : v.toFixed(3).replace(".", ","), px - 6, y);
      }

      // Curva segmentada por sinal (azul SB > SC, carmesim SC > SB)
      const drawSeg = (predicate, strokeCol) => {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        let open = false;
        for (const s of samples) {
          if (predicate(s)) {
            const x = toX(s.TR);
            const y = toY(s.val);
            if (!open) {
              ctx.moveTo(x, y);
              open = true;
            } else {
              ctx.lineTo(x, y);
            }
          } else {
            open = false;
          }
        }
        ctx.stroke();
        ctx.restore();
      };

      drawSeg((s) => s.sb >= s.sc, "#0284c7");
      drawSeg((s) => s.sc > s.sb, "#be185d");

      // Linha vertical do vale nulo TR_nulo(TE)
      if (trNull !== null && trNull >= TR_MIN && trNull <= TR_MAX) {
        const xNull = toX(trNull);
        ctx.save();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(xNull, py);
        ctx.lineTo(xNull, py + ph);
        ctx.stroke();
        ctx.restore();
      }

      // Linha vertical do TR atual e ponto
      const curEV = evalCriteria(state.TE, state.TR);
      const curVal = critValFromObj(curEV, state.crit);
      const xCur = toX(state.TR);
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(xCur, py);
      ctx.lineTo(xCur, py + ph);
      ctx.stroke();
      ctx.restore();
      if (Number.isFinite(curVal) && state.TR >= minTRc - 1e-6) {
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(xCur, toY(curVal), 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Marcadores dos dois máximos ao longo da fatia TE
      const drawPeakBadge = (pk, prefix, col, alignLeftEdge) => {
        if (!pk) return;
        const x = toX(pk.TR);
        const y = toY(pk.val);
        ctx.fillStyle = col;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const txt = `${prefix}: TR=${pk.TR} · ${formatCritVal(pk.val, state.crit)}`;
        ctx.save();
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(txt).width;
        const tx = Math.max(px + tw / 2 + 6, Math.min(px + pw - tw / 2 - 6, alignLeftEdge ? Math.max(x, px + tw / 2 + 6) : Math.min(x, px + pw - tw / 2 - 6)));
        const ty = Math.max(py + 16, y - 10);
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tx - tw / 2 - 5, ty - 11, tw + 10, 15, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(txt, tx, ty);
        ctx.restore();
      };

      drawPeakBadge(peakSC, "Máx SC>SB", "#9d174d", false);
      // Posiciona badge SB>SC mais baixo se estiver muito perto em altura de peakSC
      if (peakSB) {
        const yDiff = peakSC ? Math.abs(toY(peakSB.val) - toY(peakSC.val)) : 999;
        const xDiff = peakSC ? Math.abs(toX(peakSB.TR) - toX(peakSC.TR)) : 999;
        if (yDiff < 24 && xDiff < 170) {
          drawPeakBadge({ TR: peakSB.TR, val: Math.max(yMin, peakSB.val - (yMax - yMin) * 0.14) }, "Pico SB>SC", "#0369a1", true);
        } else {
          drawPeakBadge(peakSB, "Pico SB>SC", "#0369a1", true);
        }
      }

      if (trNull !== null && trNull >= TR_MIN && trNull <= TR_MAX) {
        const xNull = toX(trNull);
        ctx.save();
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        const nTxt = `Vale 0: ${Math.round(trNull)} ms`;
        const nW = ctx.measureText(nTxt).width;
        const nX = Math.max(px + nW / 2 + 4, Math.min(px + pw - nW / 2 - 4, xNull));
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.roundRect(nX - nW / 2 - 4, py + ph - 20, nW + 8, 14, 3);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(nTxt, nX, py + ph - 9);
        ctx.restore();
      }

      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      ctx.fillStyle = "#334155";
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const r of [50, 1000, 2000, 3000, 4000]) {
        ctx.fillText(String(r), toX(r), py + ph + 5);
      }
      ctx.font = '600 10.5px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#0f172a";
      ctx.fillText(`Perfil 1D em T_E = ${state.TE} ms ao longo de T_R (ms)`, px + pw / 2, py + ph + 23);

      // Legenda superior compacta
      ctx.font = '600 10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#0284c7";
      ctx.fillText("━ SB > SC (T₁)", px, py - 10);
      ctx.fillStyle = "#be185d";
      ctx.fillText("━ SC > SB (DP / T₂)", px + 110, py - 10);
    }

    function renderCompareCanvas() {
      const cssW = getInnerWidth(cvCompare, 900);
      const wide = cssW >= 620;
      const { ctx, w, h } = setupCanvas(cvCompare, cssW, wide ? 225 : 410);

      const leftRect = wide
        ? { x: 42, y: 30, w: Math.round(w * 0.45) - 48, h: h - 72 }
        : { x: 42, y: 30, w: w - 64, h: 145 };
      const rightRect = wide
        ? { x: Math.round(w * 0.54), y: 30, w: w - Math.round(w * 0.54) - 24, h: h - 72 }
        : { x: 52, y: 225, w: w - 74, h: 140 };

      // Painel esquerdo: Barras normalizadas (Global SC>SB vs 2º Local SB>SC nos 3 critérios em state.teMin)
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`Comparação dos 3 critérios em T_E,mín = ${state.teMin} ms (% do seu máx. global)`, leftRect.x, leftRect.y - 10);

      const crits = ["c1", "c2", "c3"];
      const labels = ["C₁ (Razão)", "C₂ (Dif. |Δ|)", "C₃ (CNR/√TR)"];
      const groupW = leftRect.w / 3;
      const barW = Math.min(28, groupW * 0.28);

      crits.forEach((ck, i) => {
        const opt = OPTIMA[ck][state.teMin];
        const vG = critValFromObj(evalCriteria(opt.global.TE, opt.global.TR), ck);
        const vL = critValFromObj(evalCriteria(opt.local.TE, opt.local.TR), ck);
        const gFrac = ck === "c1" ? 1.0 : 1.0;
        const lFrac = ck === "c1" ? (vL - 1.0) / (vG - 1.0) : vL / vG;

        const cx = leftRect.x + i * groupW + groupW / 2;
        const hG = gFrac * (leftRect.h - 20);
        const hL = Math.max(0.03, lFrac) * (leftRect.h - 20);

        const isSel = ck === state.crit;
        if (isSel) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.05)";
          ctx.fillRect(cx - groupW * 0.44, leftRect.y, groupW * 0.88, leftRect.h);
        }

        // Barra Global (SC>SB)
        ctx.fillStyle = "#be185d";
        ctx.fillRect(cx - barW - 3, leftRect.y + leftRect.h - hG, barW, hG);
        // Barra 2º Local (SB>SC)
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(cx + 3, leftRect.y + leftRect.h - hL, barW, hL);

        ctx.font = '700 9px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = "#881337";
        ctx.fillText(formatCritVal(vG, ck).replace(" M₀/√s", "").replace(" M₀", ""), cx - barW / 2 - 3, leftRect.y + leftRect.h - hG - 4);
        ctx.fillStyle = "#0369a1";
        ctx.fillText(formatCritVal(vL, ck).replace(" M₀/√s", "").replace(" M₀", ""), cx + barW / 2 + 3, leftRect.y + leftRect.h - hL - 4);

        ctx.fillStyle = isSel ? "#0f172a" : "#475569";
        ctx.font = (isSel ? "700" : "500") + ' 10px "IBM Plex Sans", sans-serif';
        ctx.fillText(labels[i], cx, leftRect.y + leftRect.h + 14);
      });

      ctx.strokeStyle = "#64748b";
      ctx.beginPath();
      ctx.moveTo(leftRect.x, leftRect.y + leftRect.h);
      ctx.lineTo(leftRect.x + leftRect.w, leftRect.y + leftRect.h);
      ctx.stroke();

      ctx.font = '600 9.5px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.fillStyle = "#be185d";
      ctx.fillText("■ Máx. global (SC > SB)", leftRect.x, leftRect.y + leftRect.h + 30);
      ctx.fillStyle = "#0284c7";
      ctx.fillText("■ 2º máx. local (SB > SC, T₁)", leftRect.x + 145, leftRect.y + leftRect.h + 30);

      // Painel direito: Ganho do 2º máximo local C3 (SB>SC) ao reduzir TE_min de 22 -> 0 ms
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText("Ganho da eficiência T₁ (C₃ em SB>SC) ao reduzir T_E,mín (22 → 0 ms)", rightRect.x, rightRect.y - 10);

      const toX2 = (te) => rightRect.x + ((22 - te) / 22) * rightRect.w;
      const toY2 = (pct) => rightRect.y + rightRect.h - ((pct - 40) / 78) * rightRect.h;

      ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
      ctx.lineWidth = 0.8;
      for (const p of [50, 75, 100]) {
        const y = toY2(p);
        ctx.beginPath();
        ctx.moveTo(rightRect.x, y);
        ctx.lineTo(rightRect.x + rightRect.w, y);
        ctx.stroke();
        ctx.fillStyle = "#475569";
        ctx.font = '9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(p + "%", rightRect.x - 6, y);
      }

      // Linha de referência 100% (ótimo global DP = 0.0618)
      ctx.save();
      ctx.strokeStyle = "#be185d";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(rightRect.x, toY2(100));
      ctx.lineTo(rightRect.x + rightRect.w, toY2(100));
      ctx.stroke();
      ctx.restore();

      // Curva SWEEP_CURVE
      ctx.strokeStyle = "#0284c7";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      SWEEP_CURVE.forEach((pt, i) => {
        const x = toX2(pt.teMin);
        const y = toY2(pt.pctGlobal);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Pontos notáveis (22, 6, 0 ms)
      [22, 6, 0].forEach((tKey) => {
        const pt = SWEEP_CURVE.find((p) => p.teMin === tKey);
        if (!pt) return;
        const x = toX2(pt.teMin);
        const y = toY2(pt.pctGlobal);
        const active = state.teMin === tKey;
        ctx.fillStyle = active ? "#c2185b" : "#0284c7";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, active ? 6.2 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = (active ? "700" : "600") + ' 9px "IBM Plex Mono", monospace';
        ctx.fillStyle = active ? "#9d174d" : "#0f172a";
        ctx.textAlign = tKey === 22 ? "left" : tKey === 0 ? "right" : "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(`${pt.pctGlobal.toFixed(1).replace(".", ",")}%`, x, y - 8);
      });

      ctx.strokeStyle = "#64748b";
      ctx.strokeRect(rightRect.x, rightRect.y, rightRect.w, rightRect.h);
      ctx.fillStyle = "#334155";
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      [22, 16, 10, 6, 0].forEach((t) => {
        ctx.fillText(t + " ms", toX2(t), rightRect.y + rightRect.h + 5);
      });
      ctx.font = '600 10px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#0f172a";
      ctx.fillText("T_E,mín (hardware mais rápido para a direita) · % de C₃ global DP", rightRect.x + rightRect.w / 2, rightRect.y + rightRect.h + 22);
    }

    function syncControlsUI() {
      slTE.min = String(state.teMin);
      slTE.value = String(state.TE);
      slTR.value = String(state.TR);
      critBtns.forEach((b) => b.classList.toggle("active", b.dataset.crit === state.crit));
      teMinBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.temin) === state.teMin));
    }

    function render() {
      const ev = evalCriteria(state.TE, state.TR);
      readout.textContent =
        `TE = ${state.TE} ms · TR = ${state.TR} ms · SC = ${ev.sc.toFixed(3)} · SB = ${ev.sb.toFixed(3)} · ` +
        `C₁ = ${formatCritVal(ev.c1, "c1")} · C₂ = ${formatCritVal(ev.c2, "c2")} · C₃ = ${formatCritVal(ev.c3, "c3")}`;
      updateBanner(ev);
      syncControlsUI();
      renderMapCanvas();
      renderProfileCanvas();
      renderCompareCanvas();
    }

    critBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.crit = b.dataset.crit;
        render();
      });
    });

    teMinBtns.forEach((b) => {
      b.addEventListener("click", () => {
        const newMin = Number(b.dataset.temin);
        state.teMin = newMin;
        state.TE = snapTE(state.TE, newMin);
        if (!isCompilable(state.TE, state.TR, newMin)) {
          state.TR = Math.max(state.TR, minValidTR(state.TE, newMin));
        }
        render();
      });
    });

    jumpBtns.forEach((b) => {
      b.addEventListener("click", () => {
        const target = OPTIMA[state.crit][state.teMin][b.dataset.jump === "local_t1" ? "local" : "global"];
        if (target) {
          state.TE = target.TE;
          state.TR = target.TR;
          render();
        }
      });
    });

    slTE.addEventListener("input", () => {
      state.TE = snapTE(Number(slTE.value), state.teMin);
      if (state.TR < state.TE + compilerOffset(state.teMin)) {
        state.TR = minValidTR(state.TE, state.teMin);
      }
      render();
    });

    slTR.addEventListener("input", () => {
      state.TR = snapTR(Number(slTR.value));
      render();
    });

    btnSend.addEventListener("click", () => {
      if (window.RMN_SEC1B && typeof window.RMN_SEC1B.inspect === "function") {
        window.RMN_SEC1B.inspect(Math.max(22, state.TE), Math.max(100, state.TR));
      }
    });

    function setFromMapPointer(evt) {
      const rect = cvMap.getBoundingClientRect();
      const px = 48;
      const py = 24;
      const pw = Math.max(170, rect.width - px - 18);
      const ph = Math.max(160, 360 - py - 74);
      const fx = Math.max(0, Math.min(1, (evt.clientX - rect.left - px) / pw));
      const fy = Math.max(0, Math.min(1, 1 - (evt.clientY - rect.top - py) / ph));
      const newTE = snapTE(TE_MIN + fx * (TE_MAX - TE_MIN), state.teMin);
      let newTR = snapTR(TR_MIN + fy * (TR_MAX - TR_MIN));
      if (newTR < newTE + compilerOffset(state.teMin)) {
        newTR = minValidTR(newTE, state.teMin);
      }
      state.TE = newTE;
      state.TR = newTR;
      render();
    }

    cvMap.addEventListener("pointerdown", (e) => {
      state.scrubbing = true;
      cvMap.setPointerCapture(e.pointerId);
      setFromMapPointer(e);
    });
    cvMap.addEventListener("pointermove", (e) => {
      if (state.scrubbing) setFromMapPointer(e);
    });
    cvMap.addEventListener("pointerup", () => {
      state.scrubbing = false;
    });
    cvMap.addEventListener("pointercancel", () => {
      state.scrubbing = false;
    });

    window.addEventListener("resize", render);
    render();
    return { render };
  }

  initItem1dExplorer();
})();
