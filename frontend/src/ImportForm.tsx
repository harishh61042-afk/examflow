import {useState,useRef,useEffect} from 'react'
import {UploadCloud,RefreshCw,X,LoaderCircle,CheckCircle2,MinusCircle} from 'lucide-react'
import {type Exam,type ImportedTimetable} from './model'
import {UserError,requestJSON} from './api'
import {Status,DataTable,when} from './UI'
type GeneratedResult = { exams?: Exam[]; report?: import('./model').EngineReport; generation_id?: string }


// Keep only a fingerprint and job ID for this tab. Results stay on the server.
let recent: {fingerprint: string; id: string} | undefined
async function fingerprintOf(body: string) {
  if (!globalThis.crypto?.subtle) return ''
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return Array.from(new Uint8Array(bytes)).join('-')
}
type Job={id:string;stage?:string;progress?:number;status:string;result?:GeneratedResult;completed_at?:string}
function normalizeClassHeader(value: unknown) {
  const key = String(value).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_-]+/g, '')
  const aliases: Record<string, string> = {
    roll: 'rollnumber', rollno: 'rollnumber', studentrollnumber: 'rollnumber', studentid: 'rollnumber',
    class: 'classnumber', classno: 'classnumber', classname: 'classnumber',
    teacher: 'teachername', staffname: 'teachername',
  }
  return aliases[key] ?? key
}
function normalizeExamHeader(value: unknown) {
  return String(value).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

  async function filesFromEntry(entry: FileSystemEntry): Promise<File[]> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry
      return new Promise((resolve) => fileEntry.file((file) => resolve([file]), () => resolve([])))
    }
    if (!entry.isDirectory) return []

    const reader = (entry as FileSystemDirectoryEntry).createReader()
    const children: FileSystemEntry[] = []
    await new Promise<void>((resolve) => {
      const readBatch = () =>
        reader.readEntries(
          (batch) => {
            if (!batch.length) return resolve()
            children.push(...batch)
            readBatch()
          },
          () => resolve(),
        )
      readBatch()
    })
    return (await Promise.all(children.map(filesFromEntry))).flat()
  }


async function inspect(files: File[]) {
    if (files.some((file) => file.size > 2_000_000)) throw new UserError('Each selected file must be under 2 MB.')
    if (files.reduce((total, file) => total + file.size, 0) > 12_000_000)
      throw new UserError('The selected files must total less than 12 MB.')

      const XLSX = await import('xlsx')
      const classStudentRows: Record<string, string>[] = []
      const classAssignmentRows: Record<string, string>[] = []
      const examStudentRows: Record<string, string>[] = []
      const registrationRows: Record<string, string>[] = []
      const slotRows: Record<string, string>[] = []
      const hallRows: Record<string, string>[] = []
      const facultyRows: Record<string, string>[] = []
      let foundClassStudentHeaders = false
      let foundClassAssignmentHeaders = false
      let foundExamStudentHeaders = false
      let foundRegistrationHeaders = false
      let foundSlotHeaders = false
      let foundHallHeaders = false
      let foundFacultyHeaders = false
      const workbookFiles: File[] = []
      let totalExpandedZipSize = 0
      for (const file of files) {
        if (/\.zip$/i.test(file.name)) {
          const { unzipSync } = await import('fflate')
          let oversizedWorkbook = false
          let archiveTooLarge = false
          const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
            filter: (entry) => {
              if (!/\.(xlsx|xls|xlsm|xlsb)$/i.test(entry.name) || entry.name.startsWith('__MACOSX/')) return false
              if (entry.originalSize > 2_000_000) oversizedWorkbook = true
              totalExpandedZipSize += entry.originalSize
              if (entry.originalSize <= 2_000_000 && totalExpandedZipSize <= 12_000_000) return true
              archiveTooLarge = true
              return false
            },
          })
          if (oversizedWorkbook) throw new UserError('A workbook inside the ZIP file is over 2 MB.')
          if (archiveTooLarge) throw new UserError('The Excel files inside ZIP archives must total less than 12 MB.')
          for (const [path, bytes] of Object.entries(archive)) {
            const name = path.split('/').pop() || 'workbook.xlsx'
            const buffer = bytes.slice().buffer as ArrayBuffer
            workbookFiles.push(new File([buffer], name, { lastModified: file.lastModified }))
          }
          if (!Object.keys(archive).length) throw new UserError(`No Excel workbooks found in ${file.name}.`)
        } else if (/\.(xlsx|xls|xlsm|xlsb)$/i.test(file.name)) {
          workbookFiles.push(file)
        }
      }
      for (const file of workbookFiles) {
        const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: true })
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName]
          if (!sheet) continue
          const table = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
            header: 1,
            raw: false,
            defval: '',
            blankrows: false,
          })
          // Each worksheet can contain several datasets. Normalize each possible
          // header once per naming convention, including sheets with title rows.
          const examHeaders = table.map(row => row.map(normalizeExamHeader))
          const classHeaders = table.map(row => row.map(normalizeClassHeader))
          const extractRows = (required: string[], candidates = examHeaders) => {
            const headerIndex = candidates.findIndex(row => required.every(field => row.includes(field)))
            if (headerIndex < 0) return null
            const headers = candidates[headerIndex]
            return table.slice(headerIndex + 1)
              .filter((row) => row.some((cell) => String(cell ?? '').trim()))
              .map((row) => Object.fromEntries(headers.map((key, index) => [key, String(row[index] ?? '').trim()])))
          }
          const sheetStudents = extractRows(['rollnumber', 'classnumber'], classHeaders)
          const sheetAssignments = extractRows(['classnumber', 'teachername'], classHeaders)
          if (sheetStudents) {
            foundClassStudentHeaders = true
            classStudentRows.push(...sheetStudents)
          }
          if (sheetAssignments) {
            foundClassAssignmentHeaders = true
            classAssignmentRows.push(...sheetAssignments)
          }
          const examStudents = extractRows(['studentid', 'fullname'])
          const registrations = extractRows(['examid'])
            ?? extractRows(['subjectcode'])
            ?? extractRows(['subjectname'])
          const slots = extractRows(['slotid', 'date', 'starttime', 'endtime', 'isavailable'])
          const halls = extractRows(['hallid', 'hallname', 'capacity'])
          const faculty = extractRows(['facultyid', 'fullname', 'availableslotids', 'maxduties', 'maxdutiesperday'])
          if (examStudents) { foundExamStudentHeaders = true; examStudentRows.push(...examStudents) }
          if (registrations) { foundRegistrationHeaders = true; registrationRows.push(...registrations) }
          if (slots) { foundSlotHeaders = true; slotRows.push(...slots) }
          if (halls) { foundHallHeaders = true; hallRows.push(...halls) }
          if (faculty) { foundFacultyHeaders = true; facultyRows.push(...faculty) }
        }
      }
      const foundExamPackage = foundExamStudentHeaders || foundRegistrationHeaders || foundSlotHeaders || foundHallHeaders || foundFacultyHeaders

  return {foundExamPackage,foundRegistrationHeaders,foundClassStudentHeaders,foundClassAssignmentHeaders,
    classStudentRows,classAssignmentRows,
    payload:{studentRows:examStudentRows,registrationRows,slotRows,hallRows,facultyRows}}
}
type Selection=Awaited<ReturnType<typeof inspect>>
function prepareClasses({foundClassStudentHeaders,foundClassAssignmentHeaders,classStudentRows,classAssignmentRows}:Selection) {
      if (!foundClassStudentHeaders) throw new UserError('Add a Students sheet with Roll Number and Class Number columns.')
      if (!foundClassAssignmentHeaders) throw new UserError('Add a Class Teachers sheet with Class Number and Teacher Name columns.')
      if (!classStudentRows.length) throw new UserError('Add student rows below the headers.')
      if (!classAssignmentRows.length) throw new UserError('Add class-teacher rows below the headers.')

      const studentsByRoll = new Map<string, string>()
      classStudentRows.forEach(({ rollnumber, classnumber }, index) => {
        const rollNumber = rollnumber?.trim()
        const classNumber = classnumber?.trim()
        if (!rollNumber || !classNumber)
          throw new UserError(`Check the roll number and class number on student row ${index + 2}.`)
        const previousClass = studentsByRoll.get(rollNumber)
        if (previousClass && previousClass !== classNumber)
          throw new UserError(`Roll number ${rollNumber} is assigned to more than one class.`)
        studentsByRoll.set(rollNumber, classNumber)
      })
      const assignmentsByPair = new Map<string, { classNumber: string; teacherName: string }>()
      classAssignmentRows.forEach(({ classnumber, teachername }, index) => {
        const classNumber = classnumber?.trim()
        const teacherName = teachername?.trim()
        if (!classNumber || !teacherName)
          throw new UserError(`Add both a class number and teacher name on assignment row ${index + 2}.`)
        assignmentsByPair.set(`${classNumber}\0${teacherName}`, { classNumber, teacherName })
      })
      const students = [...studentsByRoll].map(([rollNumber, classNumber]) => ({ rollNumber, classNumber }))
      const assignments = [...assignmentsByPair.values()]
      const assignedClasses = new Set(assignments.map((row) => row.classNumber))
      const unassignedClasses = [...new Set(students.map((row) => row.classNumber))]
        .filter((classNumber) => !assignedClasses.has(classNumber))
      if (unassignedClasses.length)
        throw new UserError('Add a teacher assignment for each class in the Students sheet.')

      assignments.sort((a, b) => a.classNumber.localeCompare(b.classNumber, undefined, { numeric: true }))
      students.sort((a, b) => a.classNumber.localeCompare(b.classNumber, undefined, { numeric: true }) || a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }))

  return {students,assignments}
}
const formats=/\.(xlsx|xls|xlsm|xlsb|zip)$/i
const examSheets=['Students','Subject registrations','Examination halls','Faculty','Examination slots']
const fileKey=(file:File)=>[file.webkitRelativePath||file.name,file.size,file.lastModified].join(':')
export default function ImportForm({save,dirty,replacing,fullTime}:{save:(data:ImportedTimetable)=>void;dirty:(value:boolean)=>void;replacing:boolean;fullTime:boolean}){
  const [files,setFiles]=useState<File[]>([])
  const [selected,select]=useState<File[]>([])
  const [data,setData]=useState<Selection>()
  const [draft,stage]=useState<ImportedTimetable>()
  const [error,show]=useState('')
  const [reading,read]=useState(false)
  const [busy,start]=useState(false)
  const [drag,highlight]=useState(false)
  const [job,update]=useState<Job>()
  const [previous,setPrevious]=useState<string>()
  useEffect(()=>{
    let live=true
    if(data?.foundExamPackage && recent){
      fingerprintOf(JSON.stringify(data.payload)).then(key=>{
        if(live&&recent?.fingerprint===key)setPrevious(recent.id)
      }).catch(()=>{})
    }
    return ()=>{live=false}
  },[data])
  const picker=useRef<HTMLInputElement>(null)
  const replacingFile=useRef<File|null>(null)
  const controller=useRef(new AbortController())
  const result=useRef<HTMLDivElement>(null)
  useEffect(()=>()=>controller.current.abort(),[])
  useEffect(()=>{
    if(draft||error)result.current?.focus()
  },[draft,error])
  useEffect(()=>{
    let live=true
    if(!selected.length)return
    inspect(selected).then(value=>{if(live)setData(value)}).catch(err=>{
      if(live)show(err instanceof UserError?err.message:'Cannot read a selected file. Replace damaged or password-protected workbooks.')
    }).finally(()=>{if(live)read(false)})
    return ()=>{live=false}
  },[selected])
  function change(all:File[],checked:File[]){
    setPrevious(undefined);setFiles(all);select(checked);dirty(all.length>0)
    stage(undefined);setData(undefined);show('');update(undefined);read(!!checked.length)
  }
  function add(incoming:File[],old?:File|null){
    const valid=incoming.filter(f=>formats.test(f.name))
    if(!valid.length)return show('Choose an Excel workbook or ZIP archive.')
    const merge=(items:File[])=>[...new Map([...items.filter(f=>f!==old),...valid].map(f=>[fileKey(f),f])).values()]
    change(merge(files),merge(selected))
    if(valid.length<incoming.length)show('Only Excel files and ZIP archives were selected.')
  }
  async function receive(transfer:DataTransfer){
    if(busy)return
    const direct=Array.from(transfer.files)
    const entries=Array.from(transfer.items).map(i=>i.webkitGetAsEntry?.()).filter((e):e is FileSystemEntry=>!!e)
    start(true)
    try{add([...direct,...(await Promise.all(entries.map(filesFromEntry))).flat()])}
    catch{show('Unable to read these files. Use Choose files instead.')}
    finally{start(false)}
  }
  async function create(reuse?:string){
    if(!data||busy)return
    show('');start(true)
    try{
      if(!data.foundExamPackage){
        stage({kind:'classes',classTimetable:prepareClasses(data)})
        return
      }
      const signal=controller.current.signal
      let id=job?.id??reuse
      if(!id){
        const body=JSON.stringify(data.payload)
        const pending=await requestJSON<Job>('/api/generations',{method:'POST',headers:{'Content-Type':'application/json'},body},signal)
        if(!pending.id)throw new UserError('Generation did not start. Check the scheduling service and retry.')
        update(pending)
        id=pending.id
        const fingerprint=await fingerprintOf(body).catch(()=>'')
        if(fingerprint)recent={fingerprint,id}
      }
      for(let attempt=0;attempt<240&&!signal.aborted;attempt++){
        if(attempt>0)await new Promise(resolve=>setTimeout(resolve,attempt<4?150:500))
        const current=await requestJSON<Job>('/api/generations/'+id,{},signal)
        update(current)
        if(current.status==='FAILED'){
          if(recent?.id===id)recent=undefined
          setPrevious(undefined)
          update(undefined)
          throw new UserError('Generation failed. Check registration identifiers, dates and available slots, then retry.')
        }
        if(current.status==='COMPLETED'){
          const value=current.result
          if(!value?.exams?.length){
            if(recent?.id===id)recent=undefined
            setPrevious(undefined)
            update(undefined)
            throw new UserError('No exam rows returned. Check that your registrations include exam IDs or subjects.')
          }
          stage({kind:'exams',exams:value.exams,report:value.report&&{...value.report,completed_at:current.completed_at},generationId:value.generation_id||current.id})
          return
        }
      }
      throw new UserError('The job is still pending. Check progress again to resume this request.')
    }catch(err){
      show(err instanceof UserError?err.message:'Check your workbook values and retry.')
    }finally{start(false)}
  }
  const payload=data?.payload
  const classes=data&&!data.foundExamPackage&&(data.foundClassAssignmentHeaders||data.foundClassStudentHeaders)
  const counts=classes?[data.classStudentRows.length,data.classAssignmentRows.length]:payload?[payload.studentRows.length,payload.registrationRows.length,payload.hallRows.length,payload.facultyRows.length,payload.slotRows.length]:[]
  const report=draft?.kind==='exams'?draft.report:undefined
  const invalid=payload?.registrationRows.flatMap((row,i)=>row.examid||row.subjectcode||row.subjectname?[]:[i+1])??[]
  return <div className="import-panel" onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();void receive(e.clipboardData)}}}
    onDragOver={e=>{e.preventDefault();if(!busy)highlight(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))highlight(false)}}
    onDrop={e=>{e.preventDefault();highlight(false);void receive(e.dataTransfer)}}>
    <div className={'paste-target'+(drag?' is-dragging':'')}>
      <UploadCloud size={28}/>
      <strong>Drop or paste workbooks here</strong>
      <p>XLSX, XLS, XLSM, XLSB or ZIP · 2 MB per file · 12 MB total</p>
      <button className="btn neutral" disabled={busy} onClick={()=>{replacingFile.current=null;picker.current!.multiple=true;picker.current!.click()}}>{files.length?'Add files':'Choose files'}</button>
      <input hidden aria-label="Choose Excel or ZIP files" type="file" multiple accept=".xlsx,.xls,.xlsm,.xlsb,.zip" ref={picker}
        onChange={e=>{if(e.target.files?.length)add(Array.from(e.target.files),replacingFile.current);e.target.value=''}}/>
    </div>
    {!files.length&&<p>For classes, include Students and Class Teachers sheets. For exams, include subject registrations and the available student, hall, faculty and slot sheets.</p>}
    {!!files.length&&<section aria-label="Files selected for import">
      <div className="import-file-list">{files.map(file=><div key={fileKey(file)} className="import-file">
        <label><input type="checkbox" checked={selected.includes(file)} disabled={busy} onChange={e=>change(files,e.target.checked?[...selected,file]:selected.filter(f=>f!==file))}/>
        <span>{file.webkitRelativePath||file.name}<small>{(file.size/1000).toLocaleString(undefined,{maximumFractionDigits:2})} KB</small></span></label>
        <button className="round" title="Replace file" aria-label={'Replace '+file.name} disabled={busy} onClick={()=>{replacingFile.current=file;picker.current!.multiple=false;picker.current!.click()}}><RefreshCw size={16}/></button>
        <button className="round" title="Remove file" aria-label={'Remove '+file.name} disabled={busy} onClick={()=>change(files.filter(f=>f!==file),selected.filter(f=>f!==file))}><X size={18}/></button>
      </div>)}</div>
      {reading?<p role="status">Reading worksheets…</p>:!selected.length?<p>Select at least one file to continue.</p>:data&&<>
        <h3>{classes?'Class':'Exam'} data · detected rows</h3>
        <ul className="datasets">{(classes?['Students','Class teachers']:examSheets).map((name,i)=><li key={name}>{counts[i]?<CheckCircle2 size={16}/>:<MinusCircle size={16}/>}{name} · {counts[i]||'Missing'}</li>)}</ul>
        {!classes&&(!data.foundRegistrationHeaders?<p className="warn">Add subject registrations with Exam ID, Subject Code or Subject Name. For classes, check both worksheet headers.</p>:<>
          {!counts[4]&&<p className="warn">Without exam slots the draft will have no assigned dates.</p>}
          {!!invalid.length&&<p className="warn">Missing exam or subject in registration records {invalid.join(', ')}. These records will be skipped.</p>}
          <p>Generation sends exam records to the scheduling server, where they are stored.</p>
        </>)}
        {previous&&!job&&!draft&&<>
          <p>These records match the last submission in this tab. Open it without running the solver again.</p>
          <button className="btn primary" disabled={busy} onClick={()=>create(previous)}>Open previous job</button>
        </>}
        {!draft&&<button className={previous&&!job?'btn neutral':'btn primary'} onClick={()=>create()} disabled={busy||(!classes&&!data.foundRegistrationHeaders)}>
          {busy?<><LoaderCircle size={16} className="spin"/>Processing…</>:job?'Check progress':classes?'Create timetable':previous?'Generate again':'Generate timetable'}
        </button>}
      </>}
    </section>}
    {job&&busy&&<div role="status" className="my-4">
      {job.stage}
      <progress className="w-full" aria-label="Timetable generation" max="100" value={job.progress===10?undefined:job.progress}/>
    </div>}
    <div ref={result} tabIndex={-1}>
      {error&&<p role="alert">{error}</p>}
      {draft&&<>
        {draft.kind==='classes'?<>
          <strong role="status">Timetable ready to create.</strong>
          <p>{draft.classTimetable.students.length} students · {draft.classTimetable.assignments.length} assignments</p>
          <DataTable label="Class preview" headers={['Class','Teacher']} rows={draft.classTimetable.assignments.slice(0,5).map(a=>[a.classNumber,a.teacherName])}/>
        </>:<>
          <Status tone={report?.approval_allowed?'good':'warn'}>{report?.approval_allowed?'Generated · Validated':'Draft needs review'}</Status>
          {report?.hard_constraint_reason&&<p>{report.hard_constraint_reason}</p>}
          {report?.cp_sat_relaxation_status==='NOT_RUN'&&<p>This diagnostic draft cannot be approved. Add available slots and import again.</p>}
          <p>{draft.exams.length} assignments · {report?.validation?.hard_constraint_violations??'Unknown'} violations</p>
          {report?.skipped_registration_rows!=null&&<p>{report.skipped_registration_rows} skipped registrations · {report.duplicate_registration_rows} duplicate registrations</p>}
          <DataTable label="Exam preview" headers={['Subject','Session','Hall']} rows={draft.exams.slice(0,5).map(e=>[e.name,when(e,fullTime),e.room||'Unassigned'])}/>
        </>}
        {replacing&&<p className="warn">Confirming replaces the timetable in this cycle with a new draft.</p>}
        <button className="btn primary" onClick={()=>save(draft)}>{draft.kind==='classes'?'Create timetable in cycle':'Confirm import'}</button>
      </>}
    </div>
  </div>
}
