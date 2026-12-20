# Daily Journal: agent notes

Personal journal web app (single user, zero-cost deployment on GCP). Replaces a Google Sheet of daily reflections plus metrics (sleep, mood, exercise).

## Layout

- `backend/`: FastAPI + SQLAlchemy + Alembic + PostgreSQL (Neon in prod). Poetry. Layers: `routes/v1` → `services` → `db/data_managers` → `db/models`; schemas in `api_schemas`. Entry markdown is encrypted at rest (`utils/encryption.py`, ADR-003).
- `frontend/`: React + Vite + TypeScript + Tailwind + Tiptap, installable as a PWA. Largely vibe-coded; tidy as you go, don't preserve oddities for their own sake.
- `deployment/`: GCP deploy, secrets and backup scripts. `containerisation/`: local docker-compose, plus the prod `Dockerfile` (built from the repo root: API + built frontend in one image, served from one origin by Cloud Run; ADR-008).
- `docs/`: overviews and ADRs. Update the relevant doc when behaviour or architecture changes; add an ADR for significant decisions.

## Commands

- Whole stack: `cd containerisation && docker-compose up --build -d` (frontend :3000, backend :8000, docs :8000/docs).
- Frontend: `cd frontend && npm run dev | build | lint`. `build` runs `tsc`, so use it as the type check.
- Backend: `cd backend && poetry run pytest`. Poetry uses `backend/.venv` (in-project), but silently uses any active virtualenv instead: if `VIRTUAL_ENV` is set (e.g. another project's), run `env -u VIRTUAL_ENV poetry ...`. `poetry env info -p` should print `.../backend/.venv`. Migrations: `poetry run alembic revision --autogenerate -m "..."` then `alembic upgrade head`. Always review the generated migration.
- See `docs/getting-started.md` for local auth bypass ("local mode").
- Parallel worktrees: run `containerisation/worktree-env.sh <slot 1-9>` in each, then `set -a; source .worktree.env; set +a` before pytest/alembic/`npm run dev`. Gives each worktree its own ports, compose project and database (`docs/getting-started.md`, "Parallel worktrees").

## Working agreements

- Feature work lives in `.working/` (gitignored, may be absent on a fresh clone). Each initiative has its own folder, e.g. `.working/2026-end-of-year-improvements/`, holding the user's raw wish-list (`raw_features_requested.md`) and the distilled, ordered feature page (`features.md`). Keep these current as work proceeds: tick items off, record decisions.
- `.working/` is scratch for plans, notes and drafts. Never rely on it being present, and never put secrets in it.
- `.agents/` is tracked and holds agent-facing docs about the repo itself (see its README).
- Journal content is private and encrypted. Never log entry text, never put it in fixtures, and keep photos/media behind authenticated access.
- Schema changes need an Alembic migration and a backend test. Frontend changes should be checked in the browser on a mobile viewport as well as desktop (the app is mostly used on a phone).
- Offline/sync, backups and the duplicate-entry bug touch data integrity: add tests and be conservative.
- Backend Python follows the user's global style (British English, keyword args, modern hints). Match surrounding code in the frontend.
- Do not commit, push or open PRs unless asked.
