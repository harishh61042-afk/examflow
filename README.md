# ExamFlow

A responsive exam officer dashboard built with React, TypeScript, Vite and Tailwind CSS. The interface uses DM Sans, warm yellow (#FFDA58), charcoal (#282927), white cards and a gray-to-cream background.

## Run locally

Use Node.js 24 and npm. The project is split into `frontend` and `backend`. Start the backend and frontend in separate PowerShell windows.

```powershell
Set-Location backend
npm.cmd run dev
```

In a second window, run

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

Open the local URL Vite prints, normally [http://127.0.0.1:5173](http://127.0.0.1:5173). The Vite development server forwards timetable API requests to the backend on port 3001. Stop either server with Ctrl+C.

## Use the timetable

The workspace opens with an empty class timetable. Choose **Import data** to select Excel workbooks, a folder, or a ZIP file; you can also paste or drag files into the import area. For class timetables, use two sheets: **Students** has `Roll Number` and `Class Number`; **Class Teachers** has `Class Number` and `Teacher Name`. For exam schedules, a ZIP can contain workbooks for students, subject registrations, examination slots, examination halls, and faculty. The timetable shows student roll numbers and the assigned hall and invigilator.

Use **What-if** to preview a closure, absence or postponed paper. **Reports** exports the timetable, hall schedule or invigilation roster. **Settings** changes the time display. Use the moon or sun in the header to switch themes. Ctrl+K opens site search.

In **Help and contact**, expand the FAQ or copy a deletion request. The **Privacy policy** page and footer include **Delete my data**.

## Scope

This project has a React frontend and a small Node.js backend for exam timetable generation. It has no login, payment service, email delivery or shared database. Publishing sets a local status. The policy pages describe this version only.

Until a storage choice is made, changes stay in memory. **Use temporarily** remembers the choice and discards workspace changes on reload. **Save on device** stores both schedules, settings and notification history in this browser profile. The first time you open a previous version's saved workspace, you can keep it or confirm removal of the previous copy. Export any files you want to keep before clearing data.

**Storage settings** has a separate, optional campaign setting. With consent, the app keeps short source, medium and campaign labels from UTM parameters in session storage. Labels are visible in storage settings. It does not send them to a reporting service. Avoid identifying information in URLs.

The scheduler checks overlapping two-hour sessions for a shared group, hall or invigilator. It keeps existing assignments, then searches the next 30 days for an available session, skipping Sundays. This is a local scheduling heuristic with no optimality guarantee. CSV and Excel imports accept files up to 2 MB.

## Verification

From `frontend`, run

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:site
npm.cmd audit --omit=dev
```

Browser tests use installed Google Chrome through Playwright and a temporary Vite preview server. To use installed Microsoft Edge, set `$env:CHROME_CHANNEL = 'msedge'` first. The tests write desktop and mobile screenshots under `.test-output` in the project root.

The site check uses axe-core, exercises keyboard navigation and verifies links, storage choices and deletion. Automated checks cover the tested screens. A manual screen reader review is still useful before public use.

## Public launch

The project runs locally. No custom domain or hosting account has been configured. Before launch, supply the operator details in `frontend/.env.local` using the public fields in `frontend/.env.example`, then restart Vite or rebuild. These fields are visible in the browser. Only configured contact links appear.

Confirm the public domain with its owner, configure DNS and HTTPS at the chosen host, and verify the live address before announcing it. The static site requires root hosting with index.html as the app fallback. Navigation uses hash routes. The custom 404 is a screen inside the app. The hosting provider controls HTTP status codes. Review the policies against the actual operator, hosting, retention and audience before collecting real data.

## Third-party review

The browser uses React, React Router, Papa Parse, Lucide and the local DM Sans files. Tailwind generates the CSS. The app does not include external analytics, advertising, chat, payment or email SDKs. Browser checks reject unexpected external requests. Playwright and axe-core run only during development. The project uses a custom SVG logo and favicon and displays initials instead of portraits. Copies of the DM Sans and Lucide licenses are in `frontend/public`.
