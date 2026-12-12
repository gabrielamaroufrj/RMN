#!/usr/bin/env python3
"""
FIW478 — Imagens por RMN (2026.2) · Seção 1: Itens (1.e), (1.f), (1.g) e (1.h)
Verificações numéricas em dupla precisão (float64) sobre MRIsim/MRI_sequencelab_py
e geração das figuras Matplotlib para:
  - (1.e) Spin Echo com 1 repetição inicial de preparação (shots = N+1, adc if n > 0)
  - (1.f) Fantoma 9x9 metade SC / metade SB e cérebro (N=15) vs. fórmula analítica de 1.a
  - (1.g) Fast Spin Echo (T2) vs. Spin Echo (T2) em N=15 e N=9
  - (1.h) Experimento Monte Carlo com ruído gaussiano complexo no espaço k a tempo total fixo
"""

from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


REPO_ROOT = Path(__file__).resolve().parent.parent
MRISIM_PY = REPO_ROOT / "MRIsim" / "MRI_sequencelab_py"
if str(MRISIM_PY) not in sys.path:
    sys.path.insert(0, str(MRISIM_PY))

import mrisim  # noqa: E402


def steady_echo_signal(t: dict, TE: float, TR: float) -> float:
    if t["pd"] == 0 or TR <= TE / 2.0:
        return 0.0
    mz_pre = t["pd"] * (1.0 - 2.0 * np.exp(-(TR - TE / 2.0) / t["T1"]) + np.exp(-TR / t["T1"]))
    return float(max(0.0, mz_pre) * np.exp(-TE / t["T2"]))


def make_ss_variant(seq_def: dict) -> dict:
    d = copy.deepcopy(seq_def)
    d["shots"] = "N + 1"
    d["shotVars"] = {"step": "pe[floor(max(0, n - 1))]"}
    for ev in d["events"]:
        if ev["type"] == "adc":
            ev["if"] = "n > 0"
    return d


def load_all():
    tissues = mrisim.load_tissues(str(MRISIM_PY / "tissues.json"))
    se_orig = mrisim.load_json(str(MRISIM_PY / "sequences" / "spin_echo.json"))
    se_ss = mrisim.load_json(str(REPO_ROOT / "sequences" / "spin_echo_ss.json"))
    se_short = mrisim.load_json(str(REPO_ROOT / "sequences" / "spin_echo_short_te.json"))
    se_short_ss = make_ss_variant(se_short)
    fse = mrisim.load_json(str(MRISIM_PY / "sequences" / "fast_spin_echo.json"))
    sq_def = mrisim.load_json(str(MRISIM_PY / "phantoms" / "square_air.json"))
    br_def = mrisim.load_json(str(MRISIM_PY / "phantoms" / "brain.json"))
    half_def = mrisim.load_json(str(REPO_ROOT / "phantoms" / "gm_wm_half_9x9.json"))
    return {
        "tissues": tissues,
        "se_orig": se_orig,
        "se_ss": se_ss,
        "se_short_ss": se_short_ss,
        "fse": fse,
        "sq_def": sq_def,
        "br_def": br_def,
        "half_def": half_def,
    }


def _ranks(vals: np.ndarray) -> np.ndarray:
    order = np.argsort(vals)
    r = np.empty_like(vals, dtype=float)
    r[order] = np.arange(len(vals), dtype=float)
    return r


def pearson_r(a: np.ndarray, b: np.ndarray) -> float:
    aa = a - np.mean(a)
    bb = b - np.mean(b)
    den = np.sqrt(np.sum(aa * aa) * np.sum(bb * bb))
    return float(np.sum(aa * bb) / den) if den > 0 else 0.0


def spearman_rho(a: np.ndarray, b: np.ndarray) -> float:
    return pearson_r(_ranks(a), _ranks(b))


# ==============================================================================
# (1.e) Preparação estacionária (N+1 disparos, adc somente para n > 0)
# ==============================================================================
def verify_1e(data: dict, out_dir: Path | None = None) -> tuple[dict, dict]:
    tissues = data["tissues"]
    se_orig = data["se_orig"]
    se_ss = data["se_ss"]

    sq5 = mrisim.render_phantom(data["sq_def"], N=5, tissues=tissues)
    br15 = mrisim.render_phantom(data["br_def"], N=15, tissues=tissues)

    cases_spec = [
        ("square_air_TR200", "Quadrado 5×5 (TR=200 ms)", sq5, 32, 200),
        ("square_air_TR500", "Quadrado 5×5 (TR=500 ms)", sq5, 32, 500),
        ("square_air_TR2000", "Quadrado 5×5 (TR=2000 ms)", sq5, 32, 2000),
        ("brain_T1_22_500", "Cérebro 15×15 (T₁: 22/500)", br15, 22, 500),
        ("brain_T2_140_4000", "Cérebro 15×15 (T₂: 140/4000)", br15, 140, 4000),
    ]

    cases_out = []
    cache_plot = {}

    for key, label, ph, TE, TR in cases_spec:
        S0 = mrisim.compile_sequence(se_orig, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=ph.N)
        sim0 = mrisim.simulate(S0, ph.M0, ph.T1, ph.T2)
        rec0 = mrisim.reconstruct(sim0)

        S1 = mrisim.compile_sequence(se_ss, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=ph.N)
        sim1 = mrisim.simulate(S1, ph.M0, ph.T1, ph.T2)
        rec1 = mrisim.reconstruct(sim1)

        assert S1.n_shots == ph.N + 1
        assert len(sim1.samples) == ph.N * ph.N
        assert all(s["shot"] >= 1 for s in sim1.samples)

        max0 = float(np.max(np.abs(rec0.residual)))
        rms0 = float(np.sqrt(np.mean(rec0.residual ** 2)))
        max1 = float(np.max(np.abs(rec1.residual)))
        rms1 = float(np.sqrt(np.mean(rec1.residual ** 2)))

        cases_out.append({
            "key": key,
            "label": label,
            "N": ph.N,
            "TE": TE,
            "TR": TR,
            "orig_shots": S0.n_shots,
            "ss_shots": S1.n_shots,
            "ss_samples": len(sim1.samples),
            "orig_max_abs_res": max0,
            "orig_rms_res": rms0,
            "ss_max_abs_res": max1,
            "ss_rms_res": rms1,
            "drop_factor_max": max0 / max(max1, 1e-15),
            "drop_factor_rms": rms0 / max(rms1, 1e-15),
        })

        if key in ("square_air_TR200", "brain_T1_22_500"):
            cache_plot[key] = {
                "N": ph.N,
                "label": label,
                "TE": TE,
                "TR": TR,
                "img0": rec0.grid(np.abs(rec0.image)),
                "res0": rec0.grid(rec0.residual),
                "img1": rec1.grid(np.abs(rec1.image)),
                "res1": rec1.grid(rec1.residual),
                "max0": max0,
                "max1": max1,
                "drop": max0 / max(max1, 1e-15),
            }

    res = {
        "sequence_ss": str((REPO_ROOT / "sequences" / "spin_echo_ss.json").relative_to(REPO_ROOT)),
        "cases": cases_out,
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "verificacao_1e.json").write_text(json.dumps(res, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        plot_1e(cache_plot, out_dir / "fig_1e_residuo_ss.png")

    return res, cache_plot


def plot_1e(cache: dict, out_path: Path) -> None:
    fig, axes = plt.subplots(2, 4, figsize=(14.4, 7.3), gridspec_kw={"wspace": 0.28, "hspace": 0.34})
    rows = ["square_air_TR200", "brain_T1_22_500"]

    for r_idx, key in enumerate(rows):
        d = cache[key]
        vmax_img = max(float(np.max(d["img0"])), float(np.max(d["img1"])), 1e-9)
        ax0, ax1, ax2, ax3 = axes[r_idx]

        ax0.imshow(d["img0"], cmap="gray", vmin=0, vmax=vmax_img, origin="upper")
        ax0.set_title(f"{d['label']}\nOriginal (N={d['N']} shots)", fontsize=9.6, fontweight="bold")
        ax0.set_xticks([]); ax0.set_yticks([])

        im1 = ax1.imshow(d["res0"] * 100.0, cmap="RdBu_r", vmin=-d["max0"] * 100.0, vmax=d["max0"] * 100.0, origin="upper")
        ax1.set_title(f"Resíduo Original\nmáx |res| = {d['max0']*100:.2f}%", fontsize=9.6, fontweight="bold", color="#991b1b")
        ax1.set_xticks([]); ax1.set_yticks([])
        cb1 = fig.colorbar(im1, ax=ax1, fraction=0.046, pad=0.03)
        cb1.set_label("% do máx. ideal", fontsize=8)

        ax2.imshow(d["img1"], cmap="gray", vmin=0, vmax=vmax_img, origin="upper")
        ax2.set_title(f"Estacionário (N+1={d['N']+1} shots)\nADC ligado apenas em n > 0", fontsize=9.6, fontweight="bold")
        ax2.set_xticks([]); ax2.set_yticks([])

        im3 = ax3.imshow(d["res1"] * 100.0, cmap="RdBu_r", vmin=-d["max1"] * 100.0, vmax=d["max1"] * 100.0, origin="upper")
        ax3.set_title(
            f"Resíduo Estacionário (escala própria)\nmáx |res| = {d['max1']*100:.4f}% (queda {d['drop']:.0f}×)",
            fontsize=9.3, fontweight="bold", color="#065f46"
        )
        ax3.set_xticks([]); ax3.set_yticks([])
        cb3 = fig.colorbar(im3, ax=ax3, fraction=0.046, pad=0.03)
        cb3.set_label("% do máx. ideal", fontsize=8)

    fig.suptitle(
        "Item (1.e) — Remoção do artefato da 1ª repetição via 1 disparo inicial sem aquisição (shots = N + 1)",
        fontsize=11.8, fontweight="bold", y=0.98
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


# ==============================================================================
# (1.f) Fantoma 9x9 (SC/SB) e Cérebro (N=15) nas ponderações de 0.g e ótimos 1.d
# ==============================================================================
PROTOCOLS_1F = [
    ("0g_dp", "0.g · DP", "se_ss", 22, 4000),
    ("0g_t2", "0.g · T₂", "se_ss", 140, 4000),
    ("0g_t1", "0.g · T₁", "se_ss", 22, 500),
    ("1d_c1_t2", "1.d · C₁ máx (T₂)", "se_ss", 200, 4000),
    ("1d_c2c3_dp", "1.d · C₂/C₃ máx (DP)", "se_ss", 26, 4000),
    ("1d_c3_t1", "1.d · C₃ 2º máx (T₁ pág.)", "se_ss", 22, 300),
    ("1d_c2_t1", "1.d · C₂ 2º máx (T₁ pág.)", "se_ss", 22, 450),
    ("1d_c3_t1_short", "1.d · C₃ 2º máx (T₁ TE=6)", "se_short_ss", 6, 315),
]


def verify_1f(data: dict, out_dir: Path | None = None) -> tuple[dict, dict]:
    tissues = data["tissues"]
    half9 = mrisim.render_phantom(data["half_def"], N=9, tissues=tissues)
    br15 = mrisim.render_phantom(data["br_def"], N=15, tissues=tissues)

    gm_mask9 = np.array([l == "gm" for l in half9.label])
    wm_mask9 = np.array([l == "wm" for l in half9.label])
    air_mask9 = np.array([l == "air" for l in half9.label])
    assert int(gm_mask9.sum()) == 36 and int(wm_mask9.sum()) == 36 and int(air_mask9.sum()) == 9

    tissue_keys = ["csf", "lesion", "fat", "gm", "wm", "bone", "air"]
    br_masks = {k: np.array([l == k for l in br15.label]) for k in tissue_keys}

    rows_half = []
    rows_brain = []
    plot_half = []
    plot_brain = []

    for pid, title, seq_key, TE, TR in PROTOCOLS_1F:
        sdef = data[seq_key]
        # 1) Fantoma 9x9 SC / SB
        S9 = mrisim.compile_sequence(sdef, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=9)
        sim9 = mrisim.simulate(S9, half9.M0, half9.T1, half9.T2)
        rec9 = mrisim.reconstruct(sim9)

        mean_gm = float(np.mean(rec9.image[gm_mask9]))
        std_gm = float(np.std(rec9.image[gm_mask9]))
        mean_wm = float(np.mean(rec9.image[wm_mask9]))
        std_wm = float(np.std(rec9.image[wm_mask9]))
        mean_air = float(np.mean(np.abs(rec9.image[air_mask9])))

        th_gm = steady_echo_signal(tissues["gm"], TE, TR)
        th_wm = steady_echo_signal(tissues["wm"], TE, TR)
        err_gm = abs(mean_gm - th_gm)
        err_wm = abs(mean_wm - th_wm)
        ideal_err = max(
            abs(float(np.mean(rec9.ideal[gm_mask9])) - th_gm),
            abs(float(np.mean(rec9.ideal[wm_mask9])) - th_wm),
        )
        assert err_gm < 2e-4 and err_wm < 2e-4, f"Erro 9x9 elevado em {pid}: {err_gm}, {err_wm}"
        assert ideal_err < 1e-14

        max_res9 = float(np.max(np.abs(rec9.residual)))
        rows_half.append({
            "id": pid,
            "title": title,
            "TE": TE,
            "TR": TR,
            "mean_SC": mean_gm,
            "std_SC": std_gm,
            "formula_SC": th_gm,
            "abs_err_SC": err_gm,
            "mean_SB": mean_wm,
            "std_SB": std_wm,
            "formula_SB": th_wm,
            "abs_err_SB": err_wm,
            "mean_air_abs": mean_air,
            "ideal_max_err_vs_1a": ideal_err,
            "ratio_C1": max(mean_gm / mean_wm, mean_wm / mean_gm),
            "diff_C2": abs(mean_gm - mean_wm),
            "eff_C3": abs(mean_gm - mean_wm) / np.sqrt(TR / 1000.0),
            "max_abs_res": max_res9,
            "t_acq_s": S9.t_end / 1000.0,
        })
        plot_half.append({
            "title": f"{title}\n(TE={TE}, TR={TR} ms)",
            "img": rec9.grid(rec9.image),
            "sc": mean_gm,
            "sb": mean_wm,
            "err": max(err_gm, err_wm),
            "res": max_res9,
        })

        # 2) Fantoma Cérebro N=15
        S15 = mrisim.compile_sequence(sdef, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=15)
        sim15 = mrisim.simulate(S15, br15.M0, br15.T1, br15.T2)
        rec15 = mrisim.reconstruct(sim15)

        means_15 = {k: float(np.mean(rec15.image[br_masks[k]])) for k in tissue_keys}
        max_res15 = float(np.max(np.abs(rec15.residual)))
        rms_res15 = float(np.sqrt(np.mean(rec15.residual ** 2)))
        rows_brain.append({
            "id": pid,
            "title": title,
            "TE": TE,
            "TR": TR,
            "tissue_means": means_15,
            "SC_over_SB": means_15["gm"] / means_15["wm"],
            "abs_SC_minus_SB": abs(means_15["gm"] - means_15["wm"]),
            "max_abs_res": max_res15,
            "rms_res": rms_res15,
            "t_acq_s": S15.t_end / 1000.0,
        })
        plot_brain.append({
            "title": f"{title}\n(TE={TE}, TR={TR} ms)",
            "img": rec15.grid(np.maximum(0.0, rec15.image)),
            "means": means_15,
            "max_res": max_res15,
        })

    res = {
        "phantom_half_9x9": {"gm_pixels": 36, "air_pixels": 9, "wm_pixels": 36, "protocols": rows_half},
        "phantom_brain_N15": {
            "pixel_counts": {k: int(br_masks[k].sum()) for k in tissue_keys},
            "protocols": rows_brain,
        },
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "verificacao_1f.json").write_text(json.dumps(res, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        plot_1f_grid(
            plot_half,
            "Item (1.f) — Fantoma 9×9 metade SC (esq.) / metade SB (dir.): rec.image estacionário vs. fórmula 1.a",
            out_dir / "fig_1f_sc_sb_9x9.png",
            is_brain=False,
        )
        plot_1f_grid(
            plot_brain,
            "Item (1.f) — Fantoma Cérebro (N = 15, Spin Echo estacionário) nas ponderações 0.g e ótimos 1.d",
            out_dir / "fig_1f_cerebro_n15.png",
            is_brain=True,
        )

    return res, {"half": plot_half, "brain": plot_brain}


def plot_1f_grid(panels: list, suptitle: str, out_path: Path, is_brain: bool) -> None:
    fig, axes = plt.subplots(2, 4, figsize=(14.4, 7.6), gridspec_kw={"wspace": 0.16, "hspace": 0.34})
    for ax, p in zip(axes.flat, panels):
        vmax = float(np.max(p["img"])) if is_brain else max(0.65, float(np.max(p["img"])))
        ax.imshow(p["img"], cmap="gray", vmin=0.0, vmax=vmax, origin="upper")
        ax.set_title(p["title"], fontsize=9.4, fontweight="bold", pad=6)
        ax.set_xticks([]); ax.set_yticks([])
        if not is_brain:
            sub = f"SC={p['sc']:.4f} · SB={p['sb']:.4f}\n|Δ_fórmula|={p['err']:.1e} · res={p['res']:.2e}"
        else:
            m = p["means"]
            sub = f"Líq={m['csf']:.3f} · Les={m['lesion']:.3f} · Gord={m['fat']:.3f}\nSC={m['gm']:.3f} · SB={m['wm']:.3f} · res={p['max_res']:.2e}"
        ax.set_xlabel(sub, fontsize=7.8, labelpad=4)

    fig.suptitle(suptitle, fontsize=11.6, fontweight="bold", y=0.99)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


# ==============================================================================
# (1.g) Fast Spin Echo (T2) vs Spin Echo (T2)
# ==============================================================================
def verify_1g(data: dict, out_dir: Path | None = None) -> tuple[dict, dict]:
    tissues = data["tissues"]
    se_ss = data["se_ss"]
    fse = data["fse"]

    def run_pair(N: int, se_te: float, esp: int, order: str = "linear") -> dict:
        ph = mrisim.render_phantom(data["br_def"], N=N, tissues=tissues)
        S_se = mrisim.compile_sequence(se_ss, {"TE": se_te, "TR": 4000, "spoiler": True}, lang="pt", N=N)
        sim_se = mrisim.simulate(S_se, ph.M0, ph.T1, ph.T2)
        rec_se = mrisim.reconstruct(sim_se)

        S_fse = mrisim.compile_sequence(fse, {"ESP": esp, "order": order}, lang="pt", N=N)
        sim_fse = mrisim.simulate(S_fse, ph.M0, ph.T1, ph.T2)
        rec_fse = mrisim.reconstruct(sim_fse)

        t_keys = ["csf", "lesion", "fat", "gm", "wm"] + (["bone"] if "bone" in ph.label else [])
        means_se = {}
        means_fse = {}
        for k in t_keys:
            m = np.array([l == k for l in ph.label])
            means_se[k] = float(np.mean(rec_se.image[m]))
            means_fse[k] = float(np.mean(rec_fse.image[m]))

        pe_order = [int(v) for v in S_fse.ctx0["pe"]]
        echo_times = [(i + 1) * float(esp) for i in range(N)]
        W_by_ky = {}
        for k in ["csf", "gm", "wm"]:
            W_by_ky[k] = [float(np.exp(-t_e / tissues[k]["T2"])) for t_e in echo_times]

        col_mid = N // 2
        img_se_2d = rec_se.grid(np.abs(rec_se.image))
        img_fse_2d = rec_fse.grid(np.abs(rec_fse.image))
        profile_se = img_se_2d[:, col_mid].tolist()
        profile_fse = img_fse_2d[:, col_mid].tolist()

        return {
            "N": N,
            "SE_TE": se_te,
            "SE_TR": 4000,
            "SE_t_acq_ms": float(S_se.t_end),
            "FSE_ESP": esp,
            "FSE_order": order,
            "FSE_TEeff": float(S_fse.ctx0["TEeff"]),
            "FSE_t_acq_ms": float(S_fse.t_end),
            "speedup": float(S_se.t_end / S_fse.t_end),
            "means_se": means_se,
            "means_fse": means_fse,
            "SC_over_SB_se": means_se["gm"] / means_se["wm"],
            "SC_over_SB_fse": means_fse["gm"] / means_fse["wm"],
            "SE_max_abs_res": float(np.max(np.abs(rec_se.residual))),
            "FSE_max_abs_res": float(np.max(np.abs(rec_fse.residual))),
            "pe_order": pe_order,
            "echo_times_ms": echo_times,
            "W_by_echo": W_by_ky,
            "center_col_y_profile_se": profile_se,
            "center_col_y_profile_fse": profile_fse,
            "_arrays": {
                "img_se": img_se_2d,
                "img_fse": img_fse_2d,
                "res_fse": rec_fse.grid(rec_fse.residual),
            },
        }

    c15_200 = run_pair(15, 200, 26, "linear")
    c15_140 = run_pair(15, 140, 26, "linear")
    c15_centric = run_pair(15, 200, 26, "centric")
    c15_centerLast = run_pair(15, 200, 26, "centerLast")
    c9_140 = run_pair(9, 140, 28, "linear")

    def strip_arr(d: dict) -> dict:
        return {k: v for k, v in d.items() if k != "_arrays"}

    res = {
        "N15_SE200_vs_FSE_linear_TEeff208": strip_arr(c15_200),
        "N15_SE140_vs_FSE_linear_TEeff208": strip_arr(c15_140),
        "N15_FSE_centric_TEeff26": strip_arr(c15_centric),
        "N15_FSE_centerLast_TEeff390": strip_arr(c15_centerLast),
        "N9_SE140_vs_FSE_linear_TEeff140": strip_arr(c9_140),
    }
    cache = {
        "c15_200": c15_200,
        "c15_centric": c15_centric,
        "c15_centerLast": c15_centerLast,
        "c9_140": c9_140,
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "verificacao_1g.json").write_text(json.dumps(res, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        plot_1g(cache, out_dir / "fig_1g_se_vs_fse.png")

    return res, cache


def plot_1g(cache: dict, out_path: Path) -> None:
    c15 = cache["c15_200"]
    c9 = cache["c9_140"]

    fig = plt.figure(figsize=(14.6, 8.2))
    gs = fig.add_gridspec(2, 4, hspace=0.35, wspace=0.26)

    # Linha 1: imagens comparativas
    ax0 = fig.add_subplot(gs[0, 0])
    vmax15 = max(float(np.max(c15["_arrays"]["img_se"])), float(np.max(c15["_arrays"]["img_fse"])))
    ax0.imshow(c15["_arrays"]["img_se"], cmap="gray", vmin=0, vmax=vmax15, origin="upper")
    ax0.set_title(f"N=15 · Spin Echo (TE=200)\nT_acq = {c15['SE_t_acq_ms']/1000:.1f} s · res={c15['SE_max_abs_res']:.1e}", fontsize=9.3, fontweight="bold")
    ax0.set_xticks([]); ax0.set_yticks([])

    ax1 = fig.add_subplot(gs[0, 1])
    ax1.imshow(c15["_arrays"]["img_fse"], cmap="gray", vmin=0, vmax=vmax15, origin="upper")
    ax1.set_title(f"N=15 · FSE linear (ESP=26)\nTE_ef=208 ms · {c15['FSE_t_acq_ms']:.0f} ms ({c15['speedup']:.0f}×)", fontsize=9.1, fontweight="bold", color="#0369a1")
    ax1.set_xticks([]); ax1.set_yticks([])

    ax2 = fig.add_subplot(gs[0, 2])
    mr15 = c15["FSE_max_abs_res"]
    im2 = ax2.imshow(c15["_arrays"]["res_fse"] * 100.0, cmap="RdBu_r", vmin=-mr15 * 100.0, vmax=mr15 * 100.0, origin="upper")
    ax2.set_title(f"N=15 · Resíduo FSE\nmáx |res| = {mr15*100:.2f}% (borram. y)", fontsize=9.1, fontweight="bold", color="#991b1b")
    ax2.set_xticks([]); ax2.set_yticks([])
    cb2 = fig.colorbar(im2, ax=ax2, fraction=0.046, pad=0.03)
    cb2.set_label("% do máx. ideal", fontsize=8)

    ax3 = fig.add_subplot(gs[0, 3])
    vmax9 = max(float(np.max(c9["_arrays"]["img_se"])), float(np.max(c9["_arrays"]["img_fse"])))
    ax3.imshow(c9["_arrays"]["img_fse"], cmap="gray", vmin=0, vmax=vmax9, origin="upper")
    ax3.set_title(f"N=9 · FSE linear (ESP=28)\nTE_ef=140 ms exato ({c9['speedup']:.0f}×)", fontsize=9.1, fontweight="bold", color="#065f46")
    ax3.set_xticks([]); ax3.set_yticks([])

    # Linha 2: filtro W(k_y), perfil vertical y e ordens centric/centerLast
    ax_w = fig.add_subplot(gs[1, 0:2])
    ky_vals = c15["pe_order"]
    for k, lbl, col in [("csf", "Líquor (T₂=2000 ms)", "#2457c5"), ("gm", "SC (T₂=100 ms)", "#475569"), ("wm", "SB (T₂=80 ms)", "#0284c7")]:
        ax_w.plot(ky_vals, c15["W_by_echo"][k], "o-", lw=2.0, ms=4.5, color=col, label=lbl)
    ax_w.axvline(0.0, color="#0f172a", ls="--", lw=1.1, label=r"$k_y=0 \Rightarrow T_{E,\mathrm{ef}}=208\text{ ms}$")
    ax_w.set_title(r"Filtro $W(k_y) = e^{-T_E(k_y)/T_2}$ no trem de 15 ecos (linear)", fontsize=9.8, fontweight="bold")
    ax_w.set_xlabel(r"$k_y$ (ordem linear $-7 \ldots +7$)", fontsize=9)
    ax_w.set_ylabel("Fator de decaimento $T_2$", fontsize=9)
    ax_w.set_ylim(0.0, 1.05)
    ax_w.grid(alpha=0.25)
    ax_w.legend(fontsize=8.0, loc="upper right")

    ax_p = fig.add_subplot(gs[1, 2:4])
    ys = np.arange(15) - 7
    ax_p.plot(ys, c15["center_col_y_profile_se"], "s-", lw=2.0, ms=4.5, color="#be185d", label="SE (TE=200, TR=4000)")
    ax_p.plot(ys, c15["center_col_y_profile_fse"], "o-", lw=2.0, ms=4.5, color="#0284c7", label="FSE linear (ESP=26, TE_ef=208)")
    ax_p.set_title("Perfil na coluna central (direção y): salto do líquor e borramento", fontsize=9.8, fontweight="bold")
    ax_p.set_xlabel("Posição y em pixels (−7 a +7)", fontsize=9)
    ax_p.set_ylabel("Intensidade reconstruída (|M_⊥|)", fontsize=9)
    ax_p.grid(alpha=0.25)
    ax_p.legend(fontsize=8.2, loc="upper right")

    fig.suptitle(
        "Item (1.g) — Fast Spin Echo (T₂) vs. Spin Echo (T₂): contraste, filtro W(k_y), borramento e tempo",
        fontsize=11.8, fontweight="bold", y=0.98
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


# ==============================================================================
# (1.h) Opcional: ruído complexo no espaço k e validação empírica de C3
# ==============================================================================
PROTOCOLS_1H = [
    ("dp_opt", "DP ótimo C₂/C₃ (26/4000)", "se_ss", 26, 4000, 12.0),
    ("dp_long", "DP longo TR=8s (26/8000)", "se_ss", 26, 8000, 12.0),
    ("t1_short", "T₁ curto C₃ (6/315)", "se_short_ss", 6, 315, 3.0),
    ("t1_c3", "T₁ pág. C₃ (22/300)", "se_ss", 22, 300, 12.0),
    ("t1_c2", "T₁ pág. C₂ (22/450)", "se_ss", 22, 450, 12.0),
    ("t2_c1", "T₂ ótimo C₁ (200/4000)", "se_ss", 200, 4000, 12.0),
]


def _idft_basis(sim, N: int) -> tuple[np.ndarray, np.ndarray, complex]:
    s00 = next((s for s in sim.samples if s["kx"] == 0 and s["ky"] == 0), None)
    phase0 = float(np.angle(s00["S"])) if s00 is not None and abs(s00["S"]) > 1e-12 * max(sim.Smax, 1e-300) else 0.0
    unwind = np.exp(-1j * phase0)
    X, Y = mrisim.recon.pixel_xy(N)
    kxs = np.array([s["kx"] for s in sim.samples], dtype=float)
    kys = np.array([s["ky"] for s in sim.samples], dtype=float)
    E = np.exp(2j * np.pi * (np.outer(X, kxs) + np.outer(Y, kys)) / N) / (N * N)
    s_vec = np.array([s["S"] for s in sim.samples], dtype=np.complex128)
    return E, s_vec, unwind


def _run_mc_fast(E: np.ndarray, s_vec: np.ndarray, unwind: complex, gm_m: np.ndarray, wm_m: np.ndarray,
                 sig_eff: float, n_trials: int, rng: np.random.Generator) -> tuple[float, float, float, float, np.ndarray]:
    n_k = len(s_vec)
    noise_re = rng.normal(0.0, sig_eff / np.sqrt(2.0), size=(n_k, n_trials))
    noise_im = rng.normal(0.0, sig_eff / np.sqrt(2.0), size=(n_k, n_trials))
    noisy_u = (s_vec[:, None] + noise_re + 1j * noise_im) * unwind
    imgs_c = E @ noisy_u  # (N^2, n_trials)

    def _stats(imgs: np.ndarray) -> tuple[float, float]:
        mu_gm = np.mean(imgs[gm_m, :], axis=0)
        mu_wm = np.mean(imgs[wm_m, :], axis=0)
        var_gm = np.var(imgs[gm_m, :], axis=0, ddof=1)
        var_wm = np.var(imgs[wm_m, :], axis=0, ddof=1)
        pooled_std = np.sqrt(0.5 * (var_gm + var_wm))
        cnrs = np.abs(mu_gm - mu_wm) / pooled_std
        return float(np.mean(cnrs)), float(np.std(cnrs))

    imgs_re = np.real(imgs_c)
    imgs_mag = np.abs(imgs_c)
    re_mean, re_std = _stats(imgs_re)
    mag_mean, mag_std = _stats(imgs_mag)
    return re_mean, re_std, mag_mean, mag_std, imgs_re[:, 0]


def verify_1h(data: dict, out_dir: Path | None = None) -> tuple[dict, dict]:
    tissues = data["tissues"]
    half9 = mrisim.render_phantom(data["half_def"], N=9, tissues=tissues)
    gm_m = np.array([l == "gm" for l in half9.label])
    wm_m = np.array([l == "wm" for l in half9.label])

    T_total_ms = 152_000.0
    sigma_k = 0.60
    tau_ro_ref = 12.0
    n_trials = 500
    rng_bw = np.random.default_rng(42)
    rng_fixed = np.random.default_rng(142)
    rng_rice = np.random.default_rng(242)
    sigma_low_snr = 3.0

    results = []
    sample_imgs = []
    rice_protocols = []

    for pid, label, seq_key, TE, TR, tau_ro_ms in PROTOCOLS_1H:
        S = mrisim.compile_sequence(data[seq_key], {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=9)
        sim = mrisim.simulate(S, half9.M0, half9.T1, half9.T2)
        rec0 = mrisim.reconstruct(sim)
        E, s_vec, unwind = _idft_basis(sim, N=9)
        assert np.max(np.abs(np.real(E @ (s_vec * unwind)) - rec0.image)) < 1e-12

        sc0 = float(np.mean(rec0.image[gm_m]))
        sb0 = float(np.mean(rec0.image[wm_m]))

        c1 = max(sc0 / sb0, sb0 / sc0)
        c2 = abs(sc0 - sb0)
        c3 = c2 / np.sqrt(TR / 1000.0)
        c3_bw = c3 * np.sqrt(tau_ro_ms / tau_ro_ref)

        # 1 disparo dummy inicial (1*TR) + n_avg imagens completas (N*TR cada) <= T_total_ms
        n_avg = max(1, int((T_total_ms - TR) // (9 * TR)))
        t_used_s = (TR + n_avg * 9 * TR) / 1000.0

        # Modelo realista com ruído proporcional a sqrt(BW) = sigma_0 * sqrt(tau_ro_ref / tau_ro)
        sig_eff_bw = sigma_k * np.sqrt(tau_ro_ref / tau_ro_ms) / np.sqrt(n_avg)
        pixel_noise_th_bw = sig_eff_bw / (np.sqrt(2.0) * 9.0)
        cnr_th_bw = c2 / pixel_noise_th_bw

        # Usa mrisim.reconstruct no modelo principal para validar o pipeline de reconstrução ponta a ponta
        cnrs = np.empty(n_trials, dtype=float)
        rep_img = None
        for tr_i in range(n_trials):
            noisy_samples = []
            for s in sim.samples:
                noise = rng_bw.normal(0.0, sig_eff_bw / np.sqrt(2.0)) + 1j * rng_bw.normal(0.0, sig_eff_bw / np.sqrt(2.0))
                ns = dict(s)
                ns["S"] = s["S"] + noise
                noisy_samples.append(ns)
            rec_n = mrisim.reconstruct(sim, samples=noisy_samples)
            img = rec_n.image
            diff = abs(float(np.mean(img[gm_m])) - float(np.mean(img[wm_m])))
            pooled_std = np.sqrt(0.5 * (float(np.var(img[gm_m], ddof=1)) + float(np.var(img[wm_m], ddof=1))))
            cnrs[tr_i] = diff / pooled_std
            if tr_i == 0:
                rep_img = rec_n.grid(img)

        cnr_mean = float(np.mean(cnrs))
        cnr_std = float(np.std(cnrs))

        # Referência idealizada com largura de banda fixa (sigma_k independente de tau_ro)
        sig_eff_fixed = sigma_k / np.sqrt(n_avg)
        cnr_th_fixed = c2 / (sig_eff_fixed / (np.sqrt(2.0) * 9.0))
        cnr_fixed_mean, cnr_fixed_std, _, _, _ = _run_mc_fast(
            E, s_vec, unwind, gm_m, wm_m, sig_eff_fixed, n_trials, rng_fixed
        )

        # Regime de baixo SNR (sigma_0 = 3.0): parte real (Gaussiana) vs magnitude (Rician, Nishimura 7.5.1) sobre o mesmo ruído
        sig_eff_low = sigma_low_snr * np.sqrt(tau_ro_ref / tau_ro_ms) / np.sqrt(n_avg)
        cnr_low_real, _, cnr_low_mag, _, _ = _run_mc_fast(
            E, s_vec, unwind, gm_m, wm_m, sig_eff_low, n_trials, rng_rice
        )

        results.append({
            "id": pid,
            "label": label,
            "TE": TE,
            "TR": TR,
            "tau_ro_ms": tau_ro_ms,
            "bw_rel": tau_ro_ref / tau_ro_ms,
            "n_avg": n_avg,
            "t_used_s": t_used_s,
            "C1": c1,
            "C2": c2,
            "C3": c3,
            "C3_bw": c3_bw,
            "CNR_theory": float(cnr_th_bw),
            "CNR_MC_mean": cnr_mean,
            "CNR_MC_std": cnr_std,
            "CNR_theory_fixed_bw": float(cnr_th_fixed),
            "CNR_MC_fixed_bw_mean": cnr_fixed_mean,
            "CNR_MC_fixed_bw_std": cnr_fixed_std,
        })
        sample_imgs.append({
            "label": label,
            "n_avg": n_avg,
            "C3": c3,
            "C3_bw": c3_bw,
            "CNR_MC": cnr_mean,
            "img": rep_img,
        })
        rice_protocols.append({
            "id": pid,
            "label": label,
            "CNR_low_real_MC": cnr_low_real,
            "CNR_low_mag_rice_MC": cnr_low_mag,
            "rice_drop_pct": 100.0 * (cnr_low_real - cnr_low_mag) / max(cnr_low_real, 1e-12),
        })

    arr_cnr = np.array([r["CNR_MC_mean"] for r in results])
    arr_cnr_fixed = np.array([r["CNR_MC_fixed_bw_mean"] for r in results])
    arr_c1 = np.array([r["C1"] for r in results])
    arr_c2 = np.array([r["C2"] for r in results])
    arr_c3 = np.array([r["C3"] for r in results])
    arr_c3_bw = np.array([r["C3_bw"] for r in results])

    corrs = {
        "C1": {"spearman": spearman_rho(arr_cnr, arr_c1), "pearson": pearson_r(arr_cnr, arr_c1)},
        "C2": {"spearman": spearman_rho(arr_cnr, arr_c2), "pearson": pearson_r(arr_cnr, arr_c2)},
        "C3": {"spearman": spearman_rho(arr_cnr, arr_c3), "pearson": pearson_r(arr_cnr, arr_c3)},
        "C3_bw": {"spearman": spearman_rho(arr_cnr, arr_c3_bw), "pearson": pearson_r(arr_cnr, arr_c3_bw)},
    }
    corrs_fixed = {
        "C1": {"spearman": spearman_rho(arr_cnr_fixed, arr_c1), "pearson": pearson_r(arr_cnr_fixed, arr_c1)},
        "C2": {"spearman": spearman_rho(arr_cnr_fixed, arr_c2), "pearson": pearson_r(arr_cnr_fixed, arr_c2)},
        "C3": {"spearman": spearman_rho(arr_cnr_fixed, arr_c3), "pearson": pearson_r(arr_cnr_fixed, arr_c3)},
        "C3_bw": {"spearman": spearman_rho(arr_cnr_fixed, arr_c3_bw), "pearson": pearson_r(arr_cnr_fixed, arr_c3_bw)},
    }
    if corrs["C3_bw"]["pearson"] <= 0.99:
        print(f"  [Aviso 1.h] Correlação Pearson com C3' abaixo de 0,99: {corrs['C3_bw']}")

    res = {
        "T_total_s": T_total_ms / 1000.0,
        "sigma_k_ref": sigma_k,
        "tau_ro_ref_ms": tau_ro_ref,
        "noise_model": "sigma_k = sigma_k_ref * sqrt(tau_ro_ref / tau_ro_ms) [sigma proportional to sqrt(BW)]",
        "n_trials": n_trials,
        "protocols": results,
        "correlations_with_CNR_MC": corrs,
        "fixed_bw_reference": {
            "correlations_with_CNR_MC": corrs_fixed,
        },
        "low_snr_rice_check": {
            "sigma_k_ref_low_snr": sigma_low_snr,
            "protocols": rice_protocols,
        },
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "verificacao_1h.json").write_text(json.dumps(res, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        plot_1h(res, sample_imgs, out_dir / "fig_1h_ruido_cnr.png")

    return res, {"samples": sample_imgs}


def plot_1h(res: dict, samples: list, out_path: Path) -> None:
    fig = plt.figure(figsize=(16.0, 8.2))
    gs = fig.add_gridspec(2, 12, hspace=0.45, wspace=0.40)

    # Linha 1: 6 reconstruções representativas (colunas de largura 2 em grid 12)
    for i, s in enumerate(samples):
        ax = fig.add_subplot(gs[0, i * 2 : (i + 1) * 2])
        vmax = max(0.08, float(np.percentile(np.maximum(0.0, s["img"]), 98)))
        ax.imshow(np.maximum(0.0, s["img"]), cmap="gray", vmin=0.0, vmax=vmax, origin="upper")
        ax.set_title(f"{s['label']}\nN_méd = {s['n_avg']}", fontsize=8.2, fontweight="bold")
        ax.set_xlabel(f"C₃'={s['C3_bw']:.4f}\nCNR={s['CNR_MC']:.2f}", fontsize=8.0)
        ax.set_xticks([]); ax.set_yticks([])

    # Linha 2: Dispersão / Ranking de CNR_MC contra C1, C2, C3 (banda fixa) e C3' (sigma prop sqrt(BW))
    prots = res["protocols"]
    cnr = np.array([p["CNR_MC_mean"] for p in prots])
    cnr_err = np.array([p["CNR_MC_std"] for p in prots])
    corrs = res["correlations_with_CNR_MC"]

    panels = [
        ("C1", r"$C_1 = \max(SC/SB, SB/SC)$", "#64748b"),
        ("C2", r"$C_2 = |S_{\mathrm{SC}} - S_{\mathrm{SB}}|$ ($M_0$)", "#d97706"),
        ("C3", r"$C_3 = |S_{\mathrm{SC}} - S_{\mathrm{SB}}|/\sqrt{T_R}$ (banda fixa)", "#9333ea"),
        ("C3_bw", r"$C_3' = C_3\sqrt{\tau_{\mathrm{Ro}}/12}$ ($\sigma\propto\sqrt{\mathrm{BW}}$)", "#0284c7"),
    ]
    # Ordem: dp_opt, dp_long, t1_short, t1_c3, t1_c2, t2_c1
    short_names = ["DP 26/4s", "DP 26/8s", "T₁ 6/315", "T₁ 22/300", "T₁ 22/450", "T₂ 200/4s"]
    label_offsets = {
        "C1": [(6, 4, "left"), (6, -6, "left"), (6, -9, "left"), (6, 8, "left"), (-6, -1, "right"), (-6, 7, "right")],
        "C2": [(-6, 5, "right"), (-6, 4, "right"), (0, -13, "center"), (4, 8, "left"), (6, 1, "left"), (6, 4, "left")],
        "C3": [(-6, 4, "right"), (6, -6, "left"), (-6, 4, "right"), (6, 5, "left"), (6, -6, "left"), (6, -9, "left")],
        "C3_bw": [(-6, 4, "right"), (6, -8, "left"), (-6, 11, "right"), (6, 5, "left"), (6, -4, "left"), (5, -12, "left")],
    }
    for idx, (ck, xlabel, col) in enumerate(panels):
        ax = fig.add_subplot(gs[1, idx * 3 : (idx + 1) * 3])
        xvals = np.array([p[ck] for p in prots])
        ax.errorbar(xvals, cnr, yerr=cnr_err, fmt="o", color=col, ecolor="#94a3b8", capsize=3, ms=6.2, zorder=4)
        for j, txt in enumerate(short_names):
            dx, dy, ha = label_offsets[ck][j]
            ax.annotate(
                txt, (xvals[j], cnr[j]), xytext=(dx, dy), textcoords="offset points",
                fontsize=6.9, fontweight="bold", ha=ha,
                bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none", alpha=0.84),
            )
        if ck == "C3_bw":
            slope = float(np.sum(xvals * cnr) / np.sum(xvals ** 2))
            xx = np.linspace(0.0, float(np.max(xvals)) * 1.06, 50)
            ax.plot(xx, slope * xx, "--", color="#be185d", lw=1.4, label="Proporcional a C₃'")
            ax.legend(fontsize=7.3, loc="upper left")
        ax.margins(x=0.28, y=0.22)
        ax.set_xlabel(xlabel, fontsize=8.4, fontweight="bold")
        if idx == 0:
            ax.set_ylabel(r"CNR Monte Carlo ($T_{\mathrm{total}}=152\text{ s}$)", fontsize=8.8)
        title_col = "#065f46" if ck == "C3_bw" else ("#b45309" if ck == "C3" else "#991b1b")
        ax.set_title(
            f"Spearman ρ = {corrs[ck]['spearman']:.3f}\nPearson r = {corrs[ck]['pearson']:.3f}",
            fontsize=8.6,
            fontweight="bold",
            color=title_col,
        )
        ax.grid(alpha=0.25)

    fig.suptitle(
        r"Item (1.h) — Ruído complexo no espaço $k$ com $\sigma\propto\sqrt{\mathrm{BW}}$ ($T_{\mathrm{total}} = 152\text{ s}$): $C_3'$ prevê o CNR real",
        fontsize=11.4, fontweight="bold", y=0.985
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description="Verificações e figuras da Seção 1 (1.e–1.h).")
    parser.add_argument("--no-save", action="store_true", help="Executa apenas os testes numéricos em memória.")
    args = parser.parse_args()

    out_dir = None if args.no_save else Path(__file__).resolve().parent / "out"
    data = load_all()

    r1e, _ = verify_1e(data, out_dir)
    print("[1.e] Queda do resíduo com 1 repetição inicial sem ADC (N+1 shots):")
    for c in r1e["cases"]:
        print(f"  {c['label']:32s} | orig max={c['orig_max_abs_res']:.5f} -> ss max={c['ss_max_abs_res']:.5f} (queda {c['drop_factor_max']:.1f}x)")

    r1f, _ = verify_1f(data, out_dir)
    print("[1.f] Médias rec.image vs fórmula (1.a) em gm_wm_half_9x9:")
    for p in r1f["phantom_half_9x9"]["protocols"]:
        print(f"  {p['title']:28s} | SC={p['mean_SC']:.5f} (err={p['abs_err_SC']:.2e}) | SB={p['mean_SB']:.5f} (err={p['abs_err_SB']:.2e}) | maxRes={p['max_abs_res']:.2e}")

    r1g, _ = verify_1g(data, out_dir)
    print("[1.g] Spin Echo vs Fast Spin Echo (cérebro):")
    for lbl, item in [("N=15 (SE 200 vs FSE linear TEeff=208)", r1g["N15_SE200_vs_FSE_linear_TEeff208"]), ("N=9 (SE 140 vs FSE linear TEeff=140)", r1g["N9_SE140_vs_FSE_linear_TEeff140"])]:
        print(f"  {lbl} | speedup={item['speedup']:.1f}x | SC/SB: {item['SC_over_SB_se']:.3f}->{item['SC_over_SB_fse']:.3f} | CSF: {item['means_se']['csf']:.3f}->{item['means_fse']['csf']:.3f} | maxRes FSE={item['FSE_max_abs_res']:.4f}")

    r1h, _ = verify_1h(data, out_dir)
    print("[1.h] Monte Carlo CNR a T_total = 152 s (500 ensaios, sigma prop sqrt(BW)):")
    for p in r1h["protocols"]:
        print(
            f"  {p['label']:26s} | tau={p['tau_ro_ms']:4.1f}ms Navg={p['n_avg']:2d} | "
            f"C1={p['C1']:.3f} C2={p['C2']:.4f} C3={p['C3']:.4f} C3'={p['C3_bw']:.4f} | "
            f"CNR_th={p['CNR_theory']:.2f} CNR_MC={p['CNR_MC_mean']:.2f}±{p['CNR_MC_std']:.2f} "
            f"(fixBW={p['CNR_MC_fixed_bw_mean']:.2f})"
        )
    print("  Correlacoes com CNR_MC (BW):", r1h["correlations_with_CNR_MC"])
    print("  Correlacoes com CNR_MC (banda fixa):", r1h["fixed_bw_reference"]["correlations_with_CNR_MC"])
    print("  Teste Rician baixo SNR (sigma_0=3.0):")
    for rp in r1h["low_snr_rice_check"]["protocols"]:
        print(f"    {rp['label']:26s} | Re[IDFT]={rp['CNR_low_real_MC']:.3f} | |IDFT|(Rician)={rp['CNR_low_mag_rice_MC']:.3f} (queda={rp['rice_drop_pct']:.1f}%)")


if __name__ == "__main__":
    main()
