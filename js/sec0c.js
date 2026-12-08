// FIW478 — Imagens por RMN (2026.2) · Item 0.c: Trajetória em k
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, square_air).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.sequences || !D.sequences.spin_echo || !D.phantoms || !D.phantoms.square_air) {
    const el = document.getElementById("c0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA ausente/desatualizado em sec0c.");
    return;
  }

  const N = 5;
  const NP = N * N;
  const HALF = (N - 1) / 2;
  const T_WINDOW = 46.0;
  const EPS = (22 * Math.PI) / 180;
  const ADC_TIMES = [31.7, 34.1, 36.5, 38.9, 41.3];

  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.square_air, N, TISSUES);
  const SEQ_DEF = D.sequences.spin_echo;
  const SCHED = E.compile(SEQ_DEF, E.paramDefaults(SEQ_DEF), "pt", N);
  const SIM = E.simulate(SCHED, PH.M0, { T1: PH.T1, T2: PH.T2 });

  const T_GRID = [];
  for (let t = 0; t <= T_WINDOW + 1e-9; t += 0.15) T_GRID.push(Number(t.toFixed(3)));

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

  function drawArrowHead(ctx, xTip, yTip, ux, uy, color, size) {
    const hl = size || 7;
    const hw = hl * 0.52;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(xTip, yTip);
    ctx.lineTo(xTip - ux * hl - uy * hw, yTip - uy * hl + ux * hw);
    ctx.lineTo(xTip - ux * hl + uy * hw, yTip - uy * hl - ux * hw);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawTagPill(ctx, text, x, y, color, align, fontSpec) {
    ctx.save();
    ctx.font = fontSpec || '600 10.5px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(text).width;
    const padX = 4;
    const boxH = 14;
    let bx = x - tw / 2 - padX;
    if (align === "left") bx = x - padX;
    else if (align === "right") bx = x - tw - padX;
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.beginPath();
    ctx.roundRect(bx, y - 10.5, tw + padX * 2, boxH, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = align || "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function fmtSignedNum(v, decimals) {
    const clean = Math.abs(v) < 0.0005 ? 0 : v;
    const s = Math.abs(clean).toFixed(decimals);
    if (clean === 0) return decimals === 0 ? "0" : "0." + "0".repeat(decimals);
    return (clean > 0 ? "+" : "−") + s;
  }

  function fmtSignedInt(v) {
    const r = Math.round(v);
    if (r === 0) return "0";
    return (r > 0 ? "+" : "−") + Math.abs(r);
  }

  function fmtDeg(mx, my) {
    if (Math.hypot(mx, my) < 0.02) return "—";
    let d = Math.round((Math.atan2(my, mx) * 180) / Math.PI);
    if (Math.abs(d) === 180) d = 180;
    if (Object.is(d, -0) || d === 0) return "0°";
    return (d > 0 ? "+" : "−") + Math.abs(d) + "°";
  }

  function trajAt(tRel, step) {
    if (tRel <= 7.0) return { kx: 0, ky: 0, phase: "rest90" };
    if (tRel <= 13.0) {
      const u = (tRel - 7.0) / 6.0;
      return { kx: 2.5 * u, ky: step * u, phase: "encode" };
    }
    if (tRel < 20.5) return { kx: 2.5, ky: step, phase: "pre180" };
    if (tRel <= 30.5) return { kx: -2.5, ky: -step, phase: "post180" };
    if (tRel <= 42.5) {
      const v = (tRel - 30.5) / 12.0;
      return { kx: -2.5 + 5.0 * v, ky: -step, phase: "readout" };
    }
    return { kx: 2.5, ky: -step, phase: "tail" };
  }

  function initItem0cAnim() {
    const root = document.getElementById("anim-0c");
    if (!root) return;

    const state = {
      shot: 0, // TR 1: G_pe = +2 -> ky = -2
      tRel: 36.5,
      playing: false,
      speed: 1,
      cellMode: "phase",
      lastTs: null,
      scrubbing: false,
    };

    const cvKspace = document.getElementById("cv-0c-kspace");
    const cvSpins = document.getElementById("cv-0c-spins");
    const cvDiagram = document.getElementById("cv-0c-diagram");
    const slider = document.getElementById("c0-slider");
    const btnPlay = document.getElementById("c0-play");
    const btnReset = document.getElementById("c0-reset");
    const selShot = document.getElementById("c0-shot");
    const selMode = document.getElementById("c0-mode");
    const readoutT = document.getElementById("c0-t-readout");
    const banner = document.getElementById("c0-banner");
    const jumpBtns = Array.from(root.querySelectorAll(".c0-jump"));

    function stageInfo(tRel, step) {
      const kyAcq = -step;
      const gStr = fmtSignedInt(step);
      const kyStr = fmtSignedInt(kyAcq);
      if (tRel < 2.0) {
        return {
          short: "repouso (0, 0)",
          html: `<strong>Antes do pulso de 90° (0–2 ms):</strong> spins em equilíbrio longitudinal (<code>M = M_z</code>) e marcador na origem <code>(0, 0)</code> do espaço k.`,
        };
      }
      if (tRel < 7.0) {
        return {
          short: "pulso de 90° em (0, 0)",
          html: `<strong>Pulso de 90° em torno de y (2–7 ms):</strong> tomba <code>M_z</code> para <code>+x</code> em fase uniforme; como não há gradientes ligados, o marcador permanece em <code>(0, 0)</code>.`,
        };
      }
      if (tRel <= 13.0) {
        return {
          short: "pré-fase + G_pe",
          html: `<strong>Pré-fase G_fe + codificação G_pe (7–13 ms):</strong> <code>G_fe</code> desloca <code>Δkₓ = +2,5</code> e <code>G_pe = ${gStr}</code> desloca <code>Δk_y = ${gStr}</code> ao mesmo tempo — levando o cursor em diagonal até <code>(+2,5, ${gStr})</code>.`,
        };
      }
      if (tRel < 18.0) {
        return {
          short: "espera pré-180°",
          html: `<strong>Intervalo livre pré-180° (13–18 ms):</strong> gradientes desligados; o marcador aguarda estacionado em <code>(+2,5, ${gStr})</code> antes da inversão de fase.`,
        };
      }
      if (tRel < 20.5) {
        return {
          short: "pulso de 180° (1ª metade)",
          html: `<strong>Primeira metade do pulso de 180° em torno de x (18–20,5 ms):</strong> as setas giram em direção ao eixo <code>x</code> antes de cruzar a reflexão central em <code>20,5 ms</code>.`,
        };
      }
      if (tRel <= 23.0) {
        return {
          short: "180°: reflexão k → −k",
          html: `<strong>Reflexão do 180° em t = 20,5 ms (18–23 ms):</strong> a rotação em torno de <code>x</code> reflete <code>M_y → −M_y</code> (<code>φ → −φ</code>), espelhando o marcador pela origem: <code>(+2,5, ${gStr}) → (−2,5, ${kyStr})</code>!`,
        };
      }
      if (tRel < 30.5) {
        return {
          short: "pré-leitura pós-180°",
          html: `<strong>Intervalo pós-180° (23–30,5 ms):</strong> com <code>G_pe</code> encerrado antes do <code>180°</code>, a coordenada vertical já está travada na linha <code>k_y = ${kyStr}</code>, aguardando a leitura.`,
        };
      }
      if (tRel <= 42.5) {
        return {
          short: `leitura em k_y = ${kyStr}`,
          html: `<strong>Leitura G_fe + ADC (30,5–42,5 ms):</strong> área total <code>+5</code> em <code>x</code> varre <code>kₓ</code> de <code>−2,5</code> a <code>+2,5</code> sobre <code>k_y = ${kyStr}</code>, adquirindo as 5 amostras em <code>kₓ = −2, −1, 0, +1, +2</code> (eco central em <code>TE = 32 ms</code>).`,
        };
      }
      return {
        short: "fim da leitura",
        html: `<strong>Após a leitura (42,5–46 ms):</strong> a linha <code>k_y = ${kyStr}</code> está completa em <code>(+2,5, ${kyStr})</code>; ao final do TR (<code>2000 ms</code>), o spoiler zera <code>M⊥</code> e reinicia em <code>(0, 0)</code>.`,
      };
    }

    function drawSphere(ctx, cx, cy, R, mx, my, mz, m0, m0max, highlightBorder) {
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

      if (highlightBorder) {
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = highlightBorder;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(cx - c / 2 + 2, cy - c / 2 + 2, c - 4, c - 4, 4);
        ctx.stroke();
        ctx.restore();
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

    function renderKspace(idx, step, stInfo) {
      const boxW = getInnerWidth(cvKspace, 380);
      const side = Math.min(boxW, 404);
      const padLeft = 32;
      const padRight = 18;
      const padTop = 18;
      const padBottom = 26;
      const grid = side - padLeft - padRight;
      const c = grid / N;
      const telemetryH = 66;
      const W = side;
      const H = Math.round(padTop + grid + padBottom + telemetryH);
      const { ctx, w } = setupCanvas(cvKspace, W, H);

      const px = (kx) => padLeft + (kx + N / 2) * c;
      const py = (ky) => padTop + (N / 2 - ky) * c;

      // Fundo da grade e amostras já adquiridas no simulador
      ctx.fillStyle = "#eff2f6";
      ctx.fillRect(padLeft, padTop, grid, grid);

      let lastSample = null;
      for (const s of SIM.samples) {
        if (s.idx <= idx) {
          const mag = Math.hypot(s.re, s.im);
          const a = Math.sqrt(Math.min(1, mag / SIM.Smax));
          ctx.fillStyle = mixColor(Math.atan2(s.im, s.re), a);
          ctx.fillRect(px(s.kx - 0.5), py(s.ky + 0.5), c, c);
          lastSample = s;
        }
      }

      // Grades do espaço k
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      for (let q = 0; q <= N; q++) {
        ctx.beginPath();
        ctx.moveTo(padLeft + q * c, padTop);
        ctx.lineTo(padLeft + q * c, padTop + grid);
        ctx.moveTo(padLeft, padTop + q * c);
        ctx.lineTo(padLeft + grid, padTop + q * c);
        ctx.stroke();
      }

      // Eixos centrais pontilhados (kx=0, ky=0)
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(px(0), padTop);
      ctx.lineTo(px(0), padTop + grid);
      ctx.moveTo(padLeft, py(0));
      ctx.lineTo(padLeft + grid, py(0));
      ctx.stroke();
      ctx.restore();

      // Rótulos de eixo
      ctx.font = '11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let v = -HALF; v <= HALF; v++) {
        const lbl = v > 0 ? `+${v}` : String(v);
        ctx.fillText(lbl, px(v), padTop + grid + 13);
        ctx.fillText(lbl, padLeft - 14, py(v));
      }
      ctx.font = 'italic 11.5px "IBM Plex Sans", sans-serif';
      ctx.fillText("kₓ", padLeft + grid + 9, padTop + grid + 13);
      ctx.fillText("k_y", padLeft - 14, padTop + 5);

      // Trajetória colorida da repetição atual até state.tRel
      if (state.tRel > 7.0) {
        const encFrac = Math.min(1, (state.tRel - 7.0) / 6.0);
        const kxE = 2.5 * encFrac;
        const kyE = step * encFrac;

        // Decomposição ortogonal: G_fe (+2.5 em x) + G_pe (step em y)
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#2b5aa8";
        ctx.beginPath();
        ctx.moveTo(px(0), py(0));
        ctx.lineTo(px(kxE), py(0));
        ctx.stroke();

        if (step !== 0) {
          ctx.strokeStyle = "#d4701c";
          ctx.beginPath();
          ctx.moveTo(px(kxE), py(0));
          ctx.lineTo(px(kxE), py(kyE));
          ctx.stroke();
        }
        ctx.restore();

        // Trajetória resultante diagonal (ou horizontal em TR 3)
        drawArrow(
          ctx,
          px(0),
          py(0),
          px(kxE),
          py(kyE),
          "#1d4f91",
          2.4,
          "rgba(255,255,255,0.8)"
        );

        if (state.tRel >= 12.8) {
          const yOff = step >= 0 ? py(0) + 14 : py(0) - 7;
          drawTagPill(ctx, "Δkₓ=+2,5", px(1.25), yOff, "#2b5aa8", "center");
          if (step !== 0) {
            drawTagPill(
              ctx,
              `Δk_y=${fmtSignedInt(step)}`,
              px(2.5) - 6,
              py(step * 0.5) + 3,
              "#c45d0c",
              "right"
            );
          }
        }
      }

      // Salto do pulso de 180° pela origem (k -> -k)
      if (state.tRel >= 20.5) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#c2185b";
        ctx.lineWidth = 2.0;
        if (step === 0) {
          ctx.beginPath();
          ctx.moveTo(px(2.5), py(0));
          ctx.quadraticCurveTo(px(0), py(0.56), px(-2.5), py(0));
          ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(py(0) - py(0.56), px(-2.5) - px(0));
          drawArrowHead(ctx, px(-2.5), py(0), Math.cos(ang), Math.sin(ang), "#c2185b", 7);
          drawTagPill(ctx, "180°: k → −k", px(0), py(0.58), "#c2185b", "center");
        } else {
          ctx.beginPath();
          ctx.moveTo(px(2.5), py(step));
          ctx.lineTo(px(-2.5), py(-step));
          ctx.stroke();
          ctx.setLineDash([]);
          const dx = px(-2.5) - px(2.5);
          const dy = py(-step) - py(step);
          const len = Math.hypot(dx, dy);
          drawArrowHead(ctx, px(-2.5), py(-step), dx / len, dy / len, "#c2185b", 7.5);
          drawTagPill(
            ctx,
            "180°: k → −k",
            px(-1.1),
            step > 0 ? py(0.45) : py(-0.58),
            "#c2185b",
            "center"
          );
        }
        // Destaca a origem como centro de reflexão
        ctx.strokeStyle = "#c2185b";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px(0), py(0), 3.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Varredura de leitura (G_fe de -2.5 a +2.5 em ky = -step)
      if (state.tRel > 30.5) {
        const kyAcq = -step;
        const kxRo = state.tRel <= 42.5 ? -2.5 + 5.0 * ((state.tRel - 30.5) / 12.0) : 2.5;
        drawArrow(
          ctx,
          px(-2.5),
          py(kyAcq),
          px(kxRo),
          py(kyAcq),
          "#2b5aa8",
          2.6,
          "rgba(255,255,255,0.85)"
        );

        // Pontos de amostragem ADC nesta repetição
        for (let j = 0; j < ADC_TIMES.length; j++) {
          if (state.tRel >= ADC_TIMES[j] - 1e-6) {
            const kSample = j - HALF;
            const isCenter = kSample === 0;
            ctx.fillStyle = isCenter ? "#ffffff" : "#1d4f91";
            ctx.strokeStyle = isCenter ? "#1d4f91" : "#ffffff";
            ctx.lineWidth = isCenter ? 2.2 : 1.3;
            ctx.beginPath();
            ctx.arc(px(kSample), py(kyAcq), isCenter ? 4.3 : 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // Marcador atual k(t)
      const pos = trajAt(state.tRel, step);
      ctx.fillStyle = "#c2185b";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px(pos.kx), py(pos.ky), 5.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Telemetria no rodapé do painel
      const ty0 = padTop + grid + padBottom + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 360 ? '600 11px "IBM Plex Mono", monospace' : '600 11.8px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(
        `k(t) = (${fmtSignedNum(pos.kx, 2)}, ${fmtSignedNum(pos.ky, 2)}) · ${stInfo.short}`,
        16,
        ty0 + 9
      );

      ctx.font = w < 360 ? '11px "IBM Plex Mono", monospace' : '11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#1d4f91";
      if (lastSample) {
        const magNorm = (Math.hypot(lastSample.re, lastSample.im) / SIM.Smax).toFixed(3);
        let phDeg = Math.round((Math.atan2(lastSample.im, lastSample.re) * 180) / Math.PI);
        if (Math.abs(phDeg) === 180) phDeg = 180;
        if (Object.is(phDeg, -0)) phDeg = 0;
        ctx.fillText(
          `último: S(${lastSample.kx}, ${lastSample.ky}) = ${magNorm} ∠ ${phDeg}°`,
          16,
          ty0 + 33
        );
      } else {
        ctx.fillStyle = "#526074";
        ctx.fillText("último: aguardando 1ª leitura (31,7 ms)", 16, ty0 + 33);
      }
    }

    function renderSpins(idx, step) {
      const boxW = getInnerWidth(cvSpins, 380);
      const side = Math.min(boxW, 404);
      const padLeft = 24;
      const padRight = 18;
      const padTop = 18;
      const padBottom = 26;
      const cell = (side - padLeft - padRight) / N;
      const telemetryH = 66;
      const W = side;
      const H = Math.round(padTop + cell * N + padBottom + telemetryH);
      const { ctx, w } = setupCanvas(cvSpins, W, H);
      const m0max = Math.max(...PH.M0);

      // Eixos x e y
      ctx.font = '11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let v = -HALF; v <= HALF; v++) {
        ctx.fillText(String(v), padLeft + (v + HALF + 0.5) * cell, padTop + N * cell + 13);
        ctx.fillText(String(v), padLeft / 2, padTop + (HALF - v + 0.5) * cell);
      }
      ctx.font = 'italic 11.5px "IBM Plex Sans", sans-serif';
      ctx.fillText("x", padLeft + N * cell + 8, padTop + N * cell + 13);
      ctx.fillText("y", padLeft / 2, padTop + 5);

      for (let p = 0; p < NP; p++) {
        const j = p % N;
        const l = Math.floor(p / N);
        const hi = p === 7 || p === 17 ? (state.tRel >= 20.5 ? "#c2185b" : "#1d4f91") : null;
        drawSphere(
          ctx,
          padLeft + (j + 0.5) * cell,
          padTop + (l + 0.5) * cell,
          0.4 * cell,
          SIM.Mx[idx * NP + p],
          SIM.My[idx * NP + p],
          SIM.Mz[idx * NP + p],
          PH.M0[p],
          m0max,
          hi
        );
      }

      // Fases na coluna x = 0 (sondas y = +1 e y = -1)
      const phTop = fmtDeg(SIM.Mx[idx * NP + 7], SIM.My[idx * NP + 7]);
      const phBot = fmtDeg(SIM.Mx[idx * NP + 17], SIM.My[idx * NP + 17]);
      const gStr = fmtSignedInt(step);
      const kyStr = fmtSignedInt(-step);

      const ty0 = padTop + cell * N + padBottom + 10;
      ctx.fillStyle = "#eff2f6";
      ctx.beginPath();
      ctx.roundRect(8, ty0 - 8, w - 16, 56, 6);
      ctx.fill();

      ctx.font = w < 360 ? '600 10.8px "IBM Plex Mono", monospace' : '600 11.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`x=0 (só G_pe): φ(0,+1)=${phTop} · φ(0,−1)=${phBot}`, 16, ty0 + 9);

      ctx.font = w < 360 ? '10.8px "IBM Plex Mono", monospace' : '11.5px "IBM Plex Mono", monospace';
      if (state.tRel < 7.0) {
        ctx.fillStyle = "#526074";
        ctx.fillText("Sem gradiente em x=0: fase ainda neutra", 16, ty0 + 33);
      } else if (state.tRel < 20.5) {
        ctx.fillStyle = "#1d4f91";
        ctx.fillText(`G_pe = ${gStr} impôs k_y = ${gStr} (pré-180°)`, 16, ty0 + 33);
      } else {
        ctx.fillStyle = "#c2185b";
        ctx.fillText(`180° refletiu M_y → −M_y ⇒ k_y = ${kyStr}`, 16, ty0 + 33);
      }
    }

    function renderDiagram(T0, step) {
      const boxW = getInnerWidth(cvDiagram, 720);
      const { ctx, w, h } = setupCanvas(cvDiagram, boxW, 256);

      const padL = 58;
      const padR = 16;
      const padT = 16;
      const padB = 26;
      const pw = Math.max(180, w - padL - padR);
      const toX = (t) => padL + (t / T_WINDOW) * pw;

      const yRF = padT + 26;
      const yGfe = padT + 74;
      const yGpe = padT + 130;
      const ySig = h - padB;
      const sigH = 42;

      // Eixos de trilha
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (const y of [yRF, yGfe, yGpe, ySig]) {
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + pw, y);
        ctx.stroke();
      }

      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#334155";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("RF", padL - 10, yRF);
      ctx.fillText("G_fe", padL - 10, yGfe - 6);
      ctx.fillText("G_pe", padL - 10, yGpe);
      ctx.fillText("|S(t)|", padL - 10, ySig - sigH * 0.5);

      // Pulsos RF
      function drawSinc(tc, dur, amp, lbl) {
        const x0 = toX(tc - dur / 2);
        const x1 = toX(tc + dur / 2);
        ctx.strokeStyle = "#2e7d2a";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let k = 0; k <= 60; k++) {
          const u = -1 + (2 * k) / 60;
          const x = u * 2.5;
          const s = Math.abs(x) < 1e-6 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
          const ap = Math.pow(Math.cos((Math.PI * u) / 2), 0.6);
          const px = x0 + ((u + 1) / 2) * (x1 - x0);
          const py = yRF - amp * s * ap;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#2e7d2a";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(lbl, toX(tc), yRF - amp - 3);
      }
      drawSinc(4.5, 5.0, 17, "90°");
      drawSinc(20.5, 5.0, 22, "180°");

      // Gradiente G_fe
      function drawGfe(t0, t1, hBox, lbl) {
        const x0 = toX(t0);
        const bw = toX(t1) - x0;
        ctx.fillStyle = "#2b5aa8";
        ctx.fillRect(x0, yGfe - hBox, bw, hBox);
        ctx.font = '600 11px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = "#2b5aa8";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(lbl, x0 + bw / 2, yGfe - hBox - 4);
      }
      drawGfe(7.0, 13.0, 20, "pré-fase (+N/2)");
      drawGfe(30.5, 42.5, 20, "leitura (+N)");

      // Gradiente G_pe com escada fantasma (5 valores) + passo ativo sólido
      const gx0 = toX(7.0);
      const gw = toX(13.0) - gx0;
      const gpeUnit = 9.5;
      ctx.save();
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = "rgba(212, 112, 28, 0.35)";
      ctx.lineWidth = 1;
      for (const sVal of [2, 1, -1, -2]) {
        const gh = sVal * gpeUnit;
        const topY = gh >= 0 ? yGpe - gh : yGpe;
        ctx.strokeRect(gx0, topY, gw, Math.abs(gh));
      }
      ctx.restore();

      if (step !== 0) {
        const gh = step * gpeUnit;
        const topY = gh > 0 ? yGpe - gh : yGpe;
        ctx.fillStyle = "rgba(212, 112, 28, 0.85)";
        ctx.fillRect(gx0, topY, gw, Math.abs(gh));
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#c45d0c";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        const lblY = step > 0 ? yGpe - Math.abs(gh) - 4 : yGpe + Math.abs(gh) + 12;
        ctx.fillText(`G_pe=${fmtSignedInt(step)}`, gx0 + gw / 2, lblY);
      } else {
        ctx.strokeStyle = "#d4701c";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(gx0, yGpe);
        ctx.lineTo(gx0 + gw, yGpe);
        ctx.stroke();
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#c45d0c";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText("G_pe=0", gx0 + gw / 2, yGpe - 5);
      }

      // Guia de TE e marca de reflexão 180°
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#2e7d2a";
      ctx.beginPath();
      ctx.moveTo(toX(20.5), padT + 4);
      ctx.lineTo(toX(20.5), ySig);
      ctx.stroke();

      ctx.strokeStyle = "#1a9e2a";
      ctx.beginPath();
      ctx.moveTo(toX(36.5), padT + 4);
      ctx.lineTo(toX(36.5), ySig + 3);
      ctx.stroke();
      ctx.restore();

      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#1a9e2a";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("TE = 32 ms", toX(36.5), ySig + 15);

      // Curva |S(t)| da repetição selecionada
      const yS = (v) => ySig - Math.min(1.02, v / SIM.Smax) * sigH;
      ctx.fillStyle = "rgba(43, 90, 168, 0.14)";
      ctx.beginPath();
      ctx.moveTo(toX(30.5), ySig);
      for (const t of T_GRID) {
        if (t < 30.5 || t > 42.5) continue;
        const i = E.indexAt(SIM, T0 + t);
        ctx.lineTo(toX(t), yS(Math.hypot(SIM.sRe[i], SIM.sIm[i])));
      }
      ctx.lineTo(toX(42.5), ySig);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#1f4e9a";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      T_GRID.forEach((t, k) => {
        const i = E.indexAt(SIM, T0 + t);
        const pyS = yS(Math.hypot(SIM.sRe[i], SIM.sIm[i]));
        if (k === 0) ctx.moveTo(toX(t), pyS);
        else ctx.lineTo(toX(t), pyS);
      });
      ctx.stroke();

      // Marcas das 5 amostras ADC na curva |S(t)|
      for (const tAd of ADC_TIMES) {
        const iAd = E.indexAt(SIM, T0 + tAd);
        const vAd = Math.hypot(SIM.sRe[iAd], SIM.sIm[iAd]);
        ctx.fillStyle = state.tRel >= tAd - 1e-6 ? "#1d4f91" : "#94a3b8";
        ctx.beginPath();
        ctx.arc(toX(tAd), yS(vAd), 2.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Eixo X
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (const tk of [0, 7, 13, 20.5, 30.5, 42.5]) {
        ctx.fillText(String(tk), toX(tk), ySig + 15);
      }
      ctx.textAlign = "right";
      ctx.fillText("ms", padL + pw, ySig + 15);

      // Cursor vertical
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(toX(state.tRel), padT);
      ctx.lineTo(toX(state.tRel), ySig + 2);
      ctx.stroke();
    }

    function renderAll() {
      const sh = SCHED.shots[state.shot];
      const T0 = sh.T0;
      const step = sh.ctx.step;
      const idx = E.indexAt(SIM, T0 + state.tRel);
      const stInfo = stageInfo(state.tRel, step);

      readoutT.textContent = `TR ${state.shot + 1} · t = ${state.tRel.toFixed(1)} ms`;
      slider.value = state.tRel.toFixed(1);
      banner.innerHTML = stInfo.html;

      jumpBtns.forEach((b) => {
        b.classList.toggle("active", Math.abs(state.tRel - Number(b.dataset.t)) < 0.25);
      });

      renderKspace(idx, step, stInfo);
      renderSpins(idx, step);
      renderDiagram(T0, step);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnReset.addEventListener("click", () => {
      state.tRel = 0.0;
      setPlaying(true);
      renderAll();
    });
    slider.addEventListener("input", () => {
      setPlaying(false);
      state.tRel = Number(slider.value);
      renderAll();
    });
    selShot.addEventListener("change", () => {
      state.shot = Number(selShot.value);
      renderAll();
    });
    selMode.addEventListener("change", () => {
      state.cellMode = selMode.value;
      renderAll();
    });
    root.querySelectorAll(".c0-speed").forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        root.querySelectorAll(".c0-speed").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    jumpBtns.forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.tRel = Number(b.dataset.t);
        renderAll();
      });
    });

    function scrubFromPointer(ev) {
      const rect = cvDiagram.getBoundingClientRect();
      const padL = 58;
      const padR = 16;
      const pw = Math.max(180, rect.width - padL - padR);
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / pw));
      state.tRel = Number((frac * T_WINDOW).toFixed(2));
      renderAll();
    }

    cvDiagram.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvDiagram.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvDiagram.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvDiagram.addEventListener("pointerup", () => { state.scrubbing = false; });
    cvDiagram.addEventListener("pointercancel", () => { state.scrubbing = false; });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.tRel = (state.tRel + dt * state.speed * 7.5) % T_WINDOW;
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

  const ctrl0c = initItem0cAnim();
  window.addEventListener("resize", () => {
    if (ctrl0c) ctrl0c.renderAll();
  });
})();
