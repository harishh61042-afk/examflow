import type { Exam } from '../../frontend/src/model.ts'

type Row = Record<string, string>
type Slot = { id: string; day: string; start: number; end: number }
type Hall = { id: string; name: string; capacity: number; unavailable: Set<string> }
type Faculty = {
  id: string
  name: string
  available: Set<string>
  maxDuties: number
  maxPerDay: number
}
type Task = { exam: Exam; duration: number; studentIds: string[] }
type Placement = { exam: Exam; slot: Slot; hall: Hall; faculty: Faculty; taskStudentIds: string[] }

function text(row: Row, key: string) {
  return String(row[key] ?? '').trim()
}
function timeMinutes(value: string) {
  const match = value.trim().match(/^(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?$/i)
  if (!match) return null
  let hour = Number(match[1])
  if (match[3]) hour = (hour % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0)
  return hour * 60 + Number(match[2])
}
function ids(value: string) {
  return new Set(value.split(/[,;|]/).map((part) => part.trim()).filter(Boolean))
}
function yes(value: string) {
  return ['true', 'yes', '1', 'available'].includes(value.trim().toLowerCase())
}
function overlaps(a: { day: string; start: number; end: number }, b: { day: string; start: number; end: number }) {
  return a.day === b.day && a.start < b.end && b.start < a.end
}

export function generateExamTimetable(
  studentRows: Row[],
  registrationRows: Row[],
  slotRows: Row[],
  hallRows: Row[],
  facultyRows: Row[],
): Exam[] {
  const studentIds = new Set<string>()
  for (const row of studentRows) {
    const id = text(row, 'studentid')
    if (!id || studentIds.has(id)) throw Error('Student IDs must be present and unique.')
    studentIds.add(id)
  }

  const examMap = new Map<string, Task>()
  for (const row of registrationRows) {
    const code = text(row, 'examid')
    const student = text(row, 'studentid')
    const subjectCode = text(row, 'subjectcode')
    const name = text(row, 'subjectname')
    const duration = Number(text(row, 'durationminutes'))
    const semester = Number(text(row, 'subjectsemester'))
    if (!code || !studentIds.has(student) || !subjectCode || !name || !Number.isFinite(duration) || duration <= 0)
      throw Error('Check student IDs, exam IDs, subjects and durations in Subject Registrations.')
    let task = examMap.get(code)
    if (!task) {
      task = {
        exam: {
          code,
          name,
          day: '',
          start: 0,
          room: '',
          teacher: '',
          group: code,
          type: text(row, 'examtype') || 'Regular',
          semester: Number.isFinite(semester) ? semester : 0,
          duration,
          students: [],
        },
        duration,
        studentIds: [],
      }
      examMap.set(code, task)
    } else if (task.exam.name !== name || task.duration !== duration) {
      throw Error(`Exam ${code} has inconsistent subject or duration details.`)
    }
    if (!task.studentIds.includes(student)) task.studentIds.push(student)
  }
  const tasks = [...examMap.values()]
  if (!tasks.length) throw Error('No subject registrations were found.')
  for (const task of tasks) task.exam.students = task.studentIds

  const slots: Slot[] = slotRows.flatMap((row) => {
    if (!yes(text(row, 'isavailable'))) return []
    const id = text(row, 'slotid')
    const day = text(row, 'date')
    const start = timeMinutes(text(row, 'starttime'))
    const end = timeMinutes(text(row, 'endtime'))
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(day) || start === null || end === null || end <= start)
      return []
    return [{ id, day, start, end }]
  }).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
  const halls: Hall[] = hallRows.map((row) => ({
    id: text(row, 'hallid'),
    name: text(row, 'hallname'),
    capacity: Number(text(row, 'capacity')),
    unavailable: ids(text(row, 'unavailableslotids')),
  })).filter((hall) => hall.id && hall.name && Number.isFinite(hall.capacity) && hall.capacity > 0)
  const faculty: Faculty[] = facultyRows.map((row) => ({
    id: text(row, 'facultyid'),
    name: text(row, 'fullname'),
    available: ids(text(row, 'availableslotids')),
    maxDuties: Number(text(row, 'maxduties')),
    maxPerDay: Number(text(row, 'maxdutiesperday')),
  })).filter((member) => member.id && member.name && Number.isFinite(member.maxDuties) && Number.isFinite(member.maxPerDay))
  if (!slots.length || !halls.length || !faculty.length)
    throw Error('The ZIP must include available slots, halls and faculty with their scheduling limits.')

  const candidates = new Map<Task, Slot[]>()
  for (const task of tasks) {
    const possible = slots.filter((slot) =>
      slot.end - slot.start >= task.duration &&
      halls.some((hall) => hall.capacity >= task.studentIds.length && !hall.unavailable.has(slot.id)) &&
      faculty.some((member) => member.available.has(slot.id) && member.maxDuties > 0 && member.maxPerDay > 0),
    )
    if (!possible.length)
      throw Error(`No slot, hall and faculty combination can fit ${task.exam.code}.`)
    candidates.set(task, possible)
  }

  const degree = new Map<Task, number>()
  for (const task of tasks) {
    degree.set(task, tasks.filter((other) => other !== task && task.studentIds.some((id) => other.studentIds.includes(id))).length)
  }
  tasks.sort((a, b) =>
    candidates.get(a)!.length - candidates.get(b)!.length ||
    degree.get(b)! - degree.get(a)! ||
    b.studentIds.length - a.studentIds.length ||
    a.exam.code.localeCompare(b.exam.code),
  )

  const placed: Placement[] = []
  const duties = new Map<string, number>()
  const dutiesByDay = new Map<string, number>()
  let visited = 0
  function assign(index: number): boolean {
    if (index === tasks.length) return true
    if (++visited > 100_000) return false
    const task = tasks[index]
    const availableSlots = [...candidates.get(task)!].sort((a, b) => {
      const loadA = placed.filter((p) => p.slot.day === a.day).length
      const loadB = placed.filter((p) => p.slot.day === b.day).length
      return loadA - loadB || a.day.localeCompare(b.day) || a.start - b.start
    })
    for (const slot of availableSlots) {
      const busyForStudents = placed.some((placement) =>
        overlaps(slot, placement.slot) && task.studentIds.some((id) => placement.taskStudentIds.includes(id)),
      )
      if (busyForStudents) continue
      const hallChoices = halls.filter((hall) =>
        hall.capacity >= task.studentIds.length &&
        !hall.unavailable.has(slot.id) &&
        !placed.some((placement) => placement.hall.id === hall.id && overlaps(slot, placement.slot)),
      ).sort((a, b) => a.capacity - b.capacity || a.id.localeCompare(b.id))
      const facultyChoices = faculty.filter((member) =>
        member.available.has(slot.id) &&
        (duties.get(member.id) ?? 0) < member.maxDuties &&
        (dutiesByDay.get(`${member.id}:${slot.day}`) ?? 0) < member.maxPerDay &&
        !placed.some((placement) => placement.faculty.id === member.id && overlaps(slot, placement.slot)),
      ).sort((a, b) => (duties.get(a.id) ?? 0) / a.maxDuties - (duties.get(b.id) ?? 0) / b.maxDuties || a.id.localeCompare(b.id))
      for (const hall of hallChoices) {
        for (const member of facultyChoices) {
          const placement: Placement = {
            exam: task.exam,
            slot,
            hall,
            faculty: member,
            taskStudentIds: task.studentIds,
          }
          placed.push(placement)
          duties.set(member.id, (duties.get(member.id) ?? 0) + 1)
          const dayKey = `${member.id}:${slot.day}`
          dutiesByDay.set(dayKey, (dutiesByDay.get(dayKey) ?? 0) + 1)
          if (assign(index + 1)) return true
          placed.pop()
          duties.set(member.id, duties.get(member.id)! - 1)
          dutiesByDay.set(dayKey, dutiesByDay.get(dayKey)! - 1)
        }
      }
    }
    return false
  }

  if (!assign(0))
    throw Error('Could not create a conflict-free timetable. Check slot availability, hall capacities and faculty duty limits.')

  return placed.map(({ exam, slot, hall, faculty: member }) => ({
    ...exam,
    day: slot.day,
    start: slot.start,
    room: hall.name,
    teacher: member.name,
    slotId: slot.id,
    hallId: hall.id,
    facultyId: member.id,
  })).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.code.localeCompare(b.code))
}
