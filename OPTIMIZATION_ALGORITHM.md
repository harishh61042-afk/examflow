# Optimization algorithm

## Hard constraints

- Every imported examination receives one slot or is reported unscheduled.
- Shared students cannot sit overlapping examinations in a feasible CP-SAT result.
- A locked examination can use only its locked slot.
- Slots must be available and long enough for a known exam duration.
- Hall assignments account for capacity, slot unavailability and simultaneous use; a large exam may use more than one room.
- Faculty assignment checks availability, simultaneous duty and imported duty caps.
- Independent validation checks assignments, registered student seating, date/slot agreement, room capacity, double-booking, availability and locks.

Unavailable or missing optional metadata is not invented. Missing resources are surfaced as absent assignments or validation findings; approval is denied when required imported-resource constraints cannot be confirmed.

## Conflict graph and infeasibility

NetworkX nodes are exam identifiers. Edge weight equals the count of shared students from registrations (regular and backlog rows are treated together). The graph also supplies degree-based ordering and conflict priority. A computed clique lower bound greater than the number of eligible slots proves slot infeasibility. Otherwise a CP-SAT `INFEASIBLE` result is reported only when CP-SAT proves it; a time limit without a proof remains `UNKNOWN`.

## Objective profiles

Three CP-SAT profiles adjust configurable weights for student fairness, resource use and stability. The weighted objective penalizes same-day/consecutive student sessions, inadequate preparation gaps, room splits and workload imbalance; resource terms favor compact hall allocation and stability terms favor prior assignments in simulations. Hard constraints remain mandatory. The engine returns only solver alternatives that independently pass validation; an infeasible request can return a clearly marked diagnostic draft without alternatives.

## Fairness and score

For each student, preparation gaps are the elapsed minutes between consecutive exams. Same-day and consecutive counts, minimum/average gap and per-student exam loads are computed from actual rows. The reported fairness score is based on measured gap achievement, same-day load and workload balance, then normalized to 0–100; if no student schedule can be measured, the value is unavailable. The optimization objective is an integer weighted cost and is not the normalized quality score.

## Known limits

The solver has a configurable time limit and does not promise global optimality when it returns `FEASIBLE`. Exact-room assignment across multiple simultaneous examinations and non-overlapping invigilator coverage for every room are less expressive than a full university operations model. Validate imported capacities and faculty policy before using results operationally.
