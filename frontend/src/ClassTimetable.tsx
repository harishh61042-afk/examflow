import { useState } from 'react'
import {BookOpen, CalendarCheck2, Check, FileSpreadsheet, GraduationCap, Upload, Users, School} from 'lucide-react'
import {Link} from 'react-router-dom'
import {type ClassTimetable as ClassTimetableData} from './model'
import {DataTable,Metrics} from './UI'

function CalendarArt(){
  return <div className="calendar-art" aria-hidden="true">
    <div className="calendar-page"><div className="calendar-bar"><i/><i/></div>
      <div className="calendar-grid">{Array.from({length:28},(_,i)=><i key={i}/>)}</div>
      <span><Check size={30} strokeWidth={3}/></span>
    </div>
  </div>
}
export function Empty({path,onImport,hasClass}:{path:string;onImport:()=>void;hasClass:boolean}){
  const home=path==='/'
  const title=path.startsWith('/resources')?'No exam assignments yet':path==='/reports'?'No exam reports yet':path==='/what-if'?'Start with an exam schedule':'No exams scheduled'
  return <section className="card welcome">
    <div className="intro">
      <div>
        <h2>{home?'Create your first timetable':title}</h2>
        <p>{home?'Import Excel workbooks to match students with class teachers or generate an exam schedule and check it for conflicts.':hasClass?'This cycle contains a class timetable. Exam tools need subject registrations and exam data. Importing a new draft will replace the class timetable.':'Import subject registrations and available resources to generate an exam timetable for this cycle.'}</p>
        <div className="inline-actions">
          {!hasClass&&<button className="btn primary" onClick={onImport}><Upload size={17}/>Import data</button>}
          {hasClass?<Link className="btn neutral" to="/">View class timetable</Link>:<Link className="btn ghost" to="/help">Import help</Link>}
        </div>
      </div>
      <CalendarArt/>
    </div>
    <div className="guide">
      <h3><FileSpreadsheet size={18}/>Prepare your workbooks</h3>
      <div>
        {home&&<article><span><BookOpen size={20}/></span><div><h3>Class timetable</h3><p>Include a Students sheet with roll and class numbers, and a Class Teachers sheet with class numbers and teacher names.</p></div></article>}
        <article><span><CalendarCheck2 size={20}/></span><div><h3>Exam data</h3><p>Start with subject registrations. Include students, exam halls, faculty and time slots for a complete schedule.</p></div></article>
      </div>
    </div>
  </section>
}

export default function ClassTimetable({ timetable }: { timetable?: ClassTimetableData }) {
  const [term,setTerm]=useState('')
  if (!timetable?.assignments.length) return null
  const rollsByClass = new Map<string, string[]>()
  for (const student of timetable.students) {
    const rolls = rollsByClass.get(student.classNumber) ?? []
    rolls.push(student.rollNumber)
    rollsByClass.set(student.classNumber, rolls)
  }
  const rows=timetable.assignments.map(({classNumber,teacherName})=>[classNumber,teacherName,(rollsByClass.get(classNumber)??[]).join(', ')||'—']).filter(cells=>cells.join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  return <>
    <Metrics items={[[School,'Classes',new Set(timetable.assignments.map(a=>a.classNumber)).size],[GraduationCap,'Students',timetable.students.length],[Users,'Teacher names',new Set(timetable.assignments.map(a=>a.teacherName)).size]]}/>
    <section className="card">
      <div className="between mb-4"><h2>Class timetable</h2><label>Find a class, teacher or roll number<input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label></div>
      <p role="status">{rows.length} of {timetable.assignments.length} assignments</p>
      {rows.length?<DataTable label="Class timetable" headers={['Class number','Teacher name','Student roll numbers']} rows={rows} className="classes"/>:<button className="btn ghost" onClick={()=>setTerm('')}>No matches · Clear search</button>}
    </section>
  </>
}
