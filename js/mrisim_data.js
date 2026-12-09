// Dados originais do MRIsim (Prof. Bruno Mota) e extensões didáticas da Seção 1 e Seção 2 para compatibilidade offline e GitHub Pages.
window.MRISIM_DATA = {
  "tissues": {
    "format": "didactic-mri-tissues/1",
    "field": "3 T (approximate literature values; T1 and T2 in ms, pd relative to CSF = 1)",
    "tissues": {
      "gm": {
        "name": {
          "pt": "subst. cinzenta",
          "en": "gray matter"
        },
        "pd": 0.85,
        "T1": 1300,
        "T2": 100,
        "color": "#8f8f8f"
      },
      "wm": {
        "name": {
          "pt": "subst. branca",
          "en": "white matter"
        },
        "pd": 0.7,
        "T1": 850,
        "T2": 80,
        "color": "#9fd0f3"
      },
      "csf": {
        "name": {
          "pt": "líquor",
          "en": "CSF"
        },
        "pd": 1,
        "T1": 4000,
        "T2": 2000,
        "color": "#2457c5"
      },
      "fat": {
        "name": {
          "pt": "gordura",
          "en": "fat"
        },
        "pd": 0.9,
        "T1": 380,
        "T2": 130,
        "color": "#f0c244"
      },
      "bone": {
        "name": {
          "pt": "osso cortical",
          "en": "cortical bone"
        },
        "pd": 0.2,
        "T1": 250,
        "T2": 0.4,
        "color": "#efe8d6",
        "note": "bound and pore water, ~20% of the volume; T2 of the bound water ~0.4 ms at 3 T: dark at any ordinary TE, visible only at ultrashort TE (UTE)"
      },
      "air": {
        "name": {
          "pt": "ar",
          "en": "air"
        },
        "pd": 0,
        "T1": 1000,
        "T2": 1,
        "color": "#000000"
      },
      "lesion": {
        "name": {
          "pt": "lesão",
          "en": "lesion"
        },
        "pd": 0.9,
        "T1": 1500,
        "T2": 200,
        "color": "#d8413c"
      }
    }
  },
  "sequences": {
    "spin_echo": {
      "id": "se",
      "format": "didactic-mri-sequence/1",
      "name": {
        "pt": "Spin Echo",
        "en": "Spin Echo"
      },
      "subtitle": {
        "pt": "um exemplo de sequência de pulsos, e o sinal de RF gerado",
        "en": "an example of a pulse sequence, and the RF signal it generates"
      },
      "lead": {
        "pt": "Um 90° e um 180° por repetição; uma linha k_y por TR, N TRs. TE curto e TR longo dão ponderação em densidade de prótons; TE longo, em T2; TR curto, em T1. Fatia já selecionada; matriz N×N no plano xy, um isocromato por pixel, referencial girante. Arraste sobre o diagrama para percorrer o tempo.",
        "en": "One 90° and one 180° per repetition; one k_y line per TR, N TRs. Short TE and long TR give proton-density weighting; long TE, T2; short TR, T1. Slice already selected; N×N array in the xy plane, one isochromat per pixel, rotating frame. Drag across the diagram to scrub through time."
      },
      "relax": {
        "T1": 80,
        "T2": 60
      },
      "phantom": "squareAir",
      "params": [
        {
          "id": "TE",
          "label": "TE",
          "min": 22,
          "max": 200,
          "step": 2,
          "default": 32,
          "unit": "ms"
        },
        {
          "id": "TR",
          "label": "TR",
          "min": 100,
          "max": 4000,
          "step": 50,
          "default": 2000,
          "unit": "ms"
        },
        {
          "id": "spoiler",
          "type": "checkbox",
          "default": true,
          "label": {
            "pt": "zerar M⊥ ao fim do TR (spoiler ideal)",
            "en": "zero M⊥ at end of TR (ideal spoiler)"
          }
        }
      ],
      "constants": {
        "w": 5,
        "tLead": 2,
        "tauEnc": 6,
        "tauRo": 12
      },
      "tables": {
        "pe": "range(HALF, -HALF, -1)"
      },
      "shots": "N",
      "TR": "TR",
      "vars": {
        "Apre": "N/2",
        "t90": "tLead + w/2",
        "tEnc": "tLead + w",
        "t180": "t90 + TE/2",
        "tEcho": "t90 + TE"
      },
      "shotVars": {
        "step": "pe[n]"
      },
      "shotLabel": "TR ${n+1} · G_pe = ${+step} → k_y = ${+(-step)}",
      "events": [
        {
          "type": "rf",
          "t": "tLead",
          "dur": "w",
          "flip": 90,
          "axis": "y",
          "desc": {
            "pt": "pulso de 90° (rotação em torno de y)",
            "en": "90° pulse (rotation about y)"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "Apre",
          "desc": {
            "pt": "pré-fase de leitura (Gfe): kₓ vai a +${N/2}",
            "en": "readout prephaser (Gfe): kₓ goes to +${N/2}"
          }
        },
        {
          "type": "grad",
          "axis": "y",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "step",
          "label": "${+step}",
          "ghost": "pe",
          "desc": {
            "pt": "codificação de fase (Gpe): k_y vai a ${+step}",
            "en": "phase encoding (Gpe): k_y goes to ${+step}"
          }
        },
        {
          "type": "rf",
          "t": "t180 - w/2",
          "dur": "w",
          "flip": 180,
          "axis": "x",
          "refocus": true,
          "desc": {
            "pt": "pulso de 180° (rotação em torno de x): fases invertidas, k → −k",
            "en": "180° pulse (rotation about x): phases reversed, k → −k"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "area": "N",
          "desc": {
            "pt": "leitura: Gfe varre kₓ de ${-N/2} a +${N/2}",
            "en": "readout: Gfe sweeps kₓ from ${-N/2} to +${N/2}"
          }
        },
        {
          "type": "adc",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "n": "N",
          "label": "SE",
          "desc": {
            "pt": "amostras em kₓ = ${-HALF}…+${HALF}",
            "en": "samples at kₓ = ${-HALF}…+${HALF}"
          }
        },
        {
          "type": "spoil",
          "t": "TR",
          "if": "spoiler"
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "tEcho",
          "label": "T_E",
          "style": "te",
          "level": 0
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "TR + t90",
          "label": "T_R",
          "style": "tr",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "t180",
          "label": "T_E/2",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "tEcho",
          "label": "T_E",
          "style": "te"
        }
      ],
      "notes": {
        "pt": [
          "Sequência: 90° em torno de y; pré-fasador de leitura (+N/2 Δk) e codificação de fase simultâneos, antes do 180°; 180° em torno de x (k → −k); leitura (+N Δk, kₓ de −N/2 a +N/2) com o eco no centro. G_pe desce um passo por TR (de +(N−1)/2 a −(N−1)/2) e o 180° inverte o sinal: o espaço k enche de baixo para cima.",
          "Pré-fasar antes do 180° roda em paralelo com a codificação de fase (TE mínimo menor) e deixa o FID de um 180° imperfeito coerente só na borda da janela; um lobo depois do 180° o refocalizaria sobre o eco.",
          "Spoiler: num scanner, um gradiente forte ao fim do TR desfasa a magnetização transversal que sobrou do decaimento T2, para que o 90° seguinte não a leve ao eixo z, onde o 180° seguinte a refocalizaria como eco estimulado espúrio. A caixa idealiza isso como M⊥ → 0. Com os tecidos reais e TR = 2000 ms o resíduo é desprezível e desmarcar não muda nada visível; o efeito aparece com T1/T2 globais, T2 = ∞ ou TR ≲ 2·T2.",
          "A partir do 2º TR a magnetização longitudinal disponível é a recuperada, não M₀; é a origem do pequeno resíduo da reconstrução junto com o decaimento T2 ao longo da janela de leitura."
        ],
        "en": [
          "Sequence: 90° about y; readout prephaser (+N/2 Δk) and phase encoding simultaneous, before the 180°; 180° about x (k → −k); readout (+N Δk, kₓ from −N/2 to +N/2) with the echo at the center. G_pe steps down one unit per TR (from +(N−1)/2 to −(N−1)/2) and the 180° flips the sign: k-space fills bottom-up.",
          "Prephasing before the 180° runs in parallel with phase encoding (shorter minimum TE) and leaves the FID of an imperfect 180° coherent only at the edge of the window; a lobe after the 180° would refocus it onto the echo.",
          "Spoiler: in a scanner, a strong gradient at the end of the TR dephases the transverse magnetization left after T2 decay, so the next 90° does not carry it to the z axis, where the following 180° would refocus it as a spurious stimulated echo. The box idealizes this as M⊥ → 0. With real tissues and TR = 2000 ms the leftover is negligible and unchecking changes nothing visible; the effect shows with global T1/T2, T2 = ∞ or TR ≲ 2·T2.",
          "From the 2nd TR on the available longitudinal magnetization is the recovered one, not M₀; together with T2 decay across the readout window it is the origin of the small reconstruction residual."
        ]
      }
    },
    "fast_spin_echo": {
      "id": "fse",
      "format": "didactic-mri-sequence/1",
      "name": {
        "pt": "Fast Spin Echo",
        "en": "Fast Spin Echo"
      },
      "subtitle": {
        "pt": "um trem de ecos, uma linha de k por eco",
        "en": "an echo train, one k line per echo"
      },
      "lead": {
        "pt": "Um 90° e N pulsos de 180° (CPMG); cada eco adquire uma linha k_y, as N linhas numa única excitação. Matriz N×N no plano xy, um isocromato por pixel, referencial girante. Arraste sobre o diagrama para percorrer o tempo.",
        "en": "One 90° and N 180° pulses (CPMG); each echo acquires one k_y line, all N lines from a single excitation. N×N array in the xy plane, one isochromat per pixel, rotating frame. Drag across the diagram to scrub through time."
      },
      "relax": {
        "T1": 500,
        "T2": 80
      },
      "phantom": "squareAir",
      "envelope": true,
      "params": [
        {
          "id": "ESP",
          "label": "ESP",
          "min": 26,
          "max": 60,
          "step": 2,
          "default": 26,
          "unit": "ms",
          "title": {
            "pt": "espaçamento entre ecos",
            "en": "echo spacing"
          }
        },
        {
          "id": "order",
          "type": "select",
          "default": "linear",
          "label": {
            "pt": "ordem de k_y",
            "en": "k_y order"
          },
          "options": [
            {
              "value": "linear",
              "label": {
                "pt": "linear (−(N−1)/2…+(N−1)/2)",
                "en": "linear (−(N−1)/2…+(N−1)/2)"
              },
              "values": {
                "pe": "range(-HALF, HALF, 1)"
              }
            },
            {
              "value": "centric",
              "label": {
                "pt": "centro primeiro",
                "en": "center first"
              },
              "values": {
                "pe": "centric(HALF)"
              }
            },
            {
              "value": "centerLast",
              "label": {
                "pt": "centro por último",
                "en": "center last"
              },
              "values": {
                "pe": "rev(centric(HALF))"
              }
            }
          ]
        }
      ],
      "constants": {
        "w": 5,
        "tLead": 2,
        "tauPre": 6,
        "tauPe": 4,
        "tauRo": 12,
        "tTail": 30
      },
      "shots": 1,
      "vars": {
        "Apre": "N/2",
        "NECHO": "N",
        "t90": "tLead + w/2",
        "tActive": "t90 + NECHO*ESP + tauRo/2 + tauPe",
        "iTE": "indexOf(pe, 0)",
        "TEeff": "(iTE + 1)*ESP"
      },
      "TR": "tActive + tTail",
      "events": [
        {
          "type": "rf",
          "t": "tLead",
          "dur": "w",
          "flip": 90,
          "axis": "y",
          "desc": {
            "pt": "pulso de 90° (rotação em torno de y)",
            "en": "90° pulse (rotation about y)"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tLead + w",
          "dur": "tauPre",
          "area": "Apre",
          "desc": {
            "pt": "pré-fase de leitura (Gfe): kₓ vai a +${N/2}",
            "en": "readout prephaser (Gfe): kₓ goes to +${N/2}"
          }
        },
        {
          "type": "repeat",
          "count": "NECHO",
          "var": "i",
          "vars": {
            "t180": "t90 + ESP/2 + i*ESP",
            "tEcho": "t90 + (i + 1)*ESP",
            "step": "pe[i]",
            "roStart": "tEcho - tauRo/2"
          },
          "events": [
            {
              "type": "band",
              "t": "t180",
              "label": {
                "pt": "eco ${i+1} · k_y = ${+step}",
                "en": "echo ${i+1} · k_y = ${+step}"
              }
            },
            {
              "type": "rf",
              "t": "t180 - w/2",
              "dur": "w",
              "flip": 180,
              "axis": "x",
              "refocus": true,
              "desc": {
                "pt": "pulso de 180° (rotação em torno de x): fases invertidas, k → −k; kₓ = ${-N/2}",
                "en": "180° pulse (rotation about x): phases reversed, k → −k; kₓ = ${-N/2}"
              }
            },
            {
              "type": "grad",
              "axis": "y",
              "t": "roStart - tauPe",
              "dur": "tauPe",
              "area": "step",
              "label": "${+step}",
              "desc": {
                "pt": "codificação de fase (Gpe): k_y vai a ${+step}",
                "en": "phase encoding (Gpe): k_y goes to ${+step}"
              }
            },
            {
              "type": "grad",
              "axis": "x",
              "t": "roStart",
              "dur": "tauRo",
              "area": "N",
              "desc": {
                "pt": "leitura: Gfe varre kₓ de ${-N/2} a +${N/2}",
                "en": "readout: Gfe sweeps kₓ from ${-N/2} to +${N/2}"
              }
            },
            {
              "type": "adc",
              "t": "roStart",
              "dur": "tauRo",
              "n": "N",
              "desc": {
                "pt": "amostras em kₓ = ${-HALF}…+${HALF}",
                "en": "samples at kₓ = ${-HALF}…+${HALF}"
              }
            },
            {
              "type": "grad",
              "axis": "y",
              "t": "roStart + tauRo",
              "dur": "tauPe",
              "area": "-step",
              "desc": {
                "pt": "rebobinador de Gpe: k_y volta a 0 antes do próximo 180°",
                "en": "Gpe rewinder: k_y back to 0 before the next 180°"
              }
            }
          ]
        },
        {
          "type": "arrow",
          "t": "t90 + ESP/2",
          "to": "t90 + 3*ESP/2",
          "label": "ESP",
          "sub": {
            "pt": "espaçamento entre ecos",
            "en": "echo spacing"
          },
          "style": "esp",
          "level": 0
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "t90 + TEeff",
          "label": "T_{E,ef}",
          "style": "te",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90",
          "style": "te",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90 + TEeff",
          "style": "te",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90 + ESP/2",
          "style": "esp"
        },
        {
          "type": "mark",
          "t": "t90 + 3*ESP/2",
          "style": "esp"
        }
      ],
      "notes": {
        "pt": [
          "Sequência: 90° em torno de y, pré-fasador de leitura (+N/2 Δk) antes do primeiro 180°, depois um trem de N pulsos de 180° em torno de x (condição CPMG: o eixo do pulso de refocalização coincide com a magnetização excitada), espaçamento ESP. Cada eco adquire uma linha k_y: passo de Gpe logo antes da leitura, leitura (+N Δk), rebobinador (−passo) que devolve k_y a 0 antes do próximo 180°. As leituras se equilibram sozinhas através dos 180°: kₓ = +N/2 ao fim de uma leitura vira −N/2 no pulso seguinte.",
          "A linha tracejada no sinal é a envoltória e^{−t/T2} do máximo possível (|S| ≤ ΣM₀); só o eco com k_y = 0 a toca, os outros são componentes de Fourier menores.",
          "Cada linha é adquirida com um TE diferente, logo com peso e^{−TE_n/T2} diferente: o decaimento vira um filtro W(k_y) multiplicando o espaço k, e a imagem reconstruída é a convolução do objeto com a transformada do filtro. A ordem de k_y decide qual eco cai em k_y = 0 (TE efetivo, a seta verde): linear → ESP·(N+1)/2, centro primeiro → ESP (filtro passa-baixa, borramento em y), centro por último → N·ESP (realce de bordas e ringing). A Fourier reversa mostra cada modo com a amplitude que o T2 deixou.",
          "Com 180° exatos, k → −k em cada pulso marca a trajetória. Outros ângulos de refocalização não são expostos: com um isocromato por pixel, caminhos de coerência desfasados por múltiplos de N Δk se repetem exatamente (aliasing da grade de N pontos) e seriam mostrados como refocalizados."
        ],
        "en": [
          "Sequence: 90° about y, readout prephaser (+N/2 Δk) before the first 180°, then a train of N 180° pulses about x (CPMG: the refocusing axis coincides with the excited magnetization), echo spacing ESP. Each echo acquires one k_y line: Gpe step right before the readout, readout (+N Δk), rewinder (−step) returning k_y to 0 before the next 180°. The readouts balance themselves across the 180°s: kₓ = +N/2 at the end of a readout becomes −N/2 at the next pulse.",
          "The dashed line in the signal row is the envelope e^{−t/T2} of the largest possible signal (|S| ≤ ΣM₀); only the echo with k_y = 0 touches it, the others are smaller Fourier components.",
          "Each line is acquired at a different TE, hence with a different weight e^{−TE_n/T2}: the decay becomes a filter W(k_y) multiplying k-space, and the reconstructed image is the object convolved with the filter's transform. The k_y order decides which echo lands on k_y = 0 (effective TE, the green arrow): linear → ESP·(N+1)/2, center first → ESP (low-pass filter, blurring along y), center last → N·ESP (edge enhancement and ringing). The inverse Fourier shows each mode with the amplitude T2 left it.",
          "With exact 180°s, k → −k at every pulse marks the trajectory. Other refocusing angles are not exposed: with one isochromat per pixel, coherence pathways dephased by multiples of N Δk repeat exactly (aliasing of the N-point grid) and would be shown as refocused."
        ]
      }
    },
    "spin_echo_ss": {
      "id": "se_ss",
      "format": "didactic-mri-sequence/1",
      "name": {
        "pt": "Spin Echo (estado estacionário — N+1)",
        "en": "Spin Echo (steady state — N+1)"
      },
      "subtitle": {
        "pt": "uma repetição inicial de preparação sem ADC para adquirir todas as N linhas no estado estacionário",
        "en": "one initial dummy shot without ADC so all N phase-encoding lines share the steady state"
      },
      "lead": {
        "pt": "Um 90° e um 180° em cada uma das N+1 repetições: o primeiro disparo (n = 0) prepara a magnetização longitudinal M_z(T_R⁻) sem ligar o ADC, e os N disparos seguintes (n = 1…N) adquirem k_y em regime estacionário idêntico.",
        "en": "One 90° and one 180° in each of N+1 shots: the first shot (n = 0) prepares steady-state M_z(T_R⁻) with ADC off, and the N following shots (n = 1…N) acquire k_y in identical steady state."
      },
      "relax": {
        "T1": 80,
        "T2": 60
      },
      "phantom": "squareAir",
      "params": [
        {
          "id": "TE",
          "label": "TE",
          "min": 22,
          "max": 200,
          "step": 2,
          "default": 32,
          "unit": "ms"
        },
        {
          "id": "TR",
          "label": "TR",
          "min": 100,
          "max": 4000,
          "step": 50,
          "default": 2000,
          "unit": "ms"
        },
        {
          "id": "spoiler",
          "type": "checkbox",
          "default": true,
          "label": {
            "pt": "zerar M⊥ ao fim do TR (spoiler ideal)",
            "en": "zero M⊥ at end of TR (ideal spoiler)"
          }
        }
      ],
      "constants": {
        "w": 5,
        "tLead": 2,
        "tauEnc": 6,
        "tauRo": 12
      },
      "tables": {
        "pe": "range(HALF, -HALF, -1)"
      },
      "shots": "N + 1",
      "TR": "TR",
      "vars": {
        "Apre": "N/2",
        "t90": "tLead + w/2",
        "tEnc": "tLead + w",
        "t180": "t90 + TE/2",
        "tEcho": "t90 + TE"
      },
      "shotVars": {
        "step": "pe[floor(max(0, n - 1))]"
      },
      "shotLabel": "Shot ${n+1}/${N+1} · G_pe = ${+step} → k_y = ${+(-step)}",
      "events": [
        {
          "type": "rf",
          "t": "tLead",
          "dur": "w",
          "flip": 90,
          "axis": "y",
          "desc": {
            "pt": "pulso de 90° (rotação em torno de y)",
            "en": "90° pulse (rotation about y)"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "Apre",
          "desc": {
            "pt": "pré-fase de leitura (Gfe): kₓ vai a +${N/2}",
            "en": "readout prephaser (Gfe): kₓ goes to +${N/2}"
          }
        },
        {
          "type": "grad",
          "axis": "y",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "step",
          "label": "${+step}",
          "ghost": "pe",
          "desc": {
            "pt": "codificação de fase (Gpe): k_y vai a ${+step}",
            "en": "phase encoding (Gpe): k_y goes to ${+step}"
          }
        },
        {
          "type": "rf",
          "t": "t180 - w/2",
          "dur": "w",
          "flip": 180,
          "axis": "x",
          "refocus": true,
          "desc": {
            "pt": "pulso de 180° (rotação em torno de x): fases invertidas, k → −k",
            "en": "180° pulse (rotation about x): phases reversed, k → −k"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "area": "N",
          "desc": {
            "pt": "leitura: Gfe varre kₓ de ${-N/2} a +${N/2}",
            "en": "readout: Gfe sweeps kₓ from ${-N/2} to +${N/2}"
          }
        },
        {
          "type": "adc",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "n": "N",
          "if": "n > 0",
          "label": "SE",
          "desc": {
            "pt": "amostras em kₓ = ${-HALF}…+${HALF}",
            "en": "samples at kₓ = ${-HALF}…+${HALF}"
          }
        },
        {
          "type": "spoil",
          "t": "TR",
          "if": "spoiler"
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "tEcho",
          "label": "T_E",
          "style": "te",
          "level": 0
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "TR + t90",
          "label": "T_R",
          "style": "tr",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "t180",
          "label": "T_E/2",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "tEcho",
          "label": "T_E",
          "style": "te"
        }
      ],
      "notes": {
        "pt": [
          "Disparo de preparação (1.e): o primeiro TR (n = 0) executa o mesmo par 90°/180° e o spoiler ao fim de TR, mas mantém o ADC desligado (\"if\": \"n > 0\"). Assim, a primeira linha adquirida (n = 1) já parte de M_z(T_R⁻) = M₀[1 − 2e^(−(TR−TE/2)/T₁) + e^(−TR/T₁)], idêntico ao de todas as demais linhas.",
          "Sem essa repetição inicial, a 1ª repetição partindo de M_z = M₀ injeta uma linha k_y amplificada no espaço k, violando a simetria S(−k) = S(k)* e produzindo faixas horizontais espúrias no resíduo (item 0.d).",
          "Indexação portável: pe[floor(max(0, n − 1))] garante índice inteiro >= 0 tanto em Python quanto em JavaScript."
        ],
        "en": [
          "Dummy preparation shot (1.e): the first TR (n = 0) runs the same 90°/180° pulses and end-of-TR spoiler with ADC disabled (\"if\": \"n > 0\"). Every acquired k_y line (n = 1…N) shares the exact steady-state longitudinal magnetization M_z(T_R⁻).",
          "Without this dummy shot, the first shot starts at equilibrium M_z = M₀ and injects an over-bright k_y line, breaking conjugate symmetry S(−k) = S(k)* and creating horizontal ghosting/streaks in the residual."
        ]
      }
    },
    "spin_echo_short_te": {
      "id": "se_short_te",
      "format": "didactic-mri-sequence/1",
      "name": {
        "pt": "Spin Echo (TE curto — 6 ms)",
        "en": "Spin Echo (short TE — 6 ms)"
      },
      "subtitle": {
        "pt": "variante de Spin Echo com pulsos de RF e gradientes mais curtos para TE mínimo de 6 ms",
        "en": "Spin Echo variant with shorter RF pulses and gradients for 6 ms minimum TE"
      },
      "lead": {
        "pt": "Um 90° e um 180° por repetição; uma linha k_y por TR, N TRs. Constantes temporais reduzidas (w = 1,5 ms, tLead = 0,5 ms, tauEnc = 1,5 ms, tauRo = 3,0 ms) permitem TE ≥ 6 ms sem sobreposição no compilador. TE curto e TR curto evidenciam a ponderação T₁ pura com SB > SC.",
        "en": "One 90° and one 180° per repetition; one k_y line per TR, N TRs. Shortened timing constants (w = 1.5 ms, tLead = 0.5 ms, tauEnc = 1.5 ms, tauRo = 3.0 ms) allow TE ≥ 6 ms without compiler overlap. Short TE and short TR reveal pure T₁ weighting with WM > GM."
      },
      "relax": {
        "T1": 80,
        "T2": 60
      },
      "phantom": "squareAir",
      "params": [
        {
          "id": "TE",
          "label": "TE",
          "min": 6,
          "max": 200,
          "step": 2,
          "default": 6,
          "unit": "ms"
        },
        {
          "id": "TR",
          "label": "TR",
          "min": 50,
          "max": 4000,
          "step": 25,
          "default": 325,
          "unit": "ms"
        },
        {
          "id": "spoiler",
          "type": "checkbox",
          "default": true,
          "label": {
            "pt": "zerar M⊥ ao fim do TR (spoiler ideal)",
            "en": "zero M⊥ at end of TR (ideal spoiler)"
          }
        }
      ],
      "constants": {
        "w": 1.5,
        "tLead": 0.5,
        "tauEnc": 1.5,
        "tauRo": 3
      },
      "tables": {
        "pe": "range(HALF, -HALF, -1)"
      },
      "shots": "N",
      "TR": "TR",
      "vars": {
        "Apre": "N/2",
        "t90": "tLead + w/2",
        "tEnc": "tLead + w",
        "t180": "t90 + TE/2",
        "tEcho": "t90 + TE"
      },
      "shotVars": {
        "step": "pe[n]"
      },
      "shotLabel": "TR ${n+1} · G_pe = ${+step} → k_y = ${+(-step)}",
      "events": [
        {
          "type": "rf",
          "t": "tLead",
          "dur": "w",
          "flip": 90,
          "axis": "y",
          "desc": {
            "pt": "pulso de 90° (rotação em torno de y)",
            "en": "90° pulse (rotation about y)"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "Apre",
          "desc": {
            "pt": "pré-fase de leitura (Gfe): kₓ vai a +${N/2}",
            "en": "readout prephaser (Gfe): kₓ goes to +${N/2}"
          }
        },
        {
          "type": "grad",
          "axis": "y",
          "t": "tEnc",
          "dur": "tauEnc",
          "area": "step",
          "label": "${+step}",
          "ghost": "pe",
          "desc": {
            "pt": "codificação de fase (Gpe): k_y vai a ${+step}",
            "en": "phase encoding (Gpe): k_y goes to ${+step}"
          }
        },
        {
          "type": "rf",
          "t": "t180 - w/2",
          "dur": "w",
          "flip": 180,
          "axis": "x",
          "refocus": true,
          "desc": {
            "pt": "pulso de 180° (rotação em torno de x): fases invertidas, k → −k",
            "en": "180° pulse (rotation about x): phases reversed, k → −k"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "area": "N",
          "desc": {
            "pt": "leitura: Gfe varre kₓ de ${-N/2} a +${N/2}",
            "en": "readout: Gfe sweeps kₓ from ${-N/2} to +${N/2}"
          }
        },
        {
          "type": "adc",
          "t": "tEcho - tauRo/2",
          "dur": "tauRo",
          "n": "N",
          "label": "SE",
          "desc": {
            "pt": "amostras em kₓ = ${-HALF}…+${HALF}",
            "en": "samples at kₓ = ${-HALF}…+${HALF}"
          }
        },
        {
          "type": "spoil",
          "t": "TR",
          "if": "spoiler"
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "tEcho",
          "label": "T_E",
          "style": "te",
          "level": 0
        },
        {
          "type": "arrow",
          "t": "t90",
          "to": "TR + t90",
          "label": "T_R",
          "style": "tr",
          "level": 1
        },
        {
          "type": "mark",
          "t": "t90",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "t180",
          "label": "T_E/2",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "tEcho",
          "label": "T_E",
          "style": "te"
        }
      ],
      "notes": {
        "pt": [
          "Variante de TE curto para o item (1.d): reduzindo w (5 → 1,5 ms), tLead (2 → 0,5 ms), tauEnc (6 → 1,5 ms) e tauRo (12 → 3,0 ms), o TE mínimo cai de 2(w + tauEnc) = 22 ms para 2(1,5 + 1,5) = 6 ms, e o requisito de leitura (w + tauRo = 4,5 ms) fica satisfeito.",
          "Exige pulsos de RF ~3,33× mais intensos (maior B₁, potência ∝ B₁² e SAR), gradientes 4× mais intensos (mantendo a mesma área Δk·N), maior slew rate (atenção à estimulação nervosa periférica — PNS) e banda de leitura BW 4× maior (ruído proporcional a √BW).",
          "Sequência: 90° em torno de y; pré-fasador de leitura (+N/2 Δk) e codificação de fase simultâneos, antes do 180°; 180° em torno de x (k → −k); leitura (+N Δk, kₓ de −N/2 a +N/2) com o eco no centro."
        ],
        "en": [
          "Short-TE variant for item (1.d): reducing w (5 → 1.5 ms), tLead (2 → 0.5 ms), tauEnc (6 → 1.5 ms), and tauRo (12 → 3.0 ms) drops minimum TE from 2(w + tauEnc) = 22 ms to 2(1.5 + 1.5) = 6 ms while satisfying the readout constraint (w + tauRo = 4.5 ms).",
          "Requires ~3.33× stronger RF amplitude (higher B₁, RF power ∝ B₁², and SAR), 4× stronger gradients (same k-space area Δk·N), higher slew rate (PNS limits), and 4× wider readout bandwidth (thermal noise ∝ √BW).",
          "Sequence: 90° about y; simultaneous readout prephaser (+N/2 Δk) and phase encoding before 180°; 180° about x (k → −k); readout (+N Δk, kₓ from −N/2 to +N/2) with echo at the center."
        ]
      }
    },
    "ute_dual_echo": {
      "id": "ute_dual_echo",
      "format": "didactic-mri-sequence/1",
      "name": {
        "pt": "UTE Dual-Echo (Detecção de Osso)",
        "en": "Dual-Echo UTE (Bone Detection)"
      },
      "subtitle": {
        "pt": "eco de gradiente ultracurto + 2º eco com flyback unipolar para isolar o osso cortical",
        "en": "ultrashort gradient echo + 2nd echo with unipolar flyback to isolate cortical bone"
      },
      "lead": {
        "pt": "Pulso RF curto de ângulo α (sem 180°), pré-fasador/fase de 0,15 ms, 1º eco em TE₁ = 0,35 ms (osso cortical com T₂ = 0,4 ms preservado), lobo flyback (−N) e 2º eco em TE₂ = 2,3 ms (osso zerado; tecidos moles preservados). Inclui nPrep disparos de preparação sem ADC para atingir o estado estacionário GRE antes da linha central.",
        "en": "Short α RF pulse (no 180°), 0.15 ms prephaser/phase-encode, 1st echo at TE₁ = 0.35 ms (cortical bone T₂ = 0.4 ms preserved), flyback lobe (−N), and 2nd echo at TE₂ = 2.3 ms (bone decayed; soft tissues preserved). Includes nPrep dummy shots without ADC to reach GRE steady state."
      },
      "relax": {
        "T1": 250,
        "T2": 0.4
      },
      "phantom": "brain",
      "params": [
        {
          "id": "alpha",
          "label": "α",
          "min": 5,
          "max": 90,
          "step": 1,
          "default": 28,
          "unit": "°",
          "title": {
            "pt": "ângulo de flip (Ernst do osso em TR=30 ms é 27,5°)",
            "en": "flip angle (bone Ernst angle at TR=30 ms is 27.5°)"
          }
        },
        {
          "id": "TE1",
          "label": "TE₁",
          "min": 0.35,
          "max": 0.7,
          "step": 0.05,
          "default": 0.35,
          "unit": "ms",
          "title": {
            "pt": "tempo do 1º eco ultracurto (comparável a T₂ = 0,4 ms do osso)",
            "en": "1st ultrashort echo time (comparable to bone T₂ = 0.4 ms)"
          }
        },
        {
          "id": "TE2",
          "label": "TE₂",
          "min": 1.6,
          "max": 10,
          "step": 0.1,
          "default": 2.3,
          "unit": "ms",
          "title": {
            "pt": "tempo do 2º eco tardio (2,3 ms = água/gordura em fase a 3 T)",
            "en": "2nd late echo time (2.3 ms = water/fat in-phase at 3 T)"
          }
        },
        {
          "id": "TR",
          "label": "TR",
          "min": 12,
          "max": 100,
          "step": 2,
          "default": 30,
          "unit": "ms"
        },
        {
          "id": "nPrep",
          "label": "nPrep",
          "min": 0,
          "max": 80,
          "step": 5,
          "default": 35,
          "unit": "",
          "title": {
            "pt": "repetições iniciais sem ADC para atingir o estado estacionário GRE",
            "en": "dummy shots without ADC to reach GRE steady state"
          }
        },
        {
          "id": "echoMode",
          "type": "select",
          "default": "dual",
          "label": {
            "pt": "ecos adquiridos (ADC)",
            "en": "acquired echoes (ADC)"
          },
          "options": [
            {
              "value": "dual",
              "label": {
                "pt": "Ambos os ecos (UTE1 + UTE2)",
                "en": "Both echoes (UTE1 + UTE2)"
              },
              "values": {
                "useE1": 1,
                "useE2": 1
              }
            },
            {
              "value": "echo1",
              "label": {
                "pt": "Somente Eco 1 (UTE — osso visível)",
                "en": "Echo 1 only (UTE — bone visible)"
              },
              "values": {
                "useE1": 1,
                "useE2": 0
              }
            },
            {
              "value": "echo2",
              "label": {
                "pt": "Somente Eco 2 (tardio — osso some)",
                "en": "Echo 2 only (late — bone dark)"
              },
              "values": {
                "useE1": 0,
                "useE2": 1
              }
            }
          ]
        },
        {
          "id": "spoiler",
          "type": "checkbox",
          "default": true,
          "label": {
            "pt": "zerar M⊥ ao fim do TR (spoiler ideal FLASH)",
            "en": "zero M⊥ at end of TR (ideal FLASH spoiler)"
          }
        }
      ],
      "constants": {
        "w": 0.1,
        "tLead": 0.1,
        "tauPre": 0.15,
        "tauRo1": 0.3,
        "tauFly": 0.3,
        "tauRo2": 0.6
      },
      "tables": {
        "pe": "range(HALF, -HALF, -1)"
      },
      "shots": "N + nPrep",
      "TR": "TR",
      "vars": {
        "Apre": "-N/2",
        "tRF": "tLead + w/2",
        "tPre": "tLead + w",
        "tEcho1": "tRF + TE1",
        "tRo1": "tEcho1 - tauRo1/2",
        "tEcho2": "tRF + TE2",
        "tRo2": "tEcho2 - tauRo2/2",
        "tFly": "tRo2 - tauFly - 0.10"
      },
      "shotVars": {
        "step": "pe[floor(max(0, n - nPrep))]"
      },
      "shotLabel": "Shot ${n+1}/${N+nPrep} · G_pe = ${+step} → k_y = ${+step}",
      "events": [
        {
          "type": "rf",
          "t": "tLead",
          "dur": "w",
          "flip": "alpha",
          "axis": "y",
          "desc": {
            "pt": "pulso de RF de ${alpha}° (rotação em torno de y)",
            "en": "${alpha}° RF pulse (rotation about y)"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tPre",
          "dur": "tauPre",
          "area": "Apre",
          "desc": {
            "pt": "pré-fase de leitura (Gfe): kₓ vai a −${N/2}",
            "en": "readout prephaser (Gfe): kₓ goes to −${N/2}"
          }
        },
        {
          "type": "grad",
          "axis": "y",
          "t": "tPre",
          "dur": "tauPre",
          "area": "step",
          "label": "${+step}",
          "ghost": "pe",
          "desc": {
            "pt": "codificação de fase (Gpe): k_y vai a ${+step}",
            "en": "phase encoding (Gpe): k_y goes to ${+step}"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tRo1",
          "dur": "tauRo1",
          "area": "N",
          "desc": {
            "pt": "leitura Eco 1 (UTE): Gfe varre kₓ de −${N/2} a +${N/2}",
            "en": "Echo 1 readout (UTE): Gfe sweeps kₓ from −${N/2} to +${N/2}"
          }
        },
        {
          "type": "adc",
          "t": "tRo1",
          "dur": "tauRo1",
          "n": "N",
          "if": "(n >= nPrep) * useE1",
          "label": "UTE1",
          "desc": {
            "pt": "amostras UTE1 em TE₁ = ${TE1} ms",
            "en": "UTE1 samples at TE₁ = ${TE1} ms"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tFly",
          "dur": "tauFly",
          "area": "-N",
          "desc": {
            "pt": "flyback (Gfe = −N): retorna kₓ de +${N/2} a −${N/2}",
            "en": "flyback (Gfe = −N): returns kₓ from +${N/2} to −${N/2}"
          }
        },
        {
          "type": "grad",
          "axis": "x",
          "t": "tRo2",
          "dur": "tauRo2",
          "area": "N",
          "desc": {
            "pt": "leitura Eco 2 (tardio): Gfe varre kₓ de −${N/2} a +${N/2}",
            "en": "Echo 2 readout (late): Gfe sweeps kₓ from −${N/2} to +${N/2}"
          }
        },
        {
          "type": "adc",
          "t": "tRo2",
          "dur": "tauRo2",
          "n": "N",
          "if": "(n >= nPrep) * useE2",
          "label": "UTE2",
          "desc": {
            "pt": "amostras UTE2 em TE₂ = ${TE2} ms",
            "en": "UTE2 samples at TE₂ = ${TE2} ms"
          }
        },
        {
          "type": "spoil",
          "t": "TR",
          "if": "spoiler"
        },
        {
          "type": "arrow",
          "t": "tRF",
          "to": "tEcho1",
          "label": "T_{E,1}",
          "style": "te",
          "level": 0
        },
        {
          "type": "arrow",
          "t": "tRF",
          "to": "tEcho2",
          "label": "T_{E,2}",
          "style": "esp",
          "level": 1
        },
        {
          "type": "arrow",
          "t": "tRF",
          "to": "TR + tRF",
          "label": "T_R",
          "style": "tr",
          "level": 1
        },
        {
          "type": "mark",
          "t": "tRF",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "tEcho1",
          "label": "TE₁",
          "style": "te"
        },
        {
          "type": "mark",
          "t": "tEcho2",
          "label": "TE₂",
          "style": "esp"
        }
      ],
      "notes": {
        "pt": [
          "Detecção de osso cortical (UTE dual-echo): o osso cortical possui T₂ ≈ 0,4 ms no dicionário de 3 T (PD = 0,20, T₁ = 250 ms), zerando completamente antes de TE ≥ 20 ms do Spin Echo. Encurtando o pulso de RF (0,10 ms) e o pré-fasador/fase (0,15 ms) em um GRE com spoiler, o 1º eco ocorre em TE₁ = 0,35 ms (retendo e^{−0,35/0,4} ≈ 41,7% do sinal transverso ósseo).",
          "Um lobo flyback (−N Δk) retorna kₓ a −N/2 para adquirir o 2º eco unipolar em TE₂ = 2,3 ms (ΔTE = 1,95 ms ⇒ fator e^{−ΔTE/T₂} = 7,635 × 10⁻³ no osso, enquanto gordura, SC, SB e líquor decaem < 2,5%). A diferença (Img₁ − Img₂) suprime os tecidos moles e isola o osso, princípio das CTs sintéticas para PET/RM e radioterapia.",
          "No GRE repetido com α < 90°, a magnetização longitudinal converge ao estado estacionário M_{z,ss} com razão geométrica r = e^{−TR/T₁} cos(α); nPrep = 35 repetições iniciais sem ADC levam todos os tecidos (até líquor com T₁ = 4000 ms) a < 1% de erro transiente. Escolha echoMode = 'echo1' ou 'echo2' no MRIsim Web para inspecionar cada eco isoladamente na reconstrução."
        ],
        "en": [
          "Cortical bone detection (dual-echo UTE): cortical bone has T₂ ≈ 0.4 ms at 3 T (PD = 0.20, T₁ = 250 ms), decaying completely before standard Spin Echo TEs. Shortening the RF pulse (0.10 ms) and prephaser/PE (0.15 ms) in a spoiled GRE places Echo 1 at TE₁ = 0.35 ms.",
          "A flyback lobe (−N Δk) resets kₓ to −N/2 to acquire unipolar Echo 2 at TE₂ = 2.3 ms (ΔTE = 1.95 ms ⇒ e^{−ΔTE/T₂} = 7.635e-3 in bone, while soft tissues decay < 2.5%). Subtracting (Echo 1 − Echo 2) isolates bone for synthetic CT in PET/MRI.",
          "Repeating α pulses converges M_z with geometric factor r = e^{−TR/T₁} cos(α); nPrep = 35 dummy shots bring all tissues below 1% transient error. Select echoMode = 'echo1' or 'echo2' in the MRIsim Web page to inspect each echo separately."
        ]
      }
    }
  },
  "phantoms": {
    "square_air": {
      "format": "didactic-mri-phantom/1",
      "coordinates": "x, y in [-1, 1] over the field of view; shapes are painted in order over the background; a disk is at least one pixel",
      "id": "squareAir",
      "name": {
        "pt": "quadrado (cheio/vazio)",
        "en": "square (filled/empty)"
      },
      "background": "air",
      "shapes": [
        {
          "type": "rect",
          "tissue": "gm",
          "x": [
            -0.6,
            0.6
          ],
          "y": [
            -0.6,
            0.6
          ],
          "note": "side 2*floor(0.3 N) + 1 pixels"
        }
      ]
    },
    "letter_f_air": {
      "format": "didactic-mri-phantom/1",
      "coordinates": "x, y in [-1, 1] over the field of view; shapes are painted in order over the background; a disk is at least one pixel",
      "id": "letterFAir",
      "name": {
        "pt": "letra F (cheio/vazio)",
        "en": "letter F (filled/empty)"
      },
      "background": "air",
      "shapes": [
        {
          "type": "rect",
          "tissue": "gm",
          "x": [
            -1,
            -0.6
          ],
          "y": [
            -1,
            1
          ],
          "note": "stem, round(N/5) pixels thick"
        },
        {
          "type": "rect",
          "tissue": "gm",
          "x": [
            -1,
            1
          ],
          "y": [
            0.6,
            1
          ],
          "note": "top bar"
        },
        {
          "type": "rect",
          "tissue": "gm",
          "x": [
            -1,
            0.25
          ],
          "y": [
            -0.16,
            0.25
          ],
          "note": "middle bar, 40% down the stem"
        }
      ]
    },
    "brain": {
      "format": "didactic-mri-phantom/1",
      "coordinates": "x, y in [-1, 1] over the field of view; shapes are painted in order over the background; a disk is at least one pixel",
      "id": "brain",
      "name": {
        "pt": "cérebro",
        "en": "brain"
      },
      "background": "air",
      "shapes": [
        {
          "type": "disk",
          "tissue": "fat",
          "center": [
            0,
            0
          ],
          "r": 0.94,
          "note": "scalp"
        },
        {
          "type": "disk",
          "tissue": "bone",
          "center": [
            0,
            0
          ],
          "r": 0.875,
          "note": "skull"
        },
        {
          "type": "disk",
          "tissue": "csf",
          "center": [
            0,
            0
          ],
          "r": 0.805,
          "note": "subarachnoid CSF"
        },
        {
          "type": "disk",
          "tissue": "gm",
          "center": [
            0,
            0
          ],
          "r": 0.715,
          "note": "cortex"
        },
        {
          "type": "disk",
          "tissue": "wm",
          "center": [
            0,
            0
          ],
          "r": 0.565
        },
        {
          "type": "disk",
          "tissue": "csf",
          "center": [
            0,
            0
          ],
          "r": 0.185,
          "note": "ventricle"
        },
        {
          "type": "disk",
          "tissue": "lesion",
          "center": [
            0.336,
            0.26
          ],
          "r": 0.103
        }
      ]
    },
    "gm_wm_half_9x9": {
      "format": "didactic-mri-phantom/1",
      "id": "gm_wm_half_9x9",
      "name": {
        "pt": "Metade SC / Metade SB (9×9)",
        "en": "Half GM / Half WM (9×9)"
      },
      "background": "air",
      "grid": {
        "N": 9,
        "labels": [
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ],
          [
            "gm",
            "gm",
            "gm",
            "gm",
            "air",
            "wm",
            "wm",
            "wm",
            "wm"
          ]
        ]
      }
    },
    "bone_air_15x15": {
      "format": "didactic-mri-phantom/1",
      "id": "bone_air_15x15",
      "name": {
        "pt": "Osso cortical vs. Ar (15×15)",
        "en": "Cortical bone vs. Air (15×15)"
      },
      "background": "air",
      "shapes": [
        {
          "type": "disk",
          "tissue": "fat",
          "center": [
            0,
            0
          ],
          "r": 0.9,
          "note": "anel externo de gordura"
        },
        {
          "type": "disk",
          "tissue": "gm",
          "center": [
            0,
            0
          ],
          "r": 0.78,
          "note": "tecido mole homogêneo"
        },
        {
          "type": "disk",
          "tissue": "bone",
          "center": [
            -0.36,
            0
          ],
          "r": 0.27,
          "note": "inserto de osso cortical (14 px em N=15)"
        },
        {
          "type": "disk",
          "tissue": "air",
          "center": [
            0.36,
            0
          ],
          "r": 0.27,
          "note": "cavidade de ar simétrica (14 px em N=15)"
        }
      ]
    }
  }
};
