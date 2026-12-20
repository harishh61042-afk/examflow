import {useDeferredValue} from 'react'
import {ChevronLeft,ChevronRight,ArrowUpRight,TriangleAlert,ArrowRight,CheckCheck,Clock3} from 'lucide-react'
import {clock,conflictLabels,dateOf,format,ordered,initials,resources,shift,type Conflict,type Exam} from './model'
import {Link,useLocation,useNavigate} from 'react-router-dom'

export type ScheduleProps = {
  issues?:Conflict[]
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
  dates = false,issues=[],
}: {
  exams: Exam[]
  open: (e: Exam) => void
  fullTime: boolean
  dates?: boolean;issues?:Conflict[]
}) {
  const flagged=new Set(issues.flatMap(i=>[i.a.code,i.b.code]))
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
        <button className={flagged.has(e.code)?"exam-row flagged":"exam-row"} key={e.code} onClick={() => open(e)}>
          {dates && <span className="exam-date">{e.day?format(e.day,{day:'numeric',month:'short',year:'numeric'}):'Unscheduled'}</span>}
          <span className="exam-time">
            <strong>{e.day?clock(e.start, fullTime):'Set time'}</strong>
            {e.day&&<small>{clock(e.start + (e.duration ?? 120), fullTime)}</small>}
          </span>
          <span className="subject">
            <strong>{e.name}</strong>
            <small>
              {e.code} {e.semester>0&&' · Sem '+e.semester} <em className={e.type.toLowerCase()==='backlog'?'warn':''}>{e.type}</em>
                {flagged.has(e.code)&&<b className="bad"> Conflict detected</b>}
            </small>
          </span>
          <span className="room">{e.room||"Hall unassigned"}</span>
          <span className="person">
            <span className="initials" aria-hidden="true">
              {initials(e.teacher)}
            </span>
            {e.teacher||"Invigilator unassigned"}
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
  overview = false,issues,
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
      <ExamList issues={issues} exams={exams.filter((e) => e.day === day)} open={open} fullTime={fullTime} />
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
  const {state}=useLocation()
  const navigate=useNavigate()
  const params=new URLSearchParams(state?.filters)
  function setParams(filters:URLSearchParams|Record<string,string>){
    navigate('/timetable',{replace:true,state:{filters:new URLSearchParams(filters).toString()},preventScrollReset:true})
  }
  function update(field:string,value:string){
    const next=new URLSearchParams(params)
    if(value)next.set(field,value);else next.delete(field)
    setParams(next)
  }
  const view=params.get('view')==='Calendar'?'Calendar':'List'
  const search=params.get('q')??'',room=params.get('room')??'',type=params.get('type')??'',semester=params.get('semester')??''
  const query=useDeferredValue(search.trim().toLowerCase())
  const exams = props.exams.filter(
    (e) =>
      (room === '' || String(e.room) === room) &&
      (!type || type === e.type) &&
      (!semester || String(e.semester) === semester) &&
      [e.name, e.code, e.teacher, e.day,e.room]
        .join(' ')
        .toLowerCase()
        .includes(query),
  )
  return (
    <>
      <div className="toolbar card filters">
        <div className="switch">
          {['List', 'Calendar'].map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => update('view',v)}>
              {v}
            </button>
          ))}
        </div>
        <label className="filter-search">
          Search timetable
          <input
            type="search"
            aria-label="Search timetable" placeholder="Subject, code or invigilator"
            value={search}
            onChange={(e) => update('q',e.target.value)}
          />
        </label>
        <label>Hall<select aria-label="Filter hall" value={room} onChange={(e) => update('room',e.target.value)}>
          <option value="">All halls</option>
          {resources(props.exams,"room").filter(Boolean).map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select></label>
        <label>Exam type<select aria-label="Filter type" value={type} onChange={(e) => update('type',e.target.value)}>
          <option value="">All types</option>
          {Array.from(new Set(props.exams.map((e) => e.type))).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select></label>
        <label>Semester<select
          aria-label="Filter semester"
          value={semester}
          onChange={(e) => update('semester',e.target.value)}
        >
          <option value="">All semesters</option>
          {Array.from(new Set(props.exams.map((e) => e.semester)))
            .filter(Boolean).sort((a,b)=>a-b)
            .map((t) => (
              <option key={t} value={t}>
                Sem {t}
              </option>
            ))}
        </select></label>
      </div>
      <div className="between result-count">
        <p role="status">{exams.length} of {props.exams.length} sessions · IST</p>
        {(search||room||type||semester)&&<button className="btn ghost" onClick={()=>setParams(view==='Calendar'?{view}:{})}>Clear filters</button>}
      </div>
      {!exams.length?<p className="card empty">No examinations match your filters. Change your search or clear the filters.</p>:view === 'Calendar' ? (
        <>
        {exams.some(e=>!e.day)&&<p className="warn">Unscheduled exams appear in the list view.</p>}
        <Schedule {...props} exams={exams} />
      </>
      ) : (
        <section className="card">
          <h2 className="flex items-center gap-2 mb-4">
            <Clock3 size={19} /> Sessions
          </h2>
          <ExamList issues={props.issues} dates exams={exams} open={props.open} fullTime={props.fullTime} />
        </section>
      )}
    </>
  )
}
