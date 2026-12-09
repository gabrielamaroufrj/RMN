// FIW478 — Imagens por RMN (2026.2) · Item 1.f: Fantoma 9x9 SC/SB e Cérebro (N=15) nas ponderações 0.g e ótimos 1.d
(function () {
  "use strict";

  const E = window.SeqEngine;
  const D = window.MRISIM_DATA;
  const R = window.RMN_RECON;
  if (!E || !D || !R || !D.sequences || !D.sequences.spin_echo_ss || !D.sequences.spin_echo_short_te || !D.phantoms || !D.phantoms.gm_wm_half_9x9 || !D.phantoms.brain) {
    const el = document.getElementById("f1-banner");
    if (el) {
      el.innerHTML = '<strong>Dados do simulador desatualizados em cache:</strong> faça um recarregamento forçado (<code>Ctrl+Shift+R</code> ou <code>Cmd+Shift+R</code>).';
      el.style.borderColor = "#c2185b";
      el.style.background = "#fff3f6";
    }
    return;
  }

  const root = document.getElementById("anim-1f");
  if (!root) return;

  const TISSUES = D.tissues.tissues;
  const PH_HALF9 = Object.assign({ N: 9 }, E.renderPhantom(D.phantoms.gm_wm_half_9x9, 9, TISSUES));
  const PH_BR15 = Object.assign({ N: 15 }, E.renderPhantom(D.phantoms.brain, 15, TISSUES));
  const SEQ_SHORT_SS = R.makeSteadyStateSeq(D.sequences.spin_echo_short_te);

  const PROTOS = {
    "0g_dp": { label: "0.g · DP (22/4000)", seq: D.sequences.spin_echo_ss, TE: 22, TR: 4000, desc: "Densidade de prótons: SC > SB e gordura/lesão/líquor brilhantes." },
    "0g_t2": { label: "0.g · T₂ (140/4000)", seq: D.sequences.spin_echo_ss, TE: 140, TR: 4000, desc: "Ponderação T₂: líquor domina (0,577), seguido por lesão (0,413) e SC > SB." },
    "0g_t1": { label: "0.g · T₁ (22/500)", seq: D.sequences.spin_echo_ss, TE: 22, TR: 500, desc: "Ponderação T₁: gordura muito brilhante (0,544), líquor escuro (0,111) e SB > SC." },
    "1d_c1_t2": { label: "1.d · C₁ global T₂ (200/4000)", seq: D.sequences.spin_echo_ss, TE: 200, TR: 4000, desc: "Ótimo C₁ = 1,917×: máxima razão SC/SB (0,109 vs 0,057), mas parênquima muito atenuado." },
    "1d_c2c3_dp": { label: "1.d · C₂/C₃ global DP (26/4000)", seq: D.sequences.spin_echo_ss, TE: 26, TR: 4000, desc: "Ótimo C₂ = 0,1235 M₀ e C₃ pág. = 0,0618 M₀/√s: maior diferença absoluta SC − SB." },
    "1d_c3_t1": { label: "1.d · C₃ 2º máx T₁ pág (22/300)", seq: D.sequences.spin_echo_ss, TE: 22, TR: 300, desc: "2º máximo local C₃ (SB > SC): líquor bem suprimido (0,066), SC=0,131 vs SB=0,148." },
    "1d_c2_t1": { label: "1.d · C₂ 2º máx T₁ pág (22/450)", seq: D.sequences.spin_echo_ss, TE: 22, TR: 450, desc: "2º máximo local C₂ (SB > SC): |Δ| = 0,0190 M₀ com SC=0,191 vs SB=0,210." },
    "1d_c3_t1_short": { label: "1.d · C₃ T₁ TE curto (6/315)", seq: SEQ_SHORT_SS, TE: 6, TR: 315, desc: "TE = 6 ms estacionário: salta C₃(SB>SC) para 0,0509 M₀/√s e derruba resíduo para 2,6e-5." },
  };

  const CACHE = new Map();
  const state = { proto: "1d_c2c3_dp", gain: 50 };

  const cvHalf = document.getElementById("cv-1f-half");
  const cvBrain = document.getElementById("cv-1f-brain");
  const cvBars = document.getElementById("cv-1f-bars");
  const readout = document.getElementById("f1-readout");
  const banner = document.getElementById("f1-banner");
  const protoBtns = Array.from(root.querySelectorAll(".f1-proto"));
  const gainBtns = Array.from(root.querySelectorAll(".f1-gain"));

  function runProto(pid) {
    if (CACHE.has(pid)) return CACHE.get(pid);
    const p = PROTOS[pid];
    const P = { TE: p.TE, TR: p.TR, spoiler: true };

    const S9 = E.compile(p.seq, P, "pt", 9);
    const rec9 = R.reconstruct(E.simulate(S9, PH_HALF9.M0, { T1: PH_HALF9.T1, T2: PH_HALF9.T2 }));
    const gm9 = R.tissueStats(rec9.image, PH_HALF9.label, "gm");
    const wm9 = R.tissueStats(rec9.image, PH_HALF9.label, "wm");
    const thSC = R.steadyEcho(TISSUES.gm, p.TE, p.TR);
    const thSB = R.steadyEcho(TISSUES.wm, p.TE, p.TR);

    const S15 = E.compile(p.seq, P, "pt", 15);
    const rec15 = R.reconstruct(E.simulate(S15, PH_BR15.M0, { T1: PH_BR15.T1, T2: PH_BR15.T2 }));
    const brainStats = {};
    for (const k of ["csf", "lesion", "fat", "gm", "wm", "bone"]) {
      brainStats[k] = R.tissueStats(rec15.image, PH_BR15.label, k).mean;
    }

    const out = { p, S9, rec9, gm9, wm9, thSC, thSB, S15, rec15, brainStats };
    CACHE.set(pid, out);
    return out;
  }

  function renderImgAndRes(cv, title, ph, rec, footerLine1, footerLine2, isHalf) {
    const cssW = R.getInnerWidth(cv, 440);
    const { ctx, w } = R.setupCanvas(cv, cssW, 250);
    const gap = 14;
    const tile = Math.min(156, Math.floor((w - 28 - gap) / 2));
    const startX = Math.max(8, Math.round((w - (tile * 2 + gap)) / 2));
    const topY = 40;

    ctx.fillStyle = "#0f172a";
    ctx.font = '700 11.5px "IBM Plex Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(title, startX, 18);

    ctx.font = '600 9.5px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = "#475569";
    ctx.textAlign = "center";
    ctx.fillText("Imagem (rec.image)", startX + tile / 2, topY - 7);
    ctx.fillText(`Resíduo (×${state.gain})`, startX + tile + gap + tile / 2, topY - 7);

    let vmax = 1e-6;
    for (let i = 0; i < rec.image.length; i++) {
      const v = Math.max(0, rec.image[i]);
      if (v > vmax) vmax = v;
    }
    R.drawGrayGrid(ctx, rec.image, ph.N, startX, topY, tile, vmax, true);
    R.drawDivResidualGrid(ctx, rec.residual, ph.N, startX + tile + gap, topY, tile, state.gain, 0.05);

    if (isHalf) {
      ctx.font = '700 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#ffffff";
      ctx.fillText("SC", startX + tile * 0.22, topY + 14);
      ctx.fillText("SB", startX + tile * 0.78, topY + 14);
    }

    ctx.textAlign = "center";
    ctx.font = '600 9.8px "IBM Plex Mono", monospace';
    ctx.fillStyle = "#0f172a";
    ctx.fillText(footerLine1, w / 2, topY + tile + 17);
    ctx.fillStyle = "#475569";
    ctx.font = '9.3px "IBM Plex Mono", monospace';
    ctx.fillText(footerLine2, w / 2, topY + tile + 33);
  }

  function renderBars(d) {
    const cssW = R.getInnerWidth(cvBars, 880);
    const { ctx, w, h } = R.setupCanvas(cvBars, cssW, 210);
    const px = 46;
    const py = 28;
    const pw = w - px - 20;
    const ph = h - py - 42;

    const keys = [
      { k: "csf", name: "Líquor", col: "#2457c5" },
      { k: "lesion", name: "Lesão", col: "#d8413c" },
      { k: "fat", name: "Gordura", col: "#d99b1e" },
      { k: "gm", name: "SC (cinz.)", col: "#64748b" },
      { k: "wm", name: "SB (branca)", col: "#0284c7" },
      { k: "bone", name: "Osso (T₂≈0,4)", col: "#a89f8d" },
    ];

    const yMax = Math.max(0.25, ...keys.map((o) => Math.abs(d.brainStats[o.k]) * 1.18));
    const toY = (v) => py + ph - (Math.max(0, v) / yMax) * ph;

    ctx.strokeStyle = "rgba(15,23,42,0.1)";
    for (let i = 0; i <= 4; i++) {
      const v = (i / 4) * yMax;
      const y = toY(v);
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = '9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(v.toFixed(2), px - 6, y);
    }

    const groupW = pw / keys.length;
    const barW = Math.min(44, groupW * 0.56);
    keys.forEach((o, i) => {
      const val = Math.max(0, d.brainStats[o.k]);
      const cx = px + i * groupW + groupW / 2;
      const barH = py + ph - toY(val);
      ctx.fillStyle = o.col;
      ctx.fillRect(cx - barW / 2, toY(val), barW, barH);

      ctx.fillStyle = "#0f172a";
      ctx.font = '700 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(val.toFixed(4), cx, toY(val) - 4);

      ctx.font = '600 9.8px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = "#334155";
      ctx.textBaseline = "top";
      ctx.fillText(o.name, cx, py + ph + 6);
    });

    ctx.strokeStyle = "#475569";
    ctx.beginPath();
    ctx.moveTo(px, py + ph);
    ctx.lineTo(px + pw, py + ph);
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = '700 10.5px "IBM Plex Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(`Intensidade média por tecido no Cérebro (N = 15) · ${d.p.label}`, px, 16);
  }

  function render() {
    const d = runProto(state.proto);
    const errSC = Math.abs(d.gm9.mean - d.thSC);
    const errSB = Math.abs(d.wm9.mean - d.thSB);

    renderImgAndRes(
      cvHalf,
      `Fantoma 9×9 SC / SB · ${d.p.label}`,
      PH_HALF9,
      d.rec9,
      `rec: SC=${d.gm9.mean.toFixed(5)} · SB=${d.wm9.mean.toFixed(5)}`,
      `fórm 1.a: (${d.thSC.toFixed(5)}, ${d.thSB.toFixed(5)}) · |Δ|≤${Math.max(errSC, errSB).toExponential(1)}`,
      true
    );
    renderImgAndRes(
      cvBrain,
      `Fantoma Cérebro (N = 15) · máx |res| = ${(d.rec15.maxAbsRes * 100).toFixed(4)}%`,
      PH_BR15,
      d.rec15,
      `Líq=${d.brainStats.csf.toFixed(3)} · Les=${d.brainStats.lesion.toFixed(3)} · Gord=${d.brainStats.fat.toFixed(3)}`,
      `SC=${d.brainStats.gm.toFixed(3)} · SB=${d.brainStats.wm.toFixed(3)} · Osso=${Math.abs(d.brainStats.bone).toFixed(5)}`,
      false
    );
    renderBars(d);

    const scOverSb = d.gm9.mean / d.wm9.mean;
    readout.textContent =
      `TE = ${d.p.TE} ms · TR = ${d.p.TR} ms · SC = ${d.gm9.mean.toFixed(4)} vs fórm ${d.thSC.toFixed(4)} · SB = ${d.wm9.mean.toFixed(4)} vs fórm ${d.thSB.toFixed(4)} · SC/SB = ${scOverSb.toFixed(3)}×`;
    banner.innerHTML =
      `<strong>${d.p.label}:</strong> ${d.p.desc} Em <code>9×9</code>, a concordância entre <code>rec.image</code> e a fórmula exata de 1.a fica dentro de <code>${Math.max(errSC, errSB).toExponential(2)}</code> (e o resíduo máximo no cérebro em <code>${(d.rec15.maxAbsRes * 100).toFixed(4)}%</code> revela apenas o decaimento <code>T₂</code> durante a leitura).`;

    protoBtns.forEach((b) => b.classList.toggle("active", b.dataset.proto === state.proto));
    gainBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.gain) === state.gain));
  }

  protoBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.proto = b.dataset.proto;
      render();
    })
  );
  gainBtns.forEach((b) =>
    b.addEventListener("click", () => {
      state.gain = Number(b.dataset.gain);
      render();
    })
  );

  window.addEventListener("resize", render);
  render();
})();
