// FIW478 — Imagens por RMN (2026.2) · Item 0.a: Defasagem e relaxação
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, square_air).

(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  if (!E || !D || !D.tissues || !D.sequences || !D.sequences.spin_echo || !D.phantoms || !D.phantoms.square_air) {
    ["pix-banner", "grid-banner"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML =
          '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
        el.style.borderColor = "#c2185b";
        el.style.background = "#fff3f6";
      }
    });
    console.error("SeqEngine ou MRISIM_DATA ausente/desatualizado em sec0a.");
    return;
  }

  const N = 5;
  const NP = N * N;
  const HALF = (N - 1) / 2;
  const T_WINDOW = 46.0; // janela ativa da 3a repetição (0 a 46 ms)
  const EPS = (22 * Math.PI) / 180; // elevação da esfera 3D idêntica ao lab_page_template_v1.html

  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.square_air, N, TISSUES);
  const SEQ_DEF = D.sequences.spin_echo;
  const PARAMS = E.paramDefaults(SEQ_DEF);
  const SCHED = E.compile(SEQ_DEF, PARAMS, "pt", N);
  const SHOT2_T0 = SCHED.shots[2].T0; // 3a repetição: G_pe = 0 -> k_y = 0

  // Pré-simula os 3 regimes físicos no motor oficial do Prof. Bruno
  const SIMS = {
    tissue: E.simulate(SCHED, PH.M0, { T1: PH.T1, T2: PH.T2 }),
    t2inf_1300: E.simulate(SCHED, PH.M0, { T1: 1300, T2: Infinity }),
    t2inf_80: E.simulate(SCHED, PH.M0, { T1: 80, T2: Infinity }),
  };

  // Valor de referência |S| e |M_perp| logo após o pulso de 90° (t_rel = 7.0 ms)
  const REF = {};
  for (const key of Object.keys(SIMS)) {
    const sim = SIMS[key];
    const i7 = E.indexAt(sim, SHOT2_T0 + 7.0);
    const s7 = Math.hypot(sim.sRe[i7], sim.sIm[i7]);
    const m7 = Math.hypot(sim.Mx[i7 * NP + 12], sim.My[i7 * NP + 12]);
    REF[key] = { i7, s7, m7 };
  }

  // Índices pré-amostrados na janela [0, 46] ms para curvas rápidas e suaves
  function buildSampleGrid(step) {
    const arr = [];
    for (let t = 0; t <= T_WINDOW + 1e-9; t += step) arr.push(Number(t.toFixed(3)));
    return arr;
  }
  const T_GRID = buildSampleGrid(0.15);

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

  // Fase analítica exata a partir de kx(t) para evitar ruído de sinal ±π em valores próximos de 0
  function exactPhaseFromKx(kx, x, tRel) {
    if (tRel < 4.5 - 1e-6) return null;
    const raw = (-2 * Math.PI * kx * x) / N;
    // Normaliza em [-pi, pi] preservando o sinal correto antes e depois do 180°
    let phi = ((raw + Math.PI) % (2 * Math.PI));
    if (phi < 0) phi += 2 * Math.PI;
    phi -= Math.PI;
    // Em ±pi exatos, usa o sinal físico da rampa: pré-180° (-x: +pi, +x: -pi), pós-180° inverte
    if (Math.abs(Math.abs(raw) - Math.PI) < 1e-6) {
      return raw >= 0 ? Math.PI : -Math.PI;
    }
    return phi;
  }

  function formatPhasePi(phi) {
    if (phi === null) return "indef. (M⊥ = 0)";
    const k = phi / Math.PI;
    if (Math.abs(k) < 0.02) return "0 rad (0°)";
    if (Math.abs(k - 1) < 0.02) return "+π rad (+180°)";
    if (Math.abs(k + 1) < 0.02) return "−π rad (−180°)";
    const deg = Math.round((phi * 180) / Math.PI);
    const sign = k > 0 ? "+" : "−";
    return `${sign}${Math.abs(k).toFixed(2)}π (${deg > 0 ? "+" : ""}${deg}°)`;
  }

  function gradStateLabel(tRel) {
    if (tRel < 2.0) return "Repouso (M = M_z)";
    if (tRel < 7.0) return "Pulso RF 90° (eixo y)";
    if (tRel <= 13.0) return "G_fe pré-fase LIGADO";
    if (tRel < 18.0) return "Intervalo livre (G = 0)";
    if (tRel <= 23.0) return "Pulso RF 180° (eixo x)";
    if (tRel < 30.5) return "Intervalo livre (G = 0)";
    if (tRel <= 42.5) return Math.abs(tRel - 36.5) < 0.35 ? "G_fe leitura · ECO em TE!" : "G_fe leitura LIGADO";
    return "Pós-leitura (G = 0)";
  }

  // =====================================================================
  // ANIMAÇÃO 1: 1 ÚNICO PIXEL (Módulo vs. Fase de M_perp)
  // =====================================================================
  function initSinglePixelAnim() {
    const root = document.getElementById("anim-pixel");
    if (!root) return;

    const state = {
      tRel: 13.0,
      playing: false,
      speed: 1,
      colX: 1,         // -1, 0, +1 (linha central y = 0 -> pixels 11, 12, 13)
      regime: "tissue",
      lastTs: null,
      scrubbing: false,
    };

    const cvPlane = document.getElementById("cv-pix-plane");
    const cvCharts = document.getElementById("cv-pix-charts");
    const slider = document.getElementById("pix-slider");
    const btnPlay = document.getElementById("pix-play");
    const btnReset = document.getElementById("pix-reset");
    const selRegime = document.getElementById("pix-regime");
    const selCol = document.getElementById("pix-col");
    const readoutTime = document.getElementById("pix-time");
    const readoutMod = document.getElementById("pix-val-mod");
    const readoutRatio = document.getElementById("pix-val-ratio");
    const readoutPhase = document.getElementById("pix-val-phase");
    const readoutGrad = document.getElementById("pix-val-grad");
    const banner = document.getElementById("pix-banner");

    function getPixelIndex() {
      return 2 * N + (state.colX + HALF); // row=2 (y=0)
    }

    function updateBanner() {
      const t = state.tRel;
      if (t < 7.0) {
        banner.innerHTML = "<strong>Pulso de 90°:</strong> tomba a magnetização para o eixo +x, criando <code>M⊥</code> com fase inicial <code>0 rad</code>.";
      } else if (t <= 13.0) {
        if (state.colX === 0) {
          banner.innerHTML = "<strong>G_fe pré-fase ligado (x = 0):</strong> como o pixel está no centro (<code>x = 0</code>), o gradiente não altera sua fase (<code>φ = 0</code>).";
        } else {
          banner.innerHTML = `<strong>G_fe pré-fase ligado (x = ${state.colX > 0 ? "+1" : "−1"}):</strong> a seta gira continuamente no plano transversal (cor muda), enquanto o círculo tracejado mostra que <code>|M⊥|</code> não sofre queda abrupta pelo gradiente.`;
        }
      } else if (t < 18.0) {
        banner.innerHTML = "<strong>Gradiente desligado:</strong> sem gradiente, a fase fica travada no valor acumulado (<code>±π rad</code> = ciano); apenas a relaxação lenta <code>T₂</code> reduz o módulo (ou fica plano em <code>T₂ = ∞</code>).";
      } else if (t <= 23.0) {
        banner.innerHTML = "<strong>Pulso de 180° (eixo x):</strong> espelha <code>M_y → −M_y</code>, invertendo o sinal da fase acumulada (<code>k → −k</code>) para preparar o eco.";
      } else if (t <= 42.5) {
        if (Math.abs(t - 36.5) < 0.45) {
          banner.innerHTML = "<strong>Centro do eco (t = 36,5 ms, TE = 32 ms):</strong> o gradiente de leitura zera a fase acumulada (<code>φ = 0</code>, vermelho), alinhando o pixel com o eixo +x!";
        } else {
          banner.innerHTML = "<strong>G_fe leitura ligado:</strong> a fase percorre uma rampa linear de volta a <code>0</code> em <code>TE</code> e continua além de <code>TE</code>, sempre sem alterar o módulo por ação do gradiente.";
        }
      } else {
        banner.innerHTML = "<strong>Fim da janela de leitura:</strong> observe nos dois gráficos à direita que as rampas acontecem exclusivamente na curva da <strong>fase</strong>, nunca na do <strong>módulo</strong>.";
      }
    }

    function renderPlane() {
      const sim = SIMS[state.regime];
      const ref = REF[state.regime];
      const idx = E.indexAt(sim, SHOT2_T0 + state.tRel);
      const p = getPixelIndex();
      const mx = sim.Mx[idx * NP + p];
      const my = sim.My[idx * NP + p];
      const mt = Math.hypot(mx, my);
      const m0max = Math.max(...PH.M0);
      const kx = sim.kxM[idx];
      const phi = exactPhaseFromKx(kx, state.colX, state.tRel);

      const boxW = getInnerWidth(cvPlane, 260);
      const side = Math.min(boxW, 270);
      const { ctx, w, h } = setupCanvas(cvPlane, side, side);

      const cx = w / 2;
      const cy = h / 2;
      const cellS = w * 0.86;
      const R = cellS * 0.40;

      // Célula colorida exatamente como "intensidade + fase" do MRIsim
      ctx.fillStyle = "#f4f6fa";
      ctx.beginPath();
      ctx.roundRect(cx - cellS / 2, cy - cellS / 2, cellS, cellS, 10);
      ctx.fill();

      const alpha = 0.5 * Math.sqrt(Math.min(1, mt / m0max));
      if (alpha > 0.01 && phi !== null) {
        ctx.fillStyle = mixColor(phi, alpha);
        ctx.beginPath();
        ctx.roundRect(cx - cellS / 2, cy - cellS / 2, cellS, cellS, 10);
        ctx.fill();
      }
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Eixos Mx e My
      ctx.strokeStyle = "rgba(19, 27, 38, 0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - R * 1.12, cy);
      ctx.lineTo(cx + R * 1.12, cy);
      ctx.moveTo(cx, cy - R * 1.12);
      ctx.lineTo(cx, cy + R * 1.12);
      ctx.stroke();

      // Círculo de referência |M_perp(7 ms)| (sem decaimento T2)
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(19, 27, 38, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Setor angular de fase
      if (phi !== null && Math.abs(phi) > 0.03 && mt > 0.01) {
        const rNorm = (mt / ref.m7) * R;
        ctx.save();
        ctx.fillStyle = "rgba(29, 79, 145, 0.14)";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        // Canvas tem eixo y para baixo, portanto My > 0 vai para cima (-phi)
        ctx.arc(cx, cy, Math.max(18, rNorm * 0.55), 0, -phi, phi > 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Vetor M_perp
      if (mt > 0.005) {
        const scale = R / ref.m7;
        drawArrow(ctx, cx, cy, cx + mx * scale, cy - my * scale, "#d62828", 2.8, "rgba(255,255,255,0.75)");
      }

      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#334155";
      ctx.textAlign = "right";
      ctx.fillText("+Mx", cx + R * 1.14, cy - 6);
      ctx.textAlign = "left";
      ctx.fillText("+My", cx + 6, cy - R * 1.02);

      // Leituras numéricas
      readoutMod.textContent = mt.toFixed(4);
      readoutRatio.textContent = `${((mt / ref.m7) * 100).toFixed(1)}%`;
      readoutPhase.textContent = formatPhasePi(phi);
      readoutGrad.textContent = gradStateLabel(state.tRel);
    }

    function renderCharts() {
      const sim = SIMS[state.regime];
      const simInf = SIMS.t2inf_1300;
      const ref = REF[state.regime];
      const p = getPixelIndex();

      const boxW = getInnerWidth(cvCharts, 520);
      const { ctx, w, h } = setupCanvas(cvCharts, boxW, 366);

      const padL = 56, padR = 16, padT = 44, padB = 28;
      const gap = 38;
      const pw = w - padL - padR;
      const ch = (h - padT - padB - gap) / 2;
      const yTop1 = padT;
      const yTop2 = padT + ch + gap;
      const toX = (t) => padL + (t / T_WINDOW) * pw;

      // Faixas dos eventos compartilhadas nos dois gráficos
      const bands = [
        { t0: 2.0, t1: 7.0, col: "rgba(46, 125, 42, 0.10)", lbl: "90°" },
        { t0: 7.0, t1: 13.0, col: "rgba(43, 90, 168, 0.13)", lbl: "Gfe pré" },
        { t0: 18.0, t1: 23.0, col: "rgba(46, 125, 42, 0.10)", lbl: "180°" },
        { t0: 30.5, t1: 42.5, col: "rgba(43, 90, 168, 0.13)", lbl: "Gfe leitura" },
      ];
      for (const b of bands) {
        const x0 = toX(b.t0), bw = toX(b.t1) - x0;
        ctx.fillStyle = b.col;
        ctx.fillRect(x0, yTop1, bw, ch);
        ctx.fillRect(x0, yTop2, bw, ch);
        ctx.font = '600 11px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = "#475569";
        ctx.textAlign = "center";
        ctx.fillText(b.lbl, x0 + bw / 2, 14);
      }

      // Linha TE em 36.5 ms (rótulo posicionado no intervalo entre os gráficos)
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#1a9e2a";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(toX(36.5), yTop1);
      ctx.lineTo(toX(36.5), yTop1 + ch);
      ctx.moveTo(toX(36.5), yTop2);
      ctx.lineTo(toX(36.5), yTop2 + ch);
      ctx.stroke();
      ctx.restore();
      ctx.font = '700 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#1a9e2a";
      ctx.textAlign = "center";
      ctx.fillText("TE = 32 ms", toX(36.5), yTop1 + ch + 13);

      // ---- Gráfico 1: Módulo |M_perp(t)| / M_0(90°)
      const toY1 = (v) => yTop1 + (1 - Math.min(1.1, Math.max(0, v)) / 1.1) * ch;
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yTop1);
      ctx.lineTo(padL, yTop1 + ch);
      ctx.lineTo(padL + pw, yTop1 + ch);
      ctx.stroke();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "right";
      ctx.fillText("100%", padL - 6, toY1(1.0) + 4);
      ctx.fillText("50%", padL - 6, toY1(0.5) + 4);
      ctx.fillText("0%", padL - 6, toY1(0.0) + 4);

      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.fillText("Módulo |M⊥(t)| — o gradiente Gfe não altera o módulo", padL, yTop1 - 9);

      // Referência tracejada T2 = inf (quando em modo tecido)
      if (state.regime === "tissue") {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        T_GRID.forEach((t, k) => {
          const idx = E.indexAt(simInf, SHOT2_T0 + t);
          const v = Math.hypot(simInf.Mx[idx * NP + p], simInf.My[idx * NP + p]) / REF.t2inf_1300.m7;
          if (k === 0) ctx.moveTo(toX(t), toY1(v));
          else ctx.lineTo(toX(t), toY1(v));
        });
        ctx.stroke();
        ctx.restore();
      }

      // Curva principal de módulo
      ctx.strokeStyle = "#1d4f91";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      T_GRID.forEach((t, k) => {
        const idx = E.indexAt(sim, SHOT2_T0 + t);
        const v = Math.hypot(sim.Mx[idx * NP + p], sim.My[idx * NP + p]) / ref.m7;
        if (k === 0) ctx.moveTo(toX(t), toY1(v));
        else ctx.lineTo(toX(t), toY1(v));
      });
      ctx.stroke();

      // Ponto atual no gráfico 1
      const iCur = E.indexAt(sim, SHOT2_T0 + state.tRel);
      const mCur = Math.hypot(sim.Mx[iCur * NP + p], sim.My[iCur * NP + p]) / ref.m7;
      ctx.fillStyle = "#c2185b";
      ctx.beginPath();
      ctx.arc(toX(state.tRel), toY1(mCur), 4.5, 0, Math.PI * 2);
      ctx.fill();

      // ---- Gráfico 2: Fase arg(M_perp(t)) em [-pi, pi]
      const toY2 = (phi) => yTop2 + ((Math.PI - phi) / (2 * Math.PI)) * ch;
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yTop2);
      ctx.lineTo(padL, yTop2 + ch);
      ctx.lineTo(padL + pw, yTop2 + ch);
      ctx.stroke();

      // Linha zero na fase
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.moveTo(padL, toY2(0));
      ctx.lineTo(padL + pw, toY2(0));
      ctx.stroke();
      ctx.restore();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "right";
      ctx.fillText("+π", padL - 6, toY2(Math.PI) + 4);
      ctx.fillText("0", padL - 6, toY2(0) + 4);
      ctx.fillText("−π", padL - 6, toY2(-Math.PI) + 4);

      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.fillText("Fase arg(M⊥) — varia apenas sob Gfe ou no 180°", padL, yTop2 - 8);

      // Curva da fase segmentada no salto de 180° (t = 20.5 ms)
      ctx.strokeStyle = "#d4701c";
      ctx.lineWidth = 2.4;
      let started = false;
      let prevPhi = null;
      ctx.beginPath();
      for (const t of T_GRID) {
        const idx = E.indexAt(sim, SHOT2_T0 + t);
        const phi = exactPhaseFromKx(sim.kxM[idx], state.colX, t);
        if (phi === null) continue;
        if (!started || (prevPhi !== null && Math.abs(phi - prevPhi) > 2.2)) {
          if (started) ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(toX(t), toY2(phi));
          started = true;
        } else {
          ctx.lineTo(toX(t), toY2(phi));
        }
        prevPhi = phi;
      }
      if (started) ctx.stroke();

      // Marca explícita da inversão de fase pelo 180°
      if (state.colX !== 0) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "#2e7d2a";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(toX(20.5), toY2(-Math.PI));
        ctx.lineTo(toX(20.5), toY2(Math.PI));
        ctx.stroke();
        ctx.restore();
      }

      const phiCur = exactPhaseFromKx(sim.kxM[iCur], state.colX, state.tRel);
      if (phiCur !== null) {
        ctx.fillStyle = "#c2185b";
        ctx.beginPath();
        ctx.arc(toX(state.tRel), toY2(phiCur), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Eixo X e cursor vertical contínuo
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      for (const tk of [0, 7, 13, 20.5, 30.5, 36.5, 42.5]) {
        ctx.fillText(`${tk}`, toX(tk), yTop2 + ch + 16);
      }
      ctx.textAlign = "right";
      ctx.fillText("ms", padL + pw, yTop2 + ch + 16);

      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(toX(state.tRel), yTop1);
      ctx.lineTo(toX(state.tRel), yTop2 + ch);
      ctx.stroke();
    }

    function renderAll() {
      readoutTime.textContent = `t = ${state.tRel.toFixed(1)} ms`;
      slider.value = state.tRel.toFixed(1);
      updateBanner();
      renderPlane();
      renderCharts();
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnReset.addEventListener("click", () => {
      state.tRel = 7.0;
      setPlaying(true);
      renderAll();
    });
    slider.addEventListener("input", () => {
      setPlaying(false);
      state.tRel = Number(slider.value);
      renderAll();
    });
    selRegime.addEventListener("change", () => {
      state.regime = selRegime.value;
      renderAll();
    });
    selCol.addEventListener("change", () => {
      state.colX = Number(selCol.value);
      renderAll();
    });
    root.querySelectorAll(".pix-speed").forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        root.querySelectorAll(".pix-speed").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    root.querySelectorAll(".pix-jump").forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.tRel = Number(b.dataset.t);
        renderAll();
      });
    });

    // Scrubbing direto no gráfico temporal
    function scrubFromPointer(ev) {
      const rect = cvCharts.getBoundingClientRect();
      const padL = 56, padR = 16;
      const pw = rect.width - padL - padR;
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / Math.max(1, pw)));
      state.tRel = frac * T_WINDOW;
      renderAll();
    }
    cvCharts.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvCharts.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvCharts.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvCharts.addEventListener("pointerup", () => { state.scrubbing = false; });
    cvCharts.addEventListener("pointercancel", () => { state.scrubbing = false; });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.tRel += dt * 4.8 * state.speed;
          if (state.tRel > T_WINDOW) state.tRel = 4.5;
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
      setRegimeAndJump(regime, tRel) {
        setPlaying(false);
        state.regime = regime;
        selRegime.value = regime;
        state.tRel = tRel;
        renderAll();
      },
      renderAll,
    };
  }

  // =====================================================================
  // ANIMAÇÃO 2: MATRIZ 5x5 ORIGINAL + SOMA FASORIAL + DIAGRAMA
  // =====================================================================
  function initMatrixGridAnim() {
    const root = document.getElementById("anim-grid");
    if (!root) return;

    const state = {
      tRel: 13.0,
      playing: false,
      speed: 1,
      regime: "tissue",
      cellMode: "phase",
      lastTs: null,
      scrubbing: false,
    };

    const cvMatrix = document.getElementById("cv-grid-matrix");
    const cvPhasor = document.getElementById("cv-grid-phasor");
    const cvDiagram = document.getElementById("cv-grid-diagram");
    const slider = document.getElementById("grid-slider");
    const btnPlay = document.getElementById("grid-play");
    const btnReset = document.getElementById("grid-reset");
    const selRegime = document.getElementById("grid-regime");
    const selMode = document.getElementById("grid-mode");
    const readoutTime = document.getElementById("grid-time");
    const banner = document.getElementById("grid-banner");

    function updateBanner(sim, idx, ref) {
      const t = state.tRel;
      const sig = Math.hypot(sim.sRe[idx], sim.sIm[idx]);
      const ratio = sig / ref.s7;
      if (t < 7.0) {
        banner.innerHTML = `<strong>Pulso de 90°:</strong> os 9 pixels ativos do quadrado 3×3 tombam juntos para +x. <span>|S| = ${sig.toFixed(2)} (${(ratio * 100).toFixed(0)}%)</span>`;
      } else if (t <= 13.0) {
        if (Math.abs(t - 13.0) < 0.45) {
          banner.innerHTML = `<strong>Fim da pré-fase G_fe (t = 13 ms):</strong> colunas <code>x = −1</code> (+π) e <code>x = +1</code> (−π) ficaram em oposição (ciano) → interferência reduz <strong>|S| para ${(ratio * 100).toFixed(1)}% (~1/3)</strong>.`;
        } else {
          banner.innerHTML = `<strong>G_fe pré-fase LIGADO:</strong> as colunas laterais acumulam fases opostas até ±π radianos. <span>|S| / S₀ = ${(ratio * 100).toFixed(1)}%</span>`;
        }
      } else if (t < 18.0) {
        banner.innerHTML = `<strong>Espera antes do 180°:</strong> as colunas continuam defasadas em ±π (ciano vs. vermelho) e <code>|S|</code> permanece ≈ 1/3. <span>|S| / S₀ = ${(ratio * 100).toFixed(1)}%</span>`;
      } else if (t <= 23.0) {
        banner.innerHTML = `<strong>Pulso de 180° (eixo x):</strong> inverte as fases acumuladas (<code>k_x: +2,5 → −2,5</code>) mantendo as posições prontas para refocalizar no gradiente de leitura.`;
      } else if (t < 30.5) {
        banner.innerHTML = `<strong>A caminho da leitura:</strong> fases invertidas (<code>x = −1</code> agora está atrasado em −π, <code>x = +1</code> adiantado em +π). <span>|S| / S₀ = ${(ratio * 100).toFixed(1)}%</span>`;
      } else if (t <= 42.5) {
        if (Math.abs(t - 36.5) < 0.45) {
          banner.innerHTML = `<strong>ECO MÁXIMO em TE (t = 36,5 ms):</strong> o G_fe de leitura anulou as diferenças de fase — as 3 colunas voltam a ficar vermelhas (0 rad) e <strong>|S| = ${sig.toFixed(2)} (${(ratio * 100).toFixed(1)}% do inicial)</strong>.`;
        } else if (t < 36.5) {
          banner.innerHTML = `<strong>G_fe leitura (refocalizando):</strong> o gradiente desfaz a defasagem entre colunas e os vetores convergem para +x. <span>|S| / S₀ = ${(ratio * 100).toFixed(1)}%</span>`;
        } else {
          banner.innerHTML = `<strong>G_fe leitura (pós-eco):</strong> após cruzar k_x = 0 em TE, o gradiente volta a defasar as colunas até ±π. <span>|S| / S₀ = ${(ratio * 100).toFixed(1)}%</span>`;
        }
      } else {
        banner.innerHTML = `<strong>Fim da leitura:</strong> toda a sequência mostra que a queda de G_fe é reversível pelo 180°, enquanto a perda por T₂ (quando finita) é irreversível.`;
      }
    }

    // Réplica fiel da drawSphere do código original do Prof. Bruno (lab_page_template_v1.html)
    function drawProfessorSphere(ctx, cx, cy, R, mx, my, mz, m0, m0max) {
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

      // Eixo z tracejado
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      const [zx0, zy0] = proj(0, 0, -1);
      const [zx1, zy1] = proj(0, 0, 1);
      ctx.moveTo(zx0, zy0);
      ctx.lineTo(zx1, zy1);
      ctx.stroke();

      // Equador: metade traseira tracejada, frontal sólida
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(cx, cy, R, R * se, 0, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, R, R * se, 0, 0, Math.PI);
      ctx.stroke();

      // Vetores M (vermelho) e projeções M_perp, M_z (azul)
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

    function renderMatrix(sim, idx) {
      const boxW = getInnerWidth(cvMatrix, 380);
      const side = Math.min(boxW, 420);
      const padLeft = 26;
      const padTop = 26; // espaço para rótulos de fase das 3 colunas
      const padBottom = 22;
      const cell = (side - padLeft - 8) / N;
      const W = side;
      const H = Math.round(padTop + cell * N + padBottom);
      const { ctx } = setupCanvas(cvMatrix, W, H);
      const m0max = Math.max(...PH.M0);
      const kx = sim.kxM[idx];

      // Rótulos de fase acima das 3 colunas ativas (x = -1, 0, +1)
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const xCol of [-1, 0, 1]) {
        const colIdx = xCol + HALF;
        const xc = padLeft + (colIdx + 0.5) * cell;
        const phi = exactPhaseFromKx(kx, xCol, state.tRel);
        let txt = "0";
        if (phi !== null) {
          const k = phi / Math.PI;
          txt = Math.abs(k) < 0.03 ? "0" : (Math.abs(k - 1) < 0.03 ? "+π" : (Math.abs(k + 1) < 0.03 ? "−π" : `${k > 0 ? "+" : "−"}${Math.abs(k).toFixed(2)}π`));
        } else {
          txt = "M⊥=0";
        }
        ctx.fillStyle = Math.abs(phi || 0) > 0.2 ? "#1d4f91" : "#c2185b";
        ctx.fillText(`φ=${txt}`, xc, padTop * 0.45);
      }

      // Eixos x e y idênticos ao original (-2 .. +2)
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      for (let v = -HALF; v <= HALF; v++) {
        ctx.fillText(String(v), padLeft + (v + HALF + 0.5) * cell, padTop + N * cell + padBottom / 2);
        ctx.fillText(String(v), padLeft / 2, padTop + (HALF - v + 0.5) * cell);
      }
      ctx.font = 'italic 12px "IBM Plex Sans", sans-serif';
      ctx.fillText("x", W - 8, padTop + N * cell + padBottom / 2);
      ctx.fillText("y", padLeft / 2, padTop + 6);

      // Matriz 5x5
      for (let p = 0; p < NP; p++) {
        const j = p % N;
        const l = Math.floor(p / N);
        const cx = padLeft + (j + 0.5) * cell;
        const cy = padTop + (l + 0.5) * cell;
        const mx = sim.Mx[idx * NP + p];
        const my = sim.My[idx * NP + p];
        const mz = sim.Mz[idx * NP + p];
        drawProfessorSphere(ctx, cx, cy, 0.4 * cell, mx, my, mz, PH.M0[p], m0max);
      }
    }

    function renderPhasor(sim, idx, ref) {
      const boxW = getInnerWidth(cvPhasor, 340);
      const { ctx, w, h } = setupCanvas(cvPhasor, boxW, Math.min(360, Math.max(290, boxW * 0.88)));

      const meterH = 66;
      const planeH = h - meterH;
      const cx = w * 0.5;
      const cy = planeH * 0.50;
      const Rmax = Math.min(w * 0.41, planeH * 0.42);
      const scale = Rmax / ref.s7;

      // Soma vetorial das 3 colunas ativas (cada coluna tem 3 pixels: y = -1, 0, +1)
      const colVecs = [-1, 0, 1].map((xVal) => {
        let sx = 0, sy = 0;
        const colIdx = xVal + HALF;
        for (let row = 1; row <= 3; row++) {
          const p = row * N + colIdx;
          sx += sim.Mx[idx * NP + p];
          sy += sim.My[idx * NP + p];
        }
        return { xVal, sx, sy, col: xVal === 0 ? "#d62828" : "#0891b2" };
      });

      // Eixos e círculos de referência (100% e 1/3)
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - Rmax * 1.08, cy);
      ctx.lineTo(cx + Rmax * 1.08, cy);
      ctx.moveTo(cx, cy - Rmax * 1.08);
      ctx.lineTo(cx, cy + Rmax * 1.08);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(cx, cy, Rmax, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#2b5aa8";
      ctx.beginPath();
      ctx.arc(cx, cy, Rmax / 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "left";
      ctx.fillText("100%", cx + Rmax * 0.73, cy - Rmax * 0.72);
      ctx.fillStyle = "#2b5aa8";
      ctx.fillText("1/3", cx + (Rmax / 3) * 0.74, cy + (Rmax / 3) * 0.85);

      // Cadeia ponta-com-cauda C_{-1} -> C_0 -> C_{+1}
      let curX = cx;
      let curY = cy;
      const yOffsets = [-11, -4, 3];
      colVecs.forEach((cv, k) => {
        const nx = curX + cv.sx * scale;
        const ny = curY - cv.sy * scale;
        const yOff = yOffsets[k];
        drawArrow(ctx, curX, curY + yOff, nx, ny + yOff, cv.col, 2.2, "rgba(255,255,255,0.85)");
        curX = nx;
        curY = ny;
      });

      // Vetor resultante S = C_{-1} + C_0 + C_{+1}
      const sRe = sim.sRe[idx];
      const sIm = sim.sIm[idx];
      const sMag = Math.hypot(sRe, sIm);
      if (sMag > 0.02) {
        const sOff = Math.abs(sIm) < 0.1 * sMag ? 11 : 0;
        drawArrow(ctx, cx, cy + sOff, cx + sRe * scale, cy - sIm * scale + sOff, "#131b26", 3.2, "rgba(255,255,255,0.8)");
      }

      // Legenda concisa no topo do painel fasorial
      ctx.font = '500 11.5px "IBM Plex Sans", sans-serif';
      ctx.textAlign = "left";
      ctx.fillStyle = "#0891b2";
      ctx.fillText("● col. x=±1", 8, 14);
      ctx.fillStyle = "#d62828";
      ctx.fillText("● col. x=0", 88, 14);
      ctx.fillStyle = "#131b26";
      ctx.fillText("➜ soma S", 164, 14);

      // Medidor horizontal de |S| / S_0
      const my0 = planeH + 14;
      const mPadL = 12, mPadR = 12;
      const mw = w - mPadL - mPadR;
      const ratio = sMag / ref.s7;

      ctx.font = '600 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#131b26";
      ctx.textAlign = "left";
      ctx.fillText(`|S(t)| = ${sMag.toFixed(3)}`, mPadL, my0);
      ctx.textAlign = "right";
      ctx.fillStyle = Math.abs(ratio - 1 / 3) < 0.04 ? "#2b5aa8" : "#131b26";
      ctx.fillText(`${(ratio * 100).toFixed(1)}% de S(7 ms)`, w - mPadR, my0);

      const barY = my0 + 10;
      const barH = 16;
      ctx.fillStyle = "#e8edf4";
      ctx.fillRect(mPadL, barY, mw, barH);
      ctx.fillStyle = Math.abs(ratio - 1 / 3) < 0.05 ? "#2b5aa8" : "#1d4f91";
      ctx.fillRect(mPadL, barY, Math.max(0, Math.min(1, ratio)) * mw, barH);

      // Marca fixa em 1/3
      const xThird = mPadL + (1 / 3) * mw;
      ctx.strokeStyle = "#131b26";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(xThird, barY - 3);
      ctx.lineTo(xThird, barY + barH + 3);
      ctx.stroke();

      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#526074";
      ctx.textAlign = "center";
      ctx.fillText("1/3 (33,3%)", xThird, barY + barH + 15);
    }

    function renderDiagram(sim) {
      const boxW = getInnerWidth(cvDiagram, 720);
      const { ctx, w, h } = setupCanvas(cvDiagram, boxW, 210);
      const padL = 62, padR = 16, padT = 16, padB = 26;
      const pw = w - padL - padR;
      const ph = h - padT - padB;
      const toX = (t) => padL + (t / T_WINDOW) * pw;

      const yRF = padT + ph * 0.16;
      const yGfe = padT + ph * 0.44;
      const ySig = padT + ph * 0.88;
      const sigH = ph * 0.34;

      // Linhas de base
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      for (const y of [yRF, yGfe, ySig]) {
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + pw, y);
        ctx.stroke();
      }

      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#334155";
      ctx.textAlign = "right";
      ctx.fillText("RF", padL - 10, yRF + 4);
      ctx.fillText("G_fe", padL - 10, yGfe + 4);
      ctx.fillText("|S(t)|", padL - 10, ySig - sigH * 0.45);

      // Pulsos RF (90° em 2..7 ms e 180° em 18..23 ms)
      function drawSinc(tc, dur, amp, lbl) {
        const x0 = toX(tc - dur / 2), x1 = toX(tc + dur / 2);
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
        ctx.fillText(lbl, toX(tc), yRF - amp - 4);
      }
      drawSinc(4.5, 5.0, 18, "90°");
      drawSinc(20.5, 5.0, 24, "180°");

      // Lobos de gradiente G_fe (pré-fase e leitura)
      function drawGrad(t0, t1, hBox, lbl) {
        const x0 = toX(t0), bw = toX(t1) - x0;
        ctx.fillStyle = "#2b5aa8";
        ctx.fillRect(x0, yGfe - hBox, bw, hBox);
        ctx.font = '600 11px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = "#2b5aa8";
        ctx.textAlign = "center";
        ctx.fillText(lbl, x0 + bw / 2, yGfe - hBox - 4);
      }
      drawGrad(7.0, 13.0, 22, "pré-fase (+N/2)");
      drawGrad(30.5, 42.5, 22, "leitura (+N)");

      // Guia 1/3 no sinal e marca TE
      const ref = REF[state.regime];
      const yS = (v) => ySig - Math.min(1.05, v / ref.s7) * sigH;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(padL, yS(ref.s7 / 3));
      ctx.lineTo(padL + pw, yS(ref.s7 / 3));
      ctx.stroke();

      ctx.strokeStyle = "#1a9e2a";
      ctx.beginPath();
      ctx.moveTo(toX(36.5), padT);
      ctx.lineTo(toX(36.5), ySig + 4);
      ctx.stroke();
      ctx.restore();

      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "left";
      ctx.fillText("1/3", padL + 4, yS(ref.s7 / 3) - 3);
      ctx.fillStyle = "#1a9e2a";
      ctx.textAlign = "center";
      ctx.fillText("TE = 32 ms", toX(36.5), ySig + 14);

      // Curva fantasma T2 = inf (quando regime == tissue)
      if (state.regime === "tissue") {
        const simInf = SIMS.t2inf_1300;
        const s0Inf = REF.t2inf_1300.s7;
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        T_GRID.forEach((t, k) => {
          const idx = E.indexAt(simInf, SHOT2_T0 + t);
          const v = Math.hypot(simInf.sRe[idx], simInf.sIm[idx]);
          const py = ySig - Math.min(1.05, v / s0Inf) * sigH;
          if (k === 0) ctx.moveTo(toX(t), py);
          else ctx.lineTo(toX(t), py);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Preenchimento da janela de leitura e curva principal |S(t)|
      ctx.fillStyle = "rgba(43, 90, 168, 0.14)";
      ctx.beginPath();
      ctx.moveTo(toX(30.5), ySig);
      for (const t of T_GRID) {
        if (t < 30.5 || t > 42.5) continue;
        const idx = E.indexAt(sim, SHOT2_T0 + t);
        ctx.lineTo(toX(t), yS(Math.hypot(sim.sRe[idx], sim.sIm[idx])));
      }
      ctx.lineTo(toX(42.5), ySig);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#1f4e9a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      T_GRID.forEach((t, k) => {
        const idx = E.indexAt(sim, SHOT2_T0 + t);
        const py = yS(Math.hypot(sim.sRe[idx], sim.sIm[idx]));
        if (k === 0) ctx.moveTo(toX(t), py);
        else ctx.lineTo(toX(t), py);
      });
      ctx.stroke();

      // Eixo X
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      for (const tk of [0, 7, 13, 20.5, 30.5, 42.5]) {
        ctx.fillText(`${tk}`, toX(tk), ySig + 14);
      }
      ctx.textAlign = "right";
      ctx.fillText("ms", padL + pw, ySig + 14);

      // Cursor vertical
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(toX(state.tRel), padT);
      ctx.lineTo(toX(state.tRel), ySig + 2);
      ctx.stroke();
    }

    function renderAll() {
      const sim = SIMS[state.regime];
      const ref = REF[state.regime];
      const idx = E.indexAt(sim, SHOT2_T0 + state.tRel);
      readoutTime.textContent = `t = ${state.tRel.toFixed(1)} ms`;
      slider.value = state.tRel.toFixed(1);
      updateBanner(sim, idx, ref);
      renderMatrix(sim, idx);
      renderPhasor(sim, idx, ref);
      renderDiagram(sim);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
    }

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnReset.addEventListener("click", () => {
      state.tRel = 7.0;
      setPlaying(true);
      renderAll();
    });
    slider.addEventListener("input", () => {
      setPlaying(false);
      state.tRel = Number(slider.value);
      renderAll();
    });
    selRegime.addEventListener("change", () => {
      state.regime = selRegime.value;
      renderAll();
    });
    selMode.addEventListener("change", () => {
      state.cellMode = selMode.value;
      renderAll();
    });
    root.querySelectorAll(".grid-speed").forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        root.querySelectorAll(".grid-speed").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    root.querySelectorAll(".grid-jump").forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.tRel = Number(b.dataset.t);
        renderAll();
      });
    });

    function scrubFromPointer(ev) {
      const rect = cvDiagram.getBoundingClientRect();
      const padL = 62, padR = 16;
      const pw = rect.width - padL - padR;
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left - padL) / Math.max(1, pw)));
      state.tRel = frac * T_WINDOW;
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
          state.tRel += dt * 4.5 * state.speed;
          if (state.tRel > T_WINDOW) state.tRel = 2.0;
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
      setRegimeAndJump(regime, tRel) {
        setPlaying(false);
        state.regime = regime;
        selRegime.value = regime;
        state.tRel = tRel;
        renderAll();
      },
      renderAll,
    };
  }

  const pixelCtrl = initSinglePixelAnim();
  const gridCtrl = initMatrixGridAnim();

  // Botão demonstrativo na parte 3 do texto (T2 = inf no eco)
  const btnDemoInf = document.getElementById("btn-demo-t2inf");
  if (btnDemoInf) {
    btnDemoInf.addEventListener("click", () => {
      if (pixelCtrl) pixelCtrl.setRegimeAndJump("t2inf_1300", 36.5);
      if (gridCtrl) gridCtrl.setRegimeAndJump("t2inf_1300", 36.5);
      document.getElementById("anim-grid").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  window.addEventListener("resize", () => {
    if (pixelCtrl) pixelCtrl.renderAll();
    if (gridCtrl) gridCtrl.renderAll();
  });
})();
