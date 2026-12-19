# Testing report

## Executed

| Check | Result |
| --- | --- |
| Backend pytest suite | 5 passed |
| Frontend model suite (`npm test`) | 3 passed |
| Frontend type check and production build | Passed |
| SQLite Alembic migration | Passed |
| FastAPI health route | Passed |
| Large ZIP via generation API | Completed; all 40 exam groups and 2,319 unique registration pairs represented in the draft |
| Large ZIP through browser import | Passed; review status displayed and no browser runtime errors |
| Browser workbook smoke test | Passed; import, render, local publish and mobile navigation |
| Site quality sweep | Passed; 14 routes, both themes, 11 widths, dynamic metadata, reduced motion, focus visibility and axe WCAG AA |

The ZIP result was `INFEASIBLE` / `NEEDS_REVIEW`: 19 available slots, conflict clique lower bound 28, 19 actual overlap pairs in the diagnostic schedule. Validation failed and approval remained disabled. This is an expected safe outcome for the supplied data, not a successful feasible schedule.

## Not yet executed

- Cross-browser clipboard-folder paste.
- Frontend browser and site/accessibility suites after the timetable engine UI changes.
- Successful feasible timetable benchmark at 30, 500, 1,000 and 3,000 students with CPU/memory measurements.
- PostgreSQL integration and migration against a running PostgreSQL service.

Do not treat these pending checks as passed. Use the commands in [README.md](README.md#verification) to run the frontend checks.
