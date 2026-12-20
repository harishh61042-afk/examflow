import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, NavLink, Routes, Route, useLocation, useNavigate, useNavigationType, Link } from 'react-router-dom'
import { Footer, Info, SiteSearch, StorageChoice, pages, infoLinks } from './Info'
import {
  loadWorkspace,
  storeWorkspace,
  preferences,
  choose,
  campaignSource,
  clearCampaign,
  preferenceKey,
  clearData,
  storageKeys,
  type Preferences,
} from './storage'
import {
  Bell,
  Search,
  Moon,
  Sun,
  CalendarCheck,
  Download,
  Trash2,
  Upload,
  CalendarDays,
  ChevronDown,
  LayoutDashboard, Building2, GitCompareArrows, FileChartColumn,
  Menu,
  Check,
  CheckCircle2,
  Send,
  TriangleAlert,
  Settings,
} from 'lucide-react'
import { Timetable } from './Dashboard'
import ClassTimetableView from './ClassTimetable'
import {Modal,Status,Changes,impact} from './UI'
import {Empty} from './ClassTimetable'
const ExamTimetable=lazy(()=>import('./ExamTimetable'))
const ImportForm=lazy(()=>import('./ImportForm'))
import { ExamEditor, Reports, Resources, Simulation, downloadTimetable } from './Pages'
import {
  clock,
  conflictLabels,
  conflicts,
  format,
  generate,
  ordered,
  type Cycle,
  type ImportedTimetable,
  type Exam,
  type Restriction,
  emptyCycle,
} from './model'
import '@fontsource-variable/dm-sans'
import './styles.css'
import './site.css'

const nav = [
  ['Overview', '/', LayoutDashboard],
  ['Exam timetable', '/timetable',CalendarDays],
  ['Resources', '/resources',Building2],
  ['What-if', '/what-if',GitCompareArrows],
  ['Reports', '/reports',FileChartColumn],
] as const
type ModalName =
  | 'cycles'
  | 'settings'
  | 'search'
  | 'storage'
  | 'erase'
  | 'forget'
  | 'notifications'
  | 'conflicts'
  | 'generate'
  | 'publish'
  | 'edit'
  | 'import'
  | 'menu'
  | 'deleteCycle'
function App() {
  const [start] = useState(loadWorkspace)
  const [cycles, setCycles] = useState(start.cycles)
  const [idx, setIdx] = useState(start.idx)
  const [dark, setDark] = useState(start.dark)
  const [prefs, setPrefs] = useState(preferences)
  const [pending, setPending] = useState<Preferences | null>(null)
  const [source, setSource] = useState('')
  const [failure, setFailure] = useState('')
  const main = useRef<HTMLElement>(null)
  const cycle = cycles[idx],
    exams = cycle.exams
  const [fullTime, setFullTime] = useState(start.fullTime)
  const today = new Date().toISOString().slice(0, 10)
  const [day, setDay] = useState(exams[0]?.day || today)
  const [modal, setModal] = useState<ModalName | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)
  const [selected, setSelected] = useState<Exam | null>(exams[0] ?? null)
  const [proposal, setProposal] = useState<Exam[]>([])
  const [message, setMessage] = useState('')
  const [unread, setUnread] = useState(start.unread)
  const {pathname:path,key}=useLocation()
  const navigate=useNavigate()
  const action=useNavigationType()
  const scroll=useRef(new Map<string,number>())
  const [dirty,setDirty]=useState(false)
  const [problem,setProblem]=useState('')
  const populated=!!(exams.length||cycle.classTimetable?.assignments.length)
  const report=cycle.engineReport
  const status=cycle.published?'Published':report?.approved_at?'Approved':!populated?'No timetable':report&&!report.approval_allowed?'Needs review':'Draft'
  useLayoutEffect(()=>{
    history.scrollRestoration='manual'
    const restore=action==='POP'?scroll.current.get(key):0
    if(action!=='REPLACE')window.scrollTo(0,restore??0)
    return ()=>{scroll.current.set(key,window.scrollY)}
  },[key,action])
  useEffect(()=>{setDirty(false)},[modal])
  const issues = useMemo(()=>conflicts(exams),[exams])
  const [title, description] = Object.hasOwn(pages, path)
    ? pages[path]
    : ['Page not found', 'Return to the ExamFlow overview or search for a page.']
  const isWorkspace = Object.hasOwn(pages, path) && !infoLinks.includes(path)
  const close = () => setModal(null)
  const open = (e: Exam) => {
    setSelected(e)
    setModal('edit')
  }
  const props = { exams, day, setDay, fullTime, open, issues }
  const settings = () => setModal('storage')
  const erase = () => setModal('erase')
  function apply(next: Preferences, confirmed = false) {
    try {
      if (
        !confirmed &&
        !next.remember &&
        storageKeys.some((key) => localStorage.getItem(key) !== null)
      ) {
        setPending(next)
        setModal('forget')
        return
      }
      choose(next)
      setFailure('')
      setMessage(next.remember ? 'Saving on this device enabled.' : 'Temporary mode enabled.')
    } catch {
      setFailure(
        'Browser storage is unavailable. Changes may not persist. Check your browser settings to remove any saved data.',
      )
    }
    setPrefs(next)
    close()
  }
  useEffect(() => {
    if (!prefs?.remember) return
    try {
      storeWorkspace({ cycles, idx, fullTime, unread, dark })
    } catch {
      setFailure('Could not save changes on this device. Export your timetable before leaving.')
    }
  }, [prefs, cycles, idx, fullTime, unread, dark])
  useEffect(() => {
    if (!prefs) return
    try {
      setSource(campaignSource(prefs.campaign))
    } catch {
      setFailure('Campaign settings could not be applied in this browser.')
    }
  }, [prefs])
  useEffect(() => {
    function syncChoice(event: StorageEvent) {
      if (event.key !== null && event.key !== preferenceKey) return
      const latest = preferences()
      if (!latest?.campaign) clearCampaign()
      if (!latest) {
        window.location.reload()
        return
      }
      if (!latest.remember || prefs?.remember) setPrefs(latest)
    }
    window.addEventListener('storage', syncChoice)
    return () => window.removeEventListener('storage', syncChoice)
  }, [prefs])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#0f172a' : '#f8fafc')
  }, [dark])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !modal) {
        e.preventDefault()
        setModal('search')
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [modal])
  useEffect(() => {
    function tap(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest('button')
      if (!button || (button as HTMLButtonElement).disabled) return
      try {
        navigator.vibrate?.(8)
      } catch {
        // Haptics are optional and unavailable in some browsers.
      }
    }
    document.addEventListener('click', tap, true)
    return () => document.removeEventListener('click', tap, true)
  }, [])
  const lastPath = useRef(path)
  useEffect(() => {
    const pageTitle = title + (path==='/'?' overview':path==='/timetable'?' · Exam sessions':'') + ' | ExamFlow AI'
    document.title = pageTitle
    document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', pageTitle)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', pageTitle)
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description)
    document.querySelector('meta[name="robots"]')?.setAttribute('content',infoLinks.includes(path)?'index,follow':'noindex,nosnippet')
    setProblem('')
    setModal(null)
    if (lastPath.current !== path) main.current?.focus({ preventScroll: true })
    lastPath.current = path
  }, [path, title, description])
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(''), 3600)
    return () => clearTimeout(t)
  }, [message])
  function save(list: Exam[], action: string, published = false) {
    setCycles(
      cycles.map((c, i) =>
        i !== idx
          ? c
          : {
              ...cycle,
              exams: ordered(list),
              engineReport: undefined,
              generationId: undefined,
              published,
              notices: [action, ...cycle.notices].slice(0, 12),
            },
      ),
    )
    setMessage(action)
    setUnread(true)
    close()
  }
  function saveImportedTimetable(timetable: ImportedTimetable) {
    setCycles(
      cycles.map((c, i) =>
        i === idx
          ? {
              ...c,
              exams: timetable.kind === 'exams' ? timetable.exams : [],
              classTimetable: timetable.kind === 'classes' ? timetable.classTimetable : undefined,
              engineReport: timetable.kind === 'exams' ? timetable.report : undefined,
              generationId: timetable.kind === 'exams' ? timetable.generationId : undefined,
              published: false,
              notices: ['Timetable created', ...c.notices].slice(0, 12),
            }
          : c,
      ),
    )
    setDay(timetable.kind === 'exams' ? timetable.exams[0]?.day || today : today)
    setMessage(timetable.kind==='classes'?'Class timetable created.':timetable.report?.approval_allowed?'Timetable generated and validated.':'Draft imported. Review the findings before approval.')
    if(path!=='/')navigate('/')
    setUnread(true)
    close()
  }
  function deleteCycle(target: number) {
    const nextCycles = cycles.length === 1
      ? [{ ...emptyCycle(), name: 'Current cycle' }]
      : cycles.filter((_, i) => i !== target)
    const nextIdx = cycles.length === 1
      ? 0
      : idx === target
        ? Math.min(target, nextCycles.length - 1)
        : idx > target ? idx - 1 : idx
    setCycles(nextCycles)
    setIdx(nextIdx)
    setDay(nextCycles[nextIdx].exams[0]?.day || today)
    setDeleteTarget(null)
    setModal(null)
    setMessage('Timetable deleted')
  }
  function preview(restriction?: Restriction) {
    setProblem('')
    try {
      setProposal(generate(exams, restriction))
      setModal('generate')
    } catch (error) {
      close()
      setProblem(error instanceof Error?error.message+'. Review available dates and try again.':'Unable to preview these changes. Check the assigned dates.')
    }
  }
  const moves = proposal.filter(
    (e) => !exams.some((o) => o.code === e.code && o.day === e.day && o.start === e.start),
  )
  const names: Record<ModalName, string> = {
    menu: 'Navigation',
    cycles: 'Exam cycle',
    settings: 'Settings',
    notifications: 'Notifications',
    search: 'Site search',
    storage: 'Cookies and storage',
    erase: 'Delete my data',
    forget: 'Remove saved schedules?',
    generate: 'Timetable preview',
    edit: selected?.name ?? 'Edit exam',
    publish: 'Publish timetable',
    conflicts: 'Conflict center',
    import: 'Import data',
    deleteCycle: 'Delete timetable?',
  }
  const menu = nav.map(([label, to, Icon]) => (
    <NavLink key={to} to={to} end={to === '/'} onClick={close}>
      <Icon size={17}/>{label}
    </NavLink>
  ))
  const cycleLabel = (c: Cycle) =>
    c.name || 'Current cycle'
  return (
    <div className="shell">
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          main.current?.focus()
          main.current?.scrollIntoView()
        }}
      >
        Skip to content
      </a>
      <header className="between">
        <div className="brand-group">
          <button
            className="mobile round"
            aria-label="Open navigation"
            onClick={() => setModal('menu')}
          >
            <Menu size={19} />
          </button>
          <Link className="brand" to="/" aria-label="ExamFlow home">
            <img src="/mark.svg" alt="" />
            ExamFlow <b>AI</b>
          </Link>
        </div>
        <nav aria-label="Main navigation">{menu}</nav>
        <div className="header-right">
          <button
            className="search-trigger"
            aria-label="Site search"
            aria-keyshortcuts="Control+K Meta+K"
            title="Search (Ctrl + K)"
            onClick={() => setModal('search')}
          >
            <Search size={19} />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="round"
            aria-label="Dark mode"
            title="Dark mode"
            aria-pressed={dark}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <button className="round" aria-label="Settings" title="Settings" onClick={() => setModal('settings')}>
            <Settings size={19} />
          </button>
          <button
            className="round relative"
            aria-label="Notifications" title="Notifications"
            onClick={() => {
              setModal('notifications')
              setUnread(false)
            }}
          >
            <Bell size={19} />
            {unread && (!!cycle.notices.length||!!issues.length) && <i />}
          </button>
        </div>
      </header>
      {failure && (
        <div className="error-banner" role="alert">
          {failure}
        </div>
      )}
      <main key={idx} id="content" ref={main} tabIndex={-1}>
        {isWorkspace ? (
          <>
            <div className="heading between">
              <div>
                <h1>{title}</h1>
                <div className="cycle">
                  <button onClick={() => setModal('cycles')}>
                    <CalendarDays size={16} />
                    {cycleLabel(cycle)}
                    <ChevronDown size={15} />
                  </button>
                  <Status tone={cycle.published||report?.approved_at?'good':status==='Needs review'?'warn':'plain'}>{status}</Status>
                </div>
              </div>
              {populated&&<div className="actions">
                <button className="btn neutral" onClick={()=>{downloadTimetable(cycle);setMessage('Timetable CSV download started.')}}>
                  <Download size={17}/> Download timetable
                </button>
                <button className="btn neutral" onClick={()=>setModal('import')}><Upload size={17}/>Import data</button>
                {issues.length?<button className="btn primary" onClick={()=>setModal('conflicts')}><TriangleAlert size={17}/>Review conflicts ({issues.length})</button>
                :report?path!=='/'&&<Link className="btn primary" to="/">Review results</Link>
                :!cycle.published?<button className="btn primary" onClick={()=>setModal('publish')}><Send size={17}/>Publish timetable</button>
                :!!exams.length&&<button className="btn primary" onClick={()=>preview()}><CalendarCheck size={17}/>Generate timetable</button>}
              </div>}
            </div>
            {problem&&<p role="alert">{problem}</p>}
            {!exams.length&&(!populated||path!=='/')?
              <Empty path={path} hasClass={populated} onImport={()=>setModal('import')}/>:
            <Suspense fallback={<div className="card skeleton" role="status">Loading timetable…</div>}>
            <Routes>
              <Route
                path="/"
                element={exams.length ? <ExamTimetable key={cycle.generationId||'local'} exams={exams} report={report} generationId={cycle.generationId} fullTime={fullTime} notify={setMessage} approved={approved_at=>{
                  setCycles(current=>current.map((c,i)=>i===idx&&c.engineReport&&c.generationId===cycle.generationId?{...c,engineReport:{...c.engineReport,approved_at},notices:['Timetable approved on the server',...c.notices].slice(0,12)}:c))
                  setUnread(true)
                }}/> : <ClassTimetableView timetable={cycle.classTimetable} />}
              />
              <Route path="/timetable" element={<Timetable {...props} />} />
              <Route path="/resources/:tab?" element={<Resources {...props} />} />
              <Route path="/what-if" element={<Simulation {...props} run={preview} />} />
              <Route path="/reports" element={<Reports cycle={cycle} fullTime={fullTime} notify={setMessage}/>} />
            </Routes></Suspense>}
          </>
        ) : (
          <Info path={path} settings={settings} erase={erase} preferences={prefs} />
        )}
      </main>
      {!prefs && (
        <section className="card consent" aria-label="Cookies and storage">
          <div>
            <h2>Save work on this device?</h2>
            <p>
              No cookies. Temporary work clears on reload. We remember your choice.{' '}
              <button onClick={settings}>Storage options</button>
            </p>
          </div>
          <div className="inline-actions">
            <button
              className="btn neutral"
              onClick={() => apply({ remember: false, campaign: false })}
            >
              Use temporarily
            </button>
            <button
              className="btn neutral"
              onClick={() => apply({ remember: true, campaign: false })}
            >
              Save on device
            </button>
          </div>
        </section>
      )}
      <Footer settings={settings} erase={erase} />
      {modal && (
        <Modal key={modal} title={names[modal]} close={close} dirty={dirty&&(modal==='edit'||modal==='import')}>
          {modal === 'menu' && (
            <div className="mobile-links">
              {menu}
              <Link to="/help" onClick={close}>
                Help and contact
              </Link>
              <button className="choice" onClick={settings}>
                Storage settings
              </button>
            </div>
          )}
          {modal === 'search' && (
            <SiteSearch exams={exams} open={open} close={close} fullTime={fullTime} />
          )}
          {modal === 'storage' && (
            <StorageChoice current={prefs} apply={apply} source={source} close={close} />
          )}
          {modal === 'forget' && pending && (
            <>
              <p>
                Temporary mode removes the saved copy of all cycles and preferences on this device.
                Your current work remains available until you reload.
              </p>
              <div className="inline-actions mt-5">
                <button className="btn neutral" onClick={close}>
                  Cancel
                </button>
                <button className="btn danger" onClick={() => apply(pending, true)}>
                  Remove saved copy
                </button>
              </div>
            </>
          )}
          {modal === 'erase' && (
            <>
              <p>
                Delete all local cycles, imports, preferences, campaign tags and notifications from
                this browser? Server records stay unchanged. Files you downloaded stay on your device.
              </p>
              <div className="inline-actions mt-5">
                <button className="btn neutral" onClick={close}>
                  Cancel
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    try {
                      clearData()
                      window.location.reload()
                    } catch {
                      close()
                      setFailure(
                        'Could not delete all saved data. Clear site data in your browser settings.',
                      )
                    }
                  }}
                >
                  Delete local data
                </button>
              </div>
            </>
          )}
          {modal === 'cycles' &&
            cycles.map((c, i) => (
              <div className="choice between" key={i}>
                <button
                  className="flex items-center gap-2"
                  onClick={() => {
                    setDay(c.exams[0]?.day || today)
                    setIdx(i)
                    close()
                  }}
                >
                  {cycleLabel(c)}
                  {i === idx && <Check size={17} />}
                </button>
                <button
                  className="round outline"
                  aria-label={`Delete ${cycleLabel(c)} timetable`}
                  title="Delete timetable"
                  onClick={() => {
                    setDeleteTarget(i)
                    setModal('deleteCycle')
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          {modal === 'deleteCycle' && deleteTarget !== null && (
            <>
              <p>
                Delete the timetable for {cycleLabel(cycles[deleteTarget])}? Its exams, imported
                class data and cycle notifications will be removed from this device.
                {cycles.length === 1 && ' A blank current cycle will remain.'}
              </p>
              <div className="inline-actions mt-5">
                <button className="btn neutral" onClick={() => { setDeleteTarget(null); close() }}>
                  Cancel
                </button>
                <button className="btn danger" onClick={() => deleteCycle(deleteTarget)}>
                  <Trash2 size={16} /> Delete timetable
                </button>
              </div>
            </>
          )}
          {modal === 'settings' && (
            <>
              <label className="between choice">
                24-hour time
                <input
                  type="checkbox"
                  checked={fullTime}
                  onChange={(e) => setFullTime(e.target.checked)}
                />
              </label>
              <p className="my-5">
                {prefs?.remember ? 'Saving on this device.' : 'Changes last until you reload.'} All
                exam times use IST.
              </p>
              <button className="choice" onClick={settings}>
                Storage settings
              </button>
              <button className="choice mb-4" onClick={erase}>
                Delete my data
              </button>
            </>
          )}
          {modal === 'notifications' && (
            <>
              {!!issues.length && (
                <button
                  onClick={() => setModal('conflicts')}
                  className="choice flex items-center gap-2"
                >
                  <TriangleAlert size={17} />
                  Scheduling conflicts to review
                </button>
              )}
              {!cycle.notices.length&&!issues.length&&<p>No notifications for this cycle.</p>}
              {cycle.notices.map((n, i) => (
                <div className="choice" key={i}>
                  {n}
                </div>
              ))}
            </>
          )}
          {modal === 'edit' && selected && (
            <ExamEditor
              exam={selected} dirty={setDirty} server={!!report}
              exams={exams}
              fullTime={fullTime}
              save={(e) => {
                save(
                  exams.map((o) => (o.code === e.code ? e : o)),
                  e.code + ' updated in draft',
                )
                setDay(e.day)
              }}
            />
          )}
          {modal === 'import' && (
            <Suspense fallback={<p role="status">Loading import tools…</p>}><ImportForm fullTime={fullTime} replacing={populated} dirty={setDirty} save={saveImportedTimetable}/></Suspense>
          )}
          {modal === 'conflicts' && (
            <>
              {!issues.length ? (
                <div className="flex items-center gap-3">
                  <CheckCircle2 />
                  No group, hall or invigilator overlaps.
                </div>
              ) : (
                <>
                  <p>Choose an exam to edit it or generate a local preview. Local changes do not update the server schedule.</p>
                  {issues.map(({ a, b, kind }) => (
                    <div className="choice" key={a.code + b.code + kind}>
                      <strong>
                        {conflictLabels[kind]} · {a.day?format(a.day):'Unscheduled'}
                      </strong>
                      {[a, b].map((e) => (
                        <button
                          key={e.code}
                          onClick={() => open(e)}
                          className="between issue-paper"
                        >
                          {e.name} <span>{e.day?clock(e.start, fullTime):'Set time'} ↗</span>
                        </button>
                      ))}
                    </div>
                  ))}
                  <button className="btn primary mt-5" onClick={() => preview()}>
                    <CalendarCheck size={17} />
                    Generate timetable
                  </button>
                </>
              )}
            </>
          )}
          {modal === 'generate' && (
            <>
              <p role="status">The {cycle.published?'published':'current'} timetable is unchanged. Applying this preview replaces your local schedule with a draft.</p>
              <p className="my-3">{impact(moves)}</p>
              <Status tone="info">Local overlap checks only</Status>
              {report&&<p className="warn">Applying this draft clears the local link to the server validation and alternatives.</p>}
              <Changes before={exams} after={proposal} fullTime={fullTime}/>
              <div className="inline-actions">
              {!!moves.length&&<button className="btn neutral" onClick={close}>Cancel</button>}
              <button
                className="btn primary"
                onClick={() => (moves.length ? save(proposal, 'New timetable generated') : close())}
              >
                {moves.length ? 'Apply draft' : 'Done'}
              </button></div>
            </>
          )}
          {modal === 'publish' && (
            <>
              <p>
                Mark this timetable as published for {cycleLabel(cycle)}? This updates only your
                browser.
              </p>
              <div className="inline-actions mt-5"><button className="btn neutral" onClick={close}>Cancel</button><button
                className="btn primary"
                onClick={() => save(exams, 'Timetable published locally', true)}
              >
                Confirm publication
              </button></div>
            </>
          )}
        </Modal>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
if (location.pathname !== '/' && location.pathname !== '/index.html') {
  history.replaceState(null, '', '/' + location.search + '#' + location.pathname)
}
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
