#!/usr/bin/env python3
"""
FIW478 — Imagens por RMN (2026.2) · Seção 1: Itens (1.a), (1.b) e (1.c)
Validação analítica vs. simulação em precisão de máquina (float64) usando
o pacote oficial MRIsim/MRI_sequencelab_py e geração das figuras Matplotlib.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import TwoSlopeNorm
import numpy as np


REPO_ROOT = Path(__file__).resolve().parent.parent
MRISIM_PY = REPO_ROOT / "MRIsim" / "MRI_sequencelab_py"
if str(MRISIM_PY) not in sys.path:
    sys.path.insert(0, str(MRISIM_PY))

import mrisim  # noqa: E402


def load_data():
    tissues = mrisim.load_tissues(str(MRISIM_PY / "tissues.json"))
    se_def = mrisim.load_json(str(MRISIM_PY / "sequences" / "spin_echo.json"))
    brain = mrisim.load_phantom(
        str(MRISIM_PY / "phantoms" / "brain.json"), N=5, tissues=tissues
    )
    gm_p = list(brain.label).index("gm")
    wm_p = list(brain.label).index("wm")
    return tissues, se_def, brain, gm_p, wm_p


def analytic_mz_ss(tau: np.ndarray, t: dict, TE: float, TR: float) -> np.ndarray:
    M0, T1 = t["pd"], t["T1"]
    mz_180m = M0 * (1.0 - np.exp(-(TE / 2.0) / T1))
    return np.where(
        tau < 0.0,
        M0 - (M0 + mz_180m) * np.exp(-(tau + TR - TE / 2.0) / T1),
        np.where(
            tau < TE / 2.0,
            M0 * (1.0 - np.exp(-tau / T1)),
            M0 - (M0 + mz_180m) * np.exp(-(tau - TE / 2.0) / T1),
        ),
    )


def analytic_mperp_ss(tau: np.ndarray, t: dict, TE: float, TR: float) -> np.ndarray:
    M0, T1, T2 = t["pd"], t["T1"], t["T2"]
    mz_pre = M0 * (1.0 - 2.0 * np.exp(-(TR - TE / 2.0) / T1) + np.exp(-TR / T1))
    return np.where((tau >= 0.0) & (tau < TR - 4.5), mz_pre * np.exp(-tau / T2), 0.0)


def steady_echo_signal(t: dict, TE: np.ndarray | float, TR: np.ndarray | float):
    M0, T1, T2 = t["pd"], t["T1"], t["T2"]
    mz_pre = M0 * (1.0 - 2.0 * np.exp(-(TR - TE / 2.0) / T1) + np.exp(-TR / T1))
    return np.maximum(0.0, mz_pre) * np.exp(-TE / T2)


def approx_echo_signal(t: dict, TE: float, TR: float) -> float:
    M0, T1, T2 = t["pd"], t["T1"], t["T2"]
    return M0 * (1.0 - np.exp(-TR / T1)) * np.exp(-TE / T2)


def solve_iso_curve(gm: dict, wm: dict, te_values: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    tes, trs = [], []
    for TE in te_values:
        lo = max(1e-3, float(TE) + 1e-3)
        hi = 5000.0
        f = lambda tr: float(steady_echo_signal(gm, TE, tr) - steady_echo_signal(wm, TE, tr))
        if f(lo) <= 0.0 <= f(hi):
            for _ in range(60):
                mid = 0.5 * (lo + hi)
                if f(mid) < 0.0:
                    lo = mid
                else:
                    hi = mid
            tes.append(float(TE))
            trs.append(0.5 * (lo + hi))
    return np.array(tes), np.array(trs)


def verify_1a(out_dir: Path | None = None) -> dict:
    tissues, se_def, brain, gm_p, wm_p = load_data()
    pairs = [(32, 500), (32, 2000), (140, 4000), (22, 1050), (120, 800), (100, 800)]
    results = []
    max_abs_err = 0.0

    for TE, TR in pairs:
        S = mrisim.compile_sequence(
            se_def, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=5
        )
        sim = mrisim.simulate(S, brain.M0, brain.T1, brain.T2)
        c00 = [s for s in sim.samples if s["kx"] == 0 and s["ky"] == 0][0]
        idx_e = c00["idx"]

        T0 = S.shots[1]["T0"]
        t90 = T0 + 4.5
        mask = (sim.times >= t90) & (sim.times <= t90 + TR)
        ts = sim.times[mask] - t90
        outside = (ts > 2.51) & (np.abs(ts - TE / 2.0) > 2.51) & (ts < TR - 4.51)

        entry = {"TE": TE, "TR": TR, "tissues": {}}
        for key, px in [("gm", gm_p), ("wm", wm_p)]:
            t = tissues[key]
            s_exact = float(steady_echo_signal(t, TE, TR))
            s_approx = float(approx_echo_signal(t, TE, TR))
            s_sim = float(np.hypot(sim.Mx[idx_e, px], sim.My[idx_e, px]))
            err_echo = abs(s_sim - s_exact)
            max_abs_err = max(max_abs_err, err_echo)

            err_mz_curve = float(np.max(np.abs(sim.Mz[mask, px][outside] - analytic_mz_ss(ts, t, TE, TR)[outside])))
            err_mp_curve = float(
                np.max(
                    np.abs(
                        np.hypot(sim.Mx[mask, px], sim.My[mask, px])[outside]
                        - analytic_mperp_ss(ts, t, TE, TR)[outside]
                    )
                )
            )
            max_abs_err = max(max_abs_err, err_mz_curve, err_mp_curve)

            assert err_echo < 1e-14, f"Erro no eco excedeu 1e-14: {err_echo}"
            assert err_mz_curve < 1e-14, f"Erro em Mz excedeu 1e-14: {err_mz_curve}"
            assert err_mp_curve < 1e-14, f"Erro em |Mperp| excedeu 1e-14: {err_mp_curve}"

            entry["tissues"][key] = {
                "S_exact": s_exact,
                "S_sim": s_sim,
                "S_approx": s_approx,
                "approx_rel_err_pct": abs(s_approx - s_exact) / s_exact * 100.0,
                "abs_err_echo": err_echo,
                "max_err_Mz_curve": err_mz_curve,
                "max_err_Mperp_curve": err_mp_curve,
            }
        results.append(entry)

    payload = {
        "dtype": str(sim.Mz.dtype),
        "max_abs_err_all": max_abs_err,
        "cases": results,
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "verificacao_1a.json").write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
    return payload


def plot_1b(out_path: Path):
    tissues, se_def, brain, gm_p, wm_p = load_data()
    TE, TR = 100, 800
    S = mrisim.compile_sequence(se_def, {"TE": TE, "TR": TR, "spoiler": True}, lang="pt", N=5)
    sim = mrisim.simulate(S, brain.M0, brain.T1, brain.T2)

    T0 = S.shots[1]["T0"]
    t90 = T0 + 4.5
    mask = (sim.times >= t90) & (sim.times <= t90 + TR)
    ts = sim.times[mask] - t90

    tau_dense = np.linspace(0.0, TR, 1601)
    sample_taus = np.linspace(0.0, TR, 46)
    idx_markers = [int(np.argmin(np.abs(ts - st))) for st in sample_taus]
    # Remove duplicatas preservando ordem
    idx_markers = list(dict.fromkeys(idx_markers))

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.6, 6.8), sharex=True, gridspec_kw={"hspace": 0.14})
    colors = {"gm": "#1d4f91", "wm": "#c2185b"}
    labels = {"gm": "SC (gm: DP=0,85, T1=1300, T2=100)", "wm": "SB (wm: DP=0,70, T1=850, T2=80)"}

    # Faixas sutis das janelas visuais de RF (w = 5 ms) e linhas de marcos
    for ax in (ax1, ax2):
        ax.axvspan(0.0, 2.5, color="#f1f5f9", alpha=0.95, zorder=0)
        ax.axvspan(TE / 2.0 - 2.5, TE / 2.0 + 2.5, color="#e2e8f0", alpha=0.85, zorder=0)
        ax.axvspan(TR - 2.5, TR, color="#f1f5f9", alpha=0.95, zorder=0)
        ax.axvline(TE / 2.0, color="#64748b", ls="--", lw=1.0, zorder=1)
        ax.axvline(TE, color="#0e8a72", ls="--", lw=1.3, zorder=1)
        ax.axvline(TR - 4.5, color="#d97706", ls=":", lw=1.1, zorder=1)
        ax.grid(alpha=0.25, lw=0.7)

    # Painel superior: Mz(t)
    ax1.axhline(0.0, color="#475569", lw=0.9, ls="-", zorder=1)
    for k, px in [("gm", gm_p), ("wm", wm_p)]:
        t = tissues[k]
        ax1.plot(tau_dense, analytic_mz_ss(tau_dense, t, TE, TR), color=colors[k], lw=2.1, label=f"Fórmula analítica — {labels[k]}", zorder=3)
        ax1.plot(ts, sim.Mz[mask, px], color=colors[k], lw=1.0, ls=":", alpha=0.6, zorder=2)
        ax1.plot(
            ts[idx_markers],
            sim.Mz[mask, px][idx_markers],
            "o",
            ms=4.3,
            mfc="none",
            mec=colors[k],
            mew=1.25,
            label=f"Simulação mrisim (sim.Mz) — {k.upper()}",
            zorder=4,
        )
    ax1.set_ylabel(r"$M_z(t)$ (unid. de $M_0$ para DP=1)", fontsize=10)
    ax1.set_title(
        r"Item (1.b) — Spin Echo estacionário ($T_E = 100\text{ ms},\; T_R = 800\text{ ms}$): Fórmulas $\times$ Simulação Oficial MRIsim",
        fontsize=11.5,
        fontweight="bold",
        pad=10,
    )
    ax1.set_ylim(-0.08, 0.46)
    ax1.text(TE / 2.0 + 6, 0.375, r"$180^\circ$ ($50\text{ ms}$)", fontsize=8.3, color="#334155", ha="left")
    ax1.text(TE + 6, 0.14, r"Eco ($100\text{ ms}$)", fontsize=8.3, color="#0f766e", fontweight="bold", ha="left")
    ax1.text(TR - 12, 0.245, r"Spoiler ($795{,}5\text{ ms}$)", fontsize=8.1, color="#b45309", ha="right")
    ax1.legend(loc="lower right", fontsize=7.9, ncol=2, framealpha=0.95)

    # Inset ampliado mostrando inversão de Mz em TE/2 = 50 ms e janela de 5 ms do pulso RF
    ax_ins = ax1.inset_axes([0.25, 0.59, 0.34, 0.32])
    ins_mask = (ts >= 40) & (ts <= 65)
    tau_ins = np.linspace(40, 65, 300)
    ax_ins.axvspan(47.5, 52.5, color="#e2e8f0", alpha=0.9)
    ax_ins.axvline(50.0, color="#64748b", ls="--", lw=0.9)
    ax_ins.axhline(0.0, color="#475569", lw=0.7)
    for k, px in [("gm", gm_p), ("wm", wm_p)]:
        t = tissues[k]
        ax_ins.plot(tau_ins, analytic_mz_ss(tau_ins, t, TE, TR), color=colors[k], lw=1.6)
        ax_ins.plot(ts[ins_mask], sim.Mz[mask, px][ins_mask], color=colors[k], ls=":", lw=1.4)
    ax_ins.set_xlim(40, 65)
    ax_ins.set_ylim(-0.055, 0.055)
    ax_ins.set_title("Inversão em TE/2 = 50 ms (janela 5 ms)", fontsize=7.6, pad=3)
    ax_ins.tick_params(labelsize=7)
    ax_ins.grid(alpha=0.25)

    # Painel inferior: |M_perp(t)|
    for k, px in [("gm", gm_p), ("wm", wm_p)]:
        t = tissues[k]
        mp_sim = np.hypot(sim.Mx[mask, px], sim.My[mask, px])
        ax2.plot(tau_dense, analytic_mperp_ss(tau_dense, t, TE, TR), color=colors[k], lw=2.1, label=f"Fórmula — {k.upper()}")
        ax2.plot(ts, mp_sim, color=colors[k], lw=1.0, ls=":", alpha=0.6)
        ax2.plot(ts[idx_markers], mp_sim[idx_markers], "o", ms=4.3, mfc="none", mec=colors[k], mew=1.25, label=f"Simulação |M⊥| — {k.upper()}")
        s_echo = float(steady_echo_signal(t, TE, TR))
        ax2.plot(TE, s_echo, "D", ms=6.2, color=colors[k], mec="white", mew=1.1, zorder=5)

    s_gm_e = float(steady_echo_signal(tissues["gm"], TE, TR))
    s_wm_e = float(steady_echo_signal(tissues["wm"], TE, TR))
    ax2.annotate(
        f"Eco (TE=100 ms):\nSC = {s_gm_e:.4f} > SB = {s_wm_e:.4f}",
        xy=(TE, s_gm_e),
        xytext=(TE + 55, s_gm_e + 0.065),
        fontsize=8.5,
        fontweight="bold",
        color="#0f766e",
        bbox=dict(boxstyle="round,pad=0.3", fc="white", ec="#0e8a72", lw=0.9),
        arrowprops=dict(arrowstyle="->", color="#0e8a72", lw=1.1),
    )
    ax2.set_xlabel(r"Tempo relativo $\tau = t - t_{90}$ ao longo de uma repetição (ms)", fontsize=10)
    ax2.set_ylabel(r"$|M_\perp(t)|$ (unid. de $M_0$)", fontsize=10)
    ax2.set_xlim(0, TR)
    ax2.set_ylim(-0.015, 0.31)
    ax2.legend(loc="upper right", fontsize=8.0, ncol=2, framealpha=0.94)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


def plot_1c(out_path: Path):
    tissues, _, _, _, _ = load_data()
    gm, wm = tissues["gm"], tissues["wm"]

    te_grid = np.linspace(0.0, 200.0, 401)
    tr_grid = np.linspace(100.0, 4000.0, 391)
    TT, RR = np.meshgrid(te_grid, tr_grid)
    valid = RR > TT

    s_gm = steady_echo_signal(gm, TT, RR)
    s_wm = steady_echo_signal(wm, TT, RR)
    ratio = np.ma.masked_where(~valid | (s_wm <= 1e-9), s_gm / np.maximum(s_wm, 1e-12))
    diff = np.ma.masked_where(~valid, s_gm - s_wm)

    iso_te, iso_tr = solve_iso_curve(gm, wm, np.linspace(0.0, 108.0, 217))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.6, 5.3), gridspec_kw={"wspace": 0.22})
    cmap = plt.get_cmap("RdBu_r").copy()
    cmap.set_bad("#e2e8f0")

    # Esquerda: Razão S_SC / S_SB
    norm1 = TwoSlopeNorm(vmin=0.80, vcenter=1.0, vmax=1.95)
    im1 = ax1.pcolormesh(te_grid, tr_grid, ratio, cmap=cmap, norm=norm1, shading="auto")
    ax1.plot(iso_te, iso_tr, color="#0f172a", lw=2.0, label=r"$S_{\mathrm{SC}} = S_{\mathrm{SB}}$ (nulo)")
    ax1.axvline(22.0, color="#334155", ls="--", lw=1.2, label=r"$T_{E,\mathrm{mín}} = 22\text{ ms}$ (MRIsim)")
    ax1.set_title(r"Razão de contraste $S_{\mathrm{SC}} / S_{\mathrm{SB}}$", fontsize=11, fontweight="bold")
    ax1.set_xlabel(r"$T_E$ (ms)", fontsize=10)
    ax1.set_ylabel(r"$T_R$ (ms)", fontsize=10)
    ax1.text(122, 2700, r"$\mathbf{SC > SB}$" + "\n(DP e $T_2$ maiores)\n" + r"máx $= 1{,}917\times$", ha="center", fontsize=8.8, color="#7f1d1d", bbox=dict(boxstyle="round,pad=0.3", fc="white", ec="none", alpha=0.78))
    ax1.text(46, 330, r"$\mathbf{SB > SC}$" + "\n($T_1$ menor)", ha="center", fontsize=8.2, color="#1e3a8a", bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="none", alpha=0.85))
    cb1 = fig.colorbar(im1, ax=ax1, pad=0.03)
    cb1.set_label(r"$S_{\mathrm{SC}} / S_{\mathrm{SB}}$", fontsize=9.5)
    ax1.legend(loc="upper right", fontsize=8.0, framealpha=0.92)

    # Direita: Diferença S_SC - S_SB
    norm2 = TwoSlopeNorm(vmin=-0.045, vcenter=0.0, vmax=0.125)
    im2 = ax2.pcolormesh(te_grid, tr_grid, diff, cmap=cmap, norm=norm2, shading="auto")
    ax2.plot(iso_te, iso_tr, color="#0f172a", lw=2.0, label=r"$S_{\mathrm{SC}} = S_{\mathrm{SB}}$ ($\Delta = 0$)")
    ax2.axvline(22.0, color="#334155", ls="--", lw=1.2, label=r"$T_{E,\mathrm{mín}} = 22\text{ ms}$")
    ax2.plot([26.0, 22.0], [4000.0, 1055.2], "o", ms=5.5, color="#0f172a", mfc="#ffffff", mew=1.6, zorder=5)
    ax2.annotate(
        r"Pico $S_{\mathrm{SC}}-S_{\mathrm{SB}} = +0{,}1235$" + "\n(TE=26 ms, TR=4000 ms)",
        xy=(26.0, 4000.0),
        xytext=(68.0, 3480.0),
        fontsize=8.2,
        color="#7f1d1d",
        fontweight="bold",
        bbox=dict(boxstyle="round,pad=0.28", fc="white", ec="#991b1b", lw=0.8),
        arrowprops=dict(arrowstyle="->", color="#991b1b", lw=1.0),
    )
    ax2.annotate(
        r"Nulo em $T_E=22$: $T_R=1055\text{ ms}$",
        xy=(22.0, 1055.2),
        xytext=(58.0, 1380.0),
        fontsize=8.2,
        color="#0f172a",
        bbox=dict(boxstyle="round,pad=0.28", fc="white", ec="#334155", lw=0.8),
        arrowprops=dict(arrowstyle="->", color="#334155", lw=1.0),
    )
    ax2.set_title(r"Diferença $S_{\mathrm{SC}} - S_{\mathrm{SB}}$ (unid. de $M_0$ para DP=1)", fontsize=11, fontweight="bold")
    ax2.set_xlabel(r"$T_E$ (ms)", fontsize=10)
    ax2.set_ylabel(r"$T_R$ (ms)", fontsize=10)
    cb2 = fig.colorbar(im2, ax=ax2, pad=0.03)
    cb2.set_label(r"$S_{\mathrm{SC}} - S_{\mathrm{SB}}$", fontsize=9.5)
    ax2.legend(loc="center right", fontsize=8.0, framealpha=0.92)

    fig.suptitle(
        r"Item (1.c) — Mapas de Contraste SC $\times$ SB e Curva de Contraste Nulo ($S_{\mathrm{SC}} = S_{\mathrm{SB}}$)",
        fontsize=12,
        fontweight="bold",
        y=1.02,
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description="Verificações e figuras da Seção 1 (1.a–1.c).")
    parser.add_argument("--no-save", action="store_true", help="Executa apenas os testes numéricos em memória.")
    args = parser.parse_args()

    out_dir = None if args.no_save else Path(__file__).resolve().parent / "out"
    res = verify_1a(out_dir)
    print(f"[1.a] dtype={res['dtype']} max_abs_err_all={res['max_abs_err_all']:.3e} (OK < 1e-14)")
    for c in res["cases"]:
        gm = c["tissues"]["gm"]
        wm = c["tissues"]["wm"]
        print(
            f"  TE={c['TE']:3d} TR={c['TR']:4d} | GM S={gm['S_exact']:.6f} err_eco={gm['abs_err_echo']:.2e} approx_err={gm['approx_rel_err_pct']:.2f}% | "
            f"WM S={wm['S_exact']:.6f} err_eco={wm['abs_err_echo']:.2e} approx_err={wm['approx_rel_err_pct']:.2f}%"
        )

    if out_dir is not None:
        plot_1b(out_dir / "fig_1b_curvas_mz_mperp.png")
        plot_1c(out_dir / "fig_1c_mapas_contraste.png")
        print(f"[1.b] Salvo {out_dir / 'fig_1b_curvas_mz_mperp.png'}")
        print(f"[1.c] Salvo {out_dir / 'fig_1c_mapas_contraste.png'}")


if __name__ == "__main__":
    main()
