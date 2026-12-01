data:
	.venv/bin/python pipeline/run_all.py

dev:
	cd app && npm run dev

.PHONY: data dev
