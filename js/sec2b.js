// FIW478 — Imagens por RMN (2026.2) · Item 2.b: Verificador interativo (Ernst, Estado Estacionário e S2/S1)
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.ute_dual_echo || !D.phantoms || !D.phantoms.brain) {
    const el = document.getElementById("b2-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-2b");
  if (!root) return;

  const SEQ_UTE = D.sequences.ute_dual_echo;
  const TISSUES = D.tissues.tissues;
  const PH_BR15 = Object.assign({ N: 15 }, E.renderPhantom(D.phantoms.brain, 15, TISSUES));

  const IDX = {};
  for (const k of ["bone", "fat", "gm", "wm", "csf"]) {
    IDX[k] = PH_BR15.label.indexOf(k);
  }
  const COL = { bone: "#b45309", fat: "#d97706", gm: "#475569", csf: "#0891b2" };
  const LBL = { bone: "Osso (T₂=0,4)", fat: "Gordura", gm: "Subst. cinz.", csf: "Líquor" };

  const CACHE = new Map();
  const state = {
    alpha: 28,
    te2: 2.3,
    nPrep: 35,
  };

  const cvErnst = document.getElementById("cv-2b-ernst");
  const cvTrans = document.getElementById("cv-2b-trans");
  const cvDecay = document.getElementById("cv-2b-decay");
  const banner = document.getElementById("b2-banner");
  const readout = document.getElementById("b2-readout");
  const slAlpha = document.getElementById("b2-alpha");
  const slTe2 = document.getElementById("b2-te2");
  const prepBtns = Array.from(root.querySelectorAll(".b2-prep"));

  function mzTransient(pd, T1, alphaDeg, TR, n) {
    const E1 = Math.exp(-TR / T1);
    const r = E1 * Math.cos((alphaDeg * Math.PI) / 180);
    const mzSS = (pd * (1 - E1)) / (1 - r);
    return mzSS + Math.pow(r, n) * (pd - mzSS);
  }

  function runSim(alpha, te2, nPrep) {
    const key = `${alpha}_${te2.toFixed(1)}_${nPrep}`;
    if (CACHE.has(key)) return CACHE.get(key);

    const P = Object.assign({}, E.paramDefaults(SEQ_UTE), {
      alpha,
      TE1: 0.35,
      TE2: te2,
      TR: 30,
      nPrep,
      echoMode: "dual",
      spoiler: 1,
    });
    const S = E.compile(SEQ_UTE, P, "pt", 15);
    const sim = E.simulate(S, PH_BR15.M0, { T1: PH_BR15.T1, T2: PH_BR15.T2, dt: 0.05 });

    const s1 = sim.samples.filter((s) => s.adc && s.adc.def && s.adc.def.label === "UTE1");
    const s2 = sim.samples.filter((s) => s.adc && s.adc.def && s.adc.def.label === "UTE2");
    const rec1 = R.reconstruct(sim, s1);
    const rec2 = R.reconstruct(sim, s2);
    const diff = new Float64Array(PH_BR15.N * PH_BR15.N);
    for (let p = 0; p < diff.length; p++) diff[p] = rec1.image[p] - rec2.image[p];

    const nc = nPrep + 7;
    const arad = (alpha * Math.PI) / 180;
    let maxShotErrE1 = 0;
    let maxShotErrE2 = 0;
    for (const k of ["bone", "fat", "gm", "wm", "csf"]) {
      const idx = IDX[k];
      const t = TISSUES[k];
      const mzc = mzTransient(t.pd, t.T1, alpha, 30, nc);
      const ex1 = mzc * Math.sin(arad) * Math.exp(-0.35 / t.T2);
      const ex2 = mzc * Math.sin(arad) * Math.exp(-te2 / t.T2);
      maxShotErrE1 = Math.max(maxShotErrE1, Math.abs(rec1.ideal[idx] - ex1));
      maxShotErrE2 = Math.max(maxShotErrE2, Math.abs(rec2.ideal[idx] - ex2));
    }

    // Mz(n) transiente da simulação vs fórmula fechada nos primeiros 50 disparos
    const nTotal = Math.min(50, S.nShots);
    const mzCurve = { bone: [], fat: [], gm: [], csf: [] };
    let maxMzErr = 0;
    for (let n = 0; n < nTotal; n++) {
      const tStart = n * 30.0;
      const gIdx = E.indexAt(sim, tStart);
      for (const k of ["bone", "fat", "gm", "csf"]) {
        const t = TISSUES[k];
        const idx = IDX[k];
        const e1Lead = Math.exp(-0.15 / t.T1);
        const mzSim = n === 0 ? t.pd : t.pd + (sim.Mz[gIdx * PH_BR15.N * PH_BR15.N + idx] - t.pd) * e1Lead;
        const mzTh = mzTransient(t.pd, t.T1, alpha, 30, n);
        maxMzErr = Math.max(maxMzErr, Math.abs(mzSim - mzTh));
        mzCurve[k].push(mzSim);
      }
    }

    const diffBone = R.tissueStats(diff, PH_BR15.label, "bone").mean;
    const diffFat = R.tissueStats(diff, PH_BR15.label, "fat").mean;
    const ratioBoneIdeal = rec2.ideal[IDX.bone] / Math.max(1e-18, rec1.ideal[IDX.bone]);
    const ratioBoneTh = Math.exp(-(te2 - 0.35) / TISSUES.bone.T2);

    const out = {
      S,
      sim,
      rec1,
      rec2,
      diff,
      maxShotErrE1,
      maxShotErrE2,
      maxMzErr,
      mzCurve,
      diffBone,
      diffFat,
      boneOverFat: diffBone / Math.max(1e-12, diffFat),
      ratioBoneIdeal,
      ratioBoneTh,
      ratioErr: Math.abs(ratioBoneIdeal - ratioBoneTh),
    };
    CACHE.set(key, out);
    return out;
  }

  function renderErnst(res) {
    const cssW = R.getInnerWidth(cvErnst, 290);
    const { ctx, w } = R.setupCanvas(cvErnst, cssW, 224);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 224);

    const padL = 42, padR = 12, padT = 26, padB = 34;
    const pw = Math.max(80, w - padL - padR);
    const ph = 224 - padT - padB;
    const xOf = (a) => padL + ((a - 5) / 85) * pw;
    const yMax = 0.25;
    const yOf = (v) => padT + ph - (Math.min(yMax, Math.max(0, v)) / yMax) * ph;

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 10.5px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Curva de Ernst |M⊥(TE₁)| · pontos = simulação", padL, 15);

    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(padL, padT, pw, ph);

    for (const k of ["fat", "gm", "csf", "bone"]) {
      const t = TISSUES[k];
      ctx.strokeStyle = COL[k];
      ctx.lineWidth = k === "bone" ? 2.4 : 1.6;
      ctx.beginPath();
      for (let a = 5; a <= 90; a += 1) {
        const v = mzTransient(t.pd, t.T1, a, 30, 1000) * Math.sin((a * Math.PI) / 180) * Math.exp(-0.35 / t.T2);
        const px = xOf(a), py = yOf(v);
        if (a === 5) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const ySim = res.rec1.ideal[IDX[k]];
      ctx.fillStyle = COL[k];
      ctx.beginPath();
      ctx.arc(xOf(state.alpha), yOf(ySim), 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const alphaE = (Math.acos(Math.exp(-30 / TISSUES.bone.T1)) * 180) / Math.PI;
    ctx.save();
    ctx.strokeStyle = "#b45309";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(xOf(alphaE), padT);
    ctx.lineTo(xOf(alphaE), padT + ph);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#475569";
    ctx.font = "9.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    for (const a of [5, 28, 45, 70, 90]) ctx.fillText(a + "°", xOf(a), padT + ph + 13);
    ctx.fillText(`α_E(osso)=${alphaE.toFixed(1)}°`, xOf(alphaE) + 22, padT + 12);

    ctx.textAlign = "right";
    for (const yv of [0, 0.1, 0.2]) ctx.fillText(yv.toFixed(1), padL - 5, yOf(yv) + 3);
  }

  function renderTransient(res) {
    const cssW = R.getInnerWidth(cvTrans, 290);
    const { ctx, w } = R.setupCanvas(cvTrans, cssW, 224);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 224);

    const padL = 42, padR = 12, padT = 26, padB = 34;
    const pw = Math.max(80, w - padL - padR);
    const ph = 224 - padT - padB;
    const nPts = res.mzCurve.bone.length;
    const xOf = (n) => padL + (n / Math.max(1, nPts - 1)) * pw;
    let maxRatio = 2.0;
    for (const k of ["bone", "fat", "gm", "csf"]) {
      const ss = mzTransient(TISSUES[k].pd, TISSUES[k].T1, state.alpha, 30, 10000);
      maxRatio = Math.max(maxRatio, res.mzCurve[k][0] / ss);
    }
    const yMax = Math.min(12, Math.max(1.8, Math.ceil(maxRatio * 1.1)));
    const yOf = (r) => padT + ph - (Math.min(yMax, Math.max(0.8, r)) - 0.8) / (yMax - 0.8) * ph;

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 10.5px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Estado estacionário Mz(n) / Mz,ss", padL, 15);

    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(padL, padT, pw, ph);

    // Faixa ±1% em torno de 1.0
    ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
    ctx.fillRect(padL, yOf(1.03), pw, yOf(0.97) - yOf(1.03));

    for (const k of ["csf", "gm", "fat", "bone"]) {
      const ss = mzTransient(TISSUES[k].pd, TISSUES[k].T1, state.alpha, 30, 10000);
      ctx.strokeStyle = COL[k];
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      for (let n = 0; n < nPts; n++) {
        const px = xOf(n);
        const py = yOf(res.mzCurve[k][n] / ss);
        if (n === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    if (state.nPrep < nPts) {
      const xp = xOf(state.nPrep);
      ctx.save();
      ctx.strokeStyle = "#0f766e";
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(xp, padT);
      ctx.lineTo(xp, padT + ph);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 9.2px 'IBM Plex Mono', monospace";
      ctx.textAlign = state.nPrep > 35 ? "right" : "left";
      ctx.fillText(`nPrep=${state.nPrep}`, state.nPrep > 35 ? xp - 4 : xp + 4, padT + 13);
    }

    ctx.fillStyle = "#475569";
    ctx.font = "9.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    for (const n of [0, 15, 35, Math.min(49, nPts - 1)]) ctx.fillText(String(n), xOf(n), padT + ph + 13);
    ctx.textAlign = "right";
    ctx.fillText("1,0", padL - 5, yOf(1.0) + 3);
    ctx.fillText(yMax.toFixed(0) + "×", padL - 5, padT + 8);

    // Legenda compacta
    ctx.textAlign = "right";
    ctx.font = "600 8.8px 'IBM Plex Sans', sans-serif";
    let ly = padT + 26;
    for (const k of ["bone", "fat", "gm", "csf"]) {
      ctx.fillStyle = COL[k];
      ctx.fillText(LBL[k], padL + pw - 5, ly);
      ly += 11;
    }
  }

  function renderDecay(res) {
    const cssW = R.getInnerWidth(cvDecay, 290);
    const { ctx, w } = R.setupCanvas(cvDecay, cssW, 224);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 224);

    const padL = 46, padR = 12, padT = 26, padB = 34;
    const pw = Math.max(80, w - padL - padR);
    const ph = 224 - padT - padB;
    const xOf = (t) => padL + ((t - 1.5) / 6.5) * pw;
    const logMin = -9;
    const yOf = (r) => {
      const lr = Math.log10(Math.max(1e-9, Math.min(1.5, r)));
      return padT + ph - ((lr - logMin) / (0 - logMin)) * ph;
    };

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 10.5px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Razão S₂/S₁ = exp(−ΔTE/T₂) (escala log)", padL, 15);

    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(padL, padT, pw, ph);

    // Curvas analíticas
    for (const [T2, col, dashed] of [[TISSUES.bone.T2, COL.bone, false], [TISSUES.fat.T2, COL.fat, true]]) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const t2 = 1.6 + (6.4 * i) / 80;
        const r = Math.exp(-(t2 - 0.35) / T2);
        const px = xOf(t2), py = yOf(r);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Ponto simulado em state.te2
    const xm = xOf(state.te2);
    const ym = yOf(res.ratioBoneIdeal);
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.arc(xm, ym, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = "#7e22ce";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xm, padT);
    ctx.lineTo(xm, padT + ph);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#7e22ce";
    ctx.font = "bold 9.2px 'IBM Plex Mono', monospace";
    ctx.textAlign = state.te2 > 5.0 ? "right" : "left";
    ctx.fillText(`TE₂=${state.te2.toFixed(1)}ms`, state.te2 > 5.0 ? xm - 4 : xm + 4, padT + 14);

    ctx.fillStyle = "#475569";
    ctx.font = "9.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    for (const tv of [1.6, 2.3, 4.0, 6.0, 8.0]) ctx.fillText(tv.toFixed(1), xOf(tv), padT + ph + 13);

    ctx.textAlign = "right";
    for (const lv of [0, -3, -6, -9]) ctx.fillText(`10^${lv}`, padL - 4, yOf(Math.pow(10, lv)) + 3);
  }

  function update() {
    const res = runSim(state.alpha, state.te2, state.nPrep);
    renderErnst(res);
    renderTransient(res);
    renderDecay(res);
    if (readout) {
      readout.textContent = `α = ${state.alpha}° · TE₂ = ${state.te2.toFixed(1)} ms · nPrep = ${state.nPrep}`;
    }
    if (banner) {
      banner.innerHTML =
        `<strong>Verificação ao vivo (<code>SeqEngine</code> · <code>dt = 0,05 ms</code>):</strong> ` +
        `máx <code>|ideal − exato(disparo n_c)|</code> = <strong>${res.maxShotErrE1.toExponential(2)}</strong> (E1) / <strong>${res.maxShotErrE2.toExponential(2)}</strong> (E2) · ` +
        `máx <code>|Mz_sim − Mz_teoria|</code> = <strong>${res.maxMzErr.toExponential(2)}</strong> · ` +
        `razão osso <code>S₂/S₁</code> = <strong>${res.ratioBoneIdeal.toExponential(3)}</strong> (erro <strong>${res.ratioErr.toExponential(1)}</strong>) · ` +
        `isolamento osso/gordura em <code>(Img₁−Img₂)</code> = <strong>${res.boneOverFat.toFixed(2)}×</strong>.`;
    }
  }

  if (slAlpha) slAlpha.addEventListener("input", () => { state.alpha = +slAlpha.value; update(); });
  if (slTe2) slTe2.addEventListener("input", () => { state.te2 = +slTe2.value; update(); });
  for (const b of prepBtns) {
    b.addEventListener("click", () => {
      state.nPrep = +b.dataset.prep;
      for (const x of prepBtns) x.classList.toggle("active", x === b);
      update();
    });
  }

  window.addEventListener("resize", update);
  update();
})();
