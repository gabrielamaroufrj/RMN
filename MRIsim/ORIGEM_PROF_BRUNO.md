# Origem dos arquivos de terceiros (`w40n5k1/MRIsim`)

Todos os arquivos de simulação e dados dentro da pasta `MRIsim/` são cópias **sem modificação** do repositório oficial do **Prof. Bruno Mota (METAbio / UFRJ)**:

- **Repositório:** https://github.com/w40n5k1/MRIsim
- **Commit de referência:** `a0305f5`
- **Licença:** MIT (ver `MRIsim/LICENSE`)

Este repositório versiona apenas o subconjunto mínimo estritamente importado pelos códigos desenvolvidos no projeto:

| Arquivo do Prof. Bruno (`MRIsim/`) | Onde é utilizado no projeto |
| :--- | :--- |
| `MRI_sequencelab_web/seq_engine_v1.js` | Carregado por `index.html` e consumido por `js/sec0a.js` (`window.SeqEngine`) |
| `MRI_sequencelab_py/mrisim/engine.py` | Importado por `animacao_t1_t2.py` (`compile_sequence`, `simulate`) |
| `MRI_sequencelab_py/mrisim/phantoms.py` | Importado por `animacao_t1_t2.py` (`load_tissues`, `load_phantom`) |
| `MRI_sequencelab_py/tissues.json` | Lido em tempo de execução por `animacao_t1_t2.py` |
| `MRI_sequencelab_py/phantoms/brain.json` | Lido em tempo de execução por `animacao_t1_t2.py` |

*(Além disso, `js/mrisim_data.js` incorpora, para carregamento estático sem CORS no GitHub Pages, as definições JSON originais `tissues.json`, `seq_spin_echo.json` e `phantom_square_air.json` do mesmo repositório.)*
