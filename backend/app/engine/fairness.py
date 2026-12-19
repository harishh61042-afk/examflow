from collections import defaultdict
from statistics import mean, pstdev


def fairness_metrics(exams: list[dict], target_gap_minutes: int = 720) -> dict:
    student_sessions = defaultdict(list)
    for exam in exams:
        day = str(exam.get("day") or "")
        if not day:
            continue
        start = int(exam.get("start") or 0)
        duration = int(exam.get("duration") or 120)
        for student in set(exam.get("students") or []):
            student_sessions[str(student)].append((day, start, start + duration, str(exam.get("group") or exam.get("code") or "")))

    gaps = []
    same_day_students = set()
    consecutive_students = set()
    daily_counts = defaultdict(int)
    workload = {}
    below_target = set()
    for student, sessions in student_sessions.items():
        sessions.sort()
        workload[student] = len(sessions)
        per_day = defaultdict(int)
        for day, _, _, _ in sessions:
            per_day[day] += 1
            daily_counts[(student, day)] += 1
        if any(count > 1 for count in per_day.values()):
            same_day_students.add(student)
        for current, following in zip(sessions, sessions[1:]):
            day_a, _, end_a, _ = current
            day_b, start_b, _, _ = following
            from datetime import date
            days = (date.fromisoformat(day_b) - date.fromisoformat(day_a)).days
            gap = days * 1440 + start_b - end_a
            gaps.append(gap)
            if days == 0 and gap <= 90:
                consecutive_students.add(student)
            if gap < target_gap_minutes:
                below_target.add(student)

    counts = list(workload.values())
    average_gap = round(mean(gaps), 1) if gaps else None
    minimum_gap = min(gaps) if gaps else None
    average_load = mean(counts) if counts else 0
    spread = pstdev(counts) if len(counts) > 1 else 0
    gap_score = 100 if not gaps else min(100, max(0, average_gap / max(target_gap_minutes, 1) * 100))
    same_day_total = len(same_day_students)
    same_day_score = 100 if not workload else max(0, 100 * (1 - same_day_total / len(workload)))
    balance_score = 100 if not average_load else max(0, 100 * (1 - min(1, spread / max(average_load, 1))))
    score = round(0.4 * gap_score + 0.35 * same_day_score + 0.25 * balance_score, 1)

    distribution = defaultdict(int)
    for count in counts:
        distribution[str(count)] += 1
    return {
        "average_preparation_gap_minutes": average_gap,
        "minimum_preparation_gap_minutes": minimum_gap,
        "students_with_same_day_exams": sorted(same_day_students),
        "students_with_consecutive_exams": sorted(consecutive_students),
        "students_below_preparation_target": sorted(below_target),
        "maximum_exams_per_student_per_day": max(daily_counts.values(), default=0),
        "workload_distribution": dict(sorted(distribution.items(), key=lambda item: int(item[0]))),
        "workload_min": min(counts, default=0),
        "workload_max": max(counts, default=0),
        "workload_standard_deviation": round(spread, 2),
        "fairness_score": score,
        "fairness_formula": "0.40 × preparation-gap score + 0.35 × (100 × students without same-day exams / scheduled students) + 0.25 × (100 × (1 − min(1, workload standard deviation / average workload))). Preparation-gap score is average gap divided by the configured target, capped at 100. This score describes fairness only; hard-constraint failures make overall timetable quality unavailable.",
    }
