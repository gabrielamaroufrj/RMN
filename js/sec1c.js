// FIW478 — Imagens por RMN (2026.2) · Item 1.c: Mapas 2D de S_SC/S_SB e S_SC - S_SB
// Reutiliza diretamente window.SeqEngine e window.MRISIM_DATA (tissues).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.tissues.tissues || !D.tissues.tissues.gm || !D.tissues.tissues.wm) {
    const el = document.getElementById("c1-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA.tissues ausente em sec1c.");
    return;
  }

  const GM = D.tissues.tissues.gm;
  const WM = D.tissues.tissues.wm;

  const TE_MIN = 0;
  const TE_MAX = 200;
  const TE_STEP = 2;
  const TR_MIN = 100;
  const TR_MAX = 4000;
  const TR_STEP = 10;

  function snapTE(v) {
    return Math.max(TE_MIN, Math.min(TE_MAX, Math.round(v / TE_STEP) * TE_STEP));
  }

  function snapTR(v) {
    return Math.max(TR_MIN, Math.min(TR_MAX, Math.round(v / TR_STEP) * TR_STEP));
  }

  function evalTissueFactors(t, TE, TR) {
    if (TR <= TE / 2) {
      return { dp: t.pd, f1: 0, e2: Math.exp(-TE / t.T2), sig: 0 };
    }
    const f1 = Math.max(0, 1 - 2 * Math.exp(-(TR - TE / 2) / t.T1) + Math.exp(-TR / t.T1));
    const e2 = Math.exp(-TE / t.T2);
    return { dp: t.pd, f1, e2, sig: t.pd * f1 * e2 };
  }

  function solveIsoCurve() {
    const pts = [];
    for (let TE = TE_MIN; TE <= 108; TE += 2) {
      let lo = Math.max(TR_MIN, TE + 0.5);
      let hi = 4500;
      const diffFn = (TR) =>
        evalTissueFactors(GM, TE, TR).sig - evalTissueFactors(WM, TE, TR).sig;
      if (diffFn(lo) <= 0 && diffFn(hi) >= 0) {
        for (let it = 0; it < 24; it++) {
          const mid = 0.5 * (lo + hi);
          if (diffFn(mid) < 0) lo = mid;
          else hi = mid;
        }
        pts.push({ TE, TR: 0.5 * (lo + hi) });
      }
    }
    return pts;
  }

  const ISO_CURVE = solveIsoCurve();

  // Paleta divergente suave: t in [-1, 1] -> azul (-1) | branco (#f8fafc, 0) | carmesim (+1)
  function divergeRGB(t) {
    const c = Math.max(-1, Math.min(1, t));
    const mid = [248, 250, 252];
    const target = c >= 0 ? [180, 24, 68] : [29, 79, 145];
    const a = Math.pow(Math.abs(c), 0.78);
    return [
      Math.round(mid[0] + a * (target[0] - mid[0])),
      Math.round(mid[1] + a * (target[1] - mid[1])),
      Math.round(mid[2] + a * (target[2] - mid[2])),
    ];
  }

  function buildHeatmapBackdrop(pw, ph, mode) {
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
        const idx = (py * w + px) * 4;
        if (TR <= TE) {
          // Região fisicamente inválida (TR <= TE) com leve listra cinza
          const stripe = ((px + py) % 8) < 2 ? 214 : 228;
          data[idx] = stripe;
          data[idx + 1] = stripe + 4;
          data[idx + 2] = stripe + 10;
          data[idx + 3] = 255;
          continue;
        }
        const sg = evalTissueFactors(GM, TE, TR).sig;
        const sw = evalTissueFactors(WM, TE, TR).sig;
        let tNorm = 0;
        if (mode === "ratio") {
          const r = sw > 1e-10 ? sg / sw : 2.0;
          if (r >= 1) tNorm = Math.min(1, Math.log(r) / Math.log(1.92));
          else tNorm = -Math.min(1, Math.log(1 / r) / Math.log(1 / 0.81));
        } else {
          const d = sg - sw;
          if (d >= 0) tNorm = Math.min(1, d / 0.1235);
          else tNorm = -Math.min(1, Math.abs(d) / 0.041);
        }
        const rgb = divergeRGB(tNorm);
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

  function initItem1cExplorer() {
    const root = document.getElementById("anim-1c");
    if (!root) return null;

    const state = {
      TE: 22,
      TR: 1050, // perto da transição exata SC = SB em TE=22 (TR=1055 ms)
      scrubbing: false,
    };

    const cvRatio = document.getElementById("cv-1c-ratio");
    const cvDiff = document.getElementById("cv-1c-diff");
    const cvDecomp = document.getElementById("cv-1c-decomp");
    const slTE = document.getElementById("c1-te");
    const slTR = document.getElementById("c1-tr");
    const btnSend = document.getElementById("c1-send-1b");
    const readout = document.getElementById("c1-readout");
    const banner = document.getElementById("c1-banner");
    const presetBtns = Array.from(root.querySelectorAll(".c1-preset"));

    const caches = {
      ratio: { pw: 0, ph: 0, canvas: null },
      diff: { pw: 0, ph: 0, canvas: null },
    };

    function updateBanner(gm, wm, ratio, diff) {
      const rStr = ratio.toFixed(3).replace(".", ",");
      const dStr = (diff >= 0 ? "+" : "−") + Math.abs(diff).toFixed(4).replace(".", ",");
      if (state.TR <= state.TE) {
        banner.innerHTML =
          `<strong>Região inválida (T_R ≤ T_E):</strong> o eco não cabe dentro do <code>T_R</code>. Aumente <code>T_R</code> acima de <code>${state.TE} ms</code>.`;
      } else if (Math.abs(diff) < 0.0025 || Math.abs(ratio - 1) < 0.008) {
        banner.innerHTML =
          `<strong>Curva de contraste nulo (SC ≈ SB):</strong> em <code>(T_E=${state.TE}, T_R=${state.TR}) ms</code>, <code>S_SC = ${gm.sig.toFixed(4)}</code> e <code>S_SB = ${wm.sig.toFixed(4)}</code> (<code>SC/SB = ${rStr}</code>, <code>Δ = ${dStr}</code>). A recuperação <code>T₁</code> mais rápida da SB equilibra a maior <code>DP</code> e <code>T₂</code> da SC.`;
      } else if (diff > 0) {
        banner.innerHTML =
          `<strong>Acima da curva · SC &gt; SB (<code>${rStr}×</code>, <code>Δ = ${dStr}</code>):</strong> com <code>T_R</code> longo e/ou <code>T_E</code> longo, dominam a maior <code>DP</code> (<code>0,85 vs 0,70</code>) e o maior <code>T₂</code> (<code>100 vs 80 ms</code>) da substância cinzenta${state.TE < 22 ? " (nota: abaixo de T_E,mín = 22 ms da página)" : ""}.`;
      } else {
        banner.innerHTML =
          `<strong>Abaixo da curva · SB &gt; SC (<code>${rStr}×</code>, <code>Δ = ${dStr}</code>):</strong> com <code>T_R</code> curto e <code>T_E</code> curto, vence a recuperação <code>T₁</code> mais rápida da substância branca (<code>850 vs 1300 ms</code>)${state.TE < 22 ? " (nota: abaixo de T_E,mín = 22 ms da página)" : ""}.`;
      }
    }

    function renderMapCanvas(cv, mode, gm, wm, ratio, diff) {
      const cssW = getInnerWidth(cv, 440);
      const { ctx, w, h } = setupCanvas(cv, cssW, 360);

      const px = 48;
      const py = 24;
      const pw = Math.max(170, w - px - 18);
      const ph = Math.max(160, h - py - 74);
      const toX = (TE) => px + ((TE - TE_MIN) / (TE_MAX - TE_MIN)) * pw;
      const toY = (TR) => py + ph - ((TR - TR_MIN) / (TR_MAX - TR_MIN)) * ph;

      const cache = caches[mode];
      if (!cache.canvas || cache.pw !== Math.round(pw) || cache.ph !== Math.round(ph)) {
        cache.pw = Math.round(pw);
        cache.ph = Math.round(ph);
        cache.canvas = buildHeatmapBackdrop(pw, ph, mode);
      }
      ctx.drawImage(cache.canvas, px, py, pw, ph);

      // Grade sutil
      ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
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

      // Linha TE_min = 22 ms da página spin_echo.json
      const xMinPage = toX(22);
      ctx.save();
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xMinPage, py);
      ctx.lineTo(xMinPage, py + ph);
      ctx.stroke();
      ctx.restore();

      // Curva exata de contraste nulo S_SC = S_SB
      if (ISO_CURVE.length > 1) {
        ctx.save();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2.2;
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

      // Rótulos limpos com pílula de contraste
      const drawBadge = (txt, x, y, col) => {
        ctx.save();
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = "rgba(255,255,255,0.84)";
        ctx.beginPath();
        ctx.roundRect(x - tw / 2 - 5, y - 10, tw + 10, 14, 3);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(txt, x, y);
        ctx.restore();
      };

      drawBadge(mode === "ratio" ? "SC > SB (até 1,92×)" : "SC > SB (pico +0,124)", toX(126), toY(3250), "#881337");
      drawBadge("SB > SC (T₁)", toX(36), toY(255), "#1e3a8a");
      drawBadge("TE≥22", xMinPage + 22, py + 15, "#334155");

      // Mira sincronizada
      const cx = toX(state.TE);
      const cy = toY(state.TR);
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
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
      ctx.arc(cx, cy, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Moldura e eixos
      ctx.strokeStyle = "#64748b";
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
      for (const t of [0, 40, 80, 120, 160, 200]) {
        ctx.fillText(String(t), toX(t), py + ph + 14);
      }
      ctx.fillStyle = "#334155";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText("TE (ms)", px + pw / 2, py + ph + 28);

      // Barra de cor horizontal abaixo do eixo X
      const barY = py + ph + 40;
      const barW = Math.min(200, pw - 20);
      const bx0 = Math.round(px + (pw - barW) / 2);
      for (let i = 0; i < barW; i++) {
        const u = -1 + (2 * i) / Math.max(1, barW - 1);
        const rgb = divergeRGB(u);
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(bx0 + i, barY, 1.5, 9);
      }
      ctx.strokeStyle = "#94a3b8";
      ctx.strokeRect(bx0, barY, barW, 9);
      ctx.fillStyle = "#1e3a8a";
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillText(mode === "ratio" ? "0,81×" : "−0,04", bx0 - 5, barY + 8);
      ctx.fillStyle = "#0f172a";
      ctx.textAlign = "center";
      ctx.fillText(mode === "ratio" ? "1,00 (nulo)" : "0 (nulo)", bx0 + barW / 2, barY + 20);
      ctx.fillStyle = "#881337";
      ctx.textAlign = "left";
      ctx.fillText(mode === "ratio" ? "1,92×" : "+0,12", bx0 + barW + 5, barY + 8);

      cv._geom = { px, py, pw, ph };
    }

    function renderDecomp(gm, wm, ratio, diff) {
      const cssW = getInnerWidth(cvDecomp, 920);
      const narrow = cssW < 680;
      const cssH = narrow ? 310 : 210;
      const { ctx, w, h } = setupCanvas(cvDecomp, cssW, cssH);

      const cols = narrow
        ? [
            { title: "1. DP (M₀)", g: gm.dp, w: wm.dp, fmt: (v) => v.toFixed(2), win: "SC (+21%)" },
            { title: "2. Fator T₁ f₁", g: gm.f1, w: wm.f1, fmt: (v) => (v * 100).toFixed(1) + "%", win: wm.f1 > gm.f1 ? "SB (+)" : "≈" },
            { title: "3. Decaim. T₂", g: gm.e2, w: wm.e2, fmt: (v) => (v * 100).toFixed(1) + "%", win: gm.e2 > wm.e2 ? "SC (+)" : "empate" },
            { title: "4. Sinal S", g: gm.sig, w: wm.sig, fmt: (v) => v.toFixed(4), win: diff > 0 ? "SC brilha +" : diff < 0 ? "SB brilha +" : "iguais" },
          ]
        : [
            { title: "1. Densidade DP (M₀)", g: gm.dp, w: wm.dp, fmt: (v) => v.toFixed(2), win: "SC (+21,4%)" },
            { title: "2. Recuperação T₁ f₁(TE,TR)", g: gm.f1, w: wm.f1, fmt: (v) => (v * 100).toFixed(1) + "%", win: wm.f1 > gm.f1 ? `SB +${((wm.f1 / Math.max(1e-6, gm.f1) - 1) * 100).toFixed(0)}%` : "empate" },
            { title: "3. Decaimento T₂ e^(−TE/T₂)", g: gm.e2, w: wm.e2, fmt: (v) => (v * 100).toFixed(1) + "%", win: state.TE === 0 ? "empate (TE=0)" : `SC +${((gm.e2 / wm.e2 - 1) * 100).toFixed(0)}%` },
            { title: "4. Sinal final S = DP·f₁·e₂", g: gm.sig, w: wm.sig, fmt: (v) => v.toFixed(4), win: `SC/SB = ${ratio.toFixed(3)}` },
          ];

      const nCol = narrow ? 2 : 4;
      const gap = 14;
      const cardW = (w - 28 - (nCol - 1) * gap) / nCol;
      const cardH = narrow ? 128 : h - 42;

      cols.forEach((col, i) => {
        const row = narrow ? Math.floor(i / 2) : 0;
        const cIdx = narrow ? i % 2 : i;
        const x = 14 + cIdx * (cardW + gap);
        const y = 14 + row * (cardH + 12);

        ctx.fillStyle = "#f8fafc";
        ctx.strokeStyle = i === 3 ? "#0e8a72" : "#cbd5e1";
        ctx.lineWidth = i === 3 ? 1.6 : 1;
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, cardH, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#0f172a";
        ctx.font = '700 10px "IBM Plex Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(col.title, x + 10, y + 18);

        const barAreaW = Math.max(40, cardW - 92);
        const drawBar = (lbl, val, color, yy) => {
          ctx.fillStyle = color;
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          ctx.textAlign = "left";
          ctx.fillText(lbl, x + 10, yy + 10);

          ctx.fillStyle = "#e2e8f0";
          ctx.fillRect(x + 32, yy, barAreaW, 13);
          ctx.fillStyle = color;
          ctx.fillRect(x + 32, yy, Math.max(0, Math.min(1, val)) * barAreaW, 13);

          ctx.fillStyle = "#334155";
          ctx.font = '600 9.5px "IBM Plex Mono", monospace';
          ctx.textAlign = "right";
          ctx.fillText(col.fmt(val), x + cardW - 10, yy + 10);
        };

        drawBar("SC", col.g, "#1d4f91", y + 32);
        drawBar("SB", col.w, "#c2185b", y + 54);

        ctx.fillStyle = "#475569";
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText("Vantagem: " + col.win, x + 10, y + Math.min(cardH - 12, 92));

        // Símbolos multiplicativos entre cards no modo largo
        if (!narrow && i < 3) {
          ctx.fillStyle = "#64748b";
          ctx.font = '700 14px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText(i === 2 ? "=" : "×", x + cardW + gap / 2, y + cardH / 2 + 4);
        }
      });

      if (!narrow) {
        ctx.fillStyle = "#475569";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(
          `Regra física: SB só supera SC quando a desvantagem em DP×T₂ é menor que a vantagem de recuperação T₁ (abaixo da curva SC = SB).`,
          w / 2,
          h - 10
        );
      }
    }

    function renderAll() {
      const gm = evalTissueFactors(GM, state.TE, state.TR);
      const wm = evalTissueFactors(WM, state.TE, state.TR);
      const ratio = wm.sig > 1e-12 ? gm.sig / wm.sig : 1.0;
      const diff = gm.sig - wm.sig;

      readout.textContent = `TE = ${state.TE} ms · TR = ${state.TR} ms · SC/SB = ${ratio.toFixed(3)} · Δ = ${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(4)}`;
      slTE.value = String(state.TE);
      slTR.value = String(state.TR);
      presetBtns.forEach((b) => {
        b.classList.toggle(
          "active",
          Number(b.dataset.te) === state.TE && Number(b.dataset.tr) === state.TR
        );
      });

      updateBanner(gm, wm, ratio, diff);
      renderMapCanvas(cvRatio, "ratio", gm, wm, ratio, diff);
      renderMapCanvas(cvDiff, "diff", gm, wm, ratio, diff);
      renderDecomp(gm, wm, ratio, diff);
    }

    function attachMapPointer(cv) {
      const scrub = (ev) => {
        const rect = cv.getBoundingClientRect();
        const g = cv._geom || { px: 48, py: 24, pw: rect.width - 66, ph: rect.height - 98 };
        const fx = Math.max(0, Math.min(1, (ev.clientX - rect.left - g.px) / Math.max(1, g.pw)));
        const fy = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top - g.py) / Math.max(1, g.ph)));
        state.TE = snapTE(TE_MIN + fx * (TE_MAX - TE_MIN));
        state.TR = snapTR(TR_MIN + fy * (TR_MAX - TR_MIN));
        renderAll();
      };
      cv.addEventListener("pointerdown", (ev) => {
        state.scrubbing = true;
        cv.setPointerCapture(ev.pointerId);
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
    attachMapPointer(cvRatio);
    attachMapPointer(cvDiff);

    slTE.addEventListener("input", () => {
      state.TE = snapTE(Number(slTE.value));
      renderAll();
    });
    slTR.addEventListener("input", () => {
      state.TR = snapTR(Number(slTR.value));
      renderAll();
    });
    presetBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.TE = Number(b.dataset.te);
        state.TR = Number(b.dataset.tr);
        renderAll();
      });
    });
    if (btnSend) {
      btnSend.addEventListener("click", () => {
        if (window.RMN_SEC1B && typeof window.RMN_SEC1B.inspect === "function") {
          window.RMN_SEC1B.inspect(Math.max(22, state.TE), state.TR);
        }
      });
    }

    renderAll();
    return { renderAll };
  }

  const ctrl1c = initItem1cExplorer();
  window.addEventListener("resize", () => {
    if (ctrl1c) ctrl1c.renderAll();
  });
})();
