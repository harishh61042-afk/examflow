import { clock, format, ordered, type Exam } from './model'

export default function ExamTimetable({ exams }: { exams: Exam[] }) {
  return (
    <section className="card">
      <h2 className="mb-4">Exam timetable</h2>
      <div className="table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Exam</th>
              <th>Hall</th>
              <th>Invigilator</th>
              <th>Student Roll Numbers</th>
            </tr>
          </thead>
          <tbody>
            {ordered(exams).map((exam) => (
              <tr key={exam.code}>
                <td>{format(exam.day, { year: 'numeric', month: 'short', day: 'numeric' })}</td>
                <td>{clock(exam.start, true)}–{clock(exam.start + (exam.duration ?? 120), true)}</td>
                <td>{exam.name}</td>
                <td>{exam.room}</td>
                <td>{exam.teacher}</td>
                <td>{(exam.students ?? []).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
