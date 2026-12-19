# API documentation

The local API base URL is `http://127.0.0.1:8000`. Interactive OpenAPI documentation is available at `/docs` while the backend is running.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service and database health |
| POST | `/api/generations` | Create an asynchronous timetable generation job |
| GET | `/api/generations/{id}` | Read job progress or completed result |
| POST | `/api/generations/{id}/validate` | Independently validate submitted exam rows against stored input |
| POST | `/api/generations/{id}/resources` | Analyze resource allocation using stored resources |
| GET | `/api/generations/{id}/alternatives` | Retrieve solver-produced alternatives |
| POST | `/api/conflicts/analyze` | Analyze potential conflicts and actual assigned overlaps |
| POST | `/api/fairness/analyze` | Calculate student preparation and workload metrics |
| POST | `/api/resources/analyze` | Calculate hall and faculty allocation metrics |
| POST | `/api/timetables/validate` | Validate rows against supplied analysis data |
| POST | `/api/alternatives` | Generate feasible alternatives synchronously |
| POST | `/api/simulations` | Run a what-if scenario from a stored generation |
| POST | `/api/generations/{id}/approve` | Approve a validated feasible result (Bearer admin token required) |
| POST | `/api/timetables/approve` | Validate and persist a supplied approved timetable (Bearer admin token required) |
| GET | `/api/timetables/versions` | List stored timetable versions |

Generation payload fields are `studentRows`, `registrationRows`, `slotRows`, `hallRows`, `facultyRows`, optional `lockedExams`, optional `existingExams`, and optional `config`. The model in `backend/app/schemas.py` defines the config bounds. Spreadsheet import accepts missing optional resource sheets and reports missing assignments; it does not synthesize resource data.

Simulation scenario kinds are `holiday`, `slot_unavailable`, `hall_unavailable`, `faculty_absence`, `additional_registrations`, `duration_change` and `locked_assignment`. Each request includes `generation_id`, the current `exams`, and a scenario object.

Approval endpoints require `Authorization: Bearer <ADMIN_API_TOKEN>`. Configure the secret in the backend environment; never send or commit it in client source.
