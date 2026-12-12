# Origem dos arquivos de terceiros (`w40n5k1/MRIsim`)

Todos os arquivos de simulação e dados dentro da pasta `MRIsim/` são cópias **sem modificação** do repositório oficial do **Prof. Bruno Mota (METAbio / UFRJ)**:

- **Repositório:** https://github.com/w40n5k1/MRIsim
- **Commit de referência:** `a0305f5`
- **Licença:** MIT (ver `MRIsim/LICENSE`)

Este repositório versiona, sem qualquer modificação do código original, o subconjunto mínimo dos arquivos do Prof. Bruno estritamente necessário para execução offline em clone limpo e para os links do relatório:

| Arquivo do Prof. Bruno (`MRIsim/`) | Onde é utilizado no projeto |
| :--- | :--- |
| `MRI_sequencelab_web/seq_engine_v1.js` | Carregado por `index.html` e consumido por `js/sec0a.js` (`window.SeqEngine`) |
| `MRI_sequencelab_py/README.md` | Documentação original de referência do pacote Python |
| `MRI_sequencelab_py/mrisim/__init__.py` | Inicialização do pacote `mrisim` (importa os módulos abaixo sem alteração) |
| `MRI_sequencelab_py/mrisim/engine.py` | Importado por `animacao_t1_t2.py`, `python/sec1_*.py` e `python/sec2_ute.py` (`compile_sequence`, `simulate`) |
| `MRI_sequencelab_py/mrisim/phantoms.py` | Importado por `animacao_t1_t2.py`, `python/sec1_*.py` e `python/sec2_ute.py` (`load_tissues`, `load_phantom`) |
| `MRI_sequencelab_py/mrisim/recon.py`, `plot.py`, `viewer.py` | Importados pelo `__init__.py` original do pacote `mrisim` (`recon_2d_fft`, utilitários de visualização) |
| `MRI_sequencelab_py/tissues.json` | Lido por `animacao_t1_t2.py`, `python/sec1_*.py` e `python/sec2_ute.py`, e linkado em `index.html` |
| `MRI_sequencelab_py/phantoms/brain.json`, `square_air.json` | Lidos por `animacao_t1_t2.py`, `python/sec1_*.py` e `python/sec2_ute.py`, e linkados em `index.html` |
| `MRI_sequencelab_py/sequences/spin_echo.json`, `fast_spin_echo.json` | Lidos por `python/sec1_*.py` e `python/sec2_ute.py`, e linkados em `index.html` |

*(Os demais arquivos auxiliares e scripts de exemplo do repositório original que não são importados nem referenciados seguem ignorados via `.gitignore`. Além disso, `js/mrisim_data.js` incorpora, para carregamento estático sem CORS no GitHub Pages, as definições JSON originais `tissues.json`, `seq_spin_echo.json` e `phantom_square_air.json` do mesmo repositório.)*
