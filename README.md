# FIW478 — Imagens por RMN (2026.2)

Repositório do projeto final da disciplina **FIW478 — Imagens por Ressonância Magnética Nuclear** (UFRJ), estruturado para entrega via GitHub Pages.

## Autores e Créditos

- **Autores:** **Ane Gabriele**, **Gabriel Amaro** e **Jenifer Azeredo**
- **Auxílio de IA:** Assistente **Antigravity (Xamã)** (`orchestrator (Neon)`), com registro integral de prompts e respostas em [`Lore.md`](Lore.md). Os trechos brutos de código foram omitidos do `Lore.md` por convenção editorial para manter o histórico legível, uma vez que todo o código correspondente está versionado integralmente neste repositório e identificado por nome de arquivo em cada interação.

## Arquivos próprios desenvolvidos no projeto

- `index.html`, `styles.css`, `.nojekyll`: relatório interativo completo publicado via GitHub Pages cobrindo as **Seções 0** (`0.a`–`0.g`), **1** (`1.a`–`1.h`) e **2** (`2.a`–`2.d` — Detecção de Osso Cortical com UTE Dual-Echo), com *drop-downs* colapsáveis no Índice do Projeto.
- `js/sec0a.js`–`js/sec0g.js`, `js/sec1b.js`–`js/sec1h.js`, `js/sec2a.js`–`js/sec2c.js`: módulos interativos e animações no navegador executadas sobre o motor oficial do simulador.
- `js/recon_utils.js`, `js/nav.js`, `js/mrisim_data.js`: utilitário de reconstrução DFT 2D (espelhando `mrisim/recon.py`), controle de navegação lateral e empacotamento estático dos JSONs de tecidos, sequências e fantomas para execução offline e no GitHub Pages.
- `sequences/` (`spin_echo_short_te.json`, `spin_echo_ss.json`, `ute_dual_echo.json`) e `phantoms/` (`gm_wm_half_9x9.json`, `bone_air_15x15.json`): sequências de pulsos e fantomas portáteis compatíveis tanto com o motor Python quanto com o MRIsim Web.
- `python/` (`sec1_abc.py`, `sec1_d.py`, `sec1_efgh.py`, `sec2_ute.py` e saídas em `python/out/`): verificações numéricas em dupla precisão (`float64`) e figuras Matplotlib das Seções 1 e 2.
- `animacao_t1_t2.py`, `animacao_t1_t2.gif` e `requirements.txt`: script Python, animação didática explicando as relaxações longitudinal (`T₁`) e transversal (`T₂`) no fantoma cerebral (`N = 35`) e lista de dependências Python.
- `Lore.md`: histórico completo das interações do projeto.

## Como reproduzir os scripts Python (a partir de um clone limpo)

```bash
python3 -m pip install -r requirements.txt
python3 python/sec1_abc.py
python3 python/sec1_d.py
python3 python/sec1_efgh.py
python3 python/sec2_ute.py
```

*(Adicione `--no-save` a qualquer script `python/sec*.py` para executar apenas as validações numéricas sem regravar imagens/JSONs em `python/out/`.)*

## Créditos e arquivos reutilizados de terceiros (`w40n5k1/MRIsim`)

As simulações físicas executadas tanto em Python quanto no navegador utilizam diretamente arquivos originais (**sem modificações**) do simulador didático **MRIsim**, desenvolvido pelo **Prof. Bruno Mota (METAbio / UFRJ)** sob licença MIT (`https://github.com/w40n5k1/MRIsim`, commit `a0305f5`):

- `MRIsim/LICENSE` e `MRIsim/ORIGEM_PROF_BRUNO.md`: licença MIT e documentação detalhada das dependências.
- `MRIsim/MRI_sequencelab_web/seq_engine_v1.js`: motor de simulação em JavaScript importado por `index.html` e pelos módulos `js/sec*.js`.
- `MRIsim/MRI_sequencelab_py/`: pacote Python completo consumido pelos scripts (`mrisim/__init__.py`, `engine.py`, `phantoms.py`, `recon.py`, `plot.py`, `viewer.py`, `README.md`), além de `tissues.json`, `sequences/spin_echo.json`, `sequences/fast_spin_echo.json`, `phantoms/brain.json` e `phantoms/square_air.json`.
- `js/mrisim_data.js`: embute as definições JSON originais de tecidos, sequências base (`spin_echo`, `fast_spin_echo`) e fantomas (`square_air`, `letter_f_air`, `brain`) pertencentes ao mesmo repositório `w40n5k1/MRIsim`.
