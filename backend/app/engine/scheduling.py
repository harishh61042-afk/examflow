from collections.abc import Callable
from collections import Counter, defaultdict
from datetime import date
from time import perf_counter

import networkx as nx
from ortools.sat.python import cp_model

from .conflicts import build_conflict_analysis, cell
from .fairness import fairness_metrics
from .validation import validate_timetable

PROFILES = {
    "Student Fairness Priority": {"fair": 5, "resource": 1, "stability": 1},
    "Resource Efficiency Priority": {"fair": 1, "resource": 5, "stability": 1},
    "Balanced Optimization": {"fair": 2, "resource": 2, "stability": 2},
}


def _time(value: str) -> int | None:
    try:
        hour, minute = map(int, str(value).strip().split(":")[:2])
        if hour < 0 or hour > 23 or minute < 0 or minute > 59:
            return None
        return hour * 60 + minute
    except (ValueError, TypeError):
        return None


def _ids(value: str) -> set[str]:
    return {part.strip() for part in str(value or "").replace(";", ",").replace("|", ",").split(",") if part.strip()}


def prepare_data(payload: dict) -> dict:
    students = {}
    for row in payload.get("studentRows", []):
        student_id = cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno")
        if student_id:
            students[student_id] = {
                "name": cell(row, "fullname", "studentname", "name"),
                "class": cell(row, "classnumber", "class"),
            }

    exam_map = {}
    registration_pairs = set()
    duplicate_count = 0
    skipped_rows = 0
    for row in payload.get("registrationRows", []):
        code = cell(row, "examid", "subjectcode", "subjectname")
        student_id = cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno")
        name = cell(row, "subjectname", "subject", "coursename") or cell(row, "subjectcode", "examid")
        if not code or not name:
            skipped_rows += 1
            continue
        pair = (code, student_id) if student_id else None
        if pair and pair in registration_pairs:
            duplicate_count += 1
            continue
        if pair:
            registration_pairs.add(pair)
        duration_text = cell(row, "durationminutes", "duration")
        try:
            duration = int(float(duration_text)) if duration_text else None
            if duration is not None and duration <= 0:
                duration = None
        except (ValueError, TypeError):
            duration = None
        exam = exam_map.setdefault(code, {
            "code": code,
            "name": name,
            "day": "",
            "start": 0,
            "room": "",
            "teacher": "",
            "group": code,
            "type": cell(row, "examtype", "type") or "Regular",
            "semester": int(float(cell(row, "subjectsemester", "semester") or 0)) if str(cell(row, "subjectsemester", "semester") or "0").replace(".", "", 1).isdigit() else 0,
            "duration": duration,
            "students": [],
        })
        if not exam["duration"] and duration:
            exam["duration"] = duration
        if name and exam["name"] == exam["code"]:
            exam["name"] = name
        if student_id and student_id not in exam["students"]:
            exam["students"].append(student_id)
        if cell(row, "examtype", "type"):
            exam["type"] = cell(row, "examtype", "type")
        if cell(row, "subjectsemester", "semester"):
            try:
                exam["semester"] = int(float(cell(row, "subjectsemester", "semester")))
            except ValueError:
                pass

    exams = list(exam_map.values())
    for exam in exams:
        exam["students"].sort()

    slots = []
    for row in payload.get("slotRows", []):
        slot_id = cell(row, "slotid", "slot_id")
        day = cell(row, "date", "day")
        start, end = _time(cell(row, "starttime", "start")), _time(cell(row, "endtime", "end"))
        available_value = cell(row, "isavailable", "available")
        unavailable = available_value.lower() in {"false", "no", "0", "unavailable", "n"}
        try:
            date.fromisoformat(day)
        except ValueError:
            continue
        if slot_id and start is not None and end is not None and end > start and not unavailable:
            slots.append({"id": slot_id, "day": day, "start": start, "end": end})

    halls = []
    for row in payload.get("hallRows", []):
        hall_id = cell(row, "hallid", "hallname")
        if not hall_id:
            continue
        cap_text = cell(row, "capacity")
        try:
            capacity = max(0, int(float(cap_text))) if cap_text else None
        except ValueError:
            capacity = None
        halls.append({
            "id": hall_id,
            "name": cell(row, "hallname", "hallid"),
            "capacity": capacity,
            "unavailable": _ids(cell(row, "unavailableslotids")),
        })

    faculty = []
    for row in payload.get("facultyRows", []):
        faculty_id = cell(row, "facultyid", "fullname")
        if not faculty_id:
            continue
        def optional_limit(key):
            raw = cell(row, key)
            if not raw:
                return None
            try:
                return max(0, int(float(raw)))
            except ValueError:
                return None
        faculty.append({
            "id": faculty_id,
            "name": cell(row, "fullname", "facultyname", "name"),
            "available": _ids(cell(row, "availableslotids")),
            "max_duties": optional_limit("maxduties"),
            "max_per_day": optional_limit("maxdutiesperday"),
        })

    return {
        "students": students,
        "exams": exams,
        "slots": sorted(slots, key=lambda row: (row["day"], row["start"], row["id"])),
        "halls": halls,
        "faculty": faculty,
        "duplicate_registration_rows": duplicate_count,
        "skipped_registration_rows": skipped_rows,
    }


def _and_var(model, left, right, name):
    both = model.new_bool_var(name)
    model.add(both <= left)
    model.add(both <= right)
    model.add(both >= left + right - 1)
    return both


def _solve_once(data: dict, raw: dict, profile_name: str, relax_conflicts: bool, excluded: list[list[str]] | None = None, *, graph: nx.Graph | None = None, on_stage: Callable[[str], None] | None = None) -> dict:
    exams, slots, halls, faculty = data["exams"], data["slots"], data["halls"], data["faculty"]
    config = raw.get("config") or {}
    weights = config.get("weights") or {}
    profile = PROFILES[profile_name]
    started = perf_counter()
    if not exams:
        return {"solver_status": "NEEDS_DATA", "exams": [], "objective_value": None, "execution_seconds": perf_counter() - started}
    if not slots:
        return {
            "solver_status": "NEEDS_DATA",
            "exams": [{**exam, "day": "", "start": 0, "room": "", "teacher": "", "slotId": None, "hallId": None, "facultyId": None} for exam in exams],
            "objective_value": None,
            "execution_seconds": perf_counter() - started,
        }

    if graph is None:
        graph = build_conflict_analysis(raw.get("registrationRows", []), raw.get("studentRows", []), exams)["graph"]
    code_index = {exam["code"]: index for index, exam in enumerate(exams)}
    model = cp_model.CpModel()
    x = {}
    valid_slots = {}
    unavailable_days = set(config.get("unavailable_days") or config.get("unavailableDays") or [])
    unavailable_slot_ids = set(config.get("unavailable_slot_ids") or config.get("unavailableSlotIds") or [])
    unavailable_halls = set(config.get("unavailable_hall_ids") or config.get("unavailableHallIds") or [])
    unavailable_faculty = set(config.get("unavailable_faculty_ids") or config.get("unavailableFacultyIds") or [])
    locked = raw.get("lockedExams") or {}
    for i, exam in enumerate(exams):
        choices = []
        duration = exam.get("duration")
        old = next((item for item in raw.get("existingExams", []) if str(item.get("group") or item.get("code")) == exam["code"]), None)
        for j, slot in enumerate(slots):
            if slot["day"] in unavailable_days or slot["id"] in unavailable_slot_ids:
                continue
            if duration and slot["end"] - slot["start"] < duration:
                continue
            if exam["code"] in locked and str(locked[exam["code"]]) != slot["id"]:
                continue
            variable = model.new_bool_var(f"exam_{i}_slot_{j}")
            x[(i, j)] = variable
            valid_slots.setdefault(i, []).append(j)
            choices.append(variable)
        model.add(sum(choices) == 1)
        if old and old.get("slotId"):
            model.add_hint(x.get((i, next((j for j, slot in enumerate(slots) if slot["id"] == old["slotId"]), -1)), choices[0]), 1)

    conflict_relax = {}
    conflict_cost_terms = []
    for left_code, right_code, edge in graph.edges(data=True):
        if left_code not in code_index or right_code not in code_index:
            continue
        left_i, right_i = code_index[left_code], code_index[right_code]
        weight = int(edge.get("weight", 1))
        for j, slot in enumerate(slots):
            left, right = x.get((left_i, j)), x.get((right_i, j))
            if left is None or right is None:
                continue
            if relax_conflicts:
                violation = model.new_bool_var(f"conflict_{left_i}_{right_i}_{j}")
                model.add(left + right <= 1 + violation)
                conflict_relax[(left_i, right_i, j)] = violation
                conflict_cost_terms.append(100_000 * weight * violation)
            else:
                model.add(left + right <= 1)

    # A student's daily limit applies across regular and backlog registrations.
    student_exams = defaultdict(set)
    for exam in exams:
        for student in exam["students"]:
            student_exams[student].add(exam["code"])
    dates = sorted({slot["day"] for slot in slots})
    maximum_daily = int(config.get("max_exams_per_student_per_day") or config.get("maxExamsPerStudentPerDay") or 2)
    date_vars = {}
    for i, exam in enumerate(exams):
        for day_index, day in enumerate(dates):
            selected = [x[(i, j)] for j, slot in enumerate(slots) if slot["day"] == day and (i, j) in x]
            if not selected:
                continue
            is_day = model.new_bool_var(f"exam_{i}_day_{day_index}")
            model.add(sum(selected) == is_day)
            date_vars[(i, day)] = is_day
    for student, codes in student_exams.items():
        event_indexes = [code_index[code] for code in codes if code in code_index]
        for day in dates:
            vars_for_day = [date_vars[(i, day)] for i in event_indexes if (i, day) in date_vars]
            if vars_for_day:
                model.add(sum(vars_for_day) <= maximum_daily)

    room_use = {}
    seat_count = {}
    if halls:
        for i, exam in enumerate(exams):
            count = len(exam["students"])
            if count == 0:
                continue
            for j, slot in enumerate(slots):
                if (i, j) not in x:
                    continue
                for h, hall in enumerate(halls):
                    if hall["id"] in unavailable_halls or slot["id"] in hall["unavailable"]:
                        continue
                    if hall["capacity"] == 0:
                        continue
                    cap = min(count, hall["capacity"] or count)
                    use = model.new_bool_var(f"exam_{i}_slot_{j}_hall_{h}")
                    seats = model.new_int_var(0, cap, f"seats_{i}_{j}_{h}")
                    model.add(seats <= cap * use)
                    model.add(seats >= use)
                    room_use[(i, j, h)] = use
                    seat_count[(i, j, h)] = seats
                use_vars = [room_use[(i, j, h)] for h in range(len(halls)) if (i, j, h) in room_use]
                seat_vars = [seat_count[(i, j, h)] for h in range(len(halls)) if (i, j, h) in seat_count]
                model.add(sum(seat_vars) == count * x[(i, j)])
        for j, slot in enumerate(slots):
            for h, hall in enumerate(halls):
                uses = [room_use[(i, j, h)] for i in range(len(exams)) if (i, j, h) in room_use]
                if uses:
                    model.add(sum(uses) <= 1)

    # Bound invigilation demand in CP-SAT, then match named faculty to rooms after solving.
    staff_demand = {}
    if faculty:
        for i, exam in enumerate(exams):
            for j, slot in enumerate(slots):
                if (i, j) not in x:
                    continue
                if halls:
                    staff_demand[(i, j)] = sum(room_use[(i, j, h)] for h in range(len(halls)) if (i, j, h) in room_use)
                else:
                    staff_demand[(i, j)] = x[(i, j)]
        usable = [member for member in faculty if member["id"] not in unavailable_faculty and member["max_duties"] != 0 and member["max_per_day"] != 0]
        for j, slot in enumerate(slots):
            duties = [staff_demand[(i, j)] for i in range(len(exams)) if (i, j) in staff_demand]
            available_count = sum(1 for member in usable if not member["available"] or slot["id"] in member["available"])
            if duties:
                model.add(sum(duties) <= available_count)
        for day in dates:
            duties = [staff_demand[(i, j)] for i in range(len(exams)) for j, slot in enumerate(slots) if slot["day"] == day and (i, j) in staff_demand]
            daily_capacity = sum(member["max_per_day"] if member["max_per_day"] is not None else len(exams) for member in usable)
            if duties:
                model.add(sum(duties) <= daily_capacity)
        all_duties = list(staff_demand.values())
        total_capacity = sum(member["max_duties"] if member["max_duties"] is not None else len(exams) for member in usable)
        if all_duties:
            model.add(sum(all_duties) <= total_capacity)

    penalty_terms = []
    same_day_weight = int(weights.get("same_day", 7)) * profile["fair"]
    consecutive_weight = int(weights.get("consecutive", 5)) * profile["fair"]
    preparation_weight = int(weights.get("preparation_gap", 5)) * profile["fair"]
    minimum_gap = int(config.get("minimum_preparation_minutes") or config.get("minimumPreparationMinutes") or 720)
    consecutive_gap = int(config.get("consecutive_gap_minutes") or config.get("consecutiveGapMinutes") or 90)

    # Slot times repeat across every conflict edge. Keep the same iteration
    # order and compute only the date-dependent part of the gap once.
    slot_pairs = []
    for left_j, left_slot in enumerate(slots):
        for right_j, right_slot in enumerate(slots):
            if left_j == right_j or (left_slot["day"], left_slot["start"]) > (right_slot["day"], right_slot["start"]):
                continue
            try:
                day_gap = (date.fromisoformat(right_slot["day"]) - date.fromisoformat(left_slot["day"])).days
            except ValueError:
                continue
            interval = day_gap * 1440 + right_slot["start"] - left_slot["start"]
            slot_pairs.append((left_j, right_j, day_gap, interval, left_slot["end"] - left_slot["start"]))

    for left_code, right_code, edge in graph.edges(data=True):
        if left_code not in code_index or right_code not in code_index:
            continue
        left_i, right_i = code_index[left_code], code_index[right_code]
        shared_count = int(edge.get("weight", 1))
        if same_day_weight:
            for day in dates:
                left_day, right_day = date_vars.get((left_i, day)), date_vars.get((right_i, day))
                if left_day is not None and right_day is not None:
                    both = _and_var(model, left_day, right_day, f"same_day_{left_i}_{right_i}_{dates.index(day)}")
                    penalty_terms.append(same_day_weight * shared_count * both)
        if not consecutive_weight and not preparation_weight:
            continue
        duration = exams[left_i].get("duration")
        threshold = max(minimum_gap, consecutive_gap + 1)
        for left_j, right_j, day_gap, interval, slot_length in slot_pairs:
            gap = interval - (duration or slot_length)
            if gap < 0 or gap >= threshold or (left_i, left_j) not in x or (right_i, right_j) not in x:
                continue
            both = _and_var(model, x[(left_i, left_j)], x[(right_i, right_j)], f"gap_{left_i}_{right_i}_{left_j}_{right_j}")
            if consecutive_weight and day_gap == 0 and gap <= consecutive_gap:
                penalty_terms.append(consecutive_weight * shared_count * both)
            if preparation_weight and gap < minimum_gap:
                penalty_terms.append(preparation_weight * shared_count * (minimum_gap - gap) * both)

    split_weight = int(weights.get("room_splitting", 8)) * profile["resource"]
    utilization_weight = int(weights.get("hall_utilization", 2)) * profile["resource"]
    resource_terms = []
    for key, use in room_use.items():
        i, j, h = key
        hall = halls[h]
        participant_count = len(exams[i]["students"])
        cap = min(participant_count, hall["capacity"] or participant_count)
        seats = seat_count[key]
        resource_terms.append(split_weight * use)
        if utilization_weight:
            resource_terms.append(utilization_weight * (cap * use - seats))

    faculty_weight = int(weights.get("faculty_fairness", 3)) * profile["resource"]
    faculty_terms = []
    if faculty and faculty_weight and dates:
        daily_loads = []
        for day_index, day in enumerate(dates):
            duties = [staff_demand[(i, j)] for i in range(len(exams)) for j, slot in enumerate(slots) if slot["day"] == day and (i, j) in staff_demand]
            daily_loads.append(sum(duties))
        highest = model.new_int_var(0, len(exams) * max(len(halls), 1), "max_daily_faculty_duties")
        lowest = model.new_int_var(0, len(exams) * max(len(halls), 1), "min_daily_faculty_duties")
        model.add_max_equality(highest, daily_loads)
        model.add_min_equality(lowest, daily_loads)
        faculty_terms.append(faculty_weight * (highest - lowest))

    stability_weight = int(weights.get("stability", 5)) * profile["stability"]
    stability_terms = []
    if stability_weight:
        for i, exam in enumerate(exams):
            previous = next((item for item in raw.get("existingExams", []) if str(item.get("group") or item.get("code")) == exam["code"]), None)
            if not previous or not previous.get("slotId"):
                continue
            old_index = next((j for j, slot in enumerate(slots) if slot["id"] == previous["slotId"]), None)
            if old_index is not None and (i, old_index) in x:
                stability_terms.append(stability_weight * (1 - x[(i, old_index)]))
            else:
                stability_terms.append(stability_weight)

    objective_terms = conflict_cost_terms + penalty_terms + resource_terms + faculty_terms + stability_terms
    if objective_terms:
        model.minimize(cp_model.LinearExpr.sum(objective_terms))
    for previous in excluded or []:
        changed = [x[(i, j)] for i, code in enumerate([exam["code"] for exam in exams]) for j, slot in enumerate(slots) if code == previous[i] and (i, j) in x]
        if changed:
            model.add(sum(changed) <= len(exams) - 1)

    solver = cp_model.CpSolver()
    requested_limit = float(config.get("time_limit_seconds") or config.get("timeLimitSeconds") or 3)
    time_limit = min(max(requested_limit, 10 if relax_conflicts else requested_limit), 30)
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_search_workers = 8
    if on_stage:
        on_stage("Optimizing a review draft" if relax_conflicts else f"Optimizing · {profile_name}")
    status = solver.solve(model)
    status_name = solver.status_name(status)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {"solver_status": status_name, "exams": [], "objective_value": None, "execution_seconds": perf_counter() - started}

    result = []
    assigned_staff = {}
    if faculty:
        staff_total = Counter()
        staff_by_day = Counter()
        rows_by_slot = defaultdict(list)
        for i, exam in enumerate(exams):
            slot_index = next((j for j in valid_slots.get(i, []) if solver.value(x[(i, j)]) == 1), None)
            if slot_index is None:
                continue
            rooms_for_event = [h for h in range(len(halls)) if (i, slot_index, h) in room_use and solver.value(room_use[(i, slot_index, h)])]
            if not halls:
                rooms_for_event = [-1]
            for h in rooms_for_event:
                rows_by_slot[slot_index].append((i, h))
        for slot_index, assignments in rows_by_slot.items():
            slot = slots[slot_index]
            assignments.sort(key=lambda item: (len([member for member in faculty if member["available"] and slot["id"] not in member["available"]]), item[0], item[1]))
            for i, h in assignments:
                options = [
                    (f, member) for f, member in enumerate(faculty)
                    if member["id"] not in unavailable_faculty
                    and (not member["available"] or slot["id"] in member["available"])
                    and (member["max_duties"] is None or staff_total[member["id"]] < member["max_duties"])
                    and (member["max_per_day"] is None or staff_by_day[(member["id"], slot["day"])] < member["max_per_day"])
                ]
                options.sort(key=lambda option: (staff_total[option[1]["id"]], staff_by_day[(option[1]["id"], slot["day"])], option[1]["id"]))
                if options:
                    f, member = options[0]
                    assigned_staff[(i, slot_index, h)] = member
                    staff_total[member["id"]] += 1
                    staff_by_day[(member["id"], slot["day"])] += 1
    for i, exam in enumerate(exams):
        slot_index = next((j for j in valid_slots.get(i, []) if solver.value(x[(i, j)]) == 1), None)
        if slot_index is None:
            continue
        slot = slots[slot_index]
        chosen_halls = [h for h in range(len(halls)) if (i, slot_index, h) in room_use and solver.value(room_use[(i, slot_index, h)])]
        chosen_halls.sort(key=lambda h: (-(halls[h]["capacity"] or len(exam["students"])), halls[h]["name"]))
        if not halls:
            chosen_halls = [-1]
        people = list(exam["students"])
        if not chosen_halls:
            chosen_halls = [-1]
        for room_number, hall_index in enumerate(chosen_halls):
            hall = halls[hall_index] if hall_index >= 0 else {"id": "", "name": ""}
            cap = hall.get("capacity") or len(people)
            room_people = people[:cap] if cap else []
            people = people[len(room_people):]
            teacher = assigned_staff.get((i, slot_index, hall_index), {"id": "", "name": ""})
            result.append({
                **exam,
                "code": f"{exam['code']}-R{room_number + 1}" if len(chosen_halls) > 1 else exam["code"],
                "group": exam["code"],
                "day": slot["day"],
                "start": slot["start"],
                "room": hall.get("name", ""),
                "teacher": teacher.get("name", ""),
                "students": room_people,
                "slotId": slot["id"],
                "hallId": hall.get("id") or None,
                "facultyId": teacher.get("id") or None,
            })
        if people:
            result.append({
                **exam,
                "code": f"{exam['code']}-R{len(chosen_halls) + 1}",
                "group": exam["code"],
                "day": slot["day"],
                "start": slot["start"],
                "room": "",
                "teacher": "",
                "students": people,
                "slotId": slot["id"],
                "hallId": None,
                "facultyId": None,
            })

    return {
        "solver_status": status_name,
        "exams": sorted(result, key=lambda exam: (exam["day"], exam["start"], exam["group"], exam["code"])),
        "objective_value": round(solver.objective_value, 2) if objective_terms else 0,
        "execution_seconds": perf_counter() - started,
        "solver_wall_time_seconds": solver.wall_time,
        "branches": solver.num_branches,
        "conflict_count": sum(solver.value(variable) for variable in conflict_relax.values()) if relax_conflicts else 0,
    }


def _metrics(exams: list[dict], payload: dict, validation: dict) -> dict:
    fairness = fairness_metrics(exams, int((payload.get("config") or {}).get("minimum_preparation_minutes", 720)))
    halls = {cell(row, "hallid", "hallname"): row for row in payload.get("hallRows", [])}
    used_capacity = 0
    total_capacity = 0
    split_groups = 0
    for exam in exams:
        if exam.get("hallId") in halls:
            capacity = cell(halls[exam["hallId"]], "capacity")
            if capacity.isdigit():
                total_capacity += int(capacity)
                used_capacity += len(exam.get("students") or [])
    by_group = defaultdict(int)
    for exam in exams:
        by_group[exam.get("group") or exam.get("code")] += 1
    split_groups = sum(1 for count in by_group.values() if count > 1)
    faculty_load = Counter(str(exam.get("facultyId")) for exam in exams if exam.get("facultyId"))
    faculty_values = list(faculty_load.values())
    balance = 100 if not faculty_values or max(faculty_values) == 0 else round(100 * (1 - (max(faculty_values) - min(faculty_values)) / max(max(faculty_values), 1)), 1)
    return {
        **fairness,
        "hall_utilization_percent": round(100 * used_capacity / total_capacity, 1) if total_capacity else None,
        "faculty_workload_balance_percent": balance,
        "room_split_examinations": split_groups,
        "hard_constraint_violations": validation["hard_constraint_violations"],
        "quality_score": None if validation["status"] != "PASS" else fairness["fairness_score"],
        "quality_formula": "The normalized quality score equals the transparent fairness score only when independent hard-constraint validation passes; otherwise it is not awarded. Resource and solver objective metrics are reported separately.",
    }


def _diagnostic_schedule(data: dict, payload: dict, graph: nx.Graph | None = None) -> list[dict]:
    """Deterministic review draft. Never an approved solver solution."""
    exams, slots, halls, faculty = data["exams"], data["slots"], data["halls"], data["faculty"]
    config = payload.get("config") or {}
    blocked_slots = set(config.get("unavailable_slot_ids") or config.get("unavailableSlotIds") or [])
    blocked_days = set(config.get("unavailable_days") or config.get("unavailableDays") or [])
    blocked_halls = set(config.get("unavailable_hall_ids") or config.get("unavailableHallIds") or [])
    blocked_faculty = set(config.get("unavailable_faculty_ids") or config.get("unavailableFacultyIds") or [])
    if graph is None:
        graph = build_conflict_analysis(payload.get("registrationRows", []), payload.get("studentRows", []), exams)["graph"]
    ordered_exams = sorted(exams, key=lambda exam: (-graph.degree(exam["code"], weight="weight"), -len(exam["students"]), exam["code"]))
    placed = []
    hall_use = []
    faculty_use = []
    faculty_total = Counter()
    faculty_daily = Counter()
    max_daily = int(config.get("max_exams_per_student_per_day") or config.get("maxExamsPerStudentPerDay") or 2)

    def times_overlap(left, right):
        return left["day"] == right["day"] and left["start"] < right["end"] and right["start"] < left["end"]

    for exam in ordered_exams:
        candidates = [slot for slot in slots if slot["id"] not in blocked_slots and slot["day"] not in blocked_days and (not exam.get("duration") or slot["end"] - slot["start"] >= exam["duration"])]
        registered = set(exam["students"])
        def score(slot):
            shared = set()
            day_exam_counts = Counter()
            resource_load = 0
            for previous in placed:
                if slot["day"] != previous["slot"]["day"]:
                    continue
                students = registered.intersection(previous["students"])
                day_exam_counts.update(students)
                if times_overlap(slot, previous["slot"]):
                    shared.update(students)
                    resource_load += 1
            daily_overflow = sum(max(0, count + 1 - max_daily) for count in day_exam_counts.values())
            same_day = day_exam_counts.keys()
            return (len(shared) * 1_000_000 + daily_overflow * 100_000 + len(same_day) * 1_000 + resource_load * 10, slot["day"], slot["start"], slot["id"])
        slot = min(candidates, key=score) if candidates else None
        if slot is None:
            placed.append({"exam": exam, "slot": {"id": "", "day": "", "start": 0, "end": 0}, "students": list(exam["students"]), "hall": None, "teacher": None})
            continue

        remaining = list(exam["students"])
        room_candidates = [hall for hall in halls if hall["id"] not in blocked_halls and slot["id"] not in hall["unavailable"] and (hall["capacity"] is None or hall["capacity"] > 0) and not any(item["hall"] and item["hall"]["id"] == hall["id"] and times_overlap(slot, item["slot"]) for item in hall_use)]
        room_candidates.sort(key=lambda hall: (-(hall["capacity"] or len(remaining)), hall["id"]))
        if not halls:
            room_candidates = [None]
        room_rows = []
        for hall in room_candidates:
            if not remaining and room_rows:
                break
            capacity = (hall["capacity"] or len(remaining)) if hall else len(remaining)
            seated = remaining[:capacity]
            remaining = remaining[len(seated):]
            available_staff = [member for member in faculty if member["id"] not in blocked_faculty and (not member["available"] or slot["id"] in member["available"]) and (member["max_duties"] is None or faculty_total[member["id"]] < member["max_duties"]) and (member["max_per_day"] is None or faculty_daily[(member["id"], slot["day"])] < member["max_per_day"]) and not any(item["teacher"] and item["teacher"]["id"] == member["id"] and times_overlap(slot, item["slot"]) for item in faculty_use)]
            available_staff.sort(key=lambda member: (faculty_total[member["id"]], faculty_daily[(member["id"], slot["day"])], member["id"]))
            teacher = available_staff[0] if available_staff else None
            if teacher:
                faculty_total[teacher["id"]] += 1
                faculty_daily[(teacher["id"], slot["day"])] += 1
            row = {"exam": exam, "slot": slot, "students": seated, "hall": hall, "teacher": teacher}
            room_rows.append(row)
            if hall:
                hall_use.append(row)
            if teacher:
                faculty_use.append(row)
        if remaining:
            room_rows.append({"exam": exam, "slot": slot, "students": remaining, "hall": None, "teacher": None})
        if not room_rows:
            room_rows = [{"exam": exam, "slot": slot, "students": list(exam["students"]), "hall": None, "teacher": None}]
        placed.extend(room_rows)

    totals = Counter(row["exam"]["code"] for row in placed)
    room_numbers = Counter()
    result = []
    for row in placed:
        exam, slot = row["exam"], row["slot"]
        room_numbers[exam["code"]] += 1
        number = room_numbers[exam["code"]]
        result.append({
            **exam,
            "code": f"{exam['code']}-R{number}" if totals[exam["code"]] > 1 else exam["code"],
            "group": exam["code"],
            "day": slot["day"],
            "start": slot["start"],
            "room": (row["hall"] or {}).get("name", ""),
            "teacher": (row["teacher"] or {}).get("name", ""),
            "students": row["students"],
            "slotId": slot["id"] or None,
            "hallId": (row["hall"] or {}).get("id") or None,
            "facultyId": (row["teacher"] or {}).get("id") or None,
        })
    return sorted(result, key=lambda exam: (exam["day"], exam["start"], exam["group"], exam["code"]))


def generate_timetable(
    payload: dict,
    include_alternatives: bool = True,
    *,
    on_stage: Callable[[str], None] | None = None,
    fast_diagnostic: bool = False,
) -> dict:
    started = perf_counter()
    data = prepare_data(payload)
    if not data["exams"]:
        empty_validation = validate_timetable([], payload)
        return {"exams": [], "report": {"solver_status": "NEEDS_DATA", "validation": empty_validation, "message": "No valid exam rows were found."}, "alternatives": []}

    profile_results = []
    profile_statuses = []
    clique_lower_bound = 0
    proved_slot_infeasible = False
    if data["slots"]:
        graph = build_conflict_analysis(payload.get("registrationRows", []), payload.get("studentRows", []), data["exams"])["graph"]
        clique_lower_bound = len(nx.algorithms.approximation.max_clique(graph)) if graph.number_of_nodes() else 0
        proved_slot_infeasible = clique_lower_bound > len(data["slots"])
        if proved_slot_infeasible:
            profile_statuses.append("INFEASIBLE")
        else:
            names = list(PROFILES) if include_alternatives else ["Balanced Optimization"]
            for profile_name in names:
                if on_stage:
                    on_stage(f"Preparing · {profile_name}")
                result = _solve_once(data, payload, profile_name, relax_conflicts=False, graph=graph, on_stage=on_stage)
                profile_statuses.append(result["solver_status"])
                if result["exams"]:
                    validation = validate_timetable(result["exams"], payload)
                    if validation["status"] == "PASS":
                        metrics = _metrics(result["exams"], payload, validation)
                        profile_results.append({
                            "profile": profile_name,
                            "solver_status": result["solver_status"],
                            "objective_value": result["objective_value"],
                            "execution_seconds": result["execution_seconds"],
                            "exams": result["exams"],
                            "validation": validation,
                            "metrics": metrics,
                        })

    if profile_results:
        selected = next((item for item in profile_results if item["profile"] == "Balanced Optimization"), profile_results[0])
        alternatives = profile_results[:3]
        validation = selected["validation"]
        diagnostics = generate_conflict_diagnostics(payload, selected["exams"])
        report = _report(payload, data, selected["solver_status"], "FEASIBLE", selected["objective_value"], selected["execution_seconds"], validation, selected["metrics"], diagnostics)
        report["alternatives"] = [_alternative_summary(item) for item in alternatives]
        return {"exams": selected["exams"], "report": report, "alternatives": alternatives, "execution_seconds": perf_counter() - started}

    hard_status = "INFEASIBLE" if "INFEASIBLE" in profile_statuses else (profile_statuses[0] if profile_statuses else "NEEDS_DATA")
    if on_stage and data["slots"]:
        on_stage(f"Need ≥{clique_lower_bound} slots, {len(data['slots'])} available · Preparing review draft" if proved_slot_infeasible else "Preparing review draft")
    # Only a proven slot shortage permits a direct diagnostic draft. A timeout
    # still follows the ordinary relaxation path. Simulations keep the full solve.
    if fast_diagnostic and proved_slot_infeasible:
        relaxed = {"solver_status": "NOT_RUN", "exams": [], "execution_seconds": 0}
    elif data["slots"]:
        relaxed = _solve_once(data, payload, "Balanced Optimization", relax_conflicts=True, graph=graph, on_stage=on_stage)
    else:
        relaxed = {
            "solver_status": "NEEDS_DATA",
            "exams": [{**exam, "day": "", "start": 0, "room": "", "teacher": "", "slotId": None, "hallId": None, "facultyId": None} for exam in data["exams"]],
            "execution_seconds": 0,
        }
    suggested = relaxed["exams"]
    fallback_used = False
    if not suggested and data["slots"]:
        if on_stage:
            on_stage("Building a diagnostic schedule")
        suggested = _diagnostic_schedule(data, payload, graph)
        fallback_used = bool(suggested)
    if on_stage:
        on_stage("Checking draft assignments")
    validation = validate_timetable(suggested, payload)
    metrics = _metrics(suggested, payload, validation)
    diagnostics = generate_conflict_diagnostics(payload, suggested)
    result_status = "NEEDS_REVIEW" if suggested else hard_status
    report = _report(payload, data, hard_status, result_status, relaxed.get("objective_value"), relaxed.get("execution_seconds", 0), validation, metrics, diagnostics)
    report["diagnostic_solver_status"] = "DETERMINISTIC_FALLBACK" if fallback_used else relaxed["solver_status"]
    report["cp_sat_relaxation_status"] = relaxed["solver_status"]
    report["diagnostic_schedule_is_solver_solution"] = not fallback_used
    report["conflict_clique_lower_bound"] = clique_lower_bound
    report["hard_constraint_reason"] = (
        f"At least {clique_lower_bound} slots are needed for mutually conflicting exams. "
        f"Only {len(data['slots'])} are available."
        if proved_slot_infeasible else None
    )
    report["student_overlap_relaxations"] = diagnostics["actual_student_overlap_pairs"]
    report["approval_allowed"] = validation["approval_allowed"] and hard_status in {"OPTIMAL", "FEASIBLE"}
    report["alternatives"] = []
    return {"exams": suggested, "report": report, "alternatives": [], "execution_seconds": perf_counter() - started}


def _alternative_summary(item: dict) -> dict:
    metrics = item["metrics"]
    return {
        "profile": item["profile"],
        "solver_status": item["solver_status"],
        "objective_value": item["objective_value"],
        "execution_seconds": round(item["execution_seconds"], 3),
        "hard_constraint_violations": metrics["hard_constraint_violations"],
        "average_preparation_gap_minutes": metrics["average_preparation_gap_minutes"],
        "minimum_preparation_gap_minutes": metrics["minimum_preparation_gap_minutes"],
        "same_day_students": len(metrics["students_with_same_day_exams"]),
        "consecutive_students": len(metrics["students_with_consecutive_exams"]),
        "hall_utilization_percent": metrics["hall_utilization_percent"],
        "faculty_workload_balance_percent": metrics["faculty_workload_balance_percent"],
        "room_split_examinations": metrics["room_split_examinations"],
        "quality_score": metrics["quality_score"],
        "exams": item["exams"],
    }


def generate_conflict_diagnostics(payload: dict, exams: list[dict]) -> dict:
    analysis = build_conflict_analysis(payload.get("registrationRows", []), payload.get("studentRows", []), exams)
    graph = analysis.pop("graph")
    actual = []
    for index, left in enumerate(exams):
        for right in exams[index + 1:]:
            if left.get("day") != right.get("day") or not left.get("day"):
                continue
            left_start = int(left.get("start") or 0)
            right_start = int(right.get("start") or 0)
            if left_start >= right_start + int(right.get("duration") or 120) or right_start >= left_start + int(left.get("duration") or 120):
                continue
            shared = sorted(set(left.get("students") or []) & set(right.get("students") or []))
            if shared:
                actual.append({"exam_a": left.get("group"), "exam_b": right.get("group"), "shared_students": len(shared), "students": shared})
    return {**analysis, "actual_timetable_violations": actual, "actual_student_overlap_pairs": len(actual), "potential_conflicts_are_not_timetable_violations": True}


def _report(payload, data, solver_status, status, objective, elapsed, validation, metrics, diagnostics):
    return {
        "status": status,
        "solver_status": solver_status,
        "objective_value": objective,
        "execution_seconds": round(elapsed, 3),
        "total_examinations": len(data["exams"]),
        "total_registered_students": len(data["students"]) or len({student for exam in data["exams"] for student in exam["students"]}),
        "duplicate_registration_rows": data["duplicate_registration_rows"],
        "skipped_registration_rows": data["skipped_registration_rows"],
        "conflicts": diagnostics,
        "fairness": metrics,
        "resource_metrics": {
            "hall_utilization_percent": metrics["hall_utilization_percent"],
            "faculty_workload_balance_percent": metrics["faculty_workload_balance_percent"],
            "room_split_examinations": metrics["room_split_examinations"],
        },
        "validation": validation,
        "quality_score": metrics["quality_score"],
        "quality_formula": metrics["quality_formula"],
        "approval_allowed": validation["approval_allowed"] and status == "FEASIBLE",
        "known_constraints": {
            "slots": len(data["slots"]),
            "halls": len(data["halls"]),
            "faculty": len(data["faculty"]),
        },
    }
