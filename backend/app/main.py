from datetime import datetime, timezone
from secrets import compare_digest
from threading import BoundedSemaphore
from uuid import uuid4

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .config import settings
from .database import SessionLocal, get_db
from .db_models import GenerationJob, TimetableVersion
from .engine.conflicts import build_conflict_analysis, cell
from .engine.fairness import fairness_metrics
from .engine.scheduling import generate_conflict_diagnostics, generate_timetable
from .engine.validation import validate_timetable
from .schemas import AnalysisRequest, ApprovalRequest, ScheduleRequest, SimulationRequest

app = FastAPI(title="ExamFlow AI Scheduling API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://127.0.0.1:5174", "http://127.0.0.1:5175", "http://localhost:5173", "http://localhost:5174", "http://localhost:5175"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)
solver_gate = BoundedSemaphore(max(1, settings.scheduler_workers))


def request_payload(request: ScheduleRequest | AnalysisRequest) -> dict:
    return request.model_dump(by_alias=True, mode="json")


def run_generation(job_id: str, payload: dict):
    with solver_gate:
        session = SessionLocal()
        try:
            job = session.get(GenerationJob, job_id)
            if not job:
                return
            job.status = "RUNNING"
            job.stage = "Analyzing examination conflicts"
            job.progress = 10
            session.commit()
            def report_stage(stage: str):
                job.stage = stage
                session.commit()

            result = generate_timetable(payload, on_stage=report_stage, fast_diagnostic=True)
            job = session.get(GenerationJob, job_id)
            if not job:
                return
            job.stage = "Saving timetable and validation results"
            job.progress = 85
            session.commit()
            result["generation_id"] = job_id
            result["report"]["generation_id"] = job_id
            result["report"]["alternative_schedules"] = result.get("alternatives", [])
            version = TimetableVersion(
                cycle_name="Imported examination cycle",
                status="DRAFT",
                exams=result["exams"],
                validation=result["report"]["validation"],
            )
            session.add(version)
            session.flush()
            result["version_id"] = version.id
            result["report"]["version_id"] = version.id
            job.result_payload = result
            job.status = "COMPLETED"
            job.stage = "Complete"
            job.progress = 100
            job.completed_at = datetime.now(timezone.utc)
            session.commit()
        except Exception as error:
            session.rollback()
            job = session.get(GenerationJob, job_id)
            if job:
                job.status = "FAILED"
                job.stage = "Failed"
                job.error = str(error)
                job.completed_at = datetime.now(timezone.utc)
                session.commit()
        finally:
            session.close()


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"ok": True, "database": "connected", "solver": "OR-Tools CP-SAT"}


@app.post("/api/generations", status_code=202)
def create_generation(request: ScheduleRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    payload = request_payload(request)
    job = GenerationJob(
        id=str(uuid4()),
        status="QUEUED",
        stage="Queued for scheduling",
        progress=0,
        request_payload=payload,
    )
    db.add(job)
    db.commit()
    background_tasks.add_task(run_generation, job.id, payload)
    return {"id": job.id, "status": job.status, "stage": job.stage, "progress": job.progress}


@app.get("/api/generations/{job_id}")
def generation_status(job_id: str, db: Session = Depends(get_db)):
    job = db.get(GenerationJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Generation job not found.")
    return {
        "id": job.id,
        "status": job.status,
        "stage": job.stage,
        "progress": job.progress,
        "result": job.result_payload,
        "error": job.error,
        "created_at": job.created_at,
        "completed_at": job.completed_at,
    }


@app.post("/api/generations/{job_id}/validate")
def validate_generation(job_id: str, body: dict, db: Session = Depends(get_db)):
    job = db.get(GenerationJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Generation job not found.")
    return validate_timetable(body.get("exams", []), job.request_payload)


@app.post("/api/generations/{job_id}/resources")
def generation_resources(job_id: str, body: dict, db: Session = Depends(get_db)):
    job = db.get(GenerationJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Generation job not found.")
    payload = job.request_payload
    request = AnalysisRequest(
        exams=body.get("exams", []),
        hallRows=payload.get("hallRows", []),
        facultyRows=payload.get("facultyRows", []),
    )
    return resources(request)


@app.get("/api/generations/{job_id}/alternatives")
def generation_alternatives(job_id: str, db: Session = Depends(get_db)):
    job = db.get(GenerationJob, job_id)
    if not job or not job.result_payload:
        raise HTTPException(status_code=404, detail="Generation alternatives were not found.")
    return {"alternatives": job.result_payload.get("alternatives", []), "status": job.result_payload.get("report", {}).get("status")}


@app.post("/api/schedule")
def schedule_compat(request: ScheduleRequest):
    """Synchronous compatibility route; the app uses queued generation jobs."""
    result = generate_timetable(request_payload(request))
    return result


@app.post("/api/conflicts/analyze")
def conflicts(request: AnalysisRequest):
    payload = request_payload(request)
    registrations = payload["registrationRows"]
    if not registrations:
        registrations = [
            {"examid": exam.get("group") or exam.get("code"), "studentid": student}
            for exam in request.exams for student in exam.get("students", [])
        ]
    result = build_conflict_analysis(registrations, payload["studentRows"], request.exams)
    result.pop("graph", None)
    result["actual_timetable_violations"] = generate_conflict_diagnostics({**payload, "registrationRows": registrations}, request.exams)["actual_timetable_violations"]
    result["actual_student_overlap_pairs"] = len(result["actual_timetable_violations"])
    result["potential_conflicts_are_not_timetable_violations"] = True
    return result


@app.post("/api/fairness/analyze")
def fairness(request: AnalysisRequest):
    return fairness_metrics(request.exams, request.config.minimum_preparation_minutes)


@app.post("/api/timetables/validate")
def validate(request: AnalysisRequest):
    payload = request_payload(request)
    return validate_timetable(request.exams, payload)


@app.post("/api/resources/analyze")
def resources(request: AnalysisRequest):
    hall_rows = {cell(row, "hallid", "hallname"): row for row in request.hallRows if cell(row, "hallid", "hallname")}
    faculty_rows = {cell(row, "facultyid", "fullname"): row for row in request.facultyRows if cell(row, "facultyid", "fullname")}
    hall_usage = {}
    faculty_duties = {}
    missing_halls = []
    missing_faculty = []
    for exam in request.exams:
        group = str(exam.get("group") or exam.get("code") or "")
        hall_id = str(exam.get("hallId") or "")
        staff_id = str(exam.get("facultyId") or "")
        if hall_rows:
            if not hall_id:
                missing_halls.append(group)
            else:
                hall_usage.setdefault(hall_id, {"hall": exam.get("room", ""), "seats_used": 0, "capacity": None, "sessions": 0})
                hall_usage[hall_id]["seats_used"] += len(set(exam.get("students") or []))
                hall_usage[hall_id]["sessions"] += 1
                cap = cell(hall_rows.get(hall_id, {}), "capacity")
                hall_usage[hall_id]["capacity"] = int(cap) if cap.isdigit() else None
        if faculty_rows:
            if not staff_id:
                missing_faculty.append(group)
            else:
                faculty_duties[staff_id] = faculty_duties.get(staff_id, 0) + 1
    known_seats = sum((item["capacity"] or 0) * item["sessions"] for item in hall_usage.values())
    assigned_seats = sum(item["seats_used"] for item in hall_usage.values())
    return {
        "hall_assignments": hall_usage,
        "hall_seats_assigned": assigned_seats,
        "known_hall_capacity": known_seats,
        "hall_utilization_percent": round(100 * assigned_seats / known_seats, 1) if known_seats else None,
        "faculty_duties": faculty_duties,
        "missing_hall_assignments": sorted(missing_halls),
        "missing_faculty_assignments": sorted(missing_faculty),
        "checked_against_imported_resources": bool(request.hallRows or request.facultyRows),
    }


@app.post("/api/alternatives")
def alternatives(request: ScheduleRequest):
    result = generate_timetable(request_payload(request), include_alternatives=True)
    return {"status": result["report"]["status"], "alternatives": result["alternatives"], "report": result["report"]}


@app.post("/api/simulations")
def simulate(request: SimulationRequest, db: Session = Depends(get_db)):
    started = datetime.now(timezone.utc)
    job = db.get(GenerationJob, request.generation_id)
    if not job:
        raise HTTPException(status_code=404, detail="Source timetable data was not found.")
    original = job.request_payload
    scenario = request.scenario
    changed = {key: list(value) for key, value in original.items() if isinstance(value, list)}
    changed["config"] = dict(original.get("config") or {})
    changed["existingExams"] = request.exams
    changed["lockedExams"] = {}
    kind = str(scenario.get("kind") or "")
    affected_groups = set()

    if kind == "holiday":
        day = str(scenario.get("day") or "")
        changed["config"].setdefault("unavailable_days", []).append(day)
        affected_groups = {str(exam.get("group")) for exam in request.exams if exam.get("day") == day}
    elif kind == "slot_unavailable":
        slot_id = str(scenario.get("slotId") or "")
        changed["config"].setdefault("unavailable_slot_ids", []).append(slot_id)
        affected_groups = {str(exam.get("group")) for exam in request.exams if exam.get("slotId") == slot_id}
    elif kind == "hall_unavailable":
        hall_id, slot_id = str(scenario.get("hallId") or ""), str(scenario.get("slotId") or "")
        for hall in changed.get("hallRows", []):
            if cell(hall, "hallid", "hallname") == hall_id:
                current = _ids(cell(hall, "unavailableslotids"))
                current.add(slot_id)
                hall["unavailableslotids"] = ",".join(sorted(current))
        affected_groups = {str(exam.get("group")) for exam in request.exams if exam.get("hallId") == hall_id and (not slot_id or exam.get("slotId") == slot_id)}
    elif kind == "faculty_absence":
        faculty_id = str(scenario.get("facultyId") or "")
        absent_slots = set(scenario.get("slotIds") or [])
        day = str(scenario.get("day") or "")
        if day:
            absent_slots.update(cell(slot, "slotid") for slot in changed.get("slotRows", []) if cell(slot, "date") == day)
        for member in changed.get("facultyRows", []):
            if cell(member, "facultyid", "fullname") == faculty_id:
                current = _ids(cell(member, "availableslotids"))
                if current:
                    member["availableslotids"] = ",".join(sorted(current - absent_slots))
                else:
                    changed["config"].setdefault("unavailable_faculty_ids", []).append(faculty_id)
        affected_groups = {str(exam.get("group")) for exam in request.exams if exam.get("facultyId") == faculty_id}
    elif kind == "additional_registrations":
        new_rows = scenario.get("registrations") or []
        changed.setdefault("registrationRows", []).extend(new_rows)
        added_students = {cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno") for row in new_rows}
        affected_groups = {str(exam.get("group")) for exam in request.exams if added_students.intersection(exam.get("students") or [])}
        affected_groups.update(cell(row, "examid", "subjectcode", "subjectname") for row in new_rows)
    elif kind == "duration_change":
        exam_id, duration = str(scenario.get("examId") or ""), str(scenario.get("durationMinutes") or "")
        for row in changed.get("registrationRows", []):
            if cell(row, "examid", "subjectcode", "subjectname") == exam_id:
                row["durationminutes"] = duration
        affected_groups.add(exam_id)
    elif kind == "locked_assignment":
        exam_id, slot_id = str(scenario.get("examId") or ""), str(scenario.get("slotId") or "")
        changed["lockedExams"][exam_id] = slot_id
        affected_groups.add(exam_id)
    else:
        raise HTTPException(status_code=422, detail="Unsupported scenario type.")

    # Preserve every unaffected group at its previous slot. Scenario-affected rows remain movable.
    for exam in request.exams:
        group = str(exam.get("group") or exam.get("code") or "")
        if group not in affected_groups and exam.get("slotId"):
            changed["lockedExams"][group] = str(exam["slotId"])
    result = generate_timetable(changed, include_alternatives=False)
    after = result["exams"]
    before_by_code = {str(exam.get("group") or exam.get("code")): exam for exam in request.exams}
    after_by_code = {str(exam.get("group") or exam.get("code")): exam for exam in after}
    moved = [code for code, exam in before_by_code.items() if code in after_by_code and (exam.get("slotId"), exam.get("hallId"), exam.get("facultyId")) != (after_by_code[code].get("slotId"), after_by_code[code].get("hallId"), after_by_code[code].get("facultyId"))]
    before_students = {student for code in affected_groups for exam in before_by_code.values() if str(exam.get("group") or exam.get("code")) == code for student in exam.get("students", [])}
    after_validation = result["report"]["validation"]
    return {
        "scenario": scenario,
        "status": result["report"]["status"],
        "exams": after,
        "affected_examinations": sorted(affected_groups),
        "affected_students": sorted(before_students),
        "affected_faculty": sorted({str(exam.get("facultyId")) for exam in request.exams if str(exam.get("group")) in affected_groups and exam.get("facultyId")}),
        "affected_halls": sorted({str(exam.get("hallId")) for exam in request.exams if str(exam.get("group")) in affected_groups and exam.get("hallId")}),
        "successfully_rescheduled_examinations": sorted(set(moved)),
        "unresolved_conflicts": after_validation["violations"],
        "preserved_examinations": sorted(set(before_by_code) - set(moved) - affected_groups),
        "timetable_changes": len(moved),
        "execution_seconds": result["execution_seconds"],
        "original_preserved": True,
        "approval_allowed": after_validation["approval_allowed"],
    }


def _ids(value: str) -> set[str]:
    return {part.strip() for part in str(value or "").replace(";", ",").replace("|", ",").split(",") if part.strip()}


@app.post("/api/generations/{job_id}/approve")
def approve_generation(job_id: str, body: dict, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not settings.admin_api_token:
        raise HTTPException(status_code=503, detail="Set ADMIN_API_TOKEN in backend/.env to enable administrator approval.")
    supplied = authorization.removeprefix("Bearer ") if authorization else ""
    if not compare_digest(supplied, settings.admin_api_token):
        raise HTTPException(status_code=403, detail="Administrator approval token is missing or invalid.")
    job = db.get(GenerationJob, job_id)
    if not job or not job.result_payload:
        raise HTTPException(status_code=404, detail="Generated timetable was not found.")
    exams = body.get("exams") or job.result_payload.get("exams") or []
    payload = dict(job.request_payload)
    validation = validate_timetable(exams, payload)
    if validation["status"] != "PASS" or job.result_payload.get("report", {}).get("solver_status") not in {"OPTIMAL", "FEASIBLE"}:
        raise HTTPException(status_code=409, detail={"message": "Hard-constraint validation failed; this timetable cannot be approved.", **validation})
    version_id = job.result_payload.get("version_id")
    version = db.get(TimetableVersion, version_id) if version_id else None
    if not version:
        version = TimetableVersion(cycle_name="Imported examination cycle", status="DRAFT", exams=exams, validation=validation)
        db.add(version)
    version.status = "APPROVED"
    version.exams = exams
    version.validation = validation
    version.approved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(version)
    return {"id": version.id, "status": version.status, "approved_at": version.approved_at, "validation": validation}


@app.post("/api/timetables/approve")
def approve(request: ApprovalRequest, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not settings.admin_api_token:
        raise HTTPException(status_code=503, detail="Set ADMIN_API_TOKEN in backend/.env to enable administrator approval.")
    supplied = authorization.removeprefix("Bearer ") if authorization else ""
    if not compare_digest(supplied, settings.admin_api_token):
        raise HTTPException(status_code=403, detail="Administrator approval token is missing or invalid.")
    payload = request_payload(request)
    validation = validate_timetable(request.exams, payload)
    if validation["status"] != "PASS":
        raise HTTPException(status_code=409, detail={"message": "Hard-constraint validation failed; this timetable cannot be approved.", **validation})
    version = TimetableVersion(cycle_name=request.cycle_name, status="APPROVED", exams=request.exams, validation=validation, approved_at=datetime.now(timezone.utc))
    db.add(version)
    db.commit()
    db.refresh(version)
    return {"id": version.id, "status": version.status, "approved_at": version.approved_at, "validation": validation}


@app.get("/api/timetables/versions")
def versions(db: Session = Depends(get_db)):
    records = db.scalars(select(TimetableVersion).order_by(TimetableVersion.created_at.desc()).limit(100)).all()
    return [{"id": row.id, "cycle_name": row.cycle_name, "status": row.status, "created_at": row.created_at, "approved_at": row.approved_at, "validation": row.validation} for row in records]
