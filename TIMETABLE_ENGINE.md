# Timetable engine

## Architecture

`frontend/` parses Excel-compatible workbooks and ZIP archives in the browser, then posts normalized records to `backend/app/main.py`. The FastAPI service runs CP-SAT work as a background job. SQLAlchemy persists job requests/results and timetable versions. Alembic manages schema changes. The scheduling engine, NetworkX conflict analysis, fairness metrics and independent validator live in `backend/app/engine/`.

SQLite is the local default. Set `DATABASE_URL` in `backend/.env` to a PostgreSQL URL to use PostgreSQL. Run the migration before starting the API.

## Scheduling model

The engine creates one examination node per imported exam identifier and one weighted edge for every pair sharing registered students. Edge weight is the number of shared students. A clique larger than the available slot set proves that at least one student conflict is unavoidable; the system reports the lower bound and does not represent a diagnostic placement as a feasible solver result.

CP-SAT assigns each exam exactly one valid slot. It enforces common-student non-overlap and locked assignments, removes unavailable or too-short slots, and models hall capacity and room assignment. Faculty matching respects imported availability and duty limits. Larger examinations can be partitioned over multiple halls. Weighted profiles emphasize fairness, resource efficiency or balance; hard constraints take priority over these objectives.

When a hard model is infeasible or no solver suggestion is available, the deterministic fallback exists only to provide an explicitly unapproved diagnostic draft. Independent validation identifies violations; the fallback is not described as an optimized solution.

## Fairness and quality

Fairness metrics are calculated from scheduled student assignments: preparation gaps, same-day exams, consecutive exams, daily workload and workload balance. The quality score is derived from those metrics and resource measures; see [OPTIMIZATION_ALGORITHM.md](OPTIMIZATION_ALGORITHM.md) for the implementation formula. Potential graph conflicts are separate from actual timetable overlap violations.

## Simulation and approval

Simulation creates a new result from stored source data and the current timetable. It keeps unaffected exam assignments locked where possible and leaves the original version untouched. Approval independently validates the submitted schedule and requires a feasible solver status plus a valid administrator bearer token. A timetable with hard violations cannot be approved.

## Windows execution

See [README.md](README.md#run-locally) for PowerShell commands to install the Python requirements, migrate, start FastAPI and start Vite. The frontend dev server proxies `/api` to `127.0.0.1:8000`.
