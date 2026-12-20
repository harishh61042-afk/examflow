import { useState } from 'react'
import { clock, format, ordered, type EngineReport, type Exam } from './model'

type Result = Record<string, unknown> | null

export default function ExamTimetable({
  exams,
  report,
  generationId,fullTime,notify,approved,
}: {
  exams: Exam[]
  report?: EngineReport
  generationId?: string
  fullTime:boolean
  notify:(message:string)=>void
  approved:(timestamp:string)=>void
}) {
  const [active, setActive] = useState('')
  const [detail, setDetail] = useState<Result>(null)
  const [error, setError] = useState('')
  const [holiday, setHoliday] = useState(exams.find((exam) => exam.day)?.day ?? '')
  const [token, setToken] = useState('')

  async function request(label: string, path: string, init?: RequestInit) {
    setActive(label)
    setError('')
    try {
      const response = await fetch(path, init)
      const result = await response.json()
      if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : JSON.stringify(result.detail ?? result))
      if(label==='approve'&&result.status==='APPROVED'){
        approved(result.approved_at)
        notify('Timetable approved on the server.')
        setToken('')
      }
      setDetail(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Request failed.')
    } finally {
      setActive('')
    }
  }

  const examBody = JSON.stringify({ exams })
  const validate = () => generationId
    ? request('validate', `/api/generations/${generationId}/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })
    : request('validate', '/api/timetables/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })
  const conflicts = () => request('conflicts', '/api/conflicts/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })
  const fairness = () => request('fairness', '/api/fairness/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })
  const resources = () => generationId
    ? request('resources', `/api/generations/${generationId}/resources`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })
    : request('resources', '/api/resources/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: examBody })

  async function simulateHoliday() {
    if (!generationId || !holiday) return
    await request('simulate', '/api/simulations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generation_id: generationId, exams, scenario: { kind: 'holiday', day: holiday } }),
    })
  }

  async function approve() {
    if (!generationId) return
    await request('approve', `/api/generations/${generationId}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: examBody,
    })
  }

  const metrics = report?.fairness
  const validation = report?.validation
  const alternatives = report?.alternatives ?? []
  return (
    <section className="card">
      <div className="between mb-4">
        <h2>Exam timetable</h2>
        {report && <strong className={report.status === 'FEASIBLE' ? 'status-good' : 'status-review'}>{report.status ?? 'Draft'} · {report.solver_status ?? 'Not solved'}</strong>}
      </div>
      {report && <>
        <div className="engine-metrics" aria-label="Timetable results">
          <div><strong>{report.total_examinations ?? new Set(exams.map((exam) => exam.group)).size}</strong><span>Examinations</span></div>
          <div><strong>{report.total_registered_students ?? new Set(exams.flatMap((exam) => exam.students ?? [])).size}</strong><span>Students</span></div>
          {report.cp_sat_relaxation_status==='NOT_RUN'
            ? <div><strong>Diagnostic</strong><span>Insufficient exam slots</span></div>
            : <div><strong>{report.execution_seconds==null?'—':report.execution_seconds+'s'}</strong><span>Solver time</span></div>}
          <div><strong>{validation?.hard_constraint_violations ?? 0}</strong><span>Hard violations</span></div>
        </div>
        {report.status !== 'FEASIBLE' && <p className="engine-warning" role="alert">
          This is a diagnostic draft and is not approved for publication. {report.hard_constraint_reason ?? 'Review the validation findings and add or correct the imported scheduling data.'}
        </p>}
        {validation?.violations?.length ? <details className="validation-details" open>
          <summary>Validation · {validation.status} · {validation.hard_constraint_violations} violations</summary>
          <ul>{validation.violations.slice(0, 12).map((violation, index) => <li key={`${violation.code}-${index}`}><strong>{violation.code.replaceAll('_', ' ')}</strong>: {violation.message}</li>)}</ul>
        </details> : <p className="validation-pass">Independent validation: {validation?.status ?? 'Not run'} · {validation?.total_hard_constraints_checked ?? 0} rules checked</p>}
        <div className="engine-actions" aria-label="Timetable analysis actions">
          <button className="btn neutral" disabled={!!active} onClick={() => void validate()}>{active === 'validate' ? 'Validating…' : 'Validate timetable'}</button>
          <button className="btn neutral" disabled={!!active} onClick={() => void conflicts()}>{active === 'conflicts' ? 'Loading…' : 'View conflicts'}</button>
          <button className="btn neutral" disabled={!!active} onClick={() => void fairness()}>{active === 'fairness' ? 'Loading…' : 'Student fairness'}</button>
          <button className="btn neutral" disabled={!!active} onClick={() => void resources()}>{active === 'resources' ? 'Loading…' : 'Resource allocation'}</button>
          {generationId && <button className="btn neutral" disabled={!!active} onClick={() => void request('alternatives', `/api/generations/${generationId}/alternatives`)}>{active === 'alternatives' ? 'Loading…' : `Compare alternatives (${alternatives.length})`}</button>}
        </div>
        {error && <p role="alert" className="engine-error">{error}</p>}
        {detail && <details className="engine-result" open><summary>Latest analysis result</summary><pre>{JSON.stringify(detail, null, 2)}</pre></details>}
        {metrics && <p className="engine-note">Fairness score: {metrics.fairness_score ?? '—'} · Average preparation gap: {metrics.average_preparation_gap_minutes ?? '—'} min · Minimum gap: {metrics.minimum_preparation_gap_minutes ?? '—'} min · Formula: {metrics.fairness_formula}</p>}
        {!!alternatives.length && <div className="table-wrap"><table className="report-table"><thead><tr><th>Profile</th><th>Violations</th><th>Avg gap</th><th>Min gap</th><th>Same-day</th><th>Hall use</th><th>Quality</th></tr></thead><tbody>{alternatives.map((alternative) => <tr key={alternative.profile}><td>{alternative.profile}</td><td>{alternative.hard_constraint_violations}</td><td>{alternative.average_preparation_gap_minutes ?? '—'}</td><td>{alternative.minimum_preparation_gap_minutes ?? '—'}</td><td>{alternative.same_day_students}</td><td>{alternative.hall_utilization_percent ?? '—'}%</td><td>{alternative.quality_score ?? '—'}</td></tr>)}</tbody></table></div>}
        {generationId && <div className="engine-actions engine-approval">
          <label>Holiday simulation <input type="date" value={holiday} onChange={(event) => setHoliday(event.target.value)} /></label>
          <button className="btn neutral" disabled={!!active || !holiday} onClick={() => void simulateHoliday()}>{active === 'simulate' ? 'Simulating…' : 'Run what-if simulation'}</button>
          <label>Admin token <input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} /></label>
          <button className="btn yellow" disabled={!!active || !report.approval_allowed || !validation?.approval_allowed || !token} onClick={() => void approve()} title={!report.approval_allowed ? 'Only a feasible, validated schedule can be approved.' : undefined}>{active === 'approve' ? 'Approving…' : 'Approve timetable'}</button>
        </div>}
      </>}
      <div className="table-wrap">
        <table className="report-table">
          <thead><tr><th>Date</th><th>Time</th><th>Exam</th><th>Hall</th><th>Invigilator</th><th>Student Roll Numbers</th></tr></thead>
          <tbody>{ordered(exams).map((exam) => <tr key={exam.code}>
            <td>{exam.day ? format(exam.day, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}</td>
            <td>{exam.day ? `${clock(exam.start, fullTime)}${exam.duration ? `–${clock(exam.start + exam.duration, fullTime)}` : ''}` : '—'}</td>
            <td>{exam.name}</td><td>{exam.room || '—'}</td><td>{exam.teacher || '—'}</td><td>{(exam.students ?? []).join(', ')}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}
