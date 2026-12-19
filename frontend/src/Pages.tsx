import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Download, Printer, Play, ChevronRight } from 'lucide-react'

import Papa from 'papaparse'
import { CopyButton } from './Info'
import { ExamList, type ScheduleProps } from './Dashboard'
import {
  affected,
  clock,
  conflicts,
  ordered,
  initials,
  times,
  type Cycle,
  type Exam,
  type ImportedTimetable,
  type Restriction,
} from './model'

export function Resources({ exams, open, fullTime }: ScheduleProps) {
  const { tab = 'halls' } = useParams()
  const [focus, setFocus] = useState(-1)
  const groups = Array.from(new Set(exams.map((e) => e.group))).sort()
  const items =
    tab === 'halls'
      ? Array.from(new Set(exams.map((e) => e.room))).sort()
      : tab === 'faculty'
        ? Array.from(new Set(exams.map((e) => e.teacher))).sort()
        : groups
  const matching = (i: number) =>
    exams.filter((e) =>
      tab === 'halls' ? e.room === items[i] : tab === 'faculty' ? e.teacher === items[i] : e.group === groups[i],
    )
  return (
    <>
      <div className="toolbar">
        <div className="switch">
          {['halls', 'faculty', 'groups'].map((t) => (
            <Link
              key={t}
              className={t === tab ? 'selected' : ''}
              to={'/resources/' + t}
              onClick={() => setFocus(-1)}
            >
              {t === 'faculty' ? 'Invigilators' : t === 'halls' ? 'Exam halls' : 'Groups'}
            </Link>
          ))}
        </div>
      </div>
      {focus >= 0 && items[focus] ? (
        <section className="card">
          <div className="between mb-6">
            <h2>{items[focus]}</h2>
            <button className="btn neutral" onClick={() => setFocus(-1)}>
              Back to resources
            </button>
          </div>
          <ExamList dates exams={matching(focus)} open={open} fullTime={fullTime} />
        </section>
      ) : (
        <section className="resources">
          {items.map((name, i) => (
            <button key={i} className="card between" onClick={() => setFocus(i)}>
              <div className="flex items-center gap-3">
                {tab === 'faculty' && (
                  <span className="initials" aria-hidden="true">
                    {initials(name)}
                  </span>
                )}
                <div>
                  <h3>{name}</h3>
                  <p>
                {tab === 'faculty' ? 'Invigilator' : tab === 'halls' ? 'Exam hall' : 'Exam group'}
                  </p>
                </div>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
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
    [date, setDate] = useState(exams[0]?.day ?? new Date().toISOString().slice(0, 10)),
    [value, setValue] = useState('')
  const options =
    kind === 'paper'
      ? exams.map((e) => [e.code, e.name])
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
        <select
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
        </select>
        {kind !== 'paper' && (
          <input
            aria-label="Affected date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
        {kind !== 'day' && (
          <select
            aria-label="Affected resource"
            value={rule.value}
            onChange={(e) => setValue(e.target.value)}
          >
            {options.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        )}
        <button className="btn yellow" disabled={!list.length} onClick={() => run(rule)}>
          <Play size={15} />
          Run simulation
        </button>
      </div>
      <h3 className="my-4">
        Directly affected exams
      </h3>
      <ExamList dates exams={list} open={open} fullTime={fullTime} />
    </section>
  )
}
export function ExamEditor({
  exam,
  save,
  exams,
  fullTime,
}: {
  exam: Exam
  save: (e: Exam) => void
  exams: Exam[]
  fullTime: boolean
}) {
  const [e, set] = useState(exam)
  const hasConflict = conflicts(exams.map((x) => (x.code === e.code ? e : x))).some(
    (c) => c.a.code === e.code || c.b.code === e.code,
  )
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        save(e)
      }}
    >
      <p>
        {exam.code} · Sem {exam.semester} · {exam.type} · Group {exam.group}
      </p>
      <div className="fields">
        <label>
          Date
          <input
            type="date"
            required
            value={e.day}
            onChange={(ev) => set({ ...e, day: ev.target.value })}
          />
        </label>
        <label>
          Start time
          <select value={e.start} onChange={(ev) => set({ ...e, start: Number(ev.target.value) })}>
            {times.map((t) => (
              <option key={t} value={t}>
                {clock(t, fullTime)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Hall
          <input required value={e.room} onChange={(ev) => set({ ...e, room: ev.target.value })} />
        </label>
        <label>
          Invigilator
          <input required value={e.teacher} onChange={(ev) => set({ ...e, teacher: ev.target.value })} />
        </label>
      </div>
      <p className="mb-5" role="status">
        {!e.day
          ? 'Choose a date.'
          : hasConflict
            ? 'Conflicts found. Change the time or assignment to continue.'
            : 'No overlaps for this exam.'}
      </p>
      <button className="btn yellow" disabled={hasConflict || !e.day}>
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
export function ImportForm({ save }: { save: (timetable: ImportedTimetable) => void }) {
  const [staged, stage] = useState<ImportedTimetable | null>(null)
  const [error, show] = useState('')
  const [folderFiles, setFolderFiles] = useState<File[]>([])
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [loading, setLoading] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const zipPicker = useRef<HTMLInputElement>(null)
  const folderPicker = useRef<HTMLInputElement>(null)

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

  async function receiveFiles(transfer: DataTransfer) {
    const directFiles = Array.from(transfer.files)
    const entryItems = Array.from(transfer.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.webkitGetAsEntry())
      .filter((entry): entry is FileSystemEntry => entry !== null)
    const nestedFiles = (await Promise.all(entryItems.map(filesFromEntry))).flat()
    const uniqueFiles = new Map<string, File>()
    for (const file of [...directFiles, ...nestedFiles]) {
      if (/\.(xlsx|xls|xlsm|xlsb|zip)$/i.test(file.name))
        uniqueFiles.set(`${file.name}:${file.size}:${file.lastModified}`, file)
    }
    const files = [...uniqueFiles.values()]
    if (!files.length) {
      show('No Excel workbooks found. Paste an Excel file or choose a folder.')
      return
    }
    setFolderFiles(files)
    setSelectedFiles(files)
    setPickerOpen(false)
    stage(null)
    show('')
  }

  async function upload(files: File[]) {
    stage(null)
    show('')
    if (!files.length) return show('Select at least one Excel workbook.')
    if (files.some((file) => file.size > 2_000_000)) return show('Each selected file must be under 2 MB.')
    if (files.reduce((total, file) => total + file.size, 0) > 12_000_000)
      return show('The selected files must total less than 12 MB.')
    setLoading(true)
    try {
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
          if (oversizedWorkbook) throw Error('A workbook inside the ZIP file is over 2 MB.')
          if (archiveTooLarge) throw Error('The Excel files inside ZIP archives must total less than 12 MB.')
          for (const [path, bytes] of Object.entries(archive)) {
            const name = path.split('/').pop() || 'workbook.xlsx'
            const buffer = bytes.slice().buffer as ArrayBuffer
            workbookFiles.push(new File([buffer], name, { lastModified: file.lastModified }))
          }
          if (!Object.keys(archive).length) throw Error(`No Excel workbooks found in ${file.name}.`)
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
          const extractRows = (required: string[], normalize: (value: unknown) => string) => {
            const headerIndex = table.findIndex((row) => required.every((field) => row.map(normalize).includes(field)))
            if (headerIndex < 0) return null
            const headers = table[headerIndex].map(normalize)
            return table.slice(headerIndex + 1)
              .filter((row) => row.some((cell) => String(cell ?? '').trim()))
              .map((row) => Object.fromEntries(headers.map((key, index) => [key, String(row[index] ?? '').trim()])))
          }
          const sheetStudents = extractRows(['rollnumber', 'classnumber'], normalizeClassHeader)
          const sheetAssignments = extractRows(['classnumber', 'teachername'], normalizeClassHeader)
          if (sheetStudents) {
            foundClassStudentHeaders = true
            classStudentRows.push(...sheetStudents)
          }
          if (sheetAssignments) {
            foundClassAssignmentHeaders = true
            classAssignmentRows.push(...sheetAssignments)
          }
          const examStudents = extractRows(['studentid', 'fullname'], normalizeExamHeader)
          const registrations = extractRows(['studentid', 'examid', 'subjectcode', 'subjectname', 'durationminutes'], normalizeExamHeader)
          const slots = extractRows(['slotid', 'date', 'starttime', 'endtime', 'isavailable'], normalizeExamHeader)
          const halls = extractRows(['hallid', 'hallname', 'capacity'], normalizeExamHeader)
          const faculty = extractRows(['facultyid', 'fullname', 'availableslotids', 'maxduties', 'maxdutiesperday'], normalizeExamHeader)
          if (examStudents) { foundExamStudentHeaders = true; examStudentRows.push(...examStudents) }
          if (registrations) { foundRegistrationHeaders = true; registrationRows.push(...registrations) }
          if (slots) { foundSlotHeaders = true; slotRows.push(...slots) }
          if (halls) { foundHallHeaders = true; hallRows.push(...halls) }
          if (faculty) { foundFacultyHeaders = true; facultyRows.push(...faculty) }
        }
      }
      const foundExamPackage = foundExamStudentHeaders || foundRegistrationHeaders || foundSlotHeaders || foundHallHeaders || foundFacultyHeaders
      if (foundExamPackage) {
        if (!(foundExamStudentHeaders && foundRegistrationHeaders && foundSlotHeaders && foundHallHeaders && foundFacultyHeaders))
          throw Error('The exam ZIP needs Students, Subject Registrations, Examination Slots, Examination Halls and Faculty workbooks.')
        const response = await fetch('/api/schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentRows: examStudentRows,
            registrationRows,
            slotRows,
            hallRows,
            facultyRows,
          }),
        })
        const result = await response.json() as { exams?: Exam[]; error?: string }
        if (!response.ok) throw Error(result.error || 'Could not create the exam timetable.')
        if (!result.exams?.length) throw Error('The server returned an empty timetable.')
        stage({ kind: 'exams', exams: result.exams })
        return
      }
      if (!foundClassStudentHeaders) throw Error('Add a Students sheet with Roll Number and Class Number columns.')
      if (!foundClassAssignmentHeaders) throw Error('Add a Class Teachers sheet with Class Number and Teacher Name columns.')
      if (!classStudentRows.length) throw Error('Add student rows below the headers.')
      if (!classAssignmentRows.length) throw Error('Add class-teacher rows below the headers.')

      const studentsByRoll = new Map<string, string>()
      classStudentRows.forEach(({ rollnumber, classnumber }, index) => {
        const rollNumber = rollnumber?.trim()
        const classNumber = classnumber?.trim()
        if (!rollNumber || !classNumber)
          throw Error(`Check the roll number and class number on student row ${index + 2}.`)
        const previousClass = studentsByRoll.get(rollNumber)
        if (previousClass && previousClass !== classNumber)
          throw Error(`Roll number ${rollNumber} is assigned to more than one class.`)
        studentsByRoll.set(rollNumber, classNumber)
      })
      const assignmentsByPair = new Map<string, { classNumber: string; teacherName: string }>()
      classAssignmentRows.forEach(({ classnumber, teachername }, index) => {
        const classNumber = classnumber?.trim()
        const teacherName = teachername?.trim()
        if (!classNumber || !teacherName)
          throw Error(`Add both a class number and teacher name on assignment row ${index + 2}.`)
        assignmentsByPair.set(`${classNumber}\0${teacherName}`, { classNumber, teacherName })
      })
      const students = [...studentsByRoll].map(([rollNumber, classNumber]) => ({ rollNumber, classNumber }))
      const assignments = [...assignmentsByPair.values()]
      const assignedClasses = new Set(assignments.map((row) => row.classNumber))
      const unassignedClasses = [...new Set(students.map((row) => row.classNumber))]
        .filter((classNumber) => !assignedClasses.has(classNumber))
      if (unassignedClasses.length)
        throw Error('Add a teacher assignment for each class in the Students sheet.')

      assignments.sort((a, b) => a.classNumber.localeCompare(b.classNumber, undefined, { numeric: true }))
      students.sort((a, b) => a.classNumber.localeCompare(b.classNumber, undefined, { numeric: true }) || a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }))
      stage({ kind: 'classes', classTimetable: { students, assignments } })
    } catch (err) {
      show(err instanceof Error ? err.message : 'Could not read this workbook.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div
        className={`paste-target import-panel my-4${dragging ? ' is-dragging' : ''}`}
        tabIndex={0}
        aria-label="Import data"
        onPaste={(event) => {
          const hasFile = event.clipboardData.files.length > 0 || Array.from(event.clipboardData.items).some((item) => item.kind === 'file')
          if (!hasFile) return
          event.preventDefault()
          void receiveFiles(event.clipboardData)
        }}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.target === event.currentTarget) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void receiveFiles(event.dataTransfer)
        }}
      >
        <div className="import-control">
          <button
            className="btn neutral import-selector"
            type="button"
            aria-label="Import data"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((open) => !open)}
          >Import data</button>
          {pickerOpen && (
            <div className="import-menu" role="group" aria-label="Choose what to import">
              <button type="button" onClick={() => { setPickerOpen(false); filePicker.current?.click() }}>Excel files</button>
              <button type="button" onClick={() => { setPickerOpen(false); zipPicker.current?.click() }}>ZIP files</button>
              <button type="button" onClick={() => { setPickerOpen(false); folderPicker.current?.click() }}>Folder</button>
            </div>
          )}
        </div>
        <input
          className="sr-only"
          aria-label="Choose Excel files"
          type="file"
          multiple
          accept=".xlsx,.xls,.xlsm,.xlsb"
          tabIndex={-1}
          ref={filePicker}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            setFolderFiles(files)
            setSelectedFiles(files)
            setPickerOpen(false)
            e.target.value = ''
            stage(null)
            show(files.length ? '' : 'No Excel workbooks selected.')
          }}
        />
        <input
          className="sr-only"
          aria-label="Choose ZIP files"
          type="file"
          multiple
          accept=".zip"
          tabIndex={-1}
          ref={zipPicker}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            setFolderFiles(files)
            setSelectedFiles(files)
            setPickerOpen(false)
            event.target.value = ''
            stage(null)
            show(files.length ? '' : 'No ZIP files selected.')
          }}
        />
        <input
          className="sr-only"
          aria-label="Excel folder"
          type="file"
          multiple
          accept=".xlsx,.xls,.xlsm,.xlsb,.zip"
          tabIndex={-1}
          ref={(input) => {
            folderPicker.current = input
            input?.setAttribute('webkitdirectory', '')
          }}
          onChange={(event) => {
          const files = Array.from(event.target.files ?? []).filter((file) => /\.(xlsx|xls|xlsm|xlsb|zip)$/i.test(file.name))
            setFolderFiles(files)
            setSelectedFiles(files)
            setPickerOpen(false)
            event.target.value = ''
            stage(null)
            show(files.length ? '' : 'No Excel workbooks found in that folder.')
          }}
        />
      {!!folderFiles.length && (
        <section className="import-file-list my-4" aria-label="Files selected for import">
          {folderFiles.map((file, index) => (
            <label className="import-file between" key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
              {file.webkitRelativePath || file.name}
              <input
                type="checkbox"
                checked={selectedFiles.includes(file)}
                onChange={(event) => {
                  setSelectedFiles((current) => event.target.checked
                    ? [...current, file]
                    : current.filter((selected) => selected !== file))
                  stage(null)
                }}
              />
            </label>
          ))}
          <button className="btn yellow mt-4" type="button" disabled={!selectedFiles.length || loading} onClick={() => void upload(selectedFiles)}>
            {loading ? 'Preparing timetable...' : 'Create timetable'}
          </button>
        </section>
      )}
      {error && <p className="mt-4" role="alert">{error}</p>}
      {staged && (
        <>
          <p className="my-4" role="status">Timetable ready to create.</p>
          <button className="btn yellow" onClick={() => save(staged)}>Create timetable</button>
        </>
      )}
      </div>
    </div>
  )
}
export function Reports({ cycle }: { cycle: Cycle }) {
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
        <select aria-label="Report" value={report} onChange={(e) => setReport(e.target.value)}>
          {['Master timetable', 'Invigilation roster', 'Hall schedule'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button className="btn neutral" onClick={() => window.print()}>
          <Printer size={16} />
          Print / PDF
        </button>
        <button className="btn yellow" onClick={() => download(report + ' - ' + status, data)}>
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
      <div className="table-wrap">
        <table className="report-table">
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.code}>
                {[r.date, r.start, r.code, r.subject, r.hall, r.invigilator, r.group].map(
                  (cell, index) => (
                    <td key={index} data-label={headers[index]}>
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
