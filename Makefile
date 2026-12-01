data:   ## run the whole pipeline (downloads to raw/, writes public/data/) and the tests
	.venv/bin/python pipeline/run_all.py

dev:    ## local dev server
	cd app && npm run dev

build:  ## static site in dist/ (open dist/index.html via any static server, or deploy to GitHub Pages)
	cd app && npm run build

.PHONY: data dev build
