# -*- coding: utf-8 -*-
"""Animação didática explicando os tempos de relaxação T1 e T2 em RMN.

Reutiliza diretamente o simulador didático do Prof. Bruno Mota (MRIsim):
- Pacote `mrisim` (`MRIsim/MRI_sequencelab_py/mrisim`) para compilar e simular Bloch;
- Dicionário de tecidos `tissues.json` (valores a 3 T);
- Fantoma cerebral `phantoms/brain.json` (N = 35).

Uso:
    PYTHONDONTWRITEBYTECODE=1 python3 animacao_t1_t2.py
    PYTHONDONTWRITEBYTECODE=1 python3 animacao_t1_t2.py --check-frames
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation, PillowWriter
from matplotlib.patches import FancyArrowPatch
import numpy as np

# Reutiliza diretamente o pacote mrisim do repositório MRIsim do Prof. Bruno Mota
REPO_ROOT = Path(__file__).resolve().parent
MRISIM_PY = REPO_ROOT / "MRIsim" / "MRI_sequencelab_py"
if str(MRISIM_PY) not in sys.path:
    sys.path.insert(0, str(MRISIM_PY))

from mrisim.engine import compile_sequence, simulate  # noqa: E402
from mrisim.phantoms import load_phantom, load_tissues  # noqa: E402


# Tecidos destacados nos gráficos e vetores (cores de alto contraste derivadas de tissues.json)
FEATURED_TISSUES = [
    ("fat", "Gordura", "#d97706"),
    ("wm",  "Subst. branca", "#0891b2"),
    ("gm",  "Subst. cinzenta", "#52525b"),
    ("csf", "Líquor", "#1d4ed8"),
]


def build_pure_90_sequence() -> dict:
    """Define uma sequência válida didactic-mri-sequence/1 com um único pulso de 90° (eixo y)."""
    return {
        "id": "relax_t1_t2_demo",
        "format": "didactic-mri-sequence/1",
        "name": {"pt": "Relaxação livre após pulso de 90°", "en": "Free relaxation after 90° pulse"},
        "subtitle": {"pt": "decadência T2 e recuperação T1", "en": "T2 decay and T1 recovery"},
        "constants": {"w": 6.0, "tLead": 2.0},
        "shots": 1,
        "TR": 4005.0,
        "vars": {"t90": "tLead + w/2"},
        "events": [
            {
                "type": "rf",
                "t": "tLead",
                "dur": "w",
                "flip": 90,
                "axis": "y",
                "desc": {"pt": "pulso de 90° (tomba M_z para M_x)", "en": "90° pulse"},
            }
        ],
    }


def verify_simulation_against_formulas(sim, ph, t90: float, t_after_pulse: float) -> dict[str, int]:
    """Confirma numericamente que mrisim.simulate reproduz exatamente as equações de Bloch T1/T2."""
    rep_idx: dict[str, int] = {}
    for idx, lbl in enumerate(ph.label):
        if lbl != "air" and lbl not in rep_idx:
            rep_idx[lbl] = idx

    mask = sim.times >= t_after_pulse - 1e-9
    t_rel = sim.times[mask] - t90
    max_err_z = 0.0
    max_err_xy = 0.0

    for lbl, p in rep_idx.items():
        m0 = ph.M0[p]
        t1 = ph.T1[p]
        t2 = ph.T2[p]
        mz_expected = m0 * (1.0 - np.exp(-t_rel / t1))
        mxy_expected = m0 * np.exp(-t_rel / t2)
        mxy_sim = np.hypot(sim.Mx[mask, p], sim.My[mask, p])
        mz_sim = sim.Mz[mask, p]
        max_err_z = max(max_err_z, float(np.max(np.abs(mz_sim - mz_expected))))
        max_err_xy = max(max_err_xy, float(np.max(np.abs(mxy_sim - mxy_expected))))

    assert max_err_z < 1e-10, f"Erro inesperado em Mz: {max_err_z}"
    assert max_err_xy < 1e-10, f"Erro inesperado em M_perp: {max_err_xy}"
    print(f"Verificação mrisim vs equações T1/T2 OK (erro máx: Mz={max_err_z:.2e}, M⊥={max_err_xy:.2e})", flush=True)
    return rep_idx


def build_timeline(t_lead: float = 2.0, w: float = 6.0, t90: float = 5.0) -> list[float]:
    """Constrói a linha do tempo não linear em 4 atos (120 quadros a 16 fps = 7,5 s)."""
    # Ato 1 (20 quadros): repouso em equilíbrio + tombo suave de 90°
    act1_eq = [0.0, 0.0, 0.0, 0.0]
    act1_pulse = list(np.linspace(t_lead, t_lead + w, 16))

    # Ato 2 (48 quadros): janela rápida de decaimento T2 (t_rel de 3 ms a 350 ms)
    u2 = np.linspace(0.0, 1.0, 49)[1:]
    t_rel_2 = 3.0 + (350.0 - 3.0) * (u2 ** 1.55)
    act2 = list(t90 + t_rel_2)

    # Ato 3 (42 quadros): janela longa de recuperação T1 (t_rel de 350 ms a 4000 ms)
    u3 = np.linspace(0.0, 1.0, 43)[1:]
    t_rel_3 = 350.0 + (4000.0 - 350.0) * (u3 ** 1.35)
    act3 = list(t90 + t_rel_3)

    # Ato 4 (10 quadros): pausa final em t_rel = 4000 ms
    act4 = [t90 + 4000.0] * 10

    return act1_eq + act1_pulse + act2 + act3 + act4


def phase_banner(t_abs: float, t90: float, t_lead: float, w: float) -> tuple[str, str, str]:
    """Retorna (texto da fase, cor de fundo do badge, relógio formatado)."""
    if t_abs < t_lead - 1e-6:
        return (
            "0. Equilíbrio térmico (antes do pulso): toda magnetização está alinhada ao eixo z (Mz = M₀)",
            "#eef2ff",
            "Antes do pulso (t < 0 ms)",
        )
    if t_abs < t_lead + w - 1e-6:
        ang = int(round(90.0 * (t_abs - t_lead) / w))
        return (
            f"1. Pulso de RF de 90° ({ang}°): tomba Mz para o plano transversal xy",
            "#ecfdf5",
            f"Pulso 90° (t = {t_abs:.1f} ms)",
        )
    t_rel = t_abs - t90
    if t_rel <= 350.0:
        return (
            "2. Decaimento T₂ (spin-spin): |M⊥| some rápido enquanto Mz quase não recuperou → vetor encolhe",
            "#fff7ed",
            f"t após 90° = {t_rel:6.1f} ms",
        )
    return (
        "3. Recuperação T₁ (spin-rede): Mz retorna lentamente a M₀ (gordura e SB antes; líquor por último)",
        "#eff6ff",
        f"t após 90° = {t_rel:6.0f} ms",
    )


def create_animation(output_gif: Path, check_frames: bool = False) -> None:
    """Executa a simulação no mrisim e gera o GIF explicando T1 e T2."""
    N = 35
    data_dir = MRISIM_PY
    tissues = load_tissues(data_dir / "tissues.json")
    ph = load_phantom(data_dir / "phantoms" / "brain.json", N=N, tissues=tissues)

    defn = build_pure_90_sequence()
    S = compile_sequence(defn, lang="pt", N=N)
    t90 = S.ctx0["t90"]
    t_lead = S.ctx0["tLead"]
    w = S.ctx0["w"]

    sim = simulate(S, ph.M0, ph.T1, ph.T2, dt=0.2, n_gap=4000)
    rep_idx = verify_simulation_against_formulas(sim, ph, t90=t90, t_after_pulse=t_lead + w)

    # Pré-calcula as trajetórias normalizadas (M_perp / M0, M_z / M0) diretamente do objeto sim
    t_grid = sim.times
    t_rel_grid = t_grid - t90
    post_mask = t_grid >= (t_lead + w - 1e-9)

    norm_mxy: dict[str, np.ndarray] = {}
    norm_mz: dict[str, np.ndarray] = {}
    for key, _, _ in FEATURED_TISSUES:
        p = rep_idx[key]
        m0 = ph.M0[p]
        norm_mxy[key] = np.hypot(sim.Mx[:, p], sim.My[:, p]) / m0
        norm_mz[key] = sim.Mz[:, p] / m0

    frame_times = build_timeline(t_lead=t_lead, w=w, t90=t90)
    frame_indices = [sim.index_at(t) for t in frame_times]

    # Configuração visual limpa (fundo claro, tipografia legível)
    plt.rcParams.update({
        "font.size": 10,
        "axes.edgecolor": "#cbd5e1",
        "axes.linewidth": 0.9,
        "figure.facecolor": "#ffffff",
        "axes.facecolor": "#ffffff",
    })

    fig = plt.figure(figsize=(13.6, 7.8), dpi=96)
    gs = fig.add_gridspec(
        2, 3,
        width_ratios=[1.20, 1.38, 0.92],
        height_ratios=[1.0, 1.0],
        left=0.055, right=0.975, top=0.835, bottom=0.115,
        wspace=0.30, hspace=0.38,
    )

    ax_vec = fig.add_subplot(gs[:, 0])
    ax_t2 = fig.add_subplot(gs[0, 1])
    ax_t1 = fig.add_subplot(gs[1, 1])
    ax_br_xy = fig.add_subplot(gs[0, 2])
    ax_br_z = fig.add_subplot(gs[1, 2])

    # Cabeçalho global
    fig.text(
        0.055, 0.956,
        "O que são T₁ e T₂? — Relaxação da Magnetização em RMN (MRIsim · 3 T)",
        fontsize=14.5, fontweight="bold", color="#0f172a", va="top",
    )
    badge_text = fig.text(
        0.055, 0.905, "",
        fontsize=10, fontweight="bold", color="#1e293b", va="top",
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#eef2ff", edgecolor="#cbd5e1", lw=0.8),
    )
    clock_text = fig.text(
        0.975, 0.905, "",
        fontsize=10.5, fontweight="bold", color="#0f172a", va="top", ha="right",
        family="monospace",
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#f8fafc", edgecolor="#cbd5e1", lw=0.8),
    )

    # Nota inferior fora da área dos gráficos (coluna esquerda)
    fig.text(
        0.055, 0.025,
        "Por que o vetor encolhe? Como T₂ ≪ T₁ nos tecidos, |M⊥| decai muito antes de Mz se recuperar.",
        fontsize=9, color="#334155", va="bottom",
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#f8fafc", edgecolor="#cbd5e1", lw=0.8),
    )

    # ------------------------------------------------------------------ Painel esquerdo: Plano vetorial (M_perp/M0, M_z/M0)
    th = np.linspace(0.0, np.pi / 2.0, 200)
    ax_vec.plot(np.cos(th), np.sin(th), ls="--", lw=1.2, color="#94a3b8", zorder=1)
    ax_vec.text(
        0.74, 0.74, "|M| = M₀\n(sem relaxação)",
        fontsize=8.3, color="#64748b", ha="left", va="bottom",
    )
    inv_e = np.exp(-1.0)
    rec_e = 1.0 - inv_e
    ax_vec.axvline(inv_e, ls=":", lw=1.0, color="#cbd5e1", zorder=1)
    ax_vec.axhline(rec_e, ls=":", lw=1.0, color="#cbd5e1", zorder=1)
    # Rótulos posicionados fora do arco unitário para zero colisão com setas/curvas
    ax_vec.text(inv_e + 0.015, 0.975, "36,8% (T₂)", fontsize=8, color="#64748b", ha="left", va="bottom")
    ax_vec.text(0.80, rec_e + 0.018, "63,2% (T₁)", fontsize=8, color="#64748b", ha="left", va="bottom")

    ax_vec.axhline(0, color="#e2e8f0", lw=0.9, zorder=0)
    ax_vec.axvline(0, color="#e2e8f0", lw=0.9, zorder=0)

    ax_vec.set_xlim(-0.06, 1.12)
    ax_vec.set_ylim(-0.06, 1.12)
    ax_vec.set_aspect("equal")
    ax_vec.set_xlabel("|M⊥| / M₀  (decai com T₂)", fontsize=10, color="#1e293b")
    ax_vec.set_ylabel("Mz / M₀  (recupera com T₁)", fontsize=10, color="#1e293b")
    ax_vec.spines["top"].set_visible(False)
    ax_vec.spines["right"].set_visible(False)

    vec_trails = {}
    vec_arrows = {}
    vec_dots = {}
    for key, label, col in FEATURED_TISSUES:
        t1_val = int(round(tissues[key]["T1"]))
        t2_val = int(round(tissues[key]["T2"]))
        short_lbl = label.replace("Subst. ", "S. ")
        trail, = ax_vec.plot([], [], lw=1.5, alpha=0.55, color=col, zorder=3,
                             label=f"{short_lbl} ({t1_val}/{t2_val})")
        dot, = ax_vec.plot([], [], "o", ms=5.5, color=col, mec="#ffffff", mew=0.8, zorder=5)
        arrow = FancyArrowPatch(
            (0.0, 0.0), (0.0, 1.0),
            mutation_scale=13, lw=2.3, color=col, arrowstyle="-|>", zorder=4,
        )
        ax_vec.add_patch(arrow)
        vec_trails[key] = trail
        vec_arrows[key] = arrow
        vec_dots[key] = dot

    # Legenda compacta e título posicionados acima do quadrado do gráfico vetorial
    ax_vec.legend(
        title="Tecido (T₁ / T₂ em ms)", title_fontsize=7.8,
        loc="lower center", bbox_to_anchor=(0.5, 1.02), ncol=2,
        frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0",
        fontsize=7.8, columnspacing=0.9, handlelength=1.4,
    )
    ax_vec.set_title(
        "Trajetória do vetor de magnetização M / M₀",
        fontsize=11, fontweight="bold", color="#0f172a", pad=60,
    )

    # ------------------------------------------------------------------ Painel central superior: T2 (0 .. 600 ms)
    t_t2_curve = t_rel_grid[post_mask & (t_rel_grid <= 600.0)]
    ax_t2.axvspan(80, 130, color="#fff7ed", alpha=0.95, zorder=0)
    ax_t2.text(105, 1.17, "janela T₂\n(80–130 ms)", fontsize=7.8, color="#c2410c", ha="center", va="top")
    ax_t2.axhline(inv_e, ls="--", lw=1.0, color="#94a3b8", zorder=1)
    ax_t2.text(275, inv_e - 0.03, "36,8% (t = T₂)", fontsize=8, color="#64748b", ha="center", va="top")

    t2_active_lines = {}
    t2_dots = {}
    for key, _, col in FEATURED_TISSUES:
        y_full = norm_mxy[key][post_mask & (t_rel_grid <= 600.0)]
        ax_t2.plot(t_t2_curve, y_full, lw=1.2, alpha=0.25, color=col, zorder=2)
        ln, = ax_t2.plot([], [], lw=2.4, color=col, zorder=3)
        pt, = ax_t2.plot([], [], "o", ms=6.2, color=col, mec="#ffffff", mew=0.9, zorder=4)
        t2_active_lines[key] = ln
        t2_dots[key] = pt

    t2_cursor = ax_t2.axvline(0.0, color="#dc2626", lw=1.1, ls="-", alpha=0.75, zorder=5)
    t2_note = ax_t2.text(
        0.98, 0.64, "", transform=ax_t2.transAxes, fontsize=8.0, color="#334155",
        ha="right", va="top", family="monospace",
        bbox=dict(boxstyle="round,pad=0.28", facecolor="#ffffff", edgecolor="#e2e8f0", alpha=0.94),
    )

    ax_t2.set_xlim(0.0, 600.0)
    ax_t2.set_ylim(-0.04, 1.19)
    ax_t2.set_xlabel("Tempo após pulso de 90° (ms)", fontsize=9.5, color="#334155")
    ax_t2.set_ylabel("|M⊥(t)| / M₀", fontsize=10, color="#1e293b")
    ax_t2.set_title("Relaxação Transversal T₂:  |M⊥(t)| = M₀ · e^(−t/T₂)", fontsize=10.8, fontweight="bold", color="#0f172a", pad=8)
    ax_t2.spines["top"].set_visible(False)
    ax_t2.spines["right"].set_visible(False)

    # ------------------------------------------------------------------ Painel central inferior: T1 (0 .. 4000 ms)
    t_t1_curve = t_rel_grid[post_mask]
    ax_t1.axvspan(380, 750, color="#eff6ff", alpha=0.95, zorder=0)
    ax_t1.text(565, 1.17, "janela T₁\n(TR curto)", fontsize=7.8, color="#1d4ed8", ha="center", va="top")
    ax_t1.axhline(rec_e, ls="--", lw=1.0, color="#94a3b8", zorder=1)
    ax_t1.text(3960, rec_e + 0.025, "63,2% (t = T₁)", fontsize=8, color="#64748b", ha="right", va="bottom")

    t1_active_lines = {}
    t1_dots = {}
    for key, _, col in FEATURED_TISSUES:
        y_full = norm_mz[key][post_mask]
        ax_t1.plot(t_t1_curve, y_full, lw=1.2, alpha=0.25, color=col, zorder=2)
        ln, = ax_t1.plot([], [], lw=2.4, color=col, zorder=3)
        pt, = ax_t1.plot([], [], "o", ms=6.2, color=col, mec="#ffffff", mew=0.9, zorder=4)
        t1_active_lines[key] = ln
        t1_dots[key] = pt

    t1_cursor = ax_t1.axvline(0.0, color="#dc2626", lw=1.1, ls="-", alpha=0.75, zorder=5)
    t1_note = ax_t1.text(
        0.98, 0.06, "", transform=ax_t1.transAxes, fontsize=8.0, color="#334155",
        ha="right", va="bottom", family="monospace",
        bbox=dict(boxstyle="round,pad=0.28", facecolor="#ffffff", edgecolor="#e2e8f0", alpha=0.94),
    )

    ax_t1.set_xlim(0.0, 4000.0)
    ax_t1.set_ylim(-0.04, 1.19)
    ax_t1.set_xlabel("Tempo após pulso de 90° (ms)", fontsize=9.5, color="#334155")
    ax_t1.set_ylabel("Mz(t) / M₀", fontsize=10, color="#1e293b")
    ax_t1.set_title("Relaxação Longitudinal T₁:  Mz(t) = M₀ · (1 − e^(−t/T₁))", fontsize=10.8, fontweight="bold", color="#0f172a", pad=8)
    ax_t1.spines["top"].set_visible(False)
    ax_t1.spines["right"].set_visible(False)

    # ------------------------------------------------------------------ Painéis direitos: Cérebro MRIsim (brain.json, N=35)
    im_xy = ax_br_xy.imshow(
        np.zeros((N, N)), cmap="gray", vmin=0.0, vmax=1.0, interpolation="nearest"
    )
    ax_br_xy.set_title("Cérebro MRIsim (35×35): |M⊥(t)|", fontsize=10.8, fontweight="bold", color="#0f172a", pad=8)
    ax_br_xy.set_xticks([])
    ax_br_xy.set_yticks([])
    ax_br_xy.set_xlabel("T₂ longo brilha mais (líquor, lesão)", fontsize=8.6, color="#475569", labelpad=5)

    im_z = ax_br_z.imshow(
        ph.M0.reshape(N, N), cmap="gray", vmin=0.0, vmax=1.0, interpolation="nearest"
    )
    ax_br_z.set_title("Cérebro MRIsim (35×35): Mz(t)", fontsize=10.8, fontweight="bold", color="#0f172a", pad=8)
    ax_br_z.set_xticks([])
    ax_br_z.set_yticks([])
    ax_br_z.set_xlabel("T₁ curto recupera antes (gordura, SB)", fontsize=8.6, color="#475569", labelpad=5)

    i_post_start = int(np.searchsorted(t_grid, t_lead + w))

    def update(frame_pos: int):
        idx = frame_indices[frame_pos]
        t_abs = float(t_grid[idx])
        t_rel = t_abs - t90

        banner, bg_col, clock_str = phase_banner(t_abs, t90=t90, t_lead=t_lead, w=w)
        badge_text.set_text(banner)
        badge_text.get_bbox_patch().set_facecolor(bg_col)
        clock_text.set_text(clock_str)

        for key, _, _ in FEATURED_TISSUES:
            x_now = float(norm_mxy[key][idx])
            y_now = float(norm_mz[key][idx])
            vec_arrows[key].set_positions((0.0, 0.0), (x_now, y_now))
            vec_dots[key].set_data([x_now], [y_now])
            vec_trails[key].set_data(norm_mxy[key][: idx + 1], norm_mz[key][: idx + 1])

        if t_abs < t_lead + w - 1e-9:
            for key, _, _ in FEATURED_TISSUES:
                t2_active_lines[key].set_data([], [])
                t2_dots[key].set_data([], [])
                t1_active_lines[key].set_data([], [])
                t1_dots[key].set_data([], [])
            t2_cursor.set_xdata([0.0, 0.0])
            t1_cursor.set_xdata([0.0, 0.0])
            t2_note.set_text("Aguardando pulso 90°...")
            t1_note.set_text("Aguardando pulso 90°...")
        else:
            sl_post = slice(i_post_start, idx + 1)
            t_post_now = t_rel_grid[sl_post]
            t_t2_now = t_post_now[t_post_now <= 600.0]

            lines_t2 = []
            lines_t1 = []
            for key, name, _ in FEATURED_TISSUES:
                short = name.replace("Subst. ", "S.")
                mxy_now = float(norm_mxy[key][idx])
                mz_now = float(norm_mz[key][idx])
                lines_t2.append(f"{short:<10s} {100*mxy_now:5.1f}%")
                lines_t1.append(f"{short:<10s} {100*mz_now:5.1f}%")

                y_t2_now = norm_mxy[key][sl_post][: len(t_t2_now)]
                t2_active_lines[key].set_data(t_t2_now, y_t2_now)
                if t_rel <= 600.0:
                    t2_dots[key].set_data([t_rel], [mxy_now])
                else:
                    t2_dots[key].set_data([], [])

                t1_active_lines[key].set_data(t_post_now, norm_mz[key][sl_post])
                t1_dots[key].set_data([t_rel], [mz_now])

            t2_cursor.set_xdata([min(t_rel, 600.0)] * 2)
            t1_cursor.set_xdata([t_rel] * 2)
            t2_note.set_text("|M⊥|/M₀ em t:\n" + "\n".join(lines_t2))
            t1_note.set_text("Mz/M₀ em t:\n" + "\n".join(lines_t1))

        brain_xy = np.hypot(sim.Mx[idx], sim.My[idx]).reshape(N, N)
        brain_z = sim.Mz[idx].reshape(N, N)
        im_xy.set_array(brain_xy)
        im_z.set_array(brain_z)

        return []

    if check_frames:
        diag_targets = [
            ("pulse", t90),
            ("t2", t90 + 100.0),
            ("t1", t90 + 850.0),
        ]
        for tag, t_target in diag_targets:
            best_f = int(np.argmin([abs(t_grid[i] - t_target) for i in frame_indices]))
            update(best_f)
            out_png = Path(f"/tmp/t1t2_frame_{tag}.png")
            fig.savefig(out_png, dpi=96)
            print(f"Quadro diagnóstico salvo: {out_png} (t_abs={t_grid[frame_indices[best_f]]:.1f} ms)", flush=True)

    anim = FuncAnimation(fig, update, frames=len(frame_indices), interval=62, blit=False)
    anim.save(str(output_gif), writer=PillowWriter(fps=16))
    plt.close(fig)
    size_mb = output_gif.stat().st_size / (1024 * 1024)
    print(f"GIF salvo com sucesso em {output_gif} ({len(frame_indices)} quadros, {size_mb:.2f} MB)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Gera a animação didática de T1 e T2 usando o MRIsim.")
    parser.add_argument("--out", type=Path, default=REPO_ROOT / "animacao_t1_t2.gif", help="Caminho do GIF de saída.")
    parser.add_argument("--check-frames", action="store_true", help="Salva 3 PNGs de inspeção em /tmp/.")
    args = parser.parse_args()
    create_animation(args.out, check_frames=args.check_frames)


if __name__ == "__main__":
    main()
