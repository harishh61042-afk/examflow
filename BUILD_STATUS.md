# Build status

## Implemented

- React/TypeScript frontend with Excel workbook, ZIP archive, folder, paste and drag-and-drop import.
- FastAPI backend with asynchronous generation jobs, SQLite default persistence, SQLAlchemy models and Alembic migration.
- NetworkX weighted student-conflict graph and CP-SAT slot assignment with fairness/resource/stability profiles.
- Room splitting and named faculty assignment against imported capacities, availability and duty limits.
- Independent validation, feasibility reporting, generation history, alternatives retrieval, analysis routes, simulation routes and token-protected approval.
- Imported timetable results show solver status, measured metrics, validation violations, alternatives and connected analysis/simulation actions.

## Verification run

- Backend: `python -m pytest -q` — 5 passed.
- Frontend model tests: `npm test` — 3 passed.
- Frontend production build: `npm run build` — passed.
- Large sample ZIP: 500 student rows, 2,325 registration rows, 40 exam groups, 20 imported slots (19 available), 20 halls and 60 faculty loaded. The generated diagnostic draft seats all 2,319 unique student-exam registrations across 64 room rows. The validator finds 19 actual overlap pairs. The conflict graph has a clique lower bound of 28 against 19 usable slots, so the solver reports `INFEASIBLE`, the timetable is `NEEDS_REVIEW`, and approval is blocked.
- Browser import of the provided large ZIP: passed; the results screen showed the diagnostic review state and no browser runtime errors.
- Frontend browser smoke test: workbook import, timetable rendering, publication and mobile navigation passed.
- Site QA: 14 routes in light and dark themes, 11 widths from 320px through 1440px, metadata/share preview, keyboard focus, reduced motion and axe WCAG AA checks passed with no violations or horizontal overflow.
- Local FastAPI health check and SQLite migration: passed.

## Limitations / pending verification

- The provided large ZIP is infeasible with its current number of available slots; add slots or change student registrations to produce a valid schedule. The diagnostic draft is not a solver solution and must not be published.
- PostgreSQL service could not be verified in this environment; SQLite is the running local database. The Compose service is provided for PostgreSQL use.
- The configured OR-Tools solve time is bounded. A timeout is reported as `UNKNOWN`, not mathematical infeasibility.
- Cross-browser clipboard-folder paste and a successful-feasibility 30/500/1,000/3,000-student benchmark have not been completed.
- Approval requires an operator-set `ADMIN_API_TOKEN` in `backend/.env`; no token is committed to the repository.
