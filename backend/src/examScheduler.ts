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
  return !['false', 'no', '0', 'unavailable', 'n'].includes(value.trim().toLowerCase())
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
  const examMap = new Map<string, Task>()
  for (const row of registrationRows) {
    const subjectCode = text(row, 'subjectcode')
    const rawName = text(row, 'subjectname')
    const code = text(row, 'examid') || subjectCode || rawName
    const student = text(row, 'studentid') || text(row, 'studentrollnumber') || text(row, 'rollnumber') || text(row, 'rollno')
    const name = rawName || subjectCode || code
    const rawDuration = Number(text(row, 'durationminutes'))
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0
    const semester = Number(text(row, 'subjectsemester'))
    if (!code || !name) continue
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
          semester: text(row, 'subjectsemester') && Number.isFinite(semester) ? semester : 0,
          duration: duration || undefined,
          students: [],
        },
        duration,
        studentIds: [],
      }
      examMap.set(code, task)
    } else {
      if ((!task.exam.name || task.exam.name === task.exam.code) && rawName) task.exam.name = rawName
      if (!task.duration && duration) {
        task.duration = duration
        task.exam.duration = duration
      }
    }
    if (student && !task.studentIds.includes(student)) task.studentIds.push(student)
  }
  const tasks = [...examMap.values()]
  if (!tasks.length) throw Error('No exam or subject rows were found in the imported workbooks.')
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
    id: text(row, 'hallid') || text(row, 'hallname'),
    name: text(row, 'hallname') || text(row, 'hallid'),
    capacity: text(row, 'capacity') ? (Number(text(row, 'capacity')) > 0 ? Number(text(row, 'capacity')) : 0) : Number.POSITIVE_INFINITY,
    unavailable: ids(text(row, 'unavailableslotids')),
  })).filter((hall) => hall.id || hall.name)
  const faculty: Faculty[] = facultyRows.map((row) => ({
    id: text(row, 'facultyid') || text(row, 'fullname'),
    name: text(row, 'fullname'),
    available: ids(text(row, 'availableslotids')),
    maxDuties: text(row, 'maxduties') ? Math.max(0, Number(text(row, 'maxduties')) || 0) : Number.POSITIVE_INFINITY,
    maxPerDay: text(row, 'maxdutiesperday') ? Math.max(0, Number(text(row, 'maxdutiesperday')) || 0) : Number.POSITIVE_INFINITY,
  })).filter((member) => member.id || member.name)

  const candidates = new Map<Task, Slot[]>()
  for (const task of tasks) {
    candidates.set(task, slots.filter((slot) => !task.duration || slot.end - slot.start >= task.duration))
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
  const emptyHall: Hall = { id: '', name: '', capacity: Number.POSITIVE_INFINITY, unavailable: new Set() }

  function roomPlan(task: Task, slot: Slot): Placement[] {
    const availableHalls = halls
      .filter((hall) => hall.capacity > 0 && !hall.unavailable.has(slot.id) && !placed.some((p) => p.hall.id === hall.id && overlaps(slot, p.slot)))
      .sort((a, b) => b.capacity - a.capacity || a.id.localeCompare(b.id))
    const hallChoices = availableHalls.length ? availableHalls : [emptyHall]
    const remaining = [...task.studentIds]
    const plan: Placement[] = []
    for (const hall of hallChoices) {
      if (!remaining.length && plan.length) break
      const facultyChoices = faculty.filter((member) => {
        const onSlot = !member.available.size || member.available.has(slot.id)
        const alreadyOnPlan = plan.some((p) => p.faculty.id && p.faculty.id === member.id)
        const usedDuties = (duties.get(member.id) ?? 0) + plan.filter((p) => p.faculty.id === member.id).length
        const usedToday = (dutiesByDay.get(`${member.id}:${slot.day}`) ?? 0) + plan.filter((p) => p.faculty.id === member.id).length
        const alreadyBusy = placed.some((p) => p.faculty.id && p.faculty.id === member.id && overlaps(slot, p.slot))
        return onSlot && !alreadyOnPlan && !alreadyBusy && usedDuties < member.maxDuties && usedToday < member.maxPerDay
      }).sort((a, b) => (duties.get(a.id) ?? 0) / a.maxDuties - (duties.get(b.id) ?? 0) / b.maxDuties || a.id.localeCompare(b.id))
      const member = facultyChoices[0] ?? { id: '', name: '', available: new Set<string>(), maxDuties: Number.POSITIVE_INFINITY, maxPerDay: Number.POSITIVE_INFINITY }
      const capacity = Number.isFinite(hall.capacity) ? Math.max(0, Math.floor(hall.capacity)) : remaining.length
      const students = remaining.splice(0, capacity)
      plan.push({ exam: task.exam, slot, hall, faculty: member, taskStudentIds: students })
    }
    if (remaining.length) {
      plan.push({ exam: task.exam, slot, hall: emptyHall, faculty: { id: '', name: '', available: new Set(), maxDuties: Number.POSITIVE_INFINITY, maxPerDay: Number.POSITIVE_INFINITY }, taskStudentIds: remaining })
    }
    return plan
  }

  function addPlan(plan: Placement[]) {
    for (const placement of plan) {
      placed.push(placement)
      if (!placement.faculty.id) continue
      duties.set(placement.faculty.id, (duties.get(placement.faculty.id) ?? 0) + 1)
      const dayKey = `${placement.faculty.id}:${placement.slot.day}`
      dutiesByDay.set(dayKey, (dutiesByDay.get(dayKey) ?? 0) + 1)
    }
  }

  function overlapsPlaced(task: Task, slot: Slot) {
    return placed.some((placement) =>
      overlaps(slot, placement.slot) && task.studentIds.some((id) => placement.taskStudentIds.includes(id)),
    )
  }

  function saturation(task: Task, assigned: Set<string>) {
    const neighboringCodes = new Set(tasks
      .filter((other) => assigned.has(other.exam.code) && task !== other && task.studentIds.some((id) => other.studentIds.includes(id)))
      .map((other) => other.exam.code))
    return new Set(placed.filter((placement) => neighboringCodes.has(placement.exam.code) && placement.slot.id).map((placement) => placement.slot.id)).size
  }

  function chooseNext(pending: Task[]) {
    const assigned = new Set(placed.map((placement) => placement.exam.code))
    return [...pending].sort((a, b) =>
      saturation(b, assigned) - saturation(a, assigned) ||
      degree.get(b)! - degree.get(a)! ||
      (candidates.get(a)?.length ?? 0) - (candidates.get(b)?.length ?? 0) ||
      b.studentIds.length - a.studentIds.length ||
      a.exam.code.localeCompare(b.exam.code),
    )[0]
  }

  function orderedSlots(task: Task) {
    return [...(candidates.get(task) ?? [])].sort((a, b) => {
      const slotLoadA = placed.filter((p) => p.slot.id === a.id).length
      const slotLoadB = placed.filter((p) => p.slot.id === b.id).length
      const dayLoadA = placed.filter((p) => p.slot.day === a.day).length
      const dayLoadB = placed.filter((p) => p.slot.day === b.day).length
      return slotLoadA - slotLoadB || dayLoadA - dayLoadB || a.day.localeCompare(b.day) || a.start - b.start
    })
  }

  const pending = [...tasks]
  while (pending.length) {
    const task = chooseNext(pending)
    const possible = orderedSlots(task)
    const slot = possible.find((candidate) => !overlapsPlaced(task, candidate)) ?? possible.sort((a, b) => {
      const overlapCount = (candidate: Slot) => new Set(placed
        .filter((placement) => overlaps(candidate, placement.slot))
        .flatMap((placement) => task.studentIds.filter((id) => placement.taskStudentIds.includes(id))),
      ).size
      return overlapCount(a) - overlapCount(b) || a.day.localeCompare(b.day) || a.start - b.start
    })[0]
    if (slot) {
      addPlan(roomPlan(task, slot))
    } else {
      const unscheduled: Slot = { id: '', day: '', start: 0, end: 0 }
      placed.push({ exam: task.exam, slot: unscheduled, hall: emptyHall, faculty: { id: '', name: '', available: new Set(), maxDuties: Number.POSITIVE_INFINITY, maxPerDay: Number.POSITIVE_INFINITY }, taskStudentIds: task.studentIds })
    }
    pending.splice(pending.indexOf(task), 1)
  }

  const roomIndex = new Map<string, number>()
  return placed.map(({ exam, slot, hall, faculty: member, taskStudentIds }) => {
    const key = `${exam.code}:${slot.id}`
    const index = roomIndex.get(key) ?? 0
    roomIndex.set(key, index + 1)
    const roomCount = placed.filter((placement) => placement.exam.code === exam.code && placement.slot.id === slot.id).length
    return {
      ...exam,
      code: roomCount > 1 ? `${exam.code}-${index + 1}` : exam.code,
      group: exam.group,
      day: slot.day,
      start: slot.start,
      room: hall.name,
      teacher: member.name,
      students: taskStudentIds,
      duration: exam.duration,
      slotId: slot.id || undefined,
      hallId: hall.id || undefined,
      facultyId: member.id || undefined,
    }
  }).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.code.localeCompare(b.code))
}
