// FIW478 — Imagens por RMN (2026.2) · Item 2.c: UTE vs Spin Echo, Osso vs Ar e Gradientes Físicos
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.ute_dual_echo || !D.sequences.spin_echo || !D.phantoms || !D.phantoms.brain || !D.phantoms.bone_air_15x15) {
    const el = document.getElementById("c2-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-2c");
  if (!root) return;

  const TISSUES = D.tissues.tissues;
  const SEQ_UTE = D.sequences.ute_dual_echo;
  const SEQ_SE = D.sequences.spin_echo;
  const PH = {
    brain: Object.assign({ N: 15 }, E.renderPhantom(D.phantoms.brain, 15, TISSUES)),
    bone_air_15x15: Object.assign({ N: 15 }, E.renderPhantom(D.phantoms.bone_air_15x15, 15, TISSUES)),
  };

  const CACHE = new Map();
  const state = {
    phantom: "brain",
    nPrep: 35,
    fovCm: 20,
    gradN: 15,
  };

  const cvImgs = document.getElementById("cv-2c-imgs");
  const cvBars = document.getElementById("cv-2c-bars");
  const banner = document.getElementById("c2-banner");
  const readout = document.getElementById("c2-readout");
  const phBtns = Array.from(root.querySelectorAll(".c2-phantom"));
  const prepBtns = Array.from(root.querySelectorAll(".c2-prep"));
  const fovBtns = Array.from(root.querySelectorAll(".c2-fov"));
  const nBtns = Array.from(root.querySelectorAll(".c2-n"));

  const GAMMA_BAR = 42.577478518; // MHz/T = kHz/mT = ciclos / (ms · mT)

  function infernoRGB(u) {
    const t = Math.max(0, Math.min(1, u));
    const stops = [
      [0.0, 10, 8, 22],
      [0.25, 104, 22, 110],
      [0.5, 196, 62, 62],
      [0.75, 246, 146, 26],
      [1.0, 252, 253, 180],
    ];
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const a = stops[i - 1], b = stops[i];
        const f = (t - a[0]) / (b[0] - a[0]);
        return [
          Math.round(a[1] + f * (b[1] - a[1])),
          Math.round(a[2] + f * (b[2] - a[2])),
          Math.round(a[3] + f * (b[3] - a[3])),
        ];
      }
    }
    return [252, 253, 180];
  }

  function drawInfernoGrid(ctx, arr, N, x, y, size, vmax) {
    const cell = size / N;
    const scale = Math.max(1e-9, vmax);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const val = Math.max(0, arr[row * N + col]);
        const rgb = infernoRGB(val / scale);
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(x + col * cell, y + row * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
  }

  function computeGrads(fovCm, N) {
    const fovM = fovCm / 100;
    const HALF = Math.floor((N - 1) / 2);
    const amp = (area, tau) => Math.abs(area) / (GAMMA_BAR * tau * fovM);
    const Gpre = amp(-N / 2, 0.15);
    const Gpe = amp(HALF, 0.15);
    const Gro1 = amp(N, 0.30);
    const Gfly = amp(-N, 0.30);
    const Gro2 = amp(N, 0.60);
    return { Gpre, Gpe, Gro1, Gfly, Gro2, Gmax: Math.max(Gpre, Gpe, Gro1, Gfly, Gro2) };
  }

  function runCase(phKey, nPrep) {
    const key = `${phKey}_${nPrep}`;
    if (CACHE.has(key)) return CACHE.get(key);
    const ph = PH[phKey];

    const sSE = E.compile(SEQ_SE, Object.assign({}, E.paramDefaults(SEQ_SE), { TE: 22, TR: 500, spoiler: 1 }), "pt", 15);
    const recSE = R.reconstruct(E.simulate(sSE, ph.M0, { T1: ph.T1, T2: ph.T2, dt: 0.25 }));

    const sUTE = E.compile(SEQ_UTE, Object.assign({}, E.paramDefaults(SEQ_UTE), { nPrep, echoMode: "dual", spoiler: 1 }), "pt", 15);
    const simUTE = E.simulate(sUTE, ph.M0, { T1: ph.T1, T2: ph.T2, dt: 0.05 });
    const s1 = simUTE.samples.filter((s) => s.adc && s.adc.def && s.adc.def.label === "UTE1");
    const s2 = simUTE.samples.filter((s) => s.adc && s.adc.def && s.adc.def.label === "UTE2");
    const rec1 = R.reconstruct(simUTE, s1);
    const rec2 = R.reconstruct(simUTE, s2);

    const diff = new Float64Array(ph.N * ph.N);
    for (let p = 0; p < diff.length; p++) diff[p] = rec1.image[p] - rec2.image[p];

    const tList = phKey === "brain" ? ["bone", "fat", "gm", "wm", "csf"] : ["bone", "fat", "gm", "air"];
    const stats = {};
    for (const k of tList) {
      stats[k] = {
        se: R.tissueStats(recSE.image, ph.label, k).mean,
        e1: R.tissueStats(rec1.image, ph.label, k).mean,
        e2: R.tissueStats(rec2.image, ph.label, k).mean,
        diff: R.tissueStats(diff, ph.label, k).mean,
      };
    }

    let rmaxE1 = 0;
    for (let p = 0; p < rec1.residual.length; p++) rmaxE1 = Math.max(rmaxE1, Math.abs(rec1.residual[p]));

    const out = { ph, sSE, recSE, sUTE, rec1, rec2, diff, stats, tList, rmaxE1 };
    CACHE.set(key, out);
    return out;
  }

  function renderImgs(d) {
    const cssW = R.getInnerWidth(cvImgs, 520);
    const { ctx, w } = R.setupCanvas(cvImgs, cssW, 210);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 210);

    const gap = 10;
    const tile = Math.min(136, Math.floor((w - 20 - gap * 3) / 4));
    const startX = Math.max(8, Math.round((w - (tile * 4 + gap * 3)) / 2));
    const topY = 38;

    let vmaxGray = 1e-6;
    for (let p = 0; p < d.recSE.image.length; p++) {
      vmaxGray = Math.max(vmaxGray, Math.abs(d.recSE.image[p]), Math.abs(d.rec1.image[p]), Math.abs(d.rec2.image[p]));
    }
    let vmaxDiff = 1e-6;
    for (let p = 0; p < d.diff.length; p++) vmaxDiff = Math.max(vmaxDiff, d.diff[p]);

    const items = [
      { title: "SE (22/500)", sub: `osso = ${d.stats.bone.se.toFixed(4)}`, arr: d.recSE.image, vmax: vmaxGray, diff: false },
      { title: "UTE E1 (0,35ms)", sub: `osso = ${d.stats.bone.e1.toFixed(4)}`, arr: d.rec1.image, vmax: vmaxGray, diff: false },
      { title: "UTE E2 (2,30ms)", sub: `osso = ${d.stats.bone.e2.toFixed(4)}`, arr: d.rec2.image, vmax: vmaxGray, diff: false },
      { title: "Diff (E1 − E2)", sub: `osso = +${d.stats.bone.diff.toFixed(4)}`, arr: d.diff, vmax: vmaxDiff, diff: true },
    ];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const x = startX + i * (tile + gap);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 9.5px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(it.title, x + tile / 2, 16);
      ctx.fillStyle = i === 3 ? "#b45309" : "#475569";
      ctx.font = "600 9px 'IBM Plex Mono', monospace";
      ctx.fillText(it.sub, x + tile / 2, 30);

      if (it.diff) drawInfernoGrid(ctx, it.arr, 15, x, topY, tile, it.vmax);
      else R.drawGrayGrid(ctx, it.arr, 15, x, topY, tile, it.vmax, false);
    }

    ctx.fillStyle = "#64748b";
    ctx.font = "9px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    const iso = d.stats.bone.diff / Math.max(1e-12, d.stats.fat.diff);
    ctx.fillText(
      `${state.phantom === "brain" ? "Cérebro" : "Osso(E)/Ar(D)"} · Osso/Gord = ${iso.toFixed(2)}× · Res E1 = ${d.rmaxE1.toFixed(4)}`,
      w / 2,
      topY + tile + 18
    );
  }

  function renderBars(d) {
    const cssW = R.getInnerWidth(cvBars, 340);
    const { ctx, w } = R.setupCanvas(cvBars, cssW, 210);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, 210);

    const padL = 78, padR = 16, padT = 30, padB = 26;
    const pw = Math.max(80, w - padL - padR);
    const ph = 210 - padT - padB;
    const names = { bone: "Osso cort.", fat: "Gordura", gm: "Sub. cinz.", wm: "Sub. bran.", csf: "Líquor", air: "Ar" };

    let maxVal = 0.03;
    for (const k of d.tList) {
      const s = d.stats[k];
      maxVal = Math.max(maxVal, s.se, s.e1, s.e2, s.diff);
    }

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 10.5px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Médias por tecido (M₀): SE vs. Eco 1 vs. Eco 2 vs. Diferença", padL, 14);

    // Mini legenda no topo
    const leg = [["SE 22/500", "#94a3b8"], ["Eco 1", "#0d9488"], ["Eco 2", "#7e22ce"], ["Eco1−Eco2", "#ea580c"]];
    let lx = padL;
    ctx.font = "600 9px 'IBM Plex Sans', sans-serif";
    for (const [lb, col] of leg) {
      ctx.fillStyle = col;
      ctx.fillRect(lx, 20, 8, 7);
      ctx.fillStyle = "#334155";
      ctx.fillText(lb, lx + 11, 26);
      lx += 62;
    }

    const rowH = ph / d.tList.length;
    const barH = Math.max(3, Math.floor((rowH - 6) / 4));
    for (let r = 0; r < d.tList.length; r++) {
      const k = d.tList[r];
      const s = d.stats[k];
      const y0 = padT + r * rowH + 4;
      ctx.fillStyle = k === "bone" ? "#b45309" : "#334155";
      ctx.font = k === "bone" ? "bold 9.5px 'IBM Plex Sans', sans-serif" : "9.5px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(names[k], padL - 6, y0 + barH * 2 + 2);

      const vals = [
        [s.se, "#94a3b8"],
        [s.e1, "#0d9488"],
        [s.e2, "#7e22ce"],
        [Math.max(0, s.diff), "#ea580c"],
      ];
      for (let j = 0; j < 4; j++) {
        const bw = (Math.max(0, vals[j][0]) / maxVal) * pw;
        ctx.fillStyle = vals[j][1];
        ctx.fillRect(padL, y0 + j * (barH + 1), Math.max(1, bw), barH);
      }
    }

    ctx.strokeStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(padL, padT + ph);
    ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.font = "9px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("0", padL, padT + ph + 13);
    ctx.fillText((maxVal / 2).toFixed(2), padL + pw / 2, padT + ph + 13);
    ctx.fillText(maxVal.toFixed(2), padL + pw, padT + ph + 13);
  }

  function update() {
    const d = runCase(state.phantom, state.nPrep);
    renderImgs(d);
    renderBars(d);
    const g = computeGrads(state.fovCm, state.gradN);
    const tAcqUTE = ((state.gradN + state.nPrep) * 0.03).toFixed(2);
    const iso = d.stats.bone.diff / Math.max(1e-12, d.stats.fat.diff);
    if (readout) {
      readout.textContent = `FOV=${state.fovCm} cm · N=${state.gradN} · G_máx=${g.Gmax.toFixed(2)} mT/m`;
    }
    if (banner) {
      const warn = g.Gmax > 80
        ? ` <span style="color:#b91c1c;font-weight:700">(excede limite clínico ~40–80 mT/m → ver 2.d!)</span>`
        : ` <span style="color:#0f766e;font-weight:700">(exequível em gradiente padrão)</span>`;
      banner.innerHTML =
        `<strong>Gradientes para <code>FOV = ${state.fovCm} cm</code>, <code>N = ${state.gradN}</code>:</strong> ` +
        `<code>G_pre = ${g.Gpre.toFixed(2)}</code>, <code>G_pe,máx = ${g.Gpe.toFixed(2)}</code>, ` +
        `<code>G_ro1 = G_fly = ${g.Gro1.toFixed(2)}</code>, <code>G_ro2 = ${g.Gro2.toFixed(2)} mT/m</code>${warn}<br />` +
        `<strong>Contraste (N=15, <code>nPrep=${state.nPrep}</code>):</strong> UTE <code>(Eco 1 − Eco 2)</code> entrega osso = <strong>+${d.stats.bone.diff.toFixed(5)}</strong> ` +
        `(vs. <code>SE = ${d.stats.bone.se.toFixed(5)}</code>; osso/gordura = <strong>${iso.toFixed(2)}×</strong>) · <code>T_acq(${state.gradN}) = ${tAcqUTE} s</code>.`;
    }
  }

  function bindBtns(btns, key, parseFn) {
    for (const b of btns) {
      b.addEventListener("click", () => {
        state[key] = parseFn(b.dataset[key]);
        for (const x of btns) x.classList.toggle("active", x === b);
        update();
      });
    }
  }

  bindBtns(phBtns, "phantom", (v) => v);
  bindBtns(prepBtns, "nPrep", (v) => +v);
  bindBtns(fovBtns, "fovCm", (v) => +v);
  bindBtns(nBtns, "gradN", (v) => +v);

  window.addEventListener("resize", update);
  update();
})();
