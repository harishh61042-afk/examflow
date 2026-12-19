import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, Copy, Mail, Phone, MessageSquareText } from 'lucide-react'
import { format, clock, type Exam } from './model'
import type { Preferences } from './storage'

const org = import.meta.env.VITE_ORGANIZATION?.trim()
const email = import.meta.env.VITE_CONTACT_EMAIL?.trim()
const phone = import.meta.env.VITE_CONTACT_PHONE?.trim()
const address = import.meta.env.VITE_BUSINESS_ADDRESS?.trim()
const deletionText =
  'Please check whether your office holds any ExamFlow records about me and explain how I can request their deletion. Please provide a secure way to verify my identity.'
export const pages: Record<string, [string, string]> = {
  '/': ['Timetable', 'View the generated class or exam timetable.'],
  '/timetable': ['Timetable', 'Find exam times, filter papers and edit room assignments.'],
  '/resources': ['Resources', 'View halls, invigilators and exam groups.'],
  '/resources/halls': ['Exam halls', 'Find the sessions assigned to each hall.'],
  '/resources/faculty': ['Invigilators', 'Review exam supervision duties by invigilator.'],
  '/resources/groups': ['Exam groups', 'Review the examination sessions assigned to each student group.'],
  '/reports': ['Reports', 'Print or export timetables, hall schedules and invigilation rosters.'],
  '/what-if': [
    'What-if simulation',
    'Preview schedule changes for a closure, absence or postponed paper.',
  ],
  '/privacy': ['Privacy policy', 'How ExamFlow processes schedules and how to delete saved data.'],
  '/terms': ['Terms and conditions', 'Terms of service for using the ExamFlow scheduling demo.'],
  '/refunds': ['Refund policy', 'Costs, billing and refunds for this ExamFlow demo.'],
  '/cookies': ['Cookie policy', 'Choose whether to save your schedule and campaign information.'],
  '/help': [
    'Help and contact',
    'Find answers about schedules, data storage and requests for help.',
  ],
}
export const infoLinks = ['/privacy', '/terms', '/refunds', '/cookies', '/help']
const faq = [
  [
    'How do I remove an overlap?',
    'Open Review conflicts and select an exam to change its time, hall or invigilator. Generate timetable proposes changes that you can inspect before applying.',
  ],
  [
    'How do I add a timetable?',
    'Choose Import Excel and use the Students and Class Teachers sheets in the template. Each student needs a roll number and class number; each class-teacher row assigns a teacher to a class.',
  ],
  [
    'What happens when I publish?',
    'The timetable is marked as published in your browser. This does not send messages or update your institution’s official records.',
  ],
  [
    'Can I recover my work?',
    'Choose Save on device before leaving the page, or export a CSV from Reports. In temporary mode a refresh clears the current workspace.',
  ],
  [
    'How can I use the keyboard?',
    'Press Tab to move between controls, Enter to follow links and Escape to close dialogs. Ctrl + K or Command + K opens site search. The first Tab stop skips the header.',
  ],
]
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [result, set] = useState('')
  return (
    <>
      <button
        className="btn neutral"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            set('Copied to clipboard.')
          } catch {
            set('Clipboard unavailable. Select the text and copy it manually.')
          }
        }}
      >
        <Copy size={16} />
        {label}
      </button>
      <span role="status">{result}</span>
    </>
  )
}
export function StorageChoice({
  current,
  apply,
  source,
  close,
}: {
  current: Preferences | null
  apply: (p: Preferences) => void
  source: string
  close: () => void
}) {
  const [campaign, setCampaign] = useState(current?.campaign ?? false)
  return (
    <div className="storage-choice">
      <p>
        ExamFlow sets no cookies. Save schedules and preferences on this device or keep them in
        memory until you reload. We remember your choice.
      </p>
      <label>
        <input type="checkbox" checked={campaign} onChange={(e) => setCampaign(e.target.checked)} />
        Keep campaign tags in this tab for this visit
      </label>
      {source && <p>Campaign source, medium or name · {source}</p>}
      <div className="inline-actions">
        <button className="btn neutral" onClick={() => apply({ remember: false, campaign })}>
          Use temporarily
        </button>
        <button className="btn neutral" onClick={() => apply({ remember: true, campaign })}>
          Save on device
        </button>
        <Link to="/cookies" onClick={close}>
          Cookie policy
        </Link>
      </div>
    </div>
  )
}
function Contact() {
  return (
    <section>
      <h2>Contact</h2>
      {org && <h3>{org}</h3>}
      {address && <p>{address}</p>}
      {email && (
        <a className="contact-link" href={'mailto:' + email}>
          <Mail size={16} />
          {email}
        </a>
      )}
      {phone && (
        <a className="contact-link" href={'tel:' + phone.replace(/[^+0-9]/g, '')}>
          <Phone size={16} />
          {phone}
        </a>
      )}
      {!email && !phone && (
        <p>
          For timetable corrections or questions about official records, contact your institution’s
          examination office through its usual support channel.
        </p>
      )}
    </section>
  )
}
type InfoProps = {
  path: string
  settings: () => void
  erase: () => void
  preferences: Preferences | null
}
export function Info({ path, settings, erase, preferences }: InfoProps) {
  if (!infoLinks.includes(path))
    return (
      <article className="card info">
        <h1>404 · Page not found</h1>
        <p>This page is unavailable. Check the address or return to the exam schedule.</p>
        <Link className="btn yellow" to="/">
          Go to overview
        </Link>
      </article>
    )
  return (
    <article className="card info">
      <h1>{pages[path][0]}</h1>
      <p>
        Last updated <time dateTime="2026-12-19">19 December 2026</time>
      </p>
      {path === '/privacy' && (
        <>
          <section>
            <h2>What the demo uses</h2>
            <p>
              ExamFlow reads the Excel workbook you select in this browser. It uses student roll
              numbers, class numbers and teacher names to create a class timetable. The original
              workbook stays on your device. Search terms stay in the current view.
            </p>
          </section>
          <section>
            <h2>Who can see the data</h2>
            <p>
              Anyone using this browser profile can open saved schedules. ExamFlow does not send
              timetable entries to a server, advertising service or analytics provider. Hosting
              services may receive ordinary page requests including your IP address and the
              requested URL.
            </p>
          </section>
          <section>
            <h2>Children’s information</h2>
            <p>
              The timetable can include student roll numbers, class numbers and teacher names.
              Avoid adding student names, dates of birth, contact details or other sensitive
              information. Use only workbooks you are authorized to handle. This app does not
              provide student accounts or manage consent.
            </p>
          </section>
          <section>
            <h2>Retention and deletion</h2>
            <p>
              Saved cycles, settings and recent changes stay in this browser until you remove them.
              You can clear all ExamFlow data here, including storage preferences. Close other
              ExamFlow tabs first. Delete any downloaded reports separately.
            </p>
            <button className="btn neutral" onClick={erase}>
              Delete my data
            </button>
            <Link to="/help">Request deletion of other records</Link>
          </section>
          <Link to="/cookies">Review cookies and storage</Link>
        </>
      )}
      {path === '/terms' && (
        <>
          <section>
            <h2>Terms of service</h2>
            <p>
              Use this workspace for class timetables. Only import files you have permission to
              use, and keep sensitive information out of the workbook.
            </p>
          </section>
          <section>
            <h2>Review your timetable</h2>
            <p>
              Each exam lasts two hours. The scheduler checks shared groups, halls and invigilators
              for overlaps. It does not check individual registrations, absences or institutional
              policies. Review results independently before making scheduling decisions.
            </p>
          </section>
          <section>
            <h2>Saving and publishing</h2>
            <p>
              Publishing changes the status in your browser. It does not distribute a timetable. You
              are responsible for retaining exports you need and protecting copies on shared
              devices.
            </p>
          </section>
          <section>
            <h2>Credits</h2>
            <p>The project uses a custom vector logo, DM Sans and Lucide icons.</p>
            <div className="inline-actions">
              <a href="/font-license.txt">DM Sans license</a>
              <a href="/icon-license.txt">Lucide license</a>
            </div>
          </section>
          <Link to="/refunds">Read the refund policy</Link>
        </>
      )}
      {path === '/cookies' && (
        <>
          <section>
            <h2>Storage on this device</h2>
            <p>
              This demo uses no cookies. Your storage choice is kept in local storage until you
              delete it. Saving on the device also stores schedules, notification history, theme,
              cycle and time preferences. Temporary mode clears your work on reload.
            </p>
          </section>
          <section>
            <h2>Optional campaign information</h2>
            <p>
              With your permission, the source, medium and campaign name in a link are stored in
              this tab until it closes or you switch the option off. You can see them in storage
              settings. The app sends no campaign reports.
            </p>
          </section>
          <p>
            Current choice ·{' '}
            {preferences
              ? preferences.remember
                ? 'Save on device'
                : 'Temporary'
              : 'Undecided, using memory only'}
          </p>
          <div className="inline-actions">
            <button className="btn neutral" onClick={settings}>
              Storage settings
            </button>
            <button className="btn neutral" onClick={erase}>
              Delete my data
            </button>
          </div>
        </>
      )}
      {path === '/refunds' && (
        <section>
          <h2>No charges</h2>
          <p>
            This demo is free. It does not collect payment details, sell subscriptions or process
            purchases. There are no charges to refund. For fees paid directly to an institution,
            contact its accounts office.
          </p>
        </section>
      )}
      {path === '/help' && (
        <>
          <section>
            <h2>Frequently asked questions</h2>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
          <Contact />
          <section>
            <h2>Data deletion requests</h2>
            <p>
              For this browser, choose Delete my data. For records held by an institution, copy this
              request to its examination office. The demo cannot send it for you.
            </p>
            <blockquote>{deletionText}</blockquote>
            <div className="inline-actions">
              <CopyButton text={deletionText} label="Copy request" />
              {email && (
                <a
                  href={
                    'mailto:' +
                    email +
                    '?subject=Data%20deletion%20request&body=' +
                    encodeURIComponent(deletionText)
                  }
                >
                  Open email draft
                </a>
              )}
            </div>
            <button className="btn neutral" onClick={erase}>
              Delete my data
            </button>
          </section>
        </>
      )}
      {path !== '/help' && <Contact />}
    </article>
  )
}
export function SiteSearch({
  exams,
  open,
  close,
  fullTime,
}: {
  exams: Exam[]
  open: (e: Exam) => void
  close: () => void
  fullTime: boolean
}) {
  const [term, set] = useState('')
  const query = term.trim().toLowerCase()
  const links = Object.entries(pages).filter(([, entry]) =>
    entry.join(' ').toLowerCase().includes(query),
  )
  const papers = query
    ? exams.filter((e) =>
        [e.code, e.name, e.day, e.teacher, e.room, e.type]
          .join(' ')
          .toLowerCase()
          .includes(query),
      )
    : []
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    requestAnimationFrame(() => input.current?.focus())
  }, [])
  return (
    <div className="site-search">
      <label>
        Search pages, papers, dates, halls or invigilators
        <input ref={input} type="search" value={term} onChange={(e) => set(e.target.value)} />
      </label>
      <p role="status">
        {query?'Search results':'Pages'}
      </p>
      {papers.map((e) => (
        <button key={e.code} className="choice between" onClick={() => open(e)}>
          <span>
            {e.name} · {e.code}
          </span>
          <small>
            {format(e.day)} · {clock(e.start, fullTime)}
          </small>
        </button>
      ))}
      {links.map(([url, [label]]) => (
        <Link className="choice between" key={url} to={url} onClick={close}>
          {label}
          <ArrowUpRight size={16} />
        </Link>
      ))}
      {!links.length && !papers.length && <p>Try a subject code or a shorter search.</p>}
    </div>
  )
}
export function Footer({ settings, erase }: { settings: () => void; erase: () => void }) {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    function update() {
      const remaining = document.documentElement.scrollHeight - innerHeight
      setProgress(remaining > 0 ? Math.min(1, Math.max(0, scrollY / remaining)) : 0)
    }
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return (
    <>
      <footer>
        <span>
          © {new Date().getFullYear()} {org || 'ExamFlow'}
        </span>
        {infoLinks.map((url) => (
          <Link key={url} to={url}>
            {pages[url][0]}
          </Link>
        ))}
        <button onClick={settings}>Storage settings</button>
        <button onClick={erase}>Delete my data</button>
      </footer>
      <div
        className="scroll-meter"
        aria-hidden="true"
        style={{ transform: 'scaleX(' + progress + ')' }}
      />
      <div className="utilities">
        {progress > 0.1 && (
          <button
            aria-label="Back to top"
            title="Back to top"
            className="round"
            onClick={() => {
              window.scrollTo(0, 0)
              document.querySelector<HTMLElement>('.brand')?.focus({ preventScroll: true })
            }}
          >
            <ArrowUp size={18} />
          </button>
        )}
        <Link className="round" aria-label="Contact and help" title="Contact and help" to="/help">
          <MessageSquareText size={18} />
        </Link>
      </div>
    </>
  )
}
