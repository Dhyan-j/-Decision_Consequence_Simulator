# AI Decision Consequence Simulator

An interactive decision-intelligence platform that simulates multi-scenario trajectories, Monte Carlo uncertainty bands, Sobol variance-based sensitivity drivers, Expected Value of Perfect Information (EVPI), causal consequence dependency graphs, What-If stress experiments, and dynamic future branching before committing to high-stakes decisions.

## Architecture & Framework Justification

Rather than coupling a separate Python microservice in a Node.js container, the simulation framework is built directly as a modular TypeScript mathematical engine (`src/engine/`) executed server-side via Express (`server.ts`) and persisted in SQLite (`node:sqlite` in `server/db.ts`), with a React + TypeScript + Recharts + React Flow frontend:

- **Stochastic & Monte Carlo Engine (`src/engine/math.ts`, `src/engine/montecarlo.ts`)**: Deterministic Mulberry32 PRNG (`seed`) with PERT-Beta, Triangular, Normal, and Uniform sampling across 1,000–10,000 runs, computing P10/P25/P50/P75/P90 percentiles, CVaR bottom-10% shortfall, and exhaustion risk.
- **Discrete-Time Trajectory & Branching Engine (`src/engine/simulator.ts`)**: Month-by-month cash flow, logistic customer ramp, transition delays, time-boxed exit rules, and Month-k future branch restarts.
- **Saltelli/Sobol Sensitivity & Information Value (`src/engine/sensitivity.ts`, `src/engine/infoValue.ts`)**: First-order ($S_1$) and Total-order ($S_T$) variance decomposition, OAT Tornado bounds, EVPI, and partial EVPI validation rankings.
- **Risk, Reversibility & Minimax Regret (`src/engine/riskRegret.ts`)**: Formula-transparent risk and reversibility scores alongside scenario regret matrices.
- **Causal Dependency DAG (`src/engine/causalGraph.ts`)**: Separates calculated accounting mechanics from causal hypotheses and correlated assumptions across direct, indirect, and second-order chains.
- **AI Grounding Layer (`server/gemini.ts`)**: Uses `@google/genai` (`gemini-4-hydrogen`) strictly for natural-language decision parsing, missing-information detection, and explaining verified engine outputs—never fabricating numerical forecasts.

## API Endpoints

- `GET /api/health` — Server status check
- `GET /api/decisions` — List saved decision workspaces
- `GET /api/decisions/:id` — Load decision input, latest simulation, version history, branches, and experiments
- `POST /api/simulate` — Validate inputs, execute full engine, and persist a reproducible simulation version
- `DELETE /api/decisions/:id` — Delete a saved decision workspace
- `GET /api/versions/:versionId` — Restore a specific historical simulation snapshot
- `POST /api/what-if` — Run What-If parameter overrides against baseline and optionally save experiment
- `POST /api/branches` — Simulate 3 recovery/pivot paths starting from a selected future month state
- `DELETE /api/branches/:id` — Remove a saved branch checkpoint
- `POST /api/ai/parse-decision` — Extract structured variables and missing info tiers from natural language
- `POST /api/ai/explain-simulation` — Synthesize plain-language explanation strictly from computed engine outputs

## Local Setup & Commands

```bash
npm install
npm test          # Run deterministic simulation engine unit tests
npm run lint      # TypeScript typecheck
npm run dev       # Start Express + Vite dev server on port 3000
npm run build     # Build production frontend bundle
npm start         # Run production server
```

Docker deployment is configured in `Dockerfile` using `.env.example` variables (`GEMINI_API_KEY`, `PORT`, `SQLITE_DB_PATH`).
