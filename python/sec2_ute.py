#!/usr/bin/env python3
"""
FIW478 — Imagens por RMN (2026.2) · Seção 2: Opção 6 — Detecção de Osso Cortical (UTE)
Itens (2.a), (2.b), (2.c) e métricas físicas de (2.d).

Executa validações em precisão de máquina (float64) com o motor oficial
MRIsim/MRI_sequencelab_py, compara a simulação de Bloch com a teoria analítica
de GRE com spoiler (ângulo de Ernst, estado estacionário transiente e razão
S₂/S₁ = exp(−ΔTE/T₂)), compara UTE Dual-Echo contra Spin Echo no fantoma cerebral
e no fantoma dedicado bone_air_15x15, calcula gradientes físicos em mT/m para
FOV = 20 cm (N = 15 e N = 256) e gera todas as figuras Matplotlib em python/out/.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
import numpy as np


REPO_ROOT = Path(__file__).resolve().parent.parent
MRISIM_PY = REPO_ROOT / "MRIsim" / "MRI_sequencelab_py"
if str(MRISIM_PY) not in sys.path:
    sys.path.insert(0, str(MRISIM_PY))

import mrisim  # noqa: E402


GAMMA_BAR_KHZ_PER_MT = 42.577478518  # 42.577478518 MHz/T = (42.577478518e3 ciclos/ms) / (1e3 mT) = 42.577478518 ciclos/(ms·mT) = kHz/mT
GAMMA_BAR_CYCLES_PER_MS_MT = 42.577478518

TISSUE_ORDER = ["bone", "fat", "gm", "wm", "csf", "lesion", "air"]
TISSUE_PT = {
    "bone": "Osso cortical",
    "fat": "Gordura",
    "gm": "Subst. cinzenta",
    "wm": "Subst. branca",
    "csf": "Líquor (CSF)",
    "lesion": "Lesão",
    "air": "Ar",
}
TISSUE_COLOR = {
    "bone": "#b45309",
    "fat": "#d97706",
    "gm": "#4b5563",
    "wm": "#2563eb",
    "csf": "#0891b2",
    "lesion": "#dc2626",
    "air": "#111827",
}


def load_all():
    tissues = mrisim.load_tissues(str(MRISIM_PY / "tissues.json"))
    ute_def = mrisim.load_json(str(REPO_ROOT / "sequences" / "ute_dual_echo.json"))
    se_def = mrisim.load_json(str(MRISIM_PY / "sequences" / "spin_echo.json"))
    brain_def = mrisim.load_json(str(MRISIM_PY / "phantoms" / "brain.json"))
    bone_air_def = mrisim.load_json(str(REPO_ROOT / "phantoms" / "bone_air_15x15.json"))
    return {
        "tissues": tissues,
        "ute_def": ute_def,
        "se_def": se_def,
        "brain_def": brain_def,
        "bone_air_def": bone_air_def,
    }


def gre_spoiled_signal(pd: float, T1: float, T2: float, alpha_deg: float, TE: float, TR: float) -> float:
    if pd <= 0.0:
        return 0.0
    alpha = math.radians(alpha_deg)
    E1 = math.exp(-TR / T1)
    mz_ss = pd * (1.0 - E1) / (1.0 - E1 * math.cos(alpha))
    return mz_ss * math.sin(alpha) * math.exp(-TE / T2)


def mz_transient_before_shot(pd: float, T1: float, alpha_deg: float, TR: float, n: int) -> float:
    alpha = math.radians(alpha_deg)
    E1 = math.exp(-TR / T1)
    ca = math.cos(alpha)
    r = E1 * ca
    mz_ss = pd * (1.0 - E1) / (1.0 - r)
    return mz_ss + (r ** n) * (pd - mz_ss)


def reconstruct_ute_dual(sim: mrisim.Simulation):
    s1 = [s for s in sim.samples if s["adc"].d.get("label") == "UTE1"]
    s2 = [s for s in sim.samples if s["adc"].d.get("label") == "UTE2"]
    rec1 = mrisim.reconstruct(sim, samples=s1) if s1 else None
    rec2 = mrisim.reconstruct(sim, samples=s2) if s2 else None
    diff_img = None
    diff_ideal = None
    if rec1 is not None and rec2 is not None:
        diff_img = rec1.image - rec2.image
        diff_ideal = rec1.ideal - rec2.ideal
    return rec1, rec2, diff_img, diff_ideal


def tissue_means(arr: np.ndarray, ph) -> dict[str, float]:
    out = {}
    for k in sorted(set(ph.label)):
        mask = np.asarray([lbl == k for lbl in ph.label], dtype=bool)
        if np.any(mask):
            out[k] = float(np.mean(arr[mask]))
    return out


def compute_physical_gradients(FOV_cm: float = 20.0) -> dict:
    FOV_m = FOV_cm / 100.0
    tau = {"pre": 0.15, "pe": 0.15, "ro1": 0.30, "fly": 0.30, "ro2": 0.60}
    out = {"FOV_cm": FOV_cm, "FOV_m": FOV_m, "gamma_bar_kHz_mT": GAMMA_BAR_KHZ_PER_MT, "durations_ms": tau, "matrices": {}}
    for N in (15, 256):
        HALF = (N - 1) // 2
        areas = {
            "G_pre": -N / 2.0,
            "G_pe_max": float(HALF),
            "G_ro1": float(N),
            "G_fly": -float(N),
            "G_ro2": float(N),
        }
        taus = {
            "G_pre": tau["pre"],
            "G_pe_max": tau["pe"],
            "G_ro1": tau["ro1"],
            "G_fly": tau["fly"],
            "G_ro2": tau["ro2"],
        }
        amps = {}
        for k, A in areas.items():
            G = abs(A) / (GAMMA_BAR_CYCLES_PER_MS_MT * taus[k] * FOV_m)
            amps[k] = round(G, 4)
        out["matrices"][f"N{N}"] = {
            "N": N,
            "HALF": HALF,
            "areas": areas,
            "amplitudes_mT_per_m": amps,
            "G_max_system_mT_per_m": round(max(amps.values()), 4),
            "total_acq_time_s_with_35prep_TR30": round((N + 35) * 0.030, 3),
        }
    return out


# ==============================================================================
# (2.a) Diagrama de pulsos sub-ms + Trajetória no espaço k
# ==============================================================================
def plot_2a(data: dict, out_dir: Path | None = None):
    tissues = data["tissues"]
    ute_def = data["ute_def"]
    S = mrisim.compile_sequence(ute_def, {}, N=15)

    fig = plt.figure(figsize=(14.5, 6.2))
    gs = fig.add_gridspec(1, 2, width_ratios=[1.55, 1.0], wspace=0.22)
    ax = fig.add_subplot(gs[0])
    axk = fig.add_subplot(gs[1])

    # Diagrama cronológico da repetição de aquisição (n = 35 -> Shot 36/50, k_y = +7)
    # Linhas horizontais: RF, G_pe, G_fe, ADC / |M_perp|
    y_rf, y_pe, y_fe, y_adc = 3.25, 2.25, 1.15, 0.05
    baselines = [y_rf, y_pe, y_fe, y_adc]
    labels = ["RF (α)", "G_pe (y)", "G_fe (x)", "ADC / Sinal\n|M⊥(t)|"]
    for y0, lbl in zip(baselines, labels):
        ax.axhline(y0, color="#cbd5e1", lw=1.0, zorder=1)
        ax.text(-0.08, y0 + 0.12, lbl, ha="right", va="center", fontsize=8.8, fontweight="bold", color="#1e293b")

    # RF: [0.10, 0.20] ms, centro tRF = 0.15 ms
    rect_rf = FancyBboxPatch((0.10, y_rf), 0.10, 0.56, boxstyle="round,pad=0.01", fc="#ef4444", ec="#991b1b", lw=1.1, zorder=3)
    ax.add_patch(rect_rf)
    ax.text(0.24, y_rf + 0.28, "RF α = 28° (0,10 ms)", ha="left", va="center", fontsize=7.8, color="#991b1b", fontweight="bold")

    # Pré-fasadores: [0.20, 0.35] ms
    ax.add_patch(FancyBboxPatch((0.20, y_pe), 0.15, 0.45, boxstyle="round,pad=0.01", fc="#fb923c", ec="#9a3412", lw=1.0, zorder=3))
    ax.text(0.39, y_pe + 0.22, "G_pe (+7, 0,15 ms)", ha="left", va="center", fontsize=7.6, color="#9a3412", fontweight="bold")

    ax.add_patch(FancyBboxPatch((0.20, y_fe - 0.36), 0.15, 0.36, boxstyle="round,pad=0.01", fc="#3b82f6", ec="#1d4ed8", lw=1.0, zorder=3))
    ax.text(0.18, y_fe - 0.18, "−N/2", ha="right", va="center", fontsize=7.5, color="#1d4ed8", fontweight="bold")

    # Eco 1: [0.35, 0.65] ms, centro tEcho1 = 0.50 ms -> TE1 = 0.35 ms
    ax.add_patch(FancyBboxPatch((0.35, y_fe), 0.30, 0.42, boxstyle="round,pad=0.01", fc="#2563eb", ec="#1e3a8a", lw=1.0, zorder=3))
    ax.text(0.50, y_fe + 0.48, "+N (Ro1)\n0,30 ms", ha="center", va="bottom", fontsize=7.5, color="#1e3a8a", fontweight="bold")
    ax.add_patch(FancyBboxPatch((0.35, y_adc), 0.30, 0.20, boxstyle="round,pad=0.01", fc="#14b8a6", ec="#0f766e", alpha=0.35, lw=1.1, zorder=2))
    ax.text(0.50, y_adc + 0.09, "UTE1", ha="center", va="center", fontsize=7.3, fontweight="bold", color="#0f766e")

    # Flyback: [1.75, 2.05] ms, área -N
    ax.add_patch(FancyBboxPatch((1.75, y_fe - 0.38), 0.30, 0.38, boxstyle="round,pad=0.01", fc="#6366f1", ec="#3730a3", lw=1.0, zorder=3))
    ax.text(1.70, y_fe - 0.19, "Flyback −N\n(0,30 ms)", ha="right", va="center", fontsize=7.4, color="#3730a3", fontweight="bold")

    # Eco 2: [2.15, 2.75] ms, centro tEcho2 = 2.45 ms -> TE2 = 2.30 ms
    ax.add_patch(FancyBboxPatch((2.15, y_fe), 0.60, 0.25, boxstyle="round,pad=0.01", fc="#2563eb", ec="#1e3a8a", lw=1.0, zorder=3))
    ax.text(2.45, y_fe + 0.31, "+N (Ro2) · 0,60 ms", ha="center", va="bottom", fontsize=7.5, color="#1e3a8a", fontweight="bold")
    ax.add_patch(FancyBboxPatch((2.15, y_adc), 0.60, 0.20, boxstyle="round,pad=0.01", fc="#a855f7", ec="#6b21a8", alpha=0.35, lw=1.1, zorder=2))
    ax.text(2.45, y_adc + 0.09, "UTE2", ha="center", va="center", fontsize=7.3, fontweight="bold", color="#6b21a8")

    # Curvas normalizadas de decaimento |M⊥(t)| / M⊥(0+) após o pulso em tRF = 0,15 ms
    t_curve = np.linspace(0.15, 2.85, 300)
    bone_sig = np.exp(-(t_curve - 0.15) / tissues["bone"]["T2"])
    gm_sig = np.exp(-(t_curve - 0.15) / tissues["gm"]["T2"])
    ax.plot(t_curve, y_adc + 0.62 * bone_sig, color="#b45309", lw=2.2, label="Osso cortical (T₂ = 0,4 ms)")
    ax.plot(t_curve, y_adc + 0.62 * gm_sig, "--", color="#475569", lw=1.6, label="Subst. cinzenta (T₂ = 100 ms)")

    # Marcadores de tRF, TE1, TE2 e setas TE1, TE2
    for tmark, lbl, col in [(0.15, "t_RF\n0,15", "#dc2626"), (0.50, "TE₁\n0,50", "#0f766e"), (2.45, "TE₂\n2,45", "#6b21a8")]:
        ax.axvline(tmark, color=col, ls=":", lw=1.1, alpha=0.75)
        ax.text(tmark, 4.08, lbl, ha="center", va="bottom", fontsize=7.5, fontweight="bold", color=col)
    ax.annotate("", xy=(0.50, -0.35), xytext=(0.15, -0.35), arrowprops=dict(arrowstyle="<->", color="#0f766e", lw=1.5))
    ax.text(0.325, -0.44, "TE₁ = 0,35 ms", ha="center", va="top", fontsize=7.8, fontweight="bold", color="#0f766e")
    ax.annotate("", xy=(2.45, -0.72), xytext=(0.15, -0.72), arrowprops=dict(arrowstyle="<->", color="#6b21a8", lw=1.5))
    ax.text(1.30, -0.81, "TE₂ = 2,30 ms (água/gordura em fase a 3 T)", ha="center", va="top", fontsize=7.8, fontweight="bold", color="#6b21a8")

    # Anotar retenção do sinal ósseo em TE1 vs TE2
    ax.scatter([0.50, 2.45], [y_adc + 0.62 * math.exp(-0.35 / 0.4), y_adc + 0.62 * math.exp(-2.30 / 0.4)], color="#b45309", zorder=5, s=36)
    ax.annotate("41,7% do sinal ósseo", xy=(0.50, y_adc + 0.62 * 0.4169), xytext=(0.76, y_adc + 0.43),
                arrowprops=dict(arrowstyle="->", color="#b45309", lw=1.0), fontsize=7.6, fontweight="bold", color="#b45309")
    ax.annotate("0,32% (zerado)", xy=(2.45, y_adc + 0.62 * 0.00318), xytext=(1.98, y_adc + 0.34),
                arrowprops=dict(arrowstyle="->", color="#b45309", lw=1.0), fontsize=7.6, fontweight="bold", color="#b45309")

    ax.legend(loc="upper right", fontsize=7.8, framealpha=0.92)
    ax.set_xlim(-0.02, 2.92)
    ax.set_ylim(-1.10, 4.55)
    ax.set_yticks([])
    ax.set_xlabel("Tempo na repetição [ms]  (após nPrep = 35 disparos; TR = 30 ms, spoiler ideal no fim do TR)", fontsize=9.2, fontweight="bold")
    ax.set_title("Diagrama UTE Dual-Echo (janela sub-ms de aquisição)", fontsize=10.5, fontweight="bold")

    # Trajetória k-space 2D unipolar para linhas representativas
    axk.axhline(0, color="#cbd5e1", lw=0.8)
    axk.axvline(0, color="#cbd5e1", lw=0.8)
    for ky in range(-7, 8):
        if ky in (-7, -3, 0, 3, 7):
            # Pré-fasador (0,0) -> (-7, ky)
            axk.plot([0, -7], [0, ky], color="#fb923c", lw=0.9, ls="--", alpha=0.55)
            # Eco 1: (-7, ky) -> (+7, ky)
            axk.annotate("", xy=(7.1, ky + 0.09), xytext=(-7.1, ky + 0.09),
                         arrowprops=dict(arrowstyle="->", color="#0d9488", lw=1.8 if ky == 7 else 1.25))
            # Flyback: (+7, ky) -> (-7, ky)
            axk.annotate("", xy=(-7.1, ky), xytext=(7.1, ky),
                         arrowprops=dict(arrowstyle="->", color="#6366f1", lw=1.0, ls=":"))
            # Eco 2: (-7, ky) -> (+7, ky)
            axk.annotate("", xy=(7.1, ky - 0.13), xytext=(-7.1, ky - 0.13),
                         arrowprops=dict(arrowstyle="->", color="#7e22ce", lw=1.8 if ky == 7 else 1.25))
        else:
            axk.plot([-7, 7], [ky, ky], color="#94a3b8", lw=0.45, alpha=0.45)

    # Legenda manual no painel k
    axk.plot([], [], "--", color="#fb923c", lw=1.4, label="Pré-fasador (−N/2, k_y)")
    axk.plot([], [], color="#0d9488", lw=2.0, label="Eco 1 UTE1 (+N, TE₁ = 0,35 ms)")
    axk.plot([], [], ":", color="#6366f1", lw=1.5, label="Flyback (−N, retorno unipolar)")
    axk.plot([], [], color="#7e22ce", lw=2.0, label="Eco 2 UTE2 (+N, TE₂ = 2,30 ms)")
    axk.scatter([0], [0], color="#dc2626", s=45, zorder=6, label="Centro (kₓ=0, k_y=0)")
    axk.legend(loc="lower right", fontsize=7.6, framealpha=0.94)
    axk.set_xlim(-8.5, 8.5)
    axk.set_ylim(-8.5, 8.5)
    axk.set_xlabel("kₓ  [ciclos / FOV]", fontsize=9.2, fontweight="bold")
    axk.set_ylabel("k_y  [ciclos / FOV]", fontsize=9.2, fontweight="bold")
    axk.set_title("Trajetória 2D no espaço k (unipolar com flyback)", fontsize=10.5, fontweight="bold")
    axk.grid(alpha=0.22)

    fig.suptitle(
        "Item (2.a) — Sequência UTE Dual-Echo portátil (50 disparos = 35 prep + 15 linhas k_y · t_active = 2,75 ms · TR = 30 ms)",
        fontsize=11.4, fontweight="bold", y=0.98
    )
    if out_dir is not None:
        out_path = out_dir / "fig_2a_diagrama_ute.png"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)
    return {"n_shots": int(S.n_shots), "TR": float(S.TR), "t_active": float(S.t_active)}


# ==============================================================================
# (2.b) Validação quantitativa: Ernst, estado estacionário e razão S2/S1
# ==============================================================================
def verify_2b(data: dict, out_dir: Path | None = None) -> dict:
    tissues = data["tissues"]
    ute_def = data["ute_def"]
    ph = mrisim.render_phantom(data["brain_def"], N=15, tissues=tissues)
    tissue_first_idx = {}
    for k in TISSUE_ORDER:
        if k in ph.label:
            tissue_first_idx[k] = list(ph.label).index(k)

    # 1) Curva de Ernst em alpha (compara ideal do disparo central n_c=42 com a fórmula exata do disparo n_c e com o regime estacionário assintótico)
    alphas = [5, 15, 28, 45, 70, 90]
    alpha_ernst_bone = math.degrees(math.acos(math.exp(-30.0 / tissues["bone"]["T1"])))
    ernst_rows = []
    max_err_shot_e1 = 0.0
    max_err_shot_e2 = 0.0
    max_ss_dev_e1 = 0.0
    for a in alphas:
        S = mrisim.compile_sequence(ute_def, {"alpha": a, "nPrep": 35, "echoMode": "dual"}, N=15)
        sim = mrisim.simulate(S, ph.M0, ph.T1, ph.T2, dt=0.05)
        rec1, rec2, _, _ = reconstruct_ute_dual(sim)
        n_center = 35 + 7
        arad = math.radians(a)
        row = {"alpha_deg": a, "tissues": {}}
        for k, idx in tissue_first_idx.items():
            t = tissues[k]
            ss1 = gre_spoiled_signal(t["pd"], t["T1"], t["T2"], a, 0.35, 30.0)
            ss2 = gre_spoiled_signal(t["pd"], t["T1"], t["T2"], a, 2.30, 30.0)
            mz42 = mz_transient_before_shot(t["pd"], t["T1"], a, 30.0, n_center) if t["pd"] > 0 else 0.0
            ex1 = mz42 * math.sin(arad) * math.exp(-0.35 / t["T2"])
            ex2 = mz42 * math.sin(arad) * math.exp(-2.30 / t["T2"])
            id1 = float(rec1.ideal[idx])
            id2 = float(rec2.ideal[idx])
            err1 = abs(id1 - ex1)
            err2 = abs(id2 - ex2)
            max_err_shot_e1 = max(max_err_shot_e1, err1)
            max_err_shot_e2 = max(max_err_shot_e2, err2)
            if a == 28:
                max_ss_dev_e1 = max(max_ss_dev_e1, abs(id1 - ss1))
            row["tissues"][k] = {
                "steady_E1": ss1, "exact_shot42_E1": ex1, "ideal_E1": id1, "err_shot_E1": err1,
                "steady_E2": ss2, "exact_shot42_E2": ex2, "ideal_E2": id2, "err_shot_E2": err2,
            }
        ernst_rows.append(row)

    # 2) Convergência transiente de M_z(t_RF^-) para alpha=28, TR=30 com nPrep=35
    S_prep = mrisim.compile_sequence(ute_def, {"alpha": 28, "nPrep": 35, "echoMode": "dual"}, N=15)
    sim_prep = mrisim.simulate(S_prep, ph.M0, ph.T1, ph.T2, dt=0.05)

    shot_start_idx = [sim_prep.index_at(n * 30.0) for n in range(50)]
    transient_info = {}
    max_mz_transient_err = 0.0
    for k, idx in tissue_first_idx.items():
        if k == "air":
            continue
        t = tissues[k]
        r = math.exp(-30.0 / t["T1"]) * math.cos(math.radians(28.0))
        mz_ss = t["pd"] * (1.0 - math.exp(-30.0 / t["T1"])) / (1.0 - r)
        n_1pct = math.log(0.01 * mz_ss / max(t["pd"] - mz_ss, 1e-12)) / math.log(r) if t["pd"] > mz_ss else 0.0
        n_1pct = max(0.0, n_1pct)
        curve_sim = []
        e1_lead = math.exp(-0.15 / t["T1"])
        for n in range(50):
            if n == 0:
                mz_sim = float(t["pd"])
            else:
                mz_start = float(sim_prep.Mz[shot_start_idx[n], idx])
                mz_sim = float(t["pd"] + (mz_start - t["pd"]) * e1_lead)
            mz_th = mz_transient_before_shot(t["pd"], t["T1"], 28.0, 30.0, n)
            max_mz_transient_err = max(max_mz_transient_err, abs(mz_sim - mz_th))
            curve_sim.append(mz_sim)
        transient_info[k] = {
            "r": r,
            "mz_ss": mz_ss,
            "n_to_1pct": n_1pct,
            "err_shot35_pct": 100.0 * abs(curve_sim[35] - mz_ss) / mz_ss,
            "err_shot42_pct": 100.0 * abs(curve_sim[42] - mz_ss) / mz_ss,
            "curve_sim": curve_sim,
        }

    # 3) Razão S2/S1 vs TE2 em TE1=0.35 ms, alpha=28, TR=30
    te2_list = [1.6, 2.0, 2.3, 3.0, 5.0, 8.0]
    decay_rows = []
    max_ratio_err = 0.0
    bone_idx = tissue_first_idx["bone"]
    for te2 in te2_list:
        S = mrisim.compile_sequence(ute_def, {"TE1": 0.35, "TE2": te2, "alpha": 28, "TR": 30, "nPrep": 35, "echoMode": "dual"}, N=15)
        sim = mrisim.simulate(S, ph.M0, ph.T1, ph.T2, dt=0.05)
        rec1, rec2, diff_img, _ = reconstruct_ute_dual(sim)
        dte = te2 - 0.35
        th_bone_ratio = math.exp(-dte / tissues["bone"]["T2"])
        sim_bone_ratio = float(rec2.ideal[bone_idx] / rec1.ideal[bone_idx])
        ratio_err = abs(sim_bone_ratio - th_bone_ratio)
        max_ratio_err = max(max_ratio_err, ratio_err)
        st1 = tissue_means(rec1.image, ph)
        st2 = tissue_means(rec2.image, ph)
        stdiff = tissue_means(diff_img, ph)
        decay_rows.append({
            "TE2_ms": te2,
            "delta_TE_ms": round(dte, 2),
            "theory_bone_ratio": th_bone_ratio,
            "ideal_bone_ratio": sim_bone_ratio,
            "ratio_err": ratio_err,
            "recon_bone_diff": stdiff["bone"],
            "recon_fat_diff": stdiff["fat"],
            "bone_over_fat_diff": stdiff["bone"] / max(stdiff["fat"], 1e-12),
            "recon_bone_E1": st1["bone"],
            "recon_bone_E2": st2["bone"],
        })

    # 4) Validação cruzada com o modo web do Prof. Bruno (dt=0.1 ms, mrisim.reconstruct padrão)
    ba15 = mrisim.render_phantom(data["bone_air_def"], N=15, tissues=tissues)
    web_crosscheck = {}
    for pname, pobj in [("brain", ph), ("bone_air_15x15", ba15)]:
        web_crosscheck[pname] = {}
        for emode in ("echo1", "echo2", "dual"):
            Sw = mrisim.compile_sequence(ute_def, {"echoMode": emode}, N=15)
            simw = mrisim.simulate(Sw, pobj.M0, pobj.T1, pobj.T2, dt=0.1)
            recw = mrisim.reconstruct(simw)
            web_crosscheck[pname][emode] = {
                "n_samples": len(simw.samples),
                "max_abs_residual": round(float(np.max(np.abs(recw.residual))), 4),
                "bone_mean_recon": float(np.mean(recw.image[np.array([l == "bone" for l in pobj.label])])),
            }

    # Plotar fig_2b_validacao_ute.png
    if out_dir is not None:
        fig, axes = plt.subplots(1, 3, figsize=(15.5, 5.0))
        # Painel 1: Curva de Ernst
        ax1 = axes[0]
        aa = np.linspace(2, 90, 200)
        for k in ["bone", "fat", "gm", "csf"]:
            t = tissues[k]
            yy = [gre_spoiled_signal(t["pd"], t["T1"], t["T2"], float(a), 0.35, 30.0) for a in aa]
            ax1.plot(aa, yy, color=TISSUE_COLOR[k], lw=2.0, label=f"{TISSUE_PT[k]} (α_E={math.degrees(math.acos(math.exp(-30.0/t['T1']))):.1f}°)")
            pts_y = [r["tissues"][k]["ideal_E1"] for r in ernst_rows]
            ax1.scatter(alphas, pts_y, color=TISSUE_COLOR[k], s=26, zorder=5)
        ax1.axvline(alpha_ernst_bone, color="#b45309", ls="--", lw=1.2)
        ax1.text(alpha_ernst_bone + 2.0, 0.006, f"α_E osso = {alpha_ernst_bone:.1f}°", fontsize=8.0, fontweight="bold", color="#b45309")
        ax1.set_title("Curva de Ernst em TE₁ = 0,35 ms (TR = 30 ms)", fontsize=10, fontweight="bold")
        ax1.set_xlabel("Ângulo de flip α [°]", fontsize=9)
        ax1.set_ylabel("|M⊥(TE₁)| estacionário vs. simulação (pontos)", fontsize=9)
        ax1.legend(fontsize=7.4, loc="upper right")
        ax1.grid(alpha=0.25)

        # Painel 2: Convergência transiente M_z(n) / M_{z,ss}
        ax2 = axes[1]
        shots = np.arange(50)
        for k in ["bone", "fat", "gm", "csf"]:
            info = transient_info[k]
            ratio = np.array(info["curve_sim"]) / info["mz_ss"]
            ax2.plot(shots, ratio, color=TISSUE_COLOR[k], lw=2.0, label=f"{TISSUE_PT[k]} (n₁%={info['n_to_1pct']:.1f})")
        ax2.axhspan(0.99, 1.01, color="#10b981", alpha=0.14, label="Faixa ±1% de M_{z,ss}")
        ax2.axvline(35, color="#0f766e", ls="--", lw=1.5)
        ax2.text(35.8, 1.55, "Início ADC\nnPrep = 35", fontsize=8.1, fontweight="bold", color="#0f766e")
        ax2.set_title("Convergência ao estado estacionário (α=28°, TR=30)", fontsize=10, fontweight="bold")
        ax2.set_xlabel("Índice da repetição n", fontsize=9)
        ax2.set_ylabel("M_z(n) / M_{z,ss}", fontsize=9)
        ax2.legend(fontsize=7.3, loc="upper right")
        ax2.grid(alpha=0.25)

        # Painel 3: Razão S₂/S₁ e isolamento Osso/Gordura vs TE₂
        ax3 = axes[2]
        dte_grid = np.linspace(1.25, 9.65, 200)
        ax3.plot(dte_grid + 0.35, np.exp(-dte_grid / 0.4), color="#b45309", lw=2.0, label="Osso exp(−ΔTE / 0,4 ms)")
        ax3.scatter([r["TE2_ms"] for r in decay_rows], [r["ideal_bone_ratio"] for r in decay_rows], color="#b45309", s=34, zorder=5, label="Simulação (ideal E2/E1)")
        ax3.plot(dte_grid + 0.35, np.exp(-dte_grid / 130.0), "--", color="#d97706", lw=1.6, label="Gordura exp(−ΔTE / 130 ms)")
        ax3.axvline(2.3, color="#6b21a8", ls=":", lw=1.4)
        ax3.text(2.48, 0.25, "TE₂ = 2,3 ms\n(em fase 3 T)", fontsize=8.0, fontweight="bold", color="#6b21a8")
        ax3.set_yscale("log")
        ax3.set_ylim(1e-11, 2.0)
        ax3.set_title("Decaimento entre ecos S₂/S₁ = exp(−ΔTE/T₂)", fontsize=10, fontweight="bold")
        ax3.set_xlabel("TE₂ [ms]  (TE₁ fixo = 0,35 ms)", fontsize=9)
        ax3.set_ylabel("Razão S₂ / S₁ (escala log)", fontsize=9)
        ax3.legend(fontsize=7.4, loc="lower left")
        ax3.grid(alpha=0.25, which="both")

        fig.suptitle(
            f"Item (2.b) — Validação física GRE-UTE: erro disparo exato E1={max_err_shot_e1:.1e}, E2={max_err_shot_e2:.1e}, Mz(n)={max_mz_transient_err:.1e}",
            fontsize=11.0, fontweight="bold", y=1.01
        )
        out_path = out_dir / "fig_2b_validacao_ute.png"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fig.savefig(out_path, dpi=200, bbox_inches="tight")
        plt.close(fig)

    summary = {
        "alpha_ernst_bone_deg": alpha_ernst_bone,
        "max_abs_err_exact_shot_E1": max_err_shot_e1,
        "max_abs_err_exact_shot_E2": max_err_shot_e2,
        "max_abs_dev_steady_state_alpha28_E1": max_ss_dev_e1,
        "max_abs_err_mz_transient": max_mz_transient_err,
        "max_abs_err_bone_ratio_across_TE2": max_ratio_err,
        "ernst_rows": ernst_rows,
        "transient_n_to_1pct": {
            k: {kk: vv for kk, vv in info.items() if kk != "curve_sim"}
            for k, info in transient_info.items()
        },
        "decay_rows": decay_rows,
        "web_mrisim_dt01_crosscheck": web_crosscheck,
    }
    if out_dir is not None:
        (out_dir / "verificacao_2b_ute.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


# ==============================================================================
# (2.c) Comparação UTE Dual-Echo vs Spin Echo (cérebro e bone_air_15x15) + Gradientes
# ==============================================================================
def verify_2c(data: dict, out_dir: Path | None = None) -> dict:
    tissues = data["tissues"]
    ute_def = data["ute_def"]
    se_def = data["se_def"]

    br15 = mrisim.render_phantom(data["brain_def"], N=15, tissues=tissues)
    ba15 = mrisim.render_phantom(data["bone_air_def"], N=15, tissues=tissues)

    def run_se(ph, TE, TR):
        S = mrisim.compile_sequence(se_def, {"TE": TE, "TR": TR, "spoiler": 1}, N=15)
        sim = mrisim.simulate(S, ph.M0, ph.T1, ph.T2, dt=0.25)
        rec = mrisim.reconstruct(sim)
        return S, sim, rec

    def run_ute(ph, nPrep=35):
        S = mrisim.compile_sequence(ute_def, {"nPrep": nPrep, "echoMode": "dual"}, N=15)
        sim = mrisim.simulate(S, ph.M0, ph.T1, ph.T2, dt=0.05)
        rec1, rec2, diff_img, diff_ideal = reconstruct_ute_dual(sim)
        return S, sim, rec1, rec2, diff_img, diff_ideal

    # Brain N=15
    S_se500, _, rec_se500 = run_se(br15, 22, 500)
    S_se4000, _, rec_se4000 = run_se(br15, 22, 4000)
    S_ute_br, _, rec_br1, rec_br2, diff_br, diff_br_ideal = run_ute(br15, nPrep=35)

    br_means = {
        "SE_22_500": tissue_means(rec_se500.image, br15),
        "SE_22_4000": tissue_means(rec_se4000.image, br15),
        "UTE_E1": tissue_means(rec_br1.image, br15),
        "UTE_E2": tissue_means(rec_br2.image, br15),
        "UTE_diff": tissue_means(diff_br, br15),
        "UTE_E1_ideal": tissue_means(rec_br1.ideal, br15),
        "UTE_E2_ideal": tissue_means(rec_br2.ideal, br15),
        "UTE_diff_ideal": tissue_means(diff_br_ideal, br15),
    }

    # bone_air_15x15 (com e sem nPrep)
    S_ba_se500, _, rec_ba_se500 = run_se(ba15, 22, 500)
    S_ba_0, _, rec_ba0_1, rec_ba0_2, diff_ba0, _ = run_ute(ba15, nPrep=0)
    S_ba_35, _, rec_ba35_1, rec_ba35_2, diff_ba35, diff_ba35_ideal = run_ute(ba15, nPrep=35)

    ba_means = {
        "SE_22_500": tissue_means(rec_ba_se500.image, ba15),
        "UTE_nPrep35_E1": tissue_means(rec_ba35_1.image, ba15),
        "UTE_nPrep35_E2": tissue_means(rec_ba35_2.image, ba15),
        "UTE_nPrep35_diff": tissue_means(diff_ba35, ba15),
        "UTE_nPrep0_E1": tissue_means(rec_ba0_1.image, ba15),
        "UTE_nPrep0_E2": tissue_means(rec_ba0_2.image, ba15),
        "UTE_nPrep0_diff": tissue_means(diff_ba0, ba15),
    }

    grad_specs = compute_physical_gradients(FOV_cm=20.0)

    if out_dir is not None:
        # Figura 2c-1: Cérebro N=15
        fig, axes = plt.subplots(1, 5, figsize=(16.0, 3.7))
        panels = [
            ("Spin Echo (22/500)\nT_acq = 7,50 s", np.abs(rec_se500.image), "gray"),
            ("Spin Echo (22/4000)\nT_acq = 60,0 s", np.abs(rec_se4000.image), "gray"),
            ("UTE Eco 1 (0,35 ms)\nosso = +0,0207", np.abs(rec_br1.image), "gray"),
            ("UTE Eco 2 (2,30 ms)\nosso = +0,0001", np.abs(rec_br2.image), "gray"),
            ("UTE (Eco 1 − Eco 2)\nosso / gord = 8,18×", np.maximum(0.0, diff_br), "inferno"),
        ]
        for ax, (title, img, cmap) in zip(axes, panels):
            ax.imshow(img.reshape(15, 15), cmap=cmap, vmin=0.0, vmax=float(np.max(img)))
            ax.set_title(title, fontsize=9.2, fontweight="bold")
            ax.set_xticks([])
            ax.set_yticks([])
        fig.suptitle(
            "Item (2.c) — Cérebro (N = 15): Spin Echo convencional vs. UTE Dual-Echo (T_acq = 1,50 s, 40× mais rápido que SE 22/4000)",
            fontsize=11.0, fontweight="bold", y=1.02
        )
        fig.savefig(out_dir / "fig_2c_ute_vs_se_cerebro.png", dpi=200, bbox_inches="tight")
        plt.close(fig)

        # Figura 2c-2: Fantoma bone_air_15x15 (Osso vs Ar) e efeito de nPrep
        fig2, axes2 = plt.subplots(1, 5, figsize=(16.0, 3.8))
        # Painel 1: Mapa anatômico de PD
        rgb_map = np.zeros((15 * 15, 3))
        for idx_p, lbl in enumerate(ba15.label):
            hc = tissues[lbl]["color"].lstrip("#")
            rgb_map[idx_p] = [int(hc[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
        axes2[0].imshow(rgb_map.reshape(15, 15, 3))
        axes2[0].set_title("Fantoma bone_air\nOsso (esq) · Ar (dir)", fontsize=9.2, fontweight="bold")
        axes2[0].set_xticks([]); axes2[0].set_yticks([])

        panels2 = [
            ("SE (22/500 ms)\nosso = ar = 0", np.abs(rec_ba_se500.image), "gray"),
            ("UTE Eco 1 (0,35 ms)\nosso visível (+0,0205)", np.abs(rec_ba35_1.image), "gray"),
            ("UTE Eco 2 (2,30 ms)\nosso decai (≈ 0)", np.abs(rec_ba35_2.image), "gray"),
            ("Diferença (Eco1 − Eco2)\nOsso isolado (+0,0204)", np.maximum(0.0, diff_ba35), "inferno"),
        ]
        for ax, (title, img, cmap) in zip(axes2[1:], panels2):
            ax.imshow(img.reshape(15, 15), cmap=cmap, vmin=0.0, vmax=float(np.max(img)))
            ax.set_title(title, fontsize=9.2, fontweight="bold")
            ax.set_xticks([]); ax.set_yticks([])
        fig2.suptitle(
            f"Item (2.c) — Separação Osso Cortical vs. Cavidade de Ar (bone_air_15x15, nPrep=35: resíduo E1={np.max(np.abs(rec_ba35_1.residual)):.4f} vs nPrep=0: {np.max(np.abs(rec_ba0_1.residual)):.4f})",
            fontsize=10.6, fontweight="bold", y=1.02
        )
        fig2.savefig(out_dir / "fig_2c_osso_vs_ar.png", dpi=200, bbox_inches="tight")
        plt.close(fig2)

    out = {
        "brain_N15": {
            "T_acq_SE_500_s": float(S_se500.n_shots * S_se500.TR / 1000.0),
            "T_acq_SE_4000_s": float(S_se4000.n_shots * S_se4000.TR / 1000.0),
            "T_acq_UTE_s": float(S_ute_br.n_shots * S_ute_br.TR / 1000.0),
            "bone_over_fat_diff": br_means["UTE_diff"]["bone"] / max(br_means["UTE_diff"]["fat"], 1e-12),
            "bone_E1_residual_max": float(np.max(np.abs(rec_br1.residual))),
            "bone_E2_residual_max": float(np.max(np.abs(rec_br2.residual))),
            "means": br_means,
        },
        "bone_air_N15": {
            "nPrep35_E1_residual_max": float(np.max(np.abs(rec_ba35_1.residual))),
            "nPrep35_E2_residual_max": float(np.max(np.abs(rec_ba35_2.residual))),
            "nPrep0_E1_residual_max": float(np.max(np.abs(rec_ba0_1.residual))),
            "nPrep0_E2_residual_max": float(np.max(np.abs(rec_ba0_2.residual))),
            "bone_over_fat_diff_nPrep35": ba_means["UTE_nPrep35_diff"]["bone"] / max(ba_means["UTE_nPrep35_diff"]["fat"], 1e-12),
            "means": ba_means,
        },
        "physical_gradients_FOV20cm": grad_specs,
    }
    if out_dir is not None:
        (out_dir / "verificacao_2c_ute.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    return out


def main():
    parser = argparse.ArgumentParser(description="Verificações e figuras da Seção 2 — Detecção de Osso (UTE).")
    parser.add_argument("--no-save", action="store_true", help="Executa verificações sem gravar arquivos em python/out/.")
    args = parser.parse_args()

    out_dir = None if args.no_save else Path(__file__).resolve().parent / "out"
    data = load_all()

    r2a = plot_2a(data, out_dir)
    print(f"[2.a] Diagrama UTE: n_shots={r2a['n_shots']}, TR={r2a['TR']} ms, t_active={r2a['t_active']:.2f} ms")

    r2b = verify_2b(data, out_dir)
    wc = r2b["web_mrisim_dt01_crosscheck"]
    print(f"[2.b] Ernst osso={r2b['alpha_ernst_bone_deg']:.2f}° | err shot42 E1={r2b['max_abs_err_exact_shot_E1']:.2e}, E2={r2b['max_abs_err_exact_shot_E2']:.2e} | ss dev (α=28°)={r2b['max_abs_dev_steady_state_alpha28_E1']:.2e} | err Mz(n)={r2b['max_abs_err_mz_transient']:.2e} | err S2/S1={r2b['max_abs_err_bone_ratio_across_TE2']:.2e}")
    print(f"[2.b] Cross-check MRIsim Web (dt=0.1): brain E1/E2/dual maxRes={wc['brain']['echo1']['max_abs_residual']:.4f}/{wc['brain']['echo2']['max_abs_residual']:.4f}/{wc['brain']['dual']['max_abs_residual']:.4f} | bone_air E1/E2={wc['bone_air_15x15']['echo1']['max_abs_residual']:.4f}/{wc['bone_air_15x15']['echo2']['max_abs_residual']:.4f}")

    r2c = verify_2c(data, out_dir)
    br = r2c["brain_N15"]
    ba = r2c["bone_air_N15"]
    print(f"[2.c] Cérebro N=15: UTE E1 osso={br['means']['UTE_E1']['bone']:.5f}, E2 osso={br['means']['UTE_E2']['bone']:.5f}, diff osso={br['means']['UTE_diff']['bone']:.5f}, osso/gordura={br['bone_over_fat_diff']:.2f}x")
    print(f"[2.c] bone_air N=15: diff osso={ba['means']['UTE_nPrep35_diff']['bone']:.5f}, ar={ba['means']['UTE_nPrep35_diff']['air']:.5f} | resíduo nPrep=0->{ba['nPrep0_E1_residual_max']:.4f}, nPrep=35->{ba['nPrep35_E1_residual_max']:.4f}")
    g15 = r2c["physical_gradients_FOV20cm"]["matrices"]["N15"]["amplitudes_mT_per_m"]
    g256 = r2c["physical_gradients_FOV20cm"]["matrices"]["N256"]["amplitudes_mT_per_m"]
    print(f"[2.c] Gradientes FOV=20cm (mT/m): N=15 max={max(g15.values()):.2f} | N=256 max={max(g256.values()):.2f}")


if __name__ == "__main__":
    main()
