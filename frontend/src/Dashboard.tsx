import {useState} from 'react'
import {ChevronLeft,ChevronRight,ArrowUpRight,TriangleAlert,ArrowRight,CheckCheck,Clock3} from 'lucide-react'
import {clock,conflictLabels,dateOf,format,ordered,initials,resources,shift,type Conflict,type Exam} from './model'
import {Link} from 'react-router-dom'

export type ScheduleProps = {
  exams: Exam[]
  day: string
  setDay: (d: string) => void
  open: (e: Exam) => void
  fullTime: boolean
}
export function ExamList({
  exams,
  open,
  fullTime,
  dates = false,
}: {
  exams: Exam[]
  open: (e: Exam) => void
  fullTime: boolean
  dates?: boolean
}) {
  return (
    <div className={'exam-list ' + (dates ? 'dated' : '')}>
      <div className="exam-row headings">
        {dates && <span>Date</span>}
        <span>Time</span>
        <span>Subject</span>
        <span>Hall</span>
        <span>Invigilator</span>
      </div>
      {ordered(exams).map((e) => (
        <button className="exam-row" key={e.code} onClick={() => open(e)}>
          {dates && <span className="exam-date">{format(e.day)}</span>}
          <span className="exam-time">
            <strong>{clock(e.start, fullTime)}</strong>
            <small>{clock(e.start + (e.duration ?? 120), fullTime)}</small>
          </span>
          <span className="subject">
            <strong>{e.name}</strong>
            <small>
              {e.code} <em>·</em> Sem {e.semester}
            </small>
          </span>
          <span className="room">{e.room}</span>
          <span className="person">
            <span className="initials" aria-hidden="true">
              {initials(e.teacher)}
            </span>
            {e.teacher}
          </span>
          <ChevronRight className="go" size={16} />
        </button>
      ))}
      {!exams.length && <p className="empty">No exams to show.</p>}
    </div>
  )
}

export function Schedule({
  exams,
  day,
  setDay,
  open,
  fullTime,
  overview = false,
}: { overview?: boolean } & ScheduleProps) {
  const monday = shift(day, -((dateOf(day).getDay() + 6) % 7))
  return (
    <section className="card schedule">
      <div className="between schedule-top">
        <h2>Exam schedule</h2>
        <div className="flex items-center gap-2">
          <span className="month">{format(day, { month: 'long', year: 'numeric' })}</span>
          <button
            className="round outline"
            aria-label="Previous week"
            onClick={() => setDay(shift(day, -7))}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="round outline"
            aria-label="Next week"
            onClick={() => setDay(shift(day, 7))}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="week">
        {Array.from({ length: 7 }, (_, i) => {
          const d = shift(monday, i),
            scheduled = exams.some((e) => e.day === d)
          return (
            <button
              key={d}
              aria-pressed={d === day}
              title={format(d) + (scheduled ? ' · Exams scheduled' : '')}
              onClick={() => setDay(d)}
            >
              <span>{format(d, { weekday: 'short' })}</span>
              <b>{dateOf(d).getDate()}</b>
              <span className="sr-only">
                {format(d, { month: 'long', year: 'numeric' })}{scheduled ? ' · Exams scheduled' : ''}
              </span>
              <i className={scheduled ? 'has' : ''} />
            </button>
          )
        })}
      </div>
      <ExamList exams={exams.filter((e) => e.day === day)} open={open} fullTime={fullTime} />
      {overview && (
        <Link to="/timetable" className="link-bottom">
          View full timetable <ArrowUpRight size={16} />
        </Link>
      )}
    </section>
  )
}


export function Dashboard(props:ScheduleProps & {issues:Conflict[];review:()=>void}){
 const {issues,review}=props
 return <div className="dashboard"><Schedule {...props} overview/>
 <section className="card dark conflict">
   <h2 className="inline-actions">{issues.length?<TriangleAlert size={20}/>:<CheckCheck size={20}/>}Schedule checks</h2>
   {issues.length?<div className="conflicts">{issues.slice(0,3).map(({kind,a,b})=>
     <div className="between" key={JSON.stringify([kind,a.code,b.code])}><div><strong>{conflictLabels[kind]}</strong><br/>{a.code} &amp; {b.code} · {format(a.day)}</div></div>)}</div>
     :<p className="my-5" style={{color:'inherit'}}>No overlapping sessions found for the assigned groups, halls or invigilators.</p>}
   {issues.length>0&&<button onClick={review} className="btn yellow w-full">Review conflicts<ArrowRight size={16}/></button>}
 </section></div>
}

export function Timetable(props: ScheduleProps) {
  const [view, setView] = useState('List'),
    [search, setSearch] = useState(''),
    [room, setRoom] = useState(''),
    [type, setType] = useState(''),
    [semester, setSemester] = useState('')
  const exams = props.exams.filter(
    (e) =>
      (room === '' || String(e.room) === room) &&
      (!type || type === e.type) &&
      (!semester || String(e.semester) === semester) &&
      [e.name, e.code, e.teacher, e.day]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  return (
    <>
      <div className="toolbar">
        <div className="switch">
          {['List', 'Calendar'].map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
              {v}
            </button>
          ))}
        </div>
        <label className="filter-search">
          Find a subject, code or invigilator
          <input
            type="search"
            aria-label="Search timetable"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select aria-label="Filter hall" value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="">All halls</option>
          {resources(props.exams,"room").map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <select aria-label="Filter type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {Array.from(new Set(props.exams.map((e) => e.type))).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Filter semester"
          value={semester}
          onChange={(e) => setSemester(e.target.value)}
        >
          <option value="">All semesters</option>
          {Array.from(new Set(props.exams.map((e) => e.semester)))
            .sort()
            .map((t) => (
              <option key={t} value={t}>
                Sem {t}
              </option>
            ))}
        </select>
      </div>
      {view === 'Calendar' ? (
        <Schedule {...props} exams={exams} />
      ) : (
        <section className="card">
          <h2 className="flex items-center gap-2 mb-4">
            <Clock3 size={19} /> Sessions
          </h2>
          <ExamList dates exams={exams} open={props.open} fullTime={props.fullTime} />
        </section>
      )}
    </>
  )
}
