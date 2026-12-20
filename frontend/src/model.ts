export const types = ['Regular','Backlog','Supplementary']
export function emptyCycle():Cycle {return {name:'',exams:[],published:false,notices:[]}}
export function initialCycles(): Cycle[] { return [{ name: 'Current cycle', exams: [], published: false, notices: [] }] }
export function resources(exams:Exam[],key:'room'|'teacher'|'group'){
  return Array.from(new Set(exams.map(e=>e[key]))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
}
export const times = Array.from({ length: 25 }, (_, i) => 8 * 60 + i * 30)
export function parseTime(value:string){
  if(!/^(?:[01]\d|2[01]):[0-5]\d$|^22:00$/.test(value))return null
  const [hour,minute]=value.split(':').map(Number)
  return hour*60+minute
}
export const initials=(name:string)=>name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()
export type Exam = {
  code: string
  name: string
  day: string
  start: number
  room: string
  teacher: string
  group: string
  type: string
  semester: number
  students?: string[]
  duration?: number
  slotId?: string
  hallId?: string
  facultyId?: string
}
export type StudentClass = { rollNumber: string; classNumber: string }
export type ClassTeacher = { classNumber: string; teacherName: string }
export type ClassTimetable = { students: StudentClass[]; assignments: ClassTeacher[] }
export type EngineReport = {
  status?: string
  solver_status?: string
  cp_sat_relaxation_status?: string
  completed_at?: string
  approved_at?: string
  duplicate_registration_rows?: number
  skipped_registration_rows?: number
  hard_constraint_reason?: string | null
  total_examinations?: number
  total_registered_students?: number
  generation_id?: string
  version_id?: number
  execution_seconds?: number
  objective_value?: number | null
  approval_allowed?: boolean
  validation?: { status: string; hard_constraint_violations: number; total_hard_constraints_checked?: number; violations: { code: string; message: string; affected_examinations?: string[]; affected_students?: string[]; suggested_corrective_action?: string }[]; approval_allowed: boolean }
  conflicts?: { total_examinations?: number; total_conflict_relationships?: number; high_conflict_examinations?: number; students_affected_by_potential_clashes?: number; actual_student_overlap_pairs?: number; conflict_edges?: { exam_a: string; exam_b: string; common_students: number; severity: number }[] }
  resource_metrics?: { hall_utilization_percent?: number | null; faculty_workload_balance_percent?: number; room_split_examinations?: number }
  alternatives?: { profile: string; solver_status: string; objective_value: number | null; hard_constraint_violations: number; average_preparation_gap_minutes: number | null; minimum_preparation_gap_minutes: number | null; same_day_students: number; consecutive_students: number; hall_utilization_percent: number | null; faculty_workload_balance_percent: number; room_split_examinations: number; quality_score: number | null }[]
  quality_score?: number | null
  quality_formula?: string
  fairness?: { average_preparation_gap_minutes?: number | null; minimum_preparation_gap_minutes?: number | null; students_with_same_day_exams?: string[]; students_with_consecutive_exams?: string[]; maximum_exams_per_student_per_day?: number; workload_distribution?: Record<string, number>; fairness_score?: number; fairness_formula?: string }
  alternative_schedules?: { profile: string; exams: Exam[]; metrics: Record<string, number | null>; objective_value: number | null }[]
}
export type ImportedTimetable =
  | { kind: 'classes'; classTimetable: ClassTimetable }
  | { kind: 'exams'; exams: Exam[]; report?: EngineReport; generationId?: string }
export type Cycle = {
  name: string
  exams: Exam[]
  published: boolean
  notices: string[]
  classTimetable?: ClassTimetable
  engineReport?: EngineReport
  generationId?: string
}
export type Conflict = { kind: number; a: Exam; b: Exam }
export const conflictLabels = ['Group overlaps', 'Hall clashes', 'Invigilator overlaps']
export const dateOf = (day: string) => new Date(day + 'T12:00:00')
export function shift(day: string, days: number) {
  const d = dateOf(day)
  d.setDate(d.getDate() + days)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const format = (
  d: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) => dateOf(d).toLocaleDateString('en-US', options)
export const clock = (m: number, full = false) => {
  const h = Math.floor(m / 60) % 24
  return (
    String(full ? h : h % 12 || 12).padStart(2, '0') +
    ':' +
    String(m % 60).padStart(2, '0') +
    (full ? '' : h >= 12 ? ' PM' : ' AM')
  )
}
export const ordered = (list: Exam[]) =>
  [...list].sort(
    (a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.code.localeCompare(b.code),
  )
export function clashKinds(a: Exam, b: Exam) {
  const aEnd = a.start + (a.duration ?? 120)
  const bEnd = b.start + (b.duration ?? 120)
  if (a.day !== b.day || a.start >= bEnd || b.start >= aEnd) return []
  const sharedStudents = a.students && b.students
    ? a.students.some((student) => b.students!.includes(student))
    : a.group === b.group
  return [sharedStudents, Boolean(a.room && a.room === b.room), Boolean(a.teacher && a.teacher === b.teacher)].flatMap((hit, i) =>
    hit ? [i] : [],
  )
}
export function conflicts(exams: Exam[]): Conflict[] {
  return exams.flatMap((a, i) =>
    exams.slice(i + 1).flatMap((b) => clashKinds(a, b).map((kind) => ({ kind, a, b }))),
  )
}
export type Restriction = { kind: 'day' | 'room' | 'teacher' | 'paper'; day: string; value: string }
export function affected(e: Exam, r: Restriction) {
  if (r.kind === 'paper') return e.code === r.value
  return e.day === r.day && (r.kind === 'day' || String(e[r.kind]) === r.value)
}
// Place affected exams after reserving all unchanged sessions.
export function generate(exams: Exam[], restriction?: Restriction) {
  const times=Array.from(new Set(exams.map(e=>e.start))).sort((a,b)=>a-b)
  const keep: Exam[] = [],
    move: Exam[] = []
  for (const e of ordered(exams)) {
    if ((restriction && affected(e, restriction)) || keep.some((k) => clashKinds(k, e).length))
      move.push(e)
    else keep.push(e)
  }
  for (const e of move) {
    const postponed = restriction?.kind === 'paper' && affected(e, restriction)
    const options: Exam[] = []
    for (let n = postponed ? 1 : 0; n <= 30; n++) {
      const day = shift(e.day, n)
      if (dateOf(day).getDay() === 0) continue
      if (restriction && restriction.kind !== 'paper' && affected({ ...e, day }, restriction))
        continue
      for (const start of [e.start, ...times.filter((t) => t !== e.start)])
        options.push({ ...e, day, start })
    }
    const slot = options.find((candidate) => !keep.some((k) => clashKinds(k, candidate).length))
    if (!slot) throw new Error('No free session within 30 days for ' + e.code)
    keep.push(slot)
  }
  return ordered(keep)
}
