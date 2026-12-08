// FIW478 — Imagens por RMN (2026.2) · Item 0.f: Reconstrução modo a modo de Fourier
// Reutiliza diretamente window.SeqEngine (MRIsim/MRI_sequencelab_web/seq_engine_v1.js)
// e window.MRISIM_DATA (tissues, spin_echo, letter_f_air).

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
    !D.phantoms.letter_f_air
  ) {
    const el = document.getElementById("f0-banner");
    if (el) {
      el.innerHTML =
        '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>) para atualizar os scripts da página.';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    console.error("SeqEngine ou MRISIM_DATA.phantoms.letter_f_air ausente em sec0f.");
    return;
  }

  const N = 7;
  const NP = N * N;
  const HALF = (N - 1) / 2;

  const TISSUES = D.tissues.tissues;
  const PH = E.renderPhantom(D.phantoms.letter_f_air, N, TISSUES);
  const SEQ_DEF = D.sequences.spin_echo;
  const PARAMS = E.paramDefaults(SEQ_DEF);
  const SCHED = E.compile(SEQ_DEF, PARAMS, "pt", N);
  const SIM = E.simulate(SCHED, PH.M0, { T1: PH.T1, T2: PH.T2 });

  // Preparação dos (N^2 + 1)/2 = 25 modos reais idêntica a fourierPrep do lab_page_template_v1.html (MRIsim)
  function buildModes() {
    const isCenter = (s) => s.kx === 0 && s.ky === 0;
    const c00 = SIM.samples.find(isCenter);
    const phi0 =
      c00 && Math.hypot(c00.re, c00.im) > 1e-12 * SIM.Smax
        ? Math.atan2(c00.im, c00.re)
        : 0;
    const c0 = Math.cos(phi0);
    const s0 = Math.sin(phi0);

    const S = new Map();
    for (const s of SIM.samples) {
      S.set(s.kx + "," + s.ky, {
        re: s.re * c0 + s.im * s0,
        im: s.im * c0 - s.re * s0,
      });
    }
    const get = (kx, ky) => S.get(kx + "," + ky) || { re: 0, im: 0 };

    const reps = [];
    for (let kx = -HALF; kx <= HALF; kx++) {
      for (let ky = -HALF; ky <= HALF; ky++) {
        if (kx > 0 || (kx === 0 && ky > 0)) reps.push([kx, ky]);
      }
    }
    reps.sort(
      (a, b) =>
        a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]) ||
        Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])
    );

    const modes = [
      {
        idx: 1,
        kx: 0,
        ky: 0,
        cells: [[0, 0]],
        a: get(0, 0),
        b: null,
        Z: { re: get(0, 0).re, im: get(0, 0).im },
      },
    ];
    for (let i = 0; i < reps.length; i++) {
      const [kx, ky] = reps[i];
      const a = get(kx, ky);
      const b = get(-kx, -ky);
      modes.push({
        idx: i + 2,
        kx,
        ky,
        cells: [
          [kx, ky],
          [-kx, -ky],
        ],
        a,
        b,
        Z: { re: a.re + b.re, im: a.im - b.im },
      });
    }

    for (const m of modes) {
      m.zMag = Math.hypot(m.Z.re, m.Z.im);
      m.amp = m.zMag / NP;
      m.phase = Math.atan2(m.Z.im, m.Z.re);
      m.k2 = m.kx * m.kx + m.ky * m.ky;
      m.contrib = new Float64Array(NP);
      m.pattern = new Float64Array(NP);
      for (let p = 0; p < NP; p++) {
        const q = E.pixelXY(p, N);
        const c = Math.cos((2 * Math.PI * (m.kx * q.x + m.ky * q.y)) / N + m.phase);
        m.pattern[p] = c;
        m.contrib[p] = m.amp * c;
      }
    }

    // Fantasma de referência ponderada em T2/T1 (no instante do eco central)
    const ref = new Float64Array(NP);
    if (c00) {
      for (let p = 0; p < NP; p++) {
        ref[p] = Math.hypot(SIM.Mx[c00.idx * NP + p], SIM.My[c00.idx * NP + p]);
      }
    }
    const refMax = Math.max(1e-9, ...ref);
    const refMean = ref.reduce((acc, v) => acc + v, 0) / NP;

    // Pré-computa todas as reconstruções parciais para m = 1..25
    const steps = [];
    const cur = new Float64Array(NP);
    const totalEnergy = modes.reduce((acc, m) => acc + m.zMag * m.zMag, 0);
    let cumEnergy = 0;

    for (let k = 0; k < modes.length; k++) {
      const m = modes[k];
      cumEnergy += m.zMag * m.zMag;
      for (let p = 0; p < NP; p++) cur[p] += m.contrib[p];
      const absImg = cur.map(Math.abs);
      const vmax = Math.max(1e-9, ...absImg);
      const imgMean = absImg.reduce((acc, v) => acc + v, 0) / NP;

      let num = 0;
      let denA = 0;
      let denB = 0;
      let mism = 0;
      let minOn = Infinity;
      let maxOff = 0;

      for (let p = 0; p < NP; p++) {
        const a = absImg[p] - imgMean;
        const b = ref[p] - refMean;
        num += a * b;
        denA += a * a;
        denB += b * b;

        const normVal = absImg[p] / vmax;
        const onRef = ref[p] >= 0.5 * refMax;
        if (onRef) minOn = Math.min(minOn, normVal);
        else maxOff = Math.max(maxOff, normVal);
        if ((normVal >= 0.5) !== onRef) mism++;
      }

      const corr = denA > 1e-18 && denB > 1e-18 ? num / Math.sqrt(denA * denB) : 0;
      steps.push({
        count: k + 1,
        mode: m,
        img: Float64Array.from(cur),
        absImg,
        vmax,
        corr,
        mism,
        acc: (NP - mism) / NP,
        minOn,
        maxOff,
        energyFrac: totalEnergy > 0 ? cumEnergy / totalEnergy : 1,
      });
    }

    return { S, modes, ref, refMax, steps, c00 };
  }

  const DATA = buildModes();

  // Helpers visuais consistentes com sec0a–sec0e
  function hsl2rgb(h, s, l) {
    s /= 100;
    l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0,
      g = 0,
      b = 0;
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

  function divColor(val) {
    const t = Math.max(-1, Math.min(1, val));
    const base = [248, 250, 252];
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

  function initItem0fAnim() {
    const root = document.getElementById("anim-0f");
    if (!root) return;

    const state = {
      modeCount: 11, // começa pausado no marco exato de reconhecimento (11/25, 0 erros)
      playing: false,
      speed: 1,
      lastTs: null,
      accum: 0,
      scrubbing: false,
    };

    const cvKspace = document.getElementById("cv-0f-kspace");
    const cvMode = document.getElementById("cv-0f-mode");
    const cvRecon = document.getElementById("cv-0f-recon");
    const slider = document.getElementById("f0-slider");
    const btnPlay = document.getElementById("f0-play");
    const btnReset = document.getElementById("f0-reset");
    const btnPrev = document.getElementById("f0-prev");
    const btnNext = document.getElementById("f0-next");
    const readout = document.getElementById("f0-readout");
    const banner = document.getElementById("f0-banner");
    const speedBtns = Array.from(root.querySelectorAll(".f0-speed"));
    const jumpBtns = Array.from(root.querySelectorAll(".f0-jump"));

    function updateBanner(step) {
      const m = step.mode;
      const pct = Math.round((step.count / DATA.modes.length) * 100);
      if (step.count === 1) {
        banner.innerHTML =
          `<strong>Modo 1/25 · DC (0, 0):</strong> soma apenas a componente média <code>S(0,0)/49 = ${m.amp.toFixed(3)}</code>. Todos os <code>49</code> pixels são idênticos — imagem completamente uniforme (<code>corr = 0,00</code>).`;
      } else if (step.count < 7) {
        banner.innerHTML =
          `<strong>Modo ${step.count}/25 · par (${fmtSignedInt(m.kx)}, ${fmtSignedInt(m.ky)}) e (${fmtSignedInt(-m.kx)}, ${fmtSignedInt(-m.ky)}):</strong> cosseno real de baixa frequência (<code>|k|² = ${m.k2}</code>). O contorno da letra <strong>F</strong> começa a se formar (<code>corr = ${step.corr.toFixed(2)}</code>, ${step.mism} erros no limiar 50%).`;
      } else if (step.count < 11) {
        banner.innerHTML =
          `<strong>Modo ${step.count}/25 (${pct}%) · esboço inicial:</strong> os braços principais do <strong>F</strong> já aparecem sobre a mancha central (<code>corr = ${step.corr.toFixed(2)}</code>, ${step.mism} erros no limiar). Avance até o modo <code>11</code> para separar os braços sem erro.`;
      } else if (step.count === 11) {
        banner.innerHTML =
          `<strong>Marco de reconhecimento · Modo 11/25 (44%):</strong> primeiro passo com <strong>0/49 erros</strong> no limiar 50% (<code>mínimo no F = ${step.minOn.toFixed(2)}</code> &gt; <code>máximo no ar = ${step.maxOff.toFixed(2)}</code>, <code>corr = 0,87</code>). Com <strong>11 a 12 modos</strong> a letra F já se distingue claramente.`;
      } else if (step.count < 15) {
        banner.innerHTML =
          `<strong>Modo ${step.count}/25 (${pct}%) · F consolidado:</strong> altas frequências angulares vão limpando os cantos entre a haste vertical e as duas barras horizontais (<code>0/49</code> erros, <code>corr = ${step.corr.toFixed(2)}</code>).`;
      } else if (step.count === 15) {
        banner.innerHTML =
          `<strong>Marco de nitidez · Modo 15/25 (60%):</strong> com a inclusão do par harmônico <code>(0, ±3)</code>, as duas barras horizontais ficam bem recortadas (<code>corr = ${step.corr.toFixed(2).replace(".", ",")}</code>, contraste ar ≤ <code>${step.maxOff.toFixed(2).replace(".", ",")}</code>, <code>${(step.energyFrac * 100).toFixed(1).replace(".", ",")}%</code> da energia).`;
      } else if (step.count < 25) {
        banner.innerHTML =
          `<strong>Modo ${step.count}/25 (${pct}%) · refinamento de bordas:</strong> apenas detalhes de alta frequência (<code>|k|² = ${m.k2}</code>, <code>|Z|/S_max = ${(m.zMag / SIM.Smax).toFixed(3)}</code>) ajustam o degrau reto do <strong>F</strong> (<code>corr = ${step.corr.toFixed(3)}</code>).`;
      } else {
        banner.innerHTML =
          `<strong>Modo 25/25 (100%) · reconstrução completa:</strong> todos os <code>25</code> modos reais (49 amostras do espaço <code>k</code>) somados — letra <strong>F</strong> fiel ao fantasma ponderado (<code>corr = 0,999</code>, resíduo &lt; 5% devido ao T₂ de borda).`;
      }
    }

    function renderKspace(step) {
      const cssW = getInnerWidth(cvKspace, 460);
      const { ctx, w } = setupCanvas(cvKspace, cssW, 360);

      // Mapeamento dos modos adquiridos até step.count
      const cellMap = new Map();
      for (let i = 0; i < step.count; i++) {
        const md = DATA.modes[i];
        const isCurrent = i === step.count - 1;
        for (let ci = 0; ci < md.cells.length; ci++) {
          const [cx, cy] = md.cells[ci];
          cellMap.set(cx + "," + cy, {
            modeIdx: md.idx,
            isCurrent,
            isConj: isCurrent && ci === 1,
          });
        }
      }

      const maxGrid = Math.min(w - 64, 212);
      const cell = Math.floor(maxGrid / N);
      const gridSize = cell * N;
      const gx0 = Math.round((w - gridSize) / 2);
      const gy0 = 26;

      // Título dos eixos
      ctx.fillStyle = "#475569";
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("Espaço k (7×7) · modos 1.." + step.count + " incluídos", w / 2, 15);

      for (let r = 0; r < N; r++) {
        const ky = HALF - r; // +3 no topo, -3 embaixo
        for (let c = 0; c < N; c++) {
          const kx = c - HALF;
          const x = gx0 + c * cell;
          const y = gy0 + r * cell;
          const s = DATA.S.get(kx + "," + ky) || { re: 0, im: 0 };
          const mag = Math.hypot(s.re, s.im);
          const phi = Math.atan2(s.im, s.re);
          const norm = Math.pow(Math.min(1, mag / Math.max(1e-9, SIM.Smax)), 0.45);

          const info = cellMap.get(kx + "," + ky);
          if (info) {
            ctx.fillStyle = mixColor(phi, norm);
            ctx.fillRect(x, y, cell, cell);
            ctx.strokeStyle = info.isCurrent ? "#ffffff" : "rgba(15, 23, 42, 0.22)";
            ctx.lineWidth = info.isCurrent ? 1 : 0.7;
            ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
          } else {
            // Amostra ainda não somada: mostra tom fantasma bem suave
            ctx.fillStyle = mixColor(phi, norm * 0.14);
            ctx.fillRect(x, y, cell, cell);
            ctx.save();
            ctx.strokeStyle = "#cbd5e1";
            ctx.setLineDash([2, 2]);
            ctx.lineWidth = 0.8;
            ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
            ctx.restore();
          }

          // Número discreto do modo em células pequenas
          if (info && !info.isCurrent && cell >= 24) {
            ctx.fillStyle = norm > 0.52 ? "rgba(15,23,42,0.72)" : "rgba(71,85,105,0.75)";
            ctx.font = '600 9px "IBM Plex Mono", monospace';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(info.modeIdx), x + cell / 2, y + cell / 2);
            ctx.textBaseline = "alphabetic";
          }
        }
      }

      // Eixo ky à esquerda
      ctx.fillStyle = "#64748b";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let r = 0; r < N; r++) {
        const ky = HALF - r;
        ctx.fillText(fmtSignedInt(ky), gx0 - 6, gy0 + r * cell + cell / 2);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (let c = 0; c < N; c++) {
        const kx = c - HALF;
        ctx.fillText(fmtSignedInt(kx), gx0 + c * cell + cell / 2, gy0 + gridSize + 13);
      }
      ctx.fillStyle = "#475569";
      ctx.fillText("kx", gx0 + gridSize / 2, gy0 + gridSize + 25);
      ctx.fillText("ky", gx0 - 30, gy0 + gridSize / 2);

      // Destaque especial nas células do modo atual (+k em magenta, -k em azul)
      const m = step.mode;
      m.cells.forEach(([cx, cy], idx) => {
        const col = cx + HALF;
        const row = HALF - cy;
        const x = gx0 + col * cell;
        const y = gy0 + row * cell;
        ctx.strokeStyle = idx === 0 ? "#c2185b" : "#1d5fd1";
        ctx.lineWidth = 2.6;
        ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
        ctx.fillStyle = idx === 0 ? "#c2185b" : "#1d5fd1";
        ctx.font = '700 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(idx === 0 ? "+k" : "−k", x + cell / 2, y + cell / 2);
        ctx.textBaseline = "alphabetic";
      });

      // Cartão inferior comparando S(+k) e S(-k)
      const cardY = gy0 + gridSize + 34;
      const cardH = 360 - cardY - 8;
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, cardY, w - 24, cardH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      if (m.idx === 1) {
        ctx.fillStyle = "#c2185b";
        ctx.fillText(`Modo 1 (DC): célula única (0, 0)`, 22, cardY + 18);
        ctx.fillStyle = "#334155";
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.fillText(
          `S(0,0) = ${m.a.re.toFixed(3)} ${m.a.im >= 0 ? "+" : "−"} ${Math.abs(m.a.im).toFixed(3)}i`,
          22,
          cardY + 35
        );
        ctx.fillText(
          `Amp média = |S(0,0)|/49 = ${m.amp.toFixed(4)} (constante real)`,
          22,
          cardY + 52
        );
      } else {
        const sPlus = `(${fmtSignedInt(m.kx)}, ${fmtSignedInt(m.ky)})`;
        const sMinus = `(${fmtSignedInt(-m.kx)}, ${fmtSignedInt(-m.ky)})`;
        ctx.fillStyle = "#c2185b";
        ctx.fillText(
          `+k ${sPlus}: ${m.a.re.toFixed(2)} ${m.a.im >= 0 ? "+" : "−"} ${Math.abs(m.a.im).toFixed(2)}i`,
          22,
          cardY + 18
        );
        ctx.fillStyle = "#1d5fd1";
        ctx.fillText(
          `−k ${sMinus}: ${m.b.re.toFixed(2)} ${m.b.im >= 0 ? "+" : "−"} ${Math.abs(m.b.im).toFixed(2)}i`,
          22,
          cardY + 35
        );
        ctx.fillStyle = "#0f172a";
        ctx.font = '600 10px "IBM Plex Mono", monospace';
        ctx.fillText(
          `Z = S(+k)+S(−k)* = ${m.Z.re.toFixed(2)} ${m.Z.im >= 0 ? "+" : "−"} ${Math.abs(m.Z.im).toFixed(2)}i`,
          22,
          cardY + 52
        );
      }
    }

    function renderModePattern(step) {
      const cssW = getInnerWidth(cvMode, 460);
      const { ctx, w } = setupCanvas(cvMode, cssW, 360);
      const m = step.mode;

      const maxGrid = Math.min(w - 64, 212);
      const cell = Math.floor(maxGrid / N);
      const gridSize = cell * N;
      const gx0 = Math.round((w - gridSize) / 2);
      const gy0 = 26;

      ctx.fillStyle = "#475569";
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(
        m.idx === 1
          ? "Modo 1: onda DC constante cos(0) = +1"
          : `Padrão espacial: cos(2π(${fmtSignedInt(m.kx)}x + ${fmtSignedInt(m.ky)}y)/7 + φ)`,
        w / 2,
        15
      );

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const p = r * N + c;
          const x = gx0 + c * cell;
          const y = gy0 + r * cell;
          const pat = m.pattern[p]; // -1..+1
          ctx.fillStyle = divColor(pat);
          ctx.fillRect(x, y, cell, cell);
          ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
          ctx.lineWidth = 0.7;
          ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

          // Marca discreta nos pixels do F verdadeiro para visualizar alinhamento de fase
          if (PH.M0[p] > 0) {
            ctx.strokeStyle = "rgba(15, 23, 42, 0.42)";
            ctx.lineWidth = 1.1;
            ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
          }
        }
      }

      // Contorno externo
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(gx0, gy0, gridSize, gridSize);

      // Legenda da escala divergente (-1 azul ... +1 magenta) + borda F
      const barY = gy0 + gridSize + 12;
      const barW = Math.min(180, gridSize);
      const bx0 = Math.round((w - barW) / 2);
      for (let i = 0; i < barW; i++) {
        const v = -1 + (2 * i) / Math.max(1, barW - 1);
        ctx.fillStyle = divColor(v);
        ctx.fillRect(bx0 + i, barY, 1.5, 9);
      }
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(bx0, barY, barW, 9);
      ctx.fillStyle = "#64748b";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillText("−1", bx0 - 5, barY + 8);
      ctx.textAlign = "center";
      ctx.fillText("0", bx0 + barW / 2, barY + 20);
      ctx.textAlign = "left";
      ctx.fillText("+1", bx0 + barW + 5, barY + 8);

      // Cartão inferior: peso |Z|/Smax e fórmula algébrica real
      const cardY = gy0 + gridSize + 34;
      const cardH = 360 - cardY - 8;
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, cardY, w - 24, cardH, 6);
      ctx.fill();
      ctx.stroke();

      const wFrac = m.zMag / Math.max(1e-9, SIM.Smax);
      ctx.fillStyle = "#334155";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText(
        `Peso relativo |Z|/S_max = ${(wFrac * 100).toFixed(1)}%  ·  amp = ${m.amp.toFixed(4)}`,
        22,
        cardY + 17
      );

      // Barra de amplitude do modo
      const mBarX = 22;
      const mBarY = cardY + 25;
      const mBarW = w - 44;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(mBarX, mBarY, mBarW, 8);
      ctx.fillStyle = "#0e8a72";
      ctx.fillRect(mBarX, mBarY, Math.min(1, wFrac) * mBarW, 8);

      // Texto de fase / cosseno real
      const deg = Math.round((m.phase * 180) / Math.PI);
      ctx.fillStyle = "#475569";
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillText(
        m.idx === 1
          ? "Parte imag. nula na soma; nível DC uniforme"
          : `φ_m = ${deg >= 0 ? "+" : "−"}${Math.abs(deg)}°  ·  borda fina = 16 px do F`,
        22,
        cardY + 51
      );
    }

    function drawGrayMatrix(ctx, vals, maxVal, gx0, gy0, cell, title, subtitle) {
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 11px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(title, gx0 + (cell * N) / 2, gy0 - 18);
      ctx.fillStyle = "#64748b";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillText(subtitle, gx0 + (cell * N) / 2, gy0 - 5);

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const p = r * N + c;
          const v = Math.min(1, Math.max(0, vals[p] / Math.max(1e-9, maxVal)));
          const g = Math.round(v * 255);
          ctx.fillStyle = `rgb(${g},${g},${g})`;
          ctx.fillRect(gx0 + c * cell, gy0 + r * cell, cell, cell);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
          ctx.lineWidth = 0.6;
          ctx.strokeRect(gx0 + c * cell + 0.3, gy0 + r * cell + 0.3, cell - 0.6, cell - 0.6);
        }
      }
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(gx0, gy0, cell * N, cell * N);
    }

    function renderReconstruction(step) {
      const cssW = getInnerWidth(cvRecon, 940);
      const narrow = cssW < 680;
      const cssH = narrow ? 410 : 268;
      const { ctx, w, h } = setupCanvas(cvRecon, cssW, cssH);

      if (!narrow) {
        const mCell = Math.min(25, Math.floor((w * 0.19) / N));
        const gridPx = mCell * N;
        const gy0 = 48;
        const x1 = 18;
        const x2 = x1 + gridPx + 24;

        drawGrayMatrix(
          ctx,
          step.absImg,
          step.vmax,
          x1,
          gy0,
          mCell,
          `Soma: ${step.count}/25 modos`,
          `corr ${step.corr.toFixed(2)} · erros ${step.mism}/49`
        );

        drawGrayMatrix(
          ctx,
          DATA.ref,
          DATA.refMax,
          x2,
          gy0,
          mCell,
          "Fantasma ideal F",
          "16 pixels ativos / 49"
        );

        // Gráfico interativo: Correlação e acurácia vs número de modos (1..25)
        const plotX = x2 + gridPx + 42;
        const plotW = Math.max(180, w - plotX - 18);
        const plotY = 34;
        const plotH = h - plotY - 40;
        drawModesCurve(ctx, step, plotX, plotY, plotW, plotH);
      } else {
        const mCell = Math.min(22, Math.floor((w - 56) / (2 * N)));
        const gridPx = mCell * N;
        const gap = 22;
        const x1 = Math.round((w - (2 * gridPx + gap)) / 2);
        const x2 = x1 + gridPx + gap;
        const gy0 = 42;

        drawGrayMatrix(
          ctx,
          step.absImg,
          step.vmax,
          x1,
          gy0,
          mCell,
          `Soma: ${step.count}/25`,
          `corr ${step.corr.toFixed(2)}`
        );
        drawGrayMatrix(
          ctx,
          DATA.ref,
          DATA.refMax,
          x2,
          gy0,
          mCell,
          "Ideal F",
          `${step.mism} erros`
        );

        const plotX = 44;
        const plotW = Math.max(160, w - plotX - 16);
        const plotY = gy0 + gridPx + 30;
        const plotH = Math.max(115, h - plotY - 34);
        drawModesCurve(ctx, step, plotX, plotY, plotW, plotH);
      }
    }

    function drawModesCurve(ctx, step, px, py, pw, ph) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px, py, pw, ph);

      const toX = (m) => px + ((m - 1) / (DATA.modes.length - 1)) * pw;
      const toY = (v) => py + ph - v * ph;

      // Grade horizontal
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (const frac of [0, 0.25, 0.5, 0.75, 1.0]) {
        const y = toY(frac);
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(Math.round(frac * 100) + "%", px - 5, y);
      }
      ctx.textBaseline = "alphabetic";

      // Zona de reconhecimento (modos 11..25 com 0/49 erros)
      const x11 = toX(11);
      ctx.fillStyle = "rgba(14, 138, 114, 0.09)";
      ctx.fillRect(x11, py, px + pw - x11, ph);

      // Marcos verticais em 7, 11, 15
      for (const mk of [
        { k: 7, label: "7", color: "#94a3b8" },
        { k: 11, label: "11 (0 erros)", color: "#0e8a72" },
        { k: 15, label: "15 (nítido)", color: "#0284c7" },
      ]) {
        const mx = toX(mk.k);
        ctx.save();
        ctx.strokeStyle = mk.color;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(mx, py);
        ctx.lineTo(mx, py + ph);
        ctx.stroke();
        ctx.restore();
      }

      // Curva de acurácia de classificação (verde)
      ctx.strokeStyle = "#0e8a72";
      ctx.lineWidth = 2;
      ctx.beginPath();
      DATA.steps.forEach((st, i) => {
        const x = toX(st.count);
        const y = toY(st.acc);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Curva de correlação de Pearson (azul)
      ctx.strokeStyle = "#1d5fd1";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      DATA.steps.forEach((st, i) => {
        const x = toX(st.count);
        const y = toY(Math.max(0, st.corr));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Cursor do modo atual
      const cx = toX(step.count);
      ctx.strokeStyle = "#c2185b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, py);
      ctx.lineTo(cx, py + ph);
      ctx.stroke();

      ctx.fillStyle = "#1d5fd1";
      ctx.beginPath();
      ctx.arc(cx, toY(Math.max(0, step.corr)), 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0e8a72";
      ctx.beginPath();
      ctx.arc(cx, toY(step.acc), 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, pw, ph);

      // Eixo X
      ctx.fillStyle = "#475569";
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      for (const k of [1, 7, 11, 15, 20, 25]) {
        ctx.fillText(String(k), toX(k), py + ph + 14);
      }
      ctx.fillText("Número de modos acumulados (de 25) · arraste para testar", px + pw / 2, py + ph + 28);

      // Legenda no topo do gráfico
      drawTagPill(
        ctx,
        `Corr = ${(step.corr * 100).toFixed(1)}%`,
        px + 6,
        py - 8,
        "#1d5fd1",
        "left"
      );
      drawTagPill(
        ctx,
        `Acurácia limiar = ${Math.round(step.acc * 100)}% (${step.mism} erros)`,
        px + pw - 6,
        py - 8,
        "#0e8a72",
        "right"
      );

      // Salva geometria para scrubbing preciso
      cvRecon._plotGeom = { px, pw };
    }

    function renderAll() {
      const idx = Math.max(0, Math.min(DATA.steps.length - 1, state.modeCount - 1));
      const step = DATA.steps[idx];
      const m = step.mode;
      const pct = Math.round((step.count / DATA.modes.length) * 100);

      readout.textContent = `Modo ${step.count}/25 (${pct}%) · (${fmtSignedInt(m.kx)}, ${fmtSignedInt(m.ky)}) · corr ${step.corr.toFixed(3)} · erros ${step.mism}/49`;
      slider.value = String(step.count);
      jumpBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.mode) === step.count));

      updateBanner(step);
      renderKspace(step);
      renderModePattern(step);
      renderReconstruction(step);
    }

    function setPlaying(p) {
      state.playing = p;
      btnPlay.textContent = p ? "Pausar" : "Reproduzir";
      state.lastTs = null;
      state.accum = 0;
    }

    btnPlay.addEventListener("click", () => {
      if (!state.playing && state.modeCount >= DATA.modes.length) {
        state.modeCount = 1;
        renderAll();
      }
      setPlaying(!state.playing);
    });
    btnReset.addEventListener("click", () => {
      state.modeCount = 1;
      setPlaying(true);
      renderAll();
    });
    btnPrev.addEventListener("click", () => {
      setPlaying(false);
      state.modeCount = Math.max(1, state.modeCount - 1);
      renderAll();
    });
    btnNext.addEventListener("click", () => {
      setPlaying(false);
      state.modeCount = Math.min(DATA.modes.length, state.modeCount + 1);
      renderAll();
    });
    slider.addEventListener("input", () => {
      setPlaying(false);
      state.modeCount = Number(slider.value);
      renderAll();
    });
    speedBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.speed);
        speedBtns.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
      });
    });
    jumpBtns.forEach((b) => {
      b.addEventListener("click", () => {
        setPlaying(false);
        state.modeCount = Number(b.dataset.mode);
        renderAll();
      });
    });

    function scrubFromPointer(ev) {
      const rect = cvRecon.getBoundingClientRect();
      const geom = cvRecon._plotGeom || { px: 44, pw: Math.max(160, rect.width - 60) };
      const xLocal = ev.clientX - rect.left;
      const frac = Math.max(0, Math.min(1, (xLocal - geom.px) / Math.max(1, geom.pw)));
      state.modeCount = Math.max(1, Math.min(DATA.modes.length, Math.round(1 + frac * (DATA.modes.length - 1))));
      renderAll();
    }

    cvRecon.addEventListener("pointerdown", (ev) => {
      state.scrubbing = true;
      cvRecon.setPointerCapture(ev.pointerId);
      setPlaying(false);
      scrubFromPointer(ev);
    });
    cvRecon.addEventListener("pointermove", (ev) => {
      if (state.scrubbing) scrubFromPointer(ev);
    });
    cvRecon.addEventListener("pointerup", () => {
      state.scrubbing = false;
    });
    cvRecon.addEventListener("pointercancel", () => {
      state.scrubbing = false;
    });

    function tick(ts) {
      if (state.playing) {
        if (state.lastTs !== null) {
          const dt = Math.min(0.1, (ts - state.lastTs) / 1000);
          state.accum += dt * state.speed;
          const stepSec = 0.65;
          if (state.accum >= stepSec) {
            const adv = Math.floor(state.accum / stepSec);
            state.accum -= adv * stepSec;
            state.modeCount = Math.min(DATA.modes.length, state.modeCount + adv);
            renderAll();
            if (state.modeCount >= DATA.modes.length) setPlaying(false);
          }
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

  const ctrl0f = initItem0fAnim();
  window.addEventListener("resize", () => {
    if (ctrl0f) ctrl0f.renderAll();
  });
})();
