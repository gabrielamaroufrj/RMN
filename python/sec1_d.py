#!/usr/bin/env python3
"""
FIW478 — Imagens por RMN (2026.2) · Seção 1: Item (1.d)
Comparação dos três critérios de contraste (SC vs SB):
  C1 = max(S_SC/S_SB, S_SB/S_SC)
  C2 = |S_SC - S_SB|                       [unid. de M0 para DP=1]
  C3 = |S_SC - S_SB| / sqrt(TR_s)          [unid. de M0 / sqrt(s)]
Inclui verificação de compilação da sequência original (TE_min = 22 ms) e da
variante de TE curto (sequences/spin_echo_short_te.json, TE_min = 6 ms),
cálculo de máximos globais e segundos máximos locais (SC > SB vs SB > SC),
varredura de TE_min = 22 -> 0 ms, JSON de resultados e figura Matplotlib.
"""

from __future__ import annotations

import argparse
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


def load_data():
    tissues = mrisim.load_tissues(str(MRISIM_PY / "tissues.json"))
    se_def = mrisim.load_json(str(MRISIM_PY / "sequences" / "spin_echo.json"))
    se_short_def = mrisim.load_json(str(REPO_ROOT / "sequences" / "spin_echo_short_te.json"))
    brain = mrisim.load_phantom(
        str(MRISIM_PY / "phantoms" / "brain.json"), N=5, tissues=tissues
    )
    gm_p = list(brain.label).index("gm")
    wm_p = list(brain.label).index("wm")
    return tissues, se_def, se_short_def, brain, gm_p, wm_p


def steady_echo_signal(t: dict, TE: np.ndarray | float, TR: np.ndarray | float):
    M0, T1, T2 = t["pd"], t["T1"], t["T2"]
    mz_pre = M0 * (1.0 - 2.0 * np.exp(-(TR - TE / 2.0) / T1) + np.exp(-TR / T1))
    return np.maximum(0.0, mz_pre) * np.exp(-TE / T2)


def solve_null_tr(gm: dict, wm: dict, TE: float) -> float | None:
    lo = max(1e-3, float(TE) + 1e-3)
    hi = 5000.0
    f = lambda tr: float(steady_echo_signal(gm, TE, tr) - steady_echo_signal(wm, TE, tr))
    if not (f(lo) < 0.0 < f(hi)):
        return None
    for _ in range(70):
        mid = 0.5 * (lo + hi)
        if f(mid) < 0.0:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def solve_iso_curve(gm: dict, wm: dict, te_values: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    tes, trs = [], []
    for TE in te_values:
        tr = solve_null_tr(gm, wm, float(TE))
        if tr is not None:
            tes.append(float(TE))
            trs.append(tr)
    return np.array(tes), np.array(trs)


def golden_max_1d(fn, a: float, b: float, iters: int = 80) -> tuple[float, float]:
    phi = 0.5 * (np.sqrt(5.0) - 1.0)
    c = b - phi * (b - a)
    d = a + phi * (b - a)
    fc, fd = fn(c), fn(d)
    for _ in range(iters):
        if fc < fd:
            a, c, fc = c, d, fd
            d = a + phi * (b - a)
            fd = fn(d)
        else:
            b, d, fd = d, c, fc
            c = b - phi * (b - a)
            fc = fn(c)
    x = 0.5 * (a + b)
    return float(x), float(fn(x))


def min_compilable_tr(seq_def: dict, TE: float) -> float | None:
    # Testa compilação em TR largo para extrair t_active do shot 0
    try:
        S = mrisim.compile_sequence(seq_def, {"TE": TE, "TR": max(500.0, TE + 200.0), "spoiler": True}, lang="pt", N=5)
    except Exception:
        return None
    return float(S.shots[0]["t_active"])


def criterion_values(gm: dict, wm: dict, TE: float | np.ndarray, TR: float | np.ndarray):
    sc = steady_echo_signal(gm, TE, TR)
    sb = steady_echo_signal(wm, TE, TR)
    with np.errstate(divide="ignore", invalid="ignore"):
        c1 = np.where((sc > 1e-12) & (sb > 1e-12), np.maximum(sc / sb, sb / sc), np.nan)
    c2 = np.abs(sc - sb)
    c3 = c2 / np.sqrt(TR / 1000.0)
    return sc, sb, c1, c2, c3


def search_grid_extrema(
    gm: dict,
    wm: dict,
    te_arr: np.ndarray,
    tr_arr: np.ndarray,
    min_tr_offset: float = 10.5,
) -> dict:
    TT, RR = np.meshgrid(te_arr, tr_arr)
    valid = RR >= (TT + min_tr_offset - 1e-9)
    sc, sb, c1, c2, c3 = criterion_values(gm, wm, TT, RR)
    sc_gt_sb = valid & (sc > sb)
    sb_gt_sc = valid & (sb > sc)

    out = {}
    for key, mat in [("C1", c1), ("C2", c2), ("C3", c3)]:
        out[key] = {}
        for branch_name, mask in [("global", valid), ("sc_gt_sb", sc_gt_sb), ("sb_gt_sc", sb_gt_sc)]:
            vals = np.where(mask & np.isfinite(mat), mat, -np.inf)
            idx = int(np.argmax(vals))
            if not np.isfinite(vals.flat[idx]) or vals.flat[idx] == -np.inf:
                out[key][branch_name] = None
                continue
            r_i, c_i = np.unravel_index(idx, mat.shape)
            TE = float(te_arr[c_i])
            TR = float(tr_arr[r_i])
            out[key][branch_name] = {
                "TE": TE,
                "TR": TR,
                "value": float(mat[r_i, c_i]),
                "S_SC": float(sc[r_i, c_i]),
                "S_SB": float(sb[r_i, c_i]),
            }
    return out


def verify_1d(out_dir: Path | None = None) -> dict:
    tissues, se_def, se_short_def, brain, gm_p, wm_p = load_data()
    gm, wm = tissues["gm"], tissues["wm"]

    # 1. Verificação do compilador MRIsim (original vs. TE curto)
    compiler_checks = {
        "spin_echo_original": {},
        "spin_echo_short_te": {},
    }

    # Original deve rejeitar TE=20 e aceitar TE=22
    try:
        mrisim.compile_sequence(se_def, {"TE": 20, "TR": 100, "spoiler": True}, lang="pt", N=5)
        raise AssertionError("spin_echo.json deveria rejeitar TE=20 ms")
    except ValueError as err:
        compiler_checks["spin_echo_original"]["reject_TE20"] = str(err)

    S22 = mrisim.compile_sequence(se_def, {"TE": 22, "TR": 100, "spoiler": True}, lang="pt", N=5)
    compiler_checks["spin_echo_original"]["accept_TE22_t_active"] = float(S22.shots[0]["t_active"])
    compiler_checks["spin_echo_original"]["min_TR_by_TE"] = {
        str(te): round(float(min_compilable_tr(se_def, te)), 4)
        for te in [22, 50, 100, 150, 200]
    }
    for te_str, tr_min in compiler_checks["spin_echo_original"]["min_TR_by_TE"].items():
        mrisim.compile_sequence(se_def, {"TE": float(te_str), "TR": tr_min, "spoiler": True}, lang="pt", N=5)

    # Curta deve rejeitar TE=4 e aceitar TE=6
    try:
        mrisim.compile_sequence(se_short_def, {"TE": 4, "TR": 50, "spoiler": True}, lang="pt", N=5)
        raise AssertionError("spin_echo_short_te.json deveria rejeitar TE=4 ms")
    except ValueError as err:
        compiler_checks["spin_echo_short_te"]["reject_TE4"] = str(err)

    S6 = mrisim.compile_sequence(se_short_def, {"TE": 6, "TR": 50, "spoiler": True}, lang="pt", N=5)
    compiler_checks["spin_echo_short_te"]["accept_TE6_t_active"] = float(S6.shots[0]["t_active"])
    compiler_checks["spin_echo_short_te"]["min_TR_by_TE"] = {
        str(te): round(float(min_compilable_tr(se_short_def, te)), 4)
        for te in [6, 22, 50, 100, 200]
    }
    for te_str, tr_min in compiler_checks["spin_echo_short_te"]["min_TR_by_TE"].items():
        mrisim.compile_sequence(se_short_def, {"TE": float(te_str), "TR": tr_min, "spoiler": True}, lang="pt", N=5)

    # 2. Validação ponto a ponto em precisão de máquina (float64) com mrisim.simulate
    sim_checks = []
    max_abs_err = 0.0
    test_cases = [
        ("original", se_def, 200.0, 4000.0, "C1 global (T2)"),
        ("original", se_def, 22.0, 100.0, "C1 local SB>SC (T1 pagina)"),
        ("original", se_def, 26.0, 4000.0, "C2 e C3 global na pagina (DP)"),
        ("original", se_def, 22.0, 450.0, "C2 local SB>SC (T1 pagina)"),
        ("original", se_def, 22.0, 300.0, "C3 local SB>SC (T1 pagina)"),
        ("short_te", se_short_def, 6.0, 50.0, "C1 local SB>SC (T1 TE=6)"),
        ("short_te", se_short_def, 6.0, 535.0, "C2 local SB>SC (T1 TE=6)"),
        ("short_te", se_short_def, 6.0, 315.0, "C3 local SB>SC (T1 TE=6)"),
    ]
    for seq_label, sdef, TE, TR, desc in test_cases:
        S = mrisim.compile_sequence(sdef, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=5)
        sim = mrisim.simulate(S, brain.M0, brain.T1, brain.T2)
        c00 = [s for s in sim.samples if s["kx"] == 0 and s["ky"] == 0][0]
        assert c00["shot"] >= 1
        idx_e = c00["idx"]
        s_sim_gm = float(np.hypot(sim.Mx[idx_e, gm_p], sim.My[idx_e, gm_p]))
        s_sim_wm = float(np.hypot(sim.Mx[idx_e, wm_p], sim.My[idx_e, wm_p]))
        sc_a, sb_a, c1_a, c2_a, c3_a = criterion_values(gm, wm, TE, TR)
        err_gm = abs(s_sim_gm - float(sc_a))
        err_wm = abs(s_sim_wm - float(sb_a))
        max_abs_err = max(max_abs_err, err_gm, err_wm)
        assert max(err_gm, err_wm) < 1e-14, f"Erro inesperado em ({TE}, {TR}): {err_gm}, {err_wm}"
        sim_checks.append({
            "seq": seq_label,
            "desc": desc,
            "TE": TE,
            "TR": TR,
            "S_SC": float(sc_a),
            "S_SB": float(sb_a),
            "C1": float(c1_a),
            "C2": float(c2_a),
            "C3": float(c3_a),
            "max_err_vs_mrisim": max(err_gm, err_wm),
        })

    # 3. Grade da página (TE: 22..200 passo 2, TR: 100..4000 passo 50; compilável: TR >= TE + 10,5)
    page_te = np.arange(22.0, 200.1, 2.0)
    page_tr = np.arange(100.0, 4000.1, 50.0)
    page_grid_opt = search_grid_extrema(gm, wm, page_te, page_tr, min_tr_offset=10.5)

    # Ótimos contínuos dentro do domínio da página [22, 200] x [100, 4000] e sem teto TR
    tr_null_22 = solve_null_tr(gm, wm, 22.0)
    tr_c2_sb_cont, val_c2_sb_cont = golden_max_1d(
        lambda tr: float(steady_echo_signal(wm, 22.0, tr) - steady_echo_signal(gm, 22.0, tr)),
        25.0,
        tr_null_22 - 1.0,
    )
    tr_c3_sb_cont, val_c3_sb_cont = golden_max_1d(
        lambda tr: float(steady_echo_signal(wm, 22.0, tr) - steady_echo_signal(gm, 22.0, tr)) / np.sqrt(tr / 1000.0),
        25.0,
        tr_null_22 - 1.0,
    )
    # C3 contínuo irrestrito em TR (fixando TE=22..30)
    best_c3_unbounded = {"value": -1.0}
    for TE_probe in np.linspace(22.0, 35.0, 261):
        tr_opt, val_opt = golden_max_1d(
            lambda tr: float(steady_echo_signal(gm, TE_probe, tr) - steady_echo_signal(wm, TE_probe, tr)) / np.sqrt(tr / 1000.0),
            max(TE_probe + 12.0, solve_null_tr(gm, wm, TE_probe) + 10.0),
            12000.0,
        )
        if val_opt > best_c3_unbounded["value"]:
            best_c3_unbounded = {"TE": float(TE_probe), "TR": tr_opt, "value": val_opt}
    # Refino fino em TE ao redor do pico irrestrito de C3
    te_c3_unb, _ = golden_max_1d(
        lambda te: golden_max_1d(
            lambda tr: float(steady_echo_signal(gm, te, tr) - steady_echo_signal(wm, te, tr)) / np.sqrt(tr / 1000.0),
            1500.0,
            9000.0,
            iters=60,
        )[1],
        22.0,
        28.0,
        iters=60,
    )
    tr_c3_unb, val_c3_unb = golden_max_1d(
        lambda tr: float(steady_echo_signal(gm, te_c3_unb, tr) - steady_echo_signal(wm, te_c3_unb, tr)) / np.sqrt(tr / 1000.0),
        1500.0,
        9000.0,
        iters=80,
    )
    best_c3_unbounded = {"TE": float(te_c3_unb), "TR": float(tr_c3_unb), "value": float(val_c3_unb)}

    # 4. Domínio de TE curto (TE_min = 6 ms, passo 2 ms em TE e 5 ms em TR >= 50; compilável: TR >= TE + 2,75)
    short_te = np.arange(6.0, 200.1, 2.0)
    short_tr = np.arange(50.0, 4000.1, 5.0)
    short_grid_opt = search_grid_extrema(gm, wm, short_te, short_tr, min_tr_offset=2.75)

    # 5. Varredura de TE_min = 22 -> 0 ms no ramo T1 (SB > SC)
    te_sweep = []
    c3_page_global = page_grid_opt["C3"]["global"]["value"]
    for te_min in [22.0, 18.0, 14.0, 10.0, 6.0, 2.0, 0.0]:
        tr_null = solve_null_tr(gm, wm, te_min)
        tr_low = max(12.0, te_min + 11.0) if te_min > 0 else 12.0
        sc_50, sb_50, c1_50, _, _ = criterion_values(gm, wm, te_min, 50.0)
        sc_100, sb_100, c1_100, _, _ = criterion_values(gm, wm, te_min, 100.0)
        tr_c2, val_c2 = golden_max_1d(
            lambda tr: float(steady_echo_signal(wm, te_min, tr) - steady_echo_signal(gm, te_min, tr)),
            tr_low,
            tr_null - 0.5,
        )
        tr_c3, val_c3 = golden_max_1d(
            lambda tr: float(steady_echo_signal(wm, te_min, tr) - steady_echo_signal(gm, te_min, tr)) / np.sqrt(tr / 1000.0),
            tr_low,
            tr_null - 0.5,
        )
        tau_ro_ms = 3.0 if te_min == 6.0 else 12.0
        c3_bw_factor = float(np.sqrt(tau_ro_ms / 12.0))
        val_c3_bw = float(val_c3) * c3_bw_factor
        entry = {
            "TE_min_ms": te_min,
            "TR_null_ms": float(tr_null),
            "C1_at_TR50": float(c1_50),
            "C1_at_TR100": float(c1_100),
            "C2_SB_gt_SC": {"TR_ms": tr_c2, "value_M0": val_c2},
            "C3_SB_gt_SC": {
                "TR_ms": tr_c3,
                "value_M0_per_sqrt_s": val_c3,
                "pct_of_page_DP_global": 100.0 * val_c3 / c3_page_global,
            },
        }
        if te_min in (22.0, 6.0):
            entry["C3_bw_SB_gt_SC"] = {
                "TR_ms": tr_c3,
                "tau_ro_ms": tau_ro_ms,
                "tau_ro_ref_ms": 12.0,
                "bw_scale_sqrt_tau_ratio": c3_bw_factor,
                "value_M0_per_sqrt_s": val_c3_bw,
                "pct_of_page_DP_global": 100.0 * val_c3_bw / c3_page_global,
            }
        te_sweep.append(entry)

    # 6. Comparação T2 puro em C3 (ex.: TE=100 ms, TR óptimo)
    tr_c3_te100, val_c3_te100 = golden_max_1d(
        lambda tr: float(steady_echo_signal(gm, 100.0, tr) - steady_echo_signal(wm, 100.0, tr)) / np.sqrt(tr / 1000.0),
        112.0,
        9000.0,
    )

    c3_short_grid_val = float(short_grid_opt["C3"]["sb_gt_sc"]["value"])
    c3_short_grid_bw_val = c3_short_grid_val * float(np.sqrt(3.0 / 12.0))

    result = {
        "tissues": {"gm": gm, "wm": wm},
        "max_abs_err_vs_mrisim": max_abs_err,
        "compiler_checks": compiler_checks,
        "mrisim_point_checks": sim_checks,
        "page_grid_optima": page_grid_opt,
        "continuous_page_optima": {
            "TR_null_at_TE22": float(tr_null_22),
            "C2_SB_gt_SC_at_TE22": {"TE": 22.0, "TR": tr_c2_sb_cont, "value": val_c2_sb_cont},
            "C3_SB_gt_SC_at_TE22": {"TE": 22.0, "TR": tr_c3_sb_cont, "value": val_c3_sb_cont},
            "C3_unbounded_SC_gt_SB": best_c3_unbounded,
            "C3_T2_TE100": {"TE": 100.0, "TR": tr_c3_te100, "value": val_c3_te100},
        },
        "short_te_grid_optima": short_grid_opt,
        "short_te_bw_correction": {
            "TE_ms": 6.0,
            "TR_ms": float(short_grid_opt["C3"]["sb_gt_sc"]["TR"]),
            "tau_ro_ms": 3.0,
            "tau_ro_ref_ms": 12.0,
            "C3_fixed_bw": c3_short_grid_val,
            "pct_fixed_bw_of_page_DP_global": 100.0 * c3_short_grid_val / c3_page_global,
            "C3_bw_corrected": c3_short_grid_bw_val,
            "pct_bw_corrected_of_page_DP_global": 100.0 * c3_short_grid_bw_val / c3_page_global,
        },
        "te_min_sweep_SB_gt_SC": te_sweep,
    }

    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        out_json = out_dir / "otimos_1d.json"
        out_json.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    return result


def plot_1d(res: dict, out_path: Path) -> None:
    tissues = res["tissues"]
    gm, wm = tissues["gm"], tissues["wm"]

    te_grid = np.linspace(0.0, 200.0, 401)
    tr_grid = np.linspace(50.0, 4000.0, 396)
    TT, RR = np.meshgrid(te_grid, tr_grid)
    valid = RR >= (TT + 2.75)

    sc, sb, c1, c2, c3 = criterion_values(gm, wm, TT, RR)
    iso_te, iso_tr = solve_iso_curve(gm, wm, np.linspace(0.0, 108.0, 217))

    fig, axes = plt.subplots(1, 3, figsize=(15.6, 5.2), gridspec_kw={"wspace": 0.25})
    cmap_mag = plt.get_cmap("viridis").copy()
    cmap_mag.set_bad("#e2e8f0")

    pg = res["page_grid_optima"]
    st = res["short_te_grid_optima"]

    panels = [
        {
            "ax": axes[0],
            "data": np.ma.masked_where(~valid | ~np.isfinite(c1), c1),
            "vmin": 1.0,
            "vmax": 1.92,
            "title": r"$C_1 = \max(S_{\mathrm{SC}}/S_{\mathrm{SB}},\, S_{\mathrm{SB}}/S_{\mathrm{SC}})$",
            "cbar_label": r"Razão $C_1$ ($\times$)",
            "global": pg["C1"]["global"],
            "global_label": "Global (T₂)\n(200, 4000)\n1,917×",
            "global_xytext": (126.0, 3050.0),
            "local_page": pg["C1"]["sb_gt_sc"],
            "local_page_label": "2º máx. pág. (T₁)\n(22, 100): 1,174×",
            "local_page_xytext": (64.0, 380.0),
            "short_local": st["C1"]["sb_gt_sc"],
            "short_label": "TE=6: (6, 50)\n1,230×",
            "short_xytext": (58.0, 1180.0),
        },
        {
            "ax": axes[1],
            "data": np.ma.masked_where(~valid, c2),
            "vmin": 0.0,
            "vmax": 0.125,
            "title": r"$C_2 = |S_{\mathrm{SC}} - S_{\mathrm{SB}}|$ (unid. $M_0$)",
            "cbar_label": r"Diferença $C_2$ ($M_0$)",
            "global": pg["C2"]["global"],
            "global_label": "Global (DP)\n(26, 4000)\n0,1235 M₀",
            "global_xytext": (78.0, 3420.0),
            "local_page": pg["C2"]["sb_gt_sc"],
            "local_page_label": "2º máx. pág. (T₁)\n(22, 450): 0,0190 M₀",
            "local_page_xytext": (76.0, 560.0),
            "short_local": st["C2"]["sb_gt_sc"],
            "short_label": "TE=6: (6, 535)\n0,0333 M₀",
            "short_xytext": (72.0, 1420.0),
        },
        {
            "ax": axes[2],
            "data": np.ma.masked_where(~valid, c3),
            "vmin": 0.0,
            "vmax": 0.062,
            "title": r"$C_3 = |S_{\mathrm{SC}} - S_{\mathrm{SB}}| / \sqrt{T_R\text{ (s)}}$",
            "cbar_label": r"CNR/$\sqrt{t}$ $C_3$ ($M_0/\sqrt{\mathrm{s}}$)",
            "global": pg["C3"]["global"],
            "global_label": "Global pág. (DP)\n(26, 4000)\n0,0618 M₀/√s",
            "global_xytext": (78.0, 3420.0),
            "local_page": pg["C3"]["sb_gt_sc"],
            "local_page_label": "2º máx. pág. (T₁)\n(22, 300): 0,0311 M₀/√s",
            "local_page_xytext": (76.0, 420.0),
            "short_local": st["C3"]["sb_gt_sc"],
            "short_label": "TE=6: (6, 315)\n0,0509 M₀/√s",
            "short_xytext": (72.0, 1280.0),
        },
    ]

    for idx, p in enumerate(panels):
        ax = p["ax"]
        im = ax.pcolormesh(
            te_grid, tr_grid, p["data"],
            cmap=cmap_mag, vmin=p["vmin"], vmax=p["vmax"], shading="auto",
        )
        # Sombreamento da zona inacessível na página original (TE < 22 ms)
        ax.axvspan(0.0, 22.0, color="#ffffff", alpha=0.18, zorder=2)
        ax.axvline(22.0, color="#f8fafc", ls="--", lw=1.3, zorder=3, label=r"$T_{E,\mathrm{mín}} = 22\text{ ms}$" if idx == 0 else None)
        ax.axvline(6.0, color="#fbbf24", ls=":", lw=1.3, zorder=3, label=r"$T_{E,\mathrm{mín}} = 6\text{ ms}$" if idx == 0 else None)

        # Vale de contraste zero (SC = SB) separando dois máximos locais
        ax.plot(iso_te, iso_tr, color="#ffffff", lw=2.3, zorder=4)
        ax.plot(iso_te, iso_tr, color="#0f172a", lw=1.2, ls="-", zorder=4, label=r"Vale nulo ($S_{\mathrm{SC}}=S_{\mathrm{SB}}$)" if idx == 0 else None)

        # Marcadores dos ótimos
        g = p["global"]
        lp = p["local_page"]
        sl = p["short_local"]
        ax.plot(g["TE"], g["TR"], marker="*", ms=11, color="#f43f5e", mec="#ffffff", mew=0.9, zorder=6)
        ax.plot(lp["TE"], lp["TR"], marker="D", ms=6.8, color="#38bdf8", mec="#0f172a", mew=0.9, zorder=6)
        ax.plot(sl["TE"], sl["TR"], marker="^", ms=7.2, color="#fbbf24", mec="#0f172a", mew=0.9, zorder=6)

        ax.annotate(
            p["global_label"],
            xy=(g["TE"], g["TR"]),
            xytext=p["global_xytext"],
            fontsize=7.6, fontweight="bold", color="#881337",
            bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="#f43f5e", lw=0.85, alpha=0.92),
            arrowprops=dict(arrowstyle="->", color="#f43f5e", lw=1.1),
            zorder=7,
        )
        ax.annotate(
            p["local_page_label"],
            xy=(lp["TE"], lp["TR"]),
            xytext=p["local_page_xytext"],
            fontsize=7.3, fontweight="bold", color="#0c4a6e",
            bbox=dict(boxstyle="round,pad=0.23", fc="white", ec="#0284c7", lw=0.8, alpha=0.92),
            arrowprops=dict(arrowstyle="->", color="#0284c7", lw=1.0),
            zorder=7,
        )
        ax.annotate(
            p["short_label"],
            xy=(sl["TE"], sl["TR"]),
            xytext=p["short_xytext"],
            fontsize=7.3, fontweight="bold", color="#78350f",
            bbox=dict(boxstyle="round,pad=0.23", fc="white", ec="#d97706", lw=0.8, alpha=0.92),
            arrowprops=dict(arrowstyle="->", color="#d97706", lw=1.0),
            zorder=7,
        )

        ax.text(142.0, 2000.0, r"$\mathbf{SC > SB}$" + "\n(DP / $T_2$)", ha="center", fontsize=8.0, color="#ffffff", fontweight="bold",
                bbox=dict(boxstyle="round,pad=0.22", fc="#0f172a", ec="none", alpha=0.45))

        ax.set_title(p["title"], fontsize=10.3, fontweight="bold", pad=8)
        ax.set_xlabel(r"$T_E$ (ms)", fontsize=9.5)
        if idx == 0:
            ax.set_ylabel(r"$T_R$ (ms)", fontsize=9.5)
        ax.set_xlim(0.0, 200.0)
        ax.set_ylim(50.0, 4000.0)
        cb = fig.colorbar(im, ax=ax, pad=0.025)
        cb.set_label(p["cbar_label"], fontsize=8.5)
        if idx == 0:
            ax.legend(loc="upper left", bbox_to_anchor=(0.13, 0.985), fontsize=7.4, framealpha=0.92)

    fig.suptitle(
        r"Item (1.d) — Critérios de Contraste $C_1$, $C_2$ e $C_3$, Dois Máximos Locais e Ganho com $T_E = 6\text{ ms}$",
        fontsize=11.8, fontweight="bold", y=1.02,
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description="Verificações e figura do item (1.d).")
    parser.add_argument("--no-save", action="store_true", help="Executa apenas os testes numéricos em memória.")
    args = parser.parse_args()

    out_dir = None if args.no_save else Path(__file__).resolve().parent / "out"
    res = verify_1d(out_dir)

    print(f"[1.d] max_abs_err_vs_mrisim = {res['max_abs_err_vs_mrisim']:.3e} (OK < 1e-14)")
    pg = res["page_grid_optima"]
    for crit in ["C1", "C2", "C3"]:
        g = pg[crit]["global"]
        l2 = pg[crit]["sb_gt_sc"]
        print(
            f"  {crit} | global(SC>SB): TE={g['TE']:5.1f} TR={g['TR']:6.1f} val={g['value']:.6f} | "
            f"2o_local(SB>SC): TE={l2['TE']:5.1f} TR={l2['TR']:6.1f} val={l2['value']:.6f}"
        )
    st = res["short_te_grid_optima"]
    print("  [TE_min = 6 ms, ramo SB>SC]")
    for crit in ["C1", "C2", "C3"]:
        l2 = st[crit]["sb_gt_sc"]
        print(f"    {crit}: TE={l2['TE']:4.1f} TR={l2['TR']:6.1f} val={l2['value']:.6f}")
    bw = res["short_te_bw_correction"]
    print(
        f"    C3' (BW sqrt(3/12)): TE={bw['TE_ms']:4.1f} TR={bw['TR_ms']:6.1f} "
        f"val={bw['C3_bw_corrected']:.6f} ({bw['pct_bw_corrected_of_page_DP_global']:.1f}% do global DP)"
    )

    if out_dir is not None:
        fig_path = out_dir / "fig_1d_criterios_contraste.png"
        plot_1d(res, fig_path)
        print(f"[1.d] Salvos {out_dir / 'otimos_1d.json'} e {fig_path}")


if __name__ == "__main__":
    main()
