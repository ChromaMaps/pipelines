# Pipelines

Search, trace and measure Alberta pipelines in the browser, from public Alberta Energy Regulator (AER) data.

**Open it:** https://chromamaps.github.io/pipelines/

- Search by licence, licence and line, land location (LSD), coordinates or operator.
- Click a line for its licence, size, substance, status, and from and to points.
- Trace a connected run, bridge mapping gaps, and read chainage (KP) along it.
- Check a work area for pipelines before ground disturbance.
- Add your own KML or KMZ. It stays in your browser.

Screening only. It is not a field locate. Submit a locate request before digging.

## Data

The pipeline archive is hosted once, in [ChromaMaps/terraform](https://github.com/ChromaMaps/terraform/tree/main/data), and shared by Terraform, SlopeWalk and this tool. Moving or changing that file affects all three. The page reads it with HTTP range requests: about 18 MB on the first visit for search, which the browser then keeps, plus the map tiles you view.

Source: AER Enhanced Pipeline dataset and facility list (ST102). Free, non-commercial use, with credit to the AER. Federally regulated and low-pressure lines are not included.

## Files

| File | What it holds |
| --- | --- |
| `index.html` | Page layout |
| `src/app.js` | Map, search, tracing, chainage, ground disturbance check, KML |
| `src/data-source.js` | Reads the hosted archive |
| `src/app.css` | Styles |
| `vendor/` | MapLibre GL JS 4.7.1 and PMTiles 3.2.1 (both BSD 3-Clause) |

## Test

Clone `terraform` beside this folder, install Python Playwright and Chrome, then run `python3 tests/browser.py`. To open the page locally, run `python3 pipelines/tests/serve.py` from the parent folder and go to http://127.0.0.1:8123/pipelines/.
