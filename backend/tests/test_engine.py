from app.engine.conflicts import build_conflict_analysis
from app.engine.fairness import fairness_metrics
from app.engine.scheduling import generate_timetable
from app.engine.validation import validate_timetable


def sample_payload():
    return {
        "studentRows": [{"studentid": f"S{i}"} for i in range(1, 5)],
        "registrationRows": [
            {"examid": "E1", "subjectname": "Algebra", "studentid": "S1", "durationminutes": "120"},
            {"examid": "E1", "subjectname": "Algebra", "studentid": "S2", "durationminutes": "120"},
            {"examid": "E2", "subjectname": "Networks", "studentid": "S2", "durationminutes": "120"},
            {"examid": "E2", "subjectname": "Networks", "studentid": "S3", "durationminutes": "120"},
        ],
        "slotRows": [
            {"slotid": "S1", "date": "2027-02-01", "starttime": "09:00", "endtime": "11:00", "isavailable": "TRUE"},
            {"slotid": "S2", "date": "2027-02-01", "starttime": "13:00", "endtime": "15:00", "isavailable": "TRUE"},
            {"slotid": "S3", "date": "2027-02-02", "starttime": "09:00", "endtime": "11:00", "isavailable": "TRUE"},
        ],
        "hallRows": [
            {"hallid": "H1", "hallname": "Hall 1", "capacity": "3"},
            {"hallid": "H2", "hallname": "Hall 2", "capacity": "3"},
        ],
        "facultyRows": [
            {"facultyid": "F1", "fullname": "Ada", "availableslotids": "S1,S2,S3", "maxduties": "4", "maxdutiesperday": "2"},
            {"facultyid": "F2", "fullname": "Grace", "availableslotids": "S1,S2,S3", "maxduties": "4", "maxdutiesperday": "2"},
        ],
        "config": {"time_limit_seconds": 1},
    }


def test_weighted_conflict_graph_counts_shared_students_and_duplicates():
    payload = sample_payload()
    rows = payload["registrationRows"] + [payload["registrationRows"][0]]
    analysis = build_conflict_analysis(rows, payload["studentRows"])
    assert analysis["total_examinations"] == 2
    assert analysis["total_conflict_relationships"] == 1
    assert analysis["conflict_edges"][0]["common_students"] == 1
    assert analysis["duplicate_registrations"][0]["copies"] == 2


def test_cp_sat_schedules_shared_students_without_overlap_and_validates():
    payload = sample_payload()
    generated = generate_timetable(payload, include_alternatives=False)
    assert generated["report"]["solver_status"] in {"OPTIMAL", "FEASIBLE"}
    assert generated["report"]["validation"]["status"] == "PASS"
    assert {exam["group"] for exam in generated["exams"]} == {"E1", "E2"}
    assert generated["exams"][0]["slotId"] != generated["exams"][-1]["slotId"]


def test_missing_optional_resource_tables_do_not_stop_schedule_creation():
    payload = sample_payload()
    payload["slotRows"] = []
    payload["hallRows"] = []
    payload["facultyRows"] = []
    generated = generate_timetable(payload, include_alternatives=False)
    assert len(generated["exams"]) == 2
    assert all(not exam["day"] and not exam["room"] and not exam["teacher"] for exam in generated["exams"])
    assert generated["report"]["validation"]["status"] == "FAIL"


def test_fairness_is_derived_from_assigned_student_sessions():
    exams = [
        {"code": "E1", "group": "E1", "day": "2027-02-01", "start": 540, "duration": 120, "students": ["S1"]},
        {"code": "E2", "group": "E2", "day": "2027-02-02", "start": 540, "duration": 120, "students": ["S1"]},
    ]
    metrics = fairness_metrics(exams, 720)
    assert metrics["average_preparation_gap_minutes"] == 1320
    assert metrics["minimum_preparation_gap_minutes"] == 1320
    assert metrics["students_with_same_day_exams"] == []
    assert 0 <= metrics["fairness_score"] <= 100


def test_validator_rejects_a_student_overlap_independently():
    payload = sample_payload()
    exams = [
        {"code": "E1", "group": "E1", "day": "2027-02-01", "start": 540, "duration": 120, "slotId": "S1", "room": "Hall 1", "hallId": "H1", "teacher": "Ada", "facultyId": "F1", "students": ["S2"]},
        {"code": "E2", "group": "E2", "day": "2027-02-01", "start": 540, "duration": 120, "slotId": "S1", "room": "Hall 2", "hallId": "H2", "teacher": "Grace", "facultyId": "F2", "students": ["S2"]},
    ]
    result = validate_timetable(exams, payload)
    assert result["status"] == "FAIL"
    assert any(item["code"] == "student_overlap" for item in result["violations"])
