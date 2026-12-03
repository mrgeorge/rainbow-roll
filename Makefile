# Rainbow Roll — one-command setup and dev tasks.
#
#   make setup   install everything: system tools, Python + JS deps, AudioTee recorder
#   make dev     run backend (:8000) + frontend (:5173)
#   make test    backend + frontend tests, frontend typecheck, build and lint
#
# Re-running `make setup` is safe; it only installs what's missing.

SHELL := /bin/bash

# Command-line tools the app needs on PATH (each is also its Homebrew formula name).
# yt-dlp is not listed: it's a Python dependency, and `uv run` puts it on PATH.
TOOLS := uv node ffmpeg deno

# AudioTee (system-audio capture, macOS only) is built from source at a pinned commit.
AUDIOTEE_REPO := https://github.com/makeusabrew/audiotee.git
AUDIOTEE_REV  := 56ac954369a09318e46b88a6eec33c2d2b0d32a3
AUDIOTEE_DIR  := backend/vendor/audiotee

.PHONY: setup tools backend frontend audiotee dev test

setup: tools backend frontend audiotee
	@echo "✓ Setup complete. Start the app with: make dev"

tools:
	@for tool in $(TOOLS); do \
	  if ! command -v $$tool >/dev/null; then \
	    if command -v brew >/dev/null; then \
	      echo "→ brew install $$tool"; brew install $$tool || exit 1; \
	    else \
	      echo "✗ '$$tool' not found. Install it (Homebrew: https://brew.sh) and re-run make setup."; exit 1; \
	    fi; \
	  fi; \
	done

# All extras: Demucs track picker (pulls in torch), MT3 engine, and test deps.
backend:
	cd backend && uv sync --all-extras

frontend:
	cd frontend && npm ci

audiotee:
ifeq ($(shell uname -s),Darwin)
	@command -v swift >/dev/null || { echo "✗ Swift not found. Install Xcode Command Line Tools: xcode-select --install"; exit 1; }
	@[ -d $(AUDIOTEE_DIR)/.git ] || git clone --quiet $(AUDIOTEE_REPO) $(AUDIOTEE_DIR)
	@git -C $(AUDIOTEE_DIR) checkout --quiet $(AUDIOTEE_REV) 2>/dev/null \
	  || { git -C $(AUDIOTEE_DIR) fetch --quiet origin && git -C $(AUDIOTEE_DIR) checkout --quiet $(AUDIOTEE_REV); }
	cd $(AUDIOTEE_DIR) && swift build -c release
else
	@echo "↷ Skipping AudioTee: system-audio recording is macOS-only (title/YouTube input still works)."
endif

dev:
	./dev.sh

test:
	cd backend && uv run pytest -q
	cd frontend && npm test && npm run build && npm run lint
