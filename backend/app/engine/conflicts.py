from collections import Counter, defaultdict

import networkx as nx


def cell(row: dict, *keys: str) -> str:
    for key in keys:
        value = row.get(key)
        if value is not None and str(value).strip():
            return str(value).strip()
    return ""


def build_conflict_analysis(registration_rows: list[dict], student_rows: list[dict], exam_rows: list[dict] | None = None) -> dict:
    students = defaultdict(set)
    registrations = Counter()
    roster = {cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno") for row in student_rows}
    roster.discard("")
    invalid_mappings = []
    graph = nx.Graph()
    if exam_rows:
        for exam in exam_rows:
            code = cell(exam, "group", "examid", "code")
            if code:
                graph.add_node(code)

    for row in registration_rows:
        code = cell(row, "examid", "subjectcode", "subjectname")
        student = cell(row, "studentid", "studentrollnumber", "rollnumber", "rollno")
        if not code:
            invalid_mappings.append({"reason": "missing_exam_id", "row": row})
            continue
        graph.add_node(code)
        if not student:
            invalid_mappings.append({"reason": "missing_student_id", "exam": code})
            continue
        registrations[(student, code)] += 1
        students[code].add(student)
        if roster and student not in roster:
            invalid_mappings.append({"reason": "student_not_in_roster", "exam": code, "student": student})

    duplicate_registrations = [
        {"student": student, "exam": exam, "copies": count}
        for (student, exam), count in registrations.items()
        if count > 1
    ]
    codes = sorted(graph.nodes)
    for index, left in enumerate(codes):
        for right in codes[index + 1:]:
            common = students[left] & students[right]
            if common:
                graph.add_edge(left, right, weight=len(common), common_students=sorted(common))

    degrees = dict(graph.degree(weight="weight"))
    densities = {}
    for code in graph.nodes:
        total = len(students.get(code, set()))
        neighbors = list(graph.neighbors(code))
        densities[code] = sum(graph[code][neighbor]["weight"] for neighbor in neighbors) / max(total, 1)
    edges = [
        {"exam_a": left, "exam_b": right, "common_students": data["weight"], "students": data["common_students"]}
        for left, right, data in sorted(graph.edges(data=True), key=lambda edge: (-edge[2]["weight"], edge[0], edge[1]))
    ]
    max_weight = max((edge["common_students"] for edge in edges), default=0)
    for edge in edges:
        edge["severity"] = round(edge["common_students"] / max_weight * 100, 1) if max_weight else 0

    return {
        "total_examinations": graph.number_of_nodes(),
        "total_conflict_relationships": graph.number_of_edges(),
        "high_conflict_examinations": sum(1 for code in graph.nodes if graph.degree(code) >= max(3, graph.number_of_nodes() // 3)),
        "students_affected_by_potential_clashes": len({student for edge in edges for student in edge["students"]}),
        "conflict_edges": edges,
        "priorities": [
            {"exam": code, "weighted_degree": degrees.get(code, 0), "conflict_density": round(densities.get(code, 0), 3)}
            for code in sorted(graph.nodes, key=lambda item: (-degrees.get(item, 0), item))
        ],
        "duplicate_registrations": duplicate_registrations,
        "invalid_mappings": invalid_mappings,
        "graph": graph,
    }
