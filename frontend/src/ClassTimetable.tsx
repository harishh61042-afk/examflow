import { type ClassTimetable as ClassTimetableData } from './model'

export default function ClassTimetable({ timetable }: { timetable?: ClassTimetableData }) {
  if (!timetable?.assignments.length) {
    return (
      <section className="card">
        <h2>Class timetable</h2>
        <p className="my-3">Import an Excel workbook with Students and Class Teachers sheets to create it.</p>
      </section>
    )
  }

  const rollsByClass = new Map<string, string[]>()
  for (const student of timetable.students) {
    const rolls = rollsByClass.get(student.classNumber) ?? []
    rolls.push(student.rollNumber)
    rollsByClass.set(student.classNumber, rolls)
  }

  return (
    <section className="card">
      <h2 className="mb-4">Class timetable</h2>
      <div className="table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              <th>Class Number</th>
              <th>Teacher Name</th>
              <th>Student Roll Numbers</th>
            </tr>
          </thead>
          <tbody>
            {timetable.assignments.map(({ classNumber, teacherName }, index) => (
              <tr key={`${classNumber}-${teacherName}-${index}`}>
                <td>{classNumber}</td>
                <td>{teacherName}</td>
                <td>{(rollsByClass.get(classNumber) ?? []).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
