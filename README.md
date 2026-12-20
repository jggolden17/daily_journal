# Daily Journal

I used to use a simple google-sheet for tracking short daily reflections, along with various metrics like my sleep quality, excercise, etc. 
This project is intended to replace this with a simple web-app. I have tried to build and deploy it in a way that ensures security while keeping it zero-cost. 
Though the deployed code is designed to be only used by me, the repo is set up so anyone can run it locally and deploy their own version if they'd like.

**Disclosure**: the react/vite code on the frontend was vibe-coded, I am not a front-end dev. 

## Docs

See the [docs](./docs/) directory for all documentation. An overview of the key pages is below:
- [Getting started guide](docs/getting-started.md) - Set up and run the project locally
- [Backend overview](docs/backend/backend-overview.md) - Architecture and structure of the backend
- [Frontend overview](docs/frontend/frontend-overview.md) - Architecture and structure of the frontend 
- [Deployment overview](docs/deployment/deployment-overview.md) - Explanation of how the project is deployed to GCP
- [Auth overview](docs/Auth/auth-overview.md) - Explanation of how Google OAuth used, and how to set this up. TODO, write overview of how this works

## Quick Start

Everything is a container, so to quickstart:

```bash
cd containerisation && docker-compose up --build -d 
```

This will start:
- pg database on port 5432 (ports are configurable; see `containerisation/worktree-env.sh` for running several worktrees at once)
- Backend API on port 8000
- Frontend application on port 3000

You will need to run db migrations before the backend will work. For detailed setup instructions, see the [Getting Started Guide](docs/getting-started.md).

## Tech Stack

- **Backend**: FastAPI, SQLAlchemy, PostgreSQL, Alembic
- **Frontend**: TypeScript, React, Vite, Tailwind CSS — _largely vibe coded_
- **Cloud deployment:**: GCP, Neon/Aiven
- **Auth**: [Google OAuth](https://developers.google.com/identity/protocols/oauth2)

### Planned next steps
- [x] "local-mode" in which (for local/offline dev) gcloud auth is bypassed
- basic deployment in GCP:
    - [x] dev deployment
    - [x] produciton deployment
- improved security & devops:
    - [x] threat modelling & network security review of GCP infra
    - [x] encrypt all markdown stored in DB
    - [ ] move from simple deployment scripts --> terraform
    - [ ] pre-commit hooks for basic checks, linting, etc.
    - [ ] build python from requirements.txt not poetry when deploying
    - [ ] Quality gate for PR that runs tests (at least of backend)
    - [ ] CI (deploy on PR to main) 
    - [ ] structured logs in GCP with alerting for failures / warnings. Also, currently think backend logs with traceback are shared with client, which is fine for me but bad practice in prod
    - [ ] simple rate-limiting on backend
- improve data-ops:
    - [x] automatic backups of data (probs into cheap cloudstorage buckets)
- simple feature improvement:
    - [x] markdown editor / preview merged into one
    - [x] more deliberate front-end design
    - [x] autosave
    - [ ] offline mode
    - [ ] better mobile optimisation
    - [ ] metrics page more extensive than simple charts
    - [ ] generate pdf of entries over some date range
    - [ ] search functionality (poss in conflict with desire to encrypt data in db, tradeoff. Probably I'll do something like have encryption on DB but ability to search a secure backup stored elsewhere if I ever need this)
- gen-ai features:
    - [ ] summarising / auto-generating tags for an entry / block of entries
    - [ ] auto-generating follow-up prompts for N-days in future
    - [ ] (more expensive) talking to a LLM with context of previous n-days' entries plus some summary of earlier entries
