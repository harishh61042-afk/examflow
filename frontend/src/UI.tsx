import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {CheckCircle2, CircleDashed, Clock3, TriangleAlert, X, type LucideIcon} from 'lucide-react'
import {clock,format,type Exam} from './model'

export function Modal({ close, children, title, dirty=false }: {
  close: () => void
  children: ReactNode
  title: string
  dirty?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [discard, confirm] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current!
    const trigger = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true})
    }
  }, [])
  useEffect(()=>{
    if(!dirty) return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  function dismiss(){if(dirty) confirm(true); else close()}
  return <dialog ref={ref} aria-label={title}
    onCancel={event=>{event.preventDefault();event.stopPropagation();dismiss()}}
    onClick={event=>{event.stopPropagation();if(event.target===ref.current)dismiss()}}>
    <div className="modal-body">
      <div className="between modal-head">
        <h2>{title}</h2>
        <button aria-label="Close" title="Close (Esc)" className="round" onClick={dismiss}><X size={19}/></button>
      </div>
      {children}
      {discard && <Modal title="Discard changes?" close={()=>confirm(false)}>
        <p>Closing this dialog discards your edits or selected files. Any generation already submitted to the server may continue.</p>
        <div className="inline-actions mt-5">
          <button className="btn neutral" onClick={()=>confirm(false)}>Keep working</button>
          <button className="btn danger" onClick={close}>Discard changes</button>
        </div>
      </Modal>}
    </div>
  </dialog>
}

export function Status({children,tone='plain'}:{children:ReactNode;tone?:'good'|'warn'|'bad'|'plain'|'info'}){
  const Icon=tone==='good'?CheckCircle2:tone==='warn'||tone==='bad'?TriangleAlert:tone==='info'?Clock3:CircleDashed
  return <span className={'badge '+tone}><Icon size={14}/>{children}</span>
}
export function Metrics({items}:{items:[LucideIcon,string,ReactNode][]}){
  return <dl className="metrics">{items.map(([Icon,label,value])=><div className="card" key={label}>
    <dt><Icon size={18}/>{label}</dt><dd>{value??'—'}</dd>
  </div>)}</dl>
}
export function DataTable({headers,rows,label,numeric=[],className=''}:{headers:string[];rows:ReactNode[][];label:string;numeric?:number[];className?:string}){
  return <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label} className={'report-table '+className}>
      <thead><tr>{headers.map((name,i)=><th key={name} scope="col" className={numeric.includes(i)?'number':''}>{name}</th>)}</tr></thead>
      <tbody>{rows.map((cells,j)=><tr key={j}>{cells.map((cell,i)=><td key={i} data-label={headers[i]} className={numeric.includes(i)?'number':''}>{cell??'—'}</td>)}</tr>)}</tbody>
    </table>
  </div>
}
export function when(e:Exam,full:boolean){
  return e.day? format(e.day,{day:'numeric',month:'short',year:'numeric'})+' · '+clock(e.start,full):'Unscheduled'
}
export function Changes({before,after,fullTime}:{before:Exam[];after:Exam[];fullTime:boolean}){
  const old=new Map(before.map(e=>[e.code,e]))
  const next=new Map(after.map(e=>[e.code,e]))
  const changed:ReactNode[][]=[],same:ReactNode[][]=[]
  const describe=(e?:Exam)=>e?<>{when(e,fullTime)}<small>{e.room||'No hall'} · {e.teacher||'No invigilator'}</small></>:'No assignment'
  for(const code of new Set([...old.keys(),...next.keys()])){
    const a=old.get(code), b=next.get(code)
    const unchanged=a&&b&&a.day===b.day&&a.start===b.start&&a.room===b.room&&a.teacher===b.teacher&&a.slotId===b.slotId&&a.hallId===b.hallId&&a.facultyId===b.facultyId
    const subject=<>{a?.name??b?.name}<small>{code}</small></>
    if(unchanged)same.push([subject,describe(a)])
    else changed.push([subject,describe(a),<strong className="accent">{describe(b)}</strong>])
  }
  return <div className="changes">
    <h3>Changed assignments ({changed.length})</h3>
    {!!changed.length&&<DataTable label="Proposed changes" headers={['Subject','Current','Proposed']} rows={changed}/>}
    {!!same.length&&<details><summary>Unchanged assignments ({same.length})</summary><DataTable label="Unchanged assignments" headers={['Subject','Current']} rows={same}/></details>}
  </div>
}
export function impact(list:Exam[]){
  const distinct=(values:string[])=>new Set(values.filter(Boolean)).size
  return [distinct(list.map(e=>e.group||e.code))+' exams',list.some(e=>e.students?.length)?distinct(list.flatMap(e=>e.students??[]))+' students':'Student count unavailable',distinct(list.map(e=>e.hallId||e.room))+' halls',distinct(list.map(e=>e.facultyId||e.teacher))+' invigilators'].join(' · ')
}
