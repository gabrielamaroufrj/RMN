# FIW478 — Imagens por RMN (2026.2)

Repositório do projeto final da disciplina **FIW478 — Imagens por Ressonância Magnética Nuclear** (UFRJ), estruturado para entrega via GitHub Pages.

## Arquivos próprios desenvolvidos no projeto

- `index.html`, `styles.css`, `.nojekyll`: página principal do relatório interativo para GitHub Pages (atualmente com o item **0.a — Defasagem e relaxação** publicado e índice preparado para os demais itens).
- `js/sec0a.js`: lógica das duas animações interativas do item **0.a** (1 único pixel mostrando módulo vs. fase sob `G_fe`, e matriz `5×5` com esferas de Bloch, soma vetorial das colunas e diagrama sincronizado da 3ª repetição).
- `js/mrisim_data.js`: empacotamento estático dos parâmetros de tecidos, sequência Spin Echo e fantoma quadrado para compatibilidade offline e no GitHub Pages.
- `animacao_t1_t2.py` e `animacao_t1_t2.gif`: script Python e animação didática explicando as relaxações longitudinal (`T₁`) e transversal (`T₂`) no fantoma cerebral (`N = 35`).
- `Lore.md`: registro completo dos prompts e respostas com o assistente **Xamã** (`orchestrator (Neon)`), sem trechos de código, conforme solicitado no enunciado.

## Créditos e arquivos reutilizados de terceiros (`w40n5k1/MRIsim`)

As simulações físicas executadas tanto em Python quanto no navegador utilizam diretamente arquivos originais (sem modificações) do simulador didático **MRIsim**, desenvolvido pelo **Prof. Bruno Mota (METAbio / UFRJ)** sob licença MIT (`https://github.com/w40n5k1/MRIsim`, commit `a0305f5`):

- `MRIsim/LICENSE` e `MRIsim/ORIGEM_PROF_BRUNO.md`: licença MIT e documentação detalhada das dependências.
- `MRIsim/MRI_sequencelab_web/seq_engine_v1.js`: motor de simulação em JavaScript importado por `index.html` e `js/sec0a.js`.
- `MRIsim/MRI_sequencelab_py/mrisim/engine.py`, `MRIsim/MRI_sequencelab_py/mrisim/phantoms.py`, `MRIsim/MRI_sequencelab_py/tissues.json` e `MRIsim/MRI_sequencelab_py/phantoms/brain.json`: módulos e dados importados diretamente por `animacao_t1_t2.py`.
- `js/mrisim_data.js`: embute as definições JSON originais `tissues.json`, `seq_spin_echo.json` e `phantom_square_air.json` pertencentes ao mesmo repositório `w40n5k1/MRIsim`.
