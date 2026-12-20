import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, NavLink, Routes, Route, useLocation, Link } from 'react-router-dom'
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
  X,
  Menu,
  Check,
  CheckCircle2,
  Send,
  TriangleAlert,
  Settings,
} from 'lucide-react'
import { Timetable } from './Dashboard'
import ClassTimetableView from './ClassTimetable'
import ExamTimetable from './ExamTimetable'
import { ExamEditor, ImportForm, Reports, Resources, Simulation, downloadTimetable } from './Pages'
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
  ['Class timetable', '/'],
  ['Exam timetable', '/timetable'],
  ['Resources', '/resources'],
  ['What-if', '/what-if'],
  ['Reports', '/reports'],
]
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
function Modal({
  close,
  children,
  title,
}: {
  close: () => void
  children: ReactNode
  title: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-body">
        <div className="between mb-5">
          <h2 id="dialog-title">{title}</h2>
          <button aria-label="Close" className="round outline" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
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
  const [day, setDay] = useState(exams[0]?.day ?? today)
  const [modal, setModal] = useState<ModalName | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)
  const [selected, setSelected] = useState<Exam | null>(exams[0] ?? null)
  const [proposal, setProposal] = useState<Exam[]>([])
  const [message, setMessage] = useState('')
  const [unread, setUnread] = useState(start.unread)
  const path = useLocation().pathname
  const issues = conflicts(exams)
  const [title, description] = Object.hasOwn(pages, path)
    ? pages[path]
    : ['Page not found', 'Return to the ExamFlow overview or search for a page.']
  const isWorkspace = Object.hasOwn(pages, path) && !infoLinks.includes(path)
  const close = () => setModal(null)
  const open = (e: Exam) => {
    setSelected(e)
    setModal('edit')
  }
  const props = { exams, day, setDay, fullTime, open }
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
      ?.setAttribute('content', dark ? '#1c1e20' : '#efefeb')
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
  const lastPath = useRef(path)
  useEffect(() => {
    const pageTitle = title + ' | ExamFlow AI'
    document.title = pageTitle
    document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', pageTitle)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', pageTitle)
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description)
    window.scrollTo(0, 0)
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
    setDay(timetable.kind === 'exams' ? timetable.exams[0]?.day ?? today : today)
    setMessage('Timetable created')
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
    setDay(nextCycles[nextIdx].exams[0]?.day ?? today)
    setDeleteTarget(null)
    setModal(null)
    setMessage('Timetable deleted')
  }
  function preview(restriction?: Restriction) {
    try {
      setProposal(generate(exams, restriction))
      setModal('generate')
    } catch (error) {
      close()
      setMessage(String(error))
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
  const menu = nav.map(([label, to]) => (
    <NavLink key={to} to={to} end={to === '/'} onClick={close}>
      {label}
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
      <header className="between">
        <div className="flex gap-3 items-center">
          <button
            className="mobile round"
            aria-label="Open navigation"
            onClick={() => setModal('menu')}
          >
            <Menu size={19} />
          </button>
          <Link className="brand" to="/" aria-label="ExamFlow home">
            <img src="/mark.svg" alt="" />
            ExamFlow
          </Link>
        </div>
        <nav aria-label="Main navigation">{menu}</nav>
        <div className="header-right">
          <button
            className="round"
            aria-label="Site search"
            title="Search (Ctrl + K)"
            onClick={() => setModal('search')}
          >
            <Search size={19} />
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
          <button className="round" aria-label="Settings" onClick={() => setModal('settings')}>
            <Settings size={19} />
          </button>
          <button
            className="round relative"
            aria-label="Notifications"
            onClick={() => {
              setModal('notifications')
              setUnread(false)
            }}
          >
            <Bell size={19} />
            {unread && <i />}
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
                  <span className={cycle.published ? 'published' : ''}>
                    <i />
                    {cycle.published ? 'Published' : 'Draft'}
                  </span>
                </div>
              </div>
              <div className="actions">
                <button
                  className="btn neutral"
                  disabled={!exams.length && !cycle.classTimetable?.assignments.length}
                  onClick={() => downloadTimetable(cycle)}
                >
                  <Download size={17} />
                  Download timetable
                </button>
                <button className="btn" onClick={() => setModal('import')}>
                  <Upload size={17} />
                  Import data
                </button>
                {(title === 'Timetable' || !issues.length) && !cycle.published ? (
                  <button
                    className="btn yellow"
                    disabled={!!cycle.engineReport}
                    title={cycle.engineReport ? 'Use the validated server approval control in the timetable results.' : undefined}
                    onClick={() => setModal(issues.length ? 'conflicts' : 'publish')}
                  >
                    <Send size={17} />
                    Publish timetable
                  </button>
                ) : (
                  <button className="btn yellow" onClick={() => preview()}>
                    <CalendarCheck size={18} />
                    Generate timetable
                  </button>
                )}
              </div>
            </div>
            <Routes>
              <Route
                path="/"
                element={exams.length ? <ExamTimetable exams={exams} report={cycle.engineReport} generationId={cycle.generationId} /> : <ClassTimetableView timetable={cycle.classTimetable} />}
              />
              <Route path="/timetable" element={<Timetable {...props} />} />
              <Route path="/resources/:tab?" element={<Resources {...props} />} />
              <Route path="/what-if" element={<Simulation {...props} run={preview} />} />
              <Route path="/reports" element={<Reports cycle={cycle} />} />
            </Routes>
          </>
        ) : (
          <Info path={path} settings={settings} erase={erase} preferences={prefs} />
        )}
      </main>
      <Footer settings={settings} erase={erase} />
      {modal && (
        <Modal key={modal} title={names[modal]} close={close}>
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
                Temporary mode removes the saved copy of both cycles and preferences on this device.
                Your current work remains available until you reload.
              </p>
              <div className="inline-actions mt-5">
                <button className="btn neutral" onClick={close}>
                  Cancel
                </button>
                <button className="btn yellow" onClick={() => apply(pending, true)}>
                  Remove saved copy
                </button>
              </div>
            </>
          )}
          {modal === 'erase' && (
            <>
              <p>
                Delete both local cycles, imports, preferences, campaign tags and notifications from
                this browser? This reloads the demo. Files you downloaded stay on your device.
              </p>
              <div className="inline-actions mt-5">
                <button className="btn neutral" onClick={close}>
                  Cancel
                </button>
                <button
                  className="btn yellow"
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
                  Confirm deletion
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
                    setDay(c.exams[0]?.day ?? today)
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
                <button className="btn yellow" onClick={() => deleteCycle(deleteTarget)}>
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
              {cycle.notices.map((n, i) => (
                <div className="choice" key={i}>
                  {n}
                </div>
              ))}
            </>
          )}
          {modal === 'edit' && selected && (
            <ExamEditor
              exam={selected}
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
            <ImportForm
              save={saveImportedTimetable}
            />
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
                  <p>Choose an exam to edit it, or preview a new timetable that avoids overlaps.</p>
                  {issues.map(({ a, b, kind }) => (
                    <div className="choice" key={a.code + b.code + kind}>
                      <strong>
                        {conflictLabels[kind]} · {format(a.day)}
                      </strong>
                      {[a, b].map((e) => (
                        <button
                          key={e.code}
                          onClick={() => open(e)}
                          className="between issue-paper"
                        >
                          {e.name} <span>{clock(e.start, fullTime)} ↗</span>
                        </button>
                      ))}
                    </div>
                  ))}
                  <button className="btn yellow mt-5" onClick={() => preview()}>
                    <CalendarCheck size={17} />
                    Generate timetable
                  </button>
                </>
              )}
            </>
          )}
          {modal === 'generate' && (
            <>
              <p>Review the proposed changes before applying the draft.</p>
              {moves.map((e) => {
                const o = exams.find((t) => t.code === e.code)!
                return (
                  <div className="choice" key={e.code}>
                    <strong>{e.name}</strong>
                    <p>
                      {format(o.day)} {clock(o.start, fullTime)} → {format(e.day)}{' '}
                      {clock(e.start, fullTime)}
                    </p>
                  </div>
                )
              })}
              <p className="my-4">
                {moves.length
                  ? 'Applying this draft replaces the current local schedule.'
                  : 'The existing sessions already meet the overlap checks.'}
              </p>
              <button
                className="btn yellow"
                onClick={() => (moves.length ? save(proposal, 'New timetable generated') : close())}
              >
                {moves.length ? 'Apply draft' : 'Done'}
              </button>
            </>
          )}
          {modal === 'publish' && (
            <>
              <p>
                Mark this timetable as published for {cycleLabel(cycle)}? This updates only your
                browser.
              </p>
              <button
                className="btn yellow mt-6"
                onClick={() => save(exams, 'Timetable published locally', true)}
              >
                Confirm publication
              </button>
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
