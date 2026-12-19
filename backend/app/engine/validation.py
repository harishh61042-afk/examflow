from collections import Counter, defaultdict
from datetime import date

from .conflicts import cell


def _minutes(value) -> int | None:
    try:
        text = str(value or "").strip()
        hour, minute = map(int, text.split(":")[:2])
        if hour > 23 or minute > 59:
            return None
        return hour * 60 + minute
    except (ValueError, TypeError):
        return None


def validate_timetable(exams: list[dict], request: dict) -> dict:
    registrations = request.get("registrationRows", [])
    slots = {cell(row, "slotid"): row for row in request.get("slotRows", []) if cell(row, "slotid")}
    halls = {cell(row, "hallid", "hallname"): row for row in request.get("hallRows", []) if cell(row, "hallid", "hallname")}
    faculty = {cell(row, "facultyid", "fullname"): row for row in request.get("facultyRows", []) if cell(row, "facultyid", "fullname")}
    locked = request.get("lockedExams", {})
    expected = {cell(row, "examid", "subjectcode", "subjectname") for row in registrations}
    expected.discard("")
    by_group = defaultdict(list)
    violations = []
    checked_rules = {"one_assignment_per_exam", "all_registrations_seated", "student_overlap", "hall_double_booking", "faculty_double_booking"}
    if slots:
        checked_rules.update({"slot_exists", "slot_availability", "slot_date", "duration_fits_slot"})
    if halls:
        checked_rules.update({"hall_assignment", "hall_capacity", "hall_availability"})
    if faculty:
        checked_rules.update({"faculty_assignment", "faculty_availability", "faculty_duty_limit", "faculty_daily_limit"})
    if locked:
        checked_rules.add("locked_assignments")

    def fail(code, message, affected_exams=None, affected_students=None, corrective_action=""):
        checked_rules.add(code)
        violations.append({
            "code": code,
            "message": message,
            "affected_examinations": sorted(set(affected_exams or [])),
            "affected_students": sorted(set(affected_students or [])),
            "suggested_corrective_action": corrective_action,
        })

    for exam in exams:
        group = str(exam.get("group") or exam.get("code") or "")
        by_group[group].append(exam)
        if not exam.get("day") or not exam.get("slotId"):
            fail("unscheduled_exam", f"{group or exam.get('code')} has no available slot assignment.", [group])
            continue
        slot = slots.get(str(exam["slotId"]))
        if slots and slot is None:
            fail("unknown_slot", f"{group} uses a slot that was not imported.", [group], corrective_action="Choose an imported available slot.")
        elif slot:
            if not date_match(str(exam.get("day")), cell(slot, "date")):
                fail("slot_date_mismatch", f"{group} does not match its slot date.", [group])
            if cell(slot, "isavailable").lower() in {"false", "no", "0", "unavailable"}:
                fail("unavailable_slot", f"{group} uses an unavailable slot.", [group])
            end = _minutes(cell(slot, "endtime"))
            start = _minutes(cell(slot, "starttime"))
            duration = int(exam.get("duration") or 0)
            if duration and start is not None and end is not None and end - start < duration:
                fail("duration_exceeds_slot", f"{group} duration does not fit its assigned slot.", [group])

        hall_id = str(exam.get("hallId") or "")
        if halls and not hall_id:
            fail("missing_hall", f"{group} has no hall assignment.", [group], corrective_action="Add an available hall with sufficient capacity.")
        elif hall_id and hall_id in halls:
            hall = halls[hall_id]
            capacity_text = cell(hall, "capacity")
            if capacity_text.isdigit() and len(exam.get("students") or []) > int(capacity_text):
                fail("hall_capacity", f"{group} has more students than {cell(hall, 'hallname') or hall_id} can seat.", [group], exam.get("students"), "Split the exam across additional halls.")
            unavailable = {part.strip() for part in cell(hall, "unavailableslotids").replace(";", ",").split(",") if part.strip()}
            if str(exam.get("slotId")) in unavailable:
                fail("hall_unavailable", f"{cell(hall, 'hallname') or hall_id} is unavailable for {group}'s slot.", [group])

        faculty_id = str(exam.get("facultyId") or "")
        if faculty and not faculty_id:
            fail("missing_invigilator", f"{group} has no invigilator assigned.", [group])
        elif faculty_id and faculty_id in faculty:
            member = faculty[faculty_id]
            available = {part.strip() for part in cell(member, "availableslotids").replace(";", ",").split(",") if part.strip()}
            if available and str(exam.get("slotId")) not in available:
                fail("faculty_unavailable", f"{cell(member, 'fullname') or faculty_id} is unavailable for {group}'s slot.", [group])

        if group in locked and str(exam.get("slotId")) != str(locked[group]):
            fail("locked_exam_moved", f"Locked exam {group} was moved from its assigned slot.", [group])

    actual = set(by_group)
    for group in sorted(expected - actual):
        fail("exam_not_scheduled", f"Exam {group} is missing from the timetable.", [group])
    for group in sorted(actual - expected):
        if expected:
            fail("unknown_exam", f"Timetable contains exam {group}, which has no registration rows.", [group])

    registration_pairs = Counter((cell(row, "examid", "subjectcode", "subjectname"), cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno")) for row in registrations)
    scheduled_pairs = Counter((str(exam.get("group") or exam.get("code") or ""), str(student)) for exam in exams for student in set(exam.get("students") or []))
    missing_pairs = sorted(pair for pair in registration_pairs if pair[1] and scheduled_pairs[pair] == 0)
    if missing_pairs:
        fail("students_not_seated", f"{len(missing_pairs)} registered student-exam assignments are missing.", [pair[0] for pair in missing_pairs], [pair[1] for pair in missing_pairs], "Restore all registration rows before approval.")
    repeated_pairs = sorted(pair for pair in scheduled_pairs if scheduled_pairs[pair] > 1)
    if repeated_pairs:
        fail("duplicate_seating", f"{len(repeated_pairs)} student-exam assignments appear more than once.", [pair[0] for pair in repeated_pairs], [pair[1] for pair in repeated_pairs])

    for index, left in enumerate(exams):
        for right in exams[index + 1:]:
            if not _overlap(left, right):
                continue
            shared = sorted(set(left.get("students") or []) & set(right.get("students") or []))
            if shared:
                fail("student_overlap", f"{left.get('group')} and {right.get('group')} overlap for {len(shared)} students.", [left.get("group", ""), right.get("group", "")], shared, "Move one examination to a non-overlapping slot.")
            if left.get("hallId") and left.get("hallId") == right.get("hallId"):
                fail("hall_double_booking", f"Hall {left.get('room')} is double-booked.", [left.get("group", ""), right.get("group", "")])
            if left.get("facultyId") and left.get("facultyId") == right.get("facultyId"):
                fail("faculty_double_booking", f"Invigilator {left.get('teacher')} is double-booked.", [left.get("group", ""), right.get("group", "")])

    duty_counts = Counter(str(exam.get("facultyId")) for exam in exams if exam.get("facultyId"))
    daily_duties = Counter((str(exam.get("facultyId")), str(exam.get("day"))) for exam in exams if exam.get("facultyId"))
    for faculty_id, member in faculty.items():
        max_duties = cell(member, "maxduties")
        max_per_day = cell(member, "maxdutiesperday")
        if max_duties.isdigit() and duty_counts[faculty_id] > int(max_duties):
            fail("faculty_duty_limit", f"{cell(member, 'fullname') or faculty_id} exceeds the maximum duty count.", [str(exam.get("group")) for exam in exams if str(exam.get("facultyId")) == faculty_id])
        if max_per_day.isdigit():
            for (assigned_id, day), count in daily_duties.items():
                if assigned_id == faculty_id and count > int(max_per_day):
                    fail("faculty_daily_limit", f"{cell(member, 'fullname') or faculty_id} exceeds the daily duty limit on {day}.", [str(exam.get("group")) for exam in exams if str(exam.get("facultyId")) == faculty_id and str(exam.get("day")) == day])

    failed_rules = {item["code"] for item in violations}
    total_checked = len(checked_rules)
    passed = max(0, total_checked - len(failed_rules))
    return {
        "status": "PASS" if not violations else "FAIL",
        "hard_constraint_violations": len(violations),
        "total_hard_constraints_checked": total_checked,
        "passed_constraints": passed,
        "failed_constraints": len(failed_rules),
        "checked_rules": sorted(checked_rules),
        "violations": violations,
        "affected_examinations": sorted({exam for item in violations for exam in item["affected_examinations"]}),
        "affected_students": sorted({student for item in violations for student in item["affected_students"]}),
        "approval_allowed": not violations,
    }


def date_match(left: str, right: str) -> bool:
    return left == right


def _overlap(left: dict, right: dict) -> bool:
    if left.get("day") != right.get("day") or not left.get("day"):
        return False
    left_start, right_start = int(left.get("start") or 0), int(right.get("start") or 0)
    left_end = left_start + int(left.get("duration") or 120)
    right_end = right_start + int(right.get("duration") or 120)
    return left_start < right_end and right_start < left_end
