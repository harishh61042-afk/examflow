import { useState } from 'react'
import { Link, useParams,useLocation,useNavigate } from 'react-router-dom'
import { Download, Printer, Play, ChevronRight } from 'lucide-react'

import {DataTable,impact,Status} from './UI'
import Papa from 'papaparse'
import { CopyButton } from './Info'
import { ExamList, type ScheduleProps } from './Dashboard'
import {
  affected,
  clock,
  clashKinds, format,
  ordered,
  initials,
  times,
  type Cycle,
  type Exam,
  type Restriction,
} from './model'

export function Resources({ exams, open, fullTime }: ScheduleProps) {
  const { tab = 'halls' } = useParams()
  const {state,pathname}=useLocation()
  const navigate=useNavigate()
  const focus=state?.resource as string|undefined
  const search:string=state?.search??''
  const field=tab==='halls'?'room':tab==='faculty'?'teacher':'group'
  const assignments=new Map<string,Exam[]>()
  for(const exam of exams){
    const name=exam[field]||'Unassigned'
    const list=assignments.get(name)??[]
    list.push(exam)
    assignments.set(name,list)
  }
  const items=[...assignments.keys()].filter(name=>name.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
  return (
    <>
      <div className="toolbar">
        <div className="switch">
          {['halls', 'faculty', 'groups'].map((t) => (
            <Link
              key={t}
              className={t === tab ? 'selected' : ''}
              to={'/resources/' + t}
              aria-current={t===tab?'page':undefined}
            >
              {t === 'faculty' ? 'Invigilators' : t === 'halls' ? 'Exam halls' : 'Groups'}
            </Link>
          ))}
        </div>
        {!focus&&<label className="filter-search">Search resources<input type="search" placeholder="Find by name" value={search} onChange={e=>navigate(pathname,{replace:true,state:{search:e.target.value}})}/></label>}
      </div>
      {focus && assignments.has(focus) ? (
        <section className="card">
          <div className="between mb-6">
            <h2>{focus}</h2>
            <button className="btn neutral" onClick={()=>navigate(-1)}>
              Back to resources
            </button>
          </div>
          <ExamList dates exams={assignments.get(focus)!} open={open} fullTime={fullTime} />
        </section>
      ) : (
        <>
          <p className="mb-4" role="status">{items.length} of {assignments.size} resources</p>
          {!items.length&&<div className="card"><p>No matching resources.</p><button className="btn ghost" onClick={()=>navigate(pathname,{replace:true})}>Clear search</button></div>}
          <section className="resources">
          {items.map((name) => (
            <button key={name} className="card between" onClick={()=>navigate(pathname,{state:{resource:name,search}})}>
              <div className="flex items-center gap-3">
                {tab === 'faculty' && (
                  <span className="initials" aria-hidden="true">
                    {initials(name)}
                  </span>
                )}
                <div>
                  <h3>{name}</h3>
                  <p>
                {assignments.get(name)!.length} assigned sessions
                  </p>
                </div>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
        </section></>
      )}
    </>
  )
}
export function Simulation({
  exams,
  run,
  open,
  fullTime,
}: ScheduleProps & { run: (r: Restriction) => void }) {
  const [kind, setKind] = useState<Restriction['kind']>('day'),
    [date, setDate] = useState(exams[0]?.day || new Date().toISOString().slice(0, 10)),
    [value, setValue] = useState('')
  const options =
    kind === 'paper'
      ? exams.map((e) => [e.code, e.code+' · '+e.name])
      : Array.from(new Set(exams.map((e) => kind === 'teacher' ? e.teacher : e.room))).sort().map((n) => [n, n])
  const rule = { kind, day: date, value: value || options[0]?.[0] || '' }
  const list = exams.filter((e) => affected(e, rule))
  return (
    <section className="card">
      <h2>Test a schedule change</h2>
      <p className="my-3">
        Preview the impact before changing the timetable. Exams keep their assigned halls and
        invigilators.
      </p>
      <div className="toolbar my-6">
        <label>Scenario<select
          aria-label="Change"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Restriction['kind'])
            setValue('')
          }}
        >
          <option value="day">Close a date</option>
          <option value="paper">Postpone an exam</option>
          <option value="room">Close a hall</option>
          <option value="teacher">Invigilator unavailable</option>
        </select></label>
        {kind !== 'paper' && (
          <label>Affected date<input
            aria-label="Affected date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          /></label>
        )}
        {kind !== 'day' && (
          <label>{kind==="paper"?"Exam":kind==="teacher"?"Invigilator":"Hall"}<select
            aria-label="Affected resource"
            value={rule.value}
            onChange={(e) => setValue(e.target.value)}
          >
            {options.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select></label>
        )}
        <button className="btn primary" disabled={!list.length} onClick={() => run(rule)}>
          <Play size={15} />
          Run simulation
        </button>
      </div>
      <h3 className="my-4">
        Directly affected exams
      </h3>
      {list.length?<><p role="status">{impact(list)}</p><ExamList dates exams={list} open={open} fullTime={fullTime} /></>:<p role="status">No exams match this scenario. Choose a scheduled date or another resource.</p>}
    </section>
  )
}
export function ExamEditor({
  exam,dirty,server,
  save,
  exams,
  fullTime,
}: {
  exam: Exam;dirty:(value:boolean)=>void;server:boolean
  save: (e: Exam) => void
  exams: Exam[]
  fullTime: boolean
}) {
  const [e, set] = useState(exam)
  const conflict=e.day&&exams.find(x=>x.code!==e.code&&clashKinds(x,e).length)
  const [invalid,mark]=useState('')
  function change(next:Exam){
    mark('')
    set(next)
    dirty(next.day!==exam.day||next.start!==exam.start||next.room!==exam.room||next.teacher!==exam.teacher)
  }
  return (
    <form noValidate
      onSubmit={(ev) => {
        ev.preventDefault()
        const field=['day','room','teacher'].find(key=>!e[key as 'day'|'room'|'teacher'].trim())
        if(field){mark(field);ev.currentTarget.querySelector<HTMLInputElement>('[name="'+field+'"]')?.focus();return}
        if(!conflict)save(e)
      }}
    >
      <p>
        {exam.code} {exam.semester>0&&' · Sem '+exam.semester} · {exam.type} · Group {exam.group}
      </p>
      <p>All fields are required. Times are in IST.</p>
      {server&&<p className="warn">Saving a local draft clears the link to server validation, alternatives and approval for this cycle.</p>}
      <div className="fields">
        <label>
          Date
          <input
            type="date" name="day" aria-invalid={invalid==='day'}
            required
            value={e.day}
            onChange={(ev) => change({ ...e, day: ev.target.value })}
          />{invalid==='day'&&<span role="alert">Choose an examination date.</span>}
        </label>
        <label>
          Start time
          <select required value={e.start} onChange={(ev) => change({ ...e, start: Number(ev.target.value) })}>
            {(times.includes(e.start)?times:[e.start,...times]).map((t) => (
              <option key={t} value={t}>
                {clock(t, fullTime)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hall
          <input name="room" aria-invalid={invalid==='room'} required value={e.room} onChange={(ev) => change({ ...e, room: ev.target.value })} />{invalid==='room'&&<span role="alert">Enter a hall.</span>}
        </label>
        <label>
          Invigilator
          <input name="teacher" aria-invalid={invalid==='teacher'} required value={e.teacher} onChange={(ev) => change({ ...e, teacher: ev.target.value })} />{invalid==='teacher'&&<span role="alert">Enter an invigilator.</span>}
        </label>
      </div>
      <p className="mb-5" role="status">
        {!e.day
          ? 'Choose a date.'
          : conflict
            ? 'Overlap with '+conflict.code+'. Change the time or assignment to continue.'
            : 'No overlaps for this exam.'}
      </p>
      <button className="btn primary" disabled={!!conflict}>
        Save draft
      </button>
    </form>
  )
}

function rows(exams: Exam[]) {
  return ordered(exams).map((e) => ({
    code: e.code,
    subject: e.name,
    date: e.day,
    start: clock(e.start, true),
    hall: e.room,
    invigilator: e.teacher,
    group: e.group,
    semester: e.semester,
    type: e.type,
  }))
}
function download(filename: string, data: object[]) {
  const url = URL.createObjectURL(
    new Blob([Papa.unparse(data, { escapeFormulae: true })], { type: 'text/csv;charset=utf-8;' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = filename + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function downloadTimetable(cycle: Cycle) {
  const name = (cycle.name || 'Current cycle').replace(/[\\/:*?"<>|]+/g, '-').trim()
  if (cycle.exams.length) {
    download(`${name} exam timetable`, rows(cycle.exams).map((row) => ({
      ...row,
      students: cycle.exams.find((exam) => exam.code === row.code)?.students?.join(', ') ?? '',
    })))
    return
  }
  const timetable = cycle.classTimetable
  if (!timetable?.assignments.length) return
  const rollsByClass = new Map<string, string[]>()
  for (const student of timetable.students) {
    const rolls = rollsByClass.get(student.classNumber) ?? []
    rolls.push(student.rollNumber)
    rollsByClass.set(student.classNumber, rolls)
  }
  download(`${name} class timetable`, timetable.assignments.map(({ classNumber, teacherName }) => ({
    classNumber,
    teacherName,
    studentRollNumbers: (rollsByClass.get(classNumber) ?? []).join(', '),
  })))
}
export function Reports({ cycle,fullTime,notify }: { cycle: Cycle;fullTime:boolean;notify:(s:string)=>void }) {
  const [report, setReport] = useState('Master timetable')
  const status = cycle.published ? 'Published' : 'Draft'
  const list = rows(cycle.exams)
  if (report === 'Invigilation roster')
    list.sort((a, b) => a.invigilator.localeCompare(b.invigilator))
  if (report === 'Hall schedule') list.sort((a, b) => a.hall.localeCompare(b.hall))
  const data = list.map((row) => ({ ...row, cycle: cycle.name || 'Current cycle', status }))
  const headers = ['Date', 'Time', 'Code', 'Subject', 'Hall', 'Invigilator', 'Group']
  return (
    <section className="card">
      <div className="toolbar">
        <label>Report<select aria-label="Report" value={report} onChange={(e) => setReport(e.target.value)}>
          {['Master timetable', 'Invigilation roster', 'Hall schedule'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select></label>
        <button className="btn neutral" onClick={() => window.print()}>
          <Printer size={16} />
          Print / PDF
        </button>
        <button className="btn primary" onClick={() => {download(report + ' - ' + status, data);notify(report+' CSV download started.')}}>
          <Download size={16} />
          Export CSV
        </button>
        <CopyButton
          label="Copy report"
          text={Papa.unparse(data, { delimiter: '\t', escapeFormulae: true })}
        />
      </div>
      <h2 className="mb-4">
        {report} · {cycle.name} · {status}
      </h2>
      <Status>{data.length} sessions · IST</Status>
      <DataTable label={report} headers={headers} rows={data.map(r=>{
        const [h,m]=r.start.split(':').map(Number)
        return [r.date?format(r.date,{year:'numeric',month:'short',day:'numeric'}):'Unscheduled',r.date?clock(60*h+m,fullTime):'—',r.code,r.subject,r.hall||'Unassigned',r.invigilator||'Unassigned',r.group]
      })}/>
    </section>
  )
}
