import { createServer } from 'node:http'
import { generateExamTimetable } from './examScheduler.ts'

const port = Number(process.env.PORT) || 3001
const maxRequestBytes = 12_000_000

function send(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(data))
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > maxRequestBytes) throw Object.assign(new Error('The imported data is too large.'), { status: 413 })
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Send valid JSON timetable data.'), { status: 400 })
  }
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
  if (request.method === 'GET' && pathname === '/api/health') {
    send(response, 200, { ok: true })
    return
  }
  if (request.method !== 'POST' || pathname !== '/api/schedule') {
    send(response, 404, { error: 'Endpoint not found.' })
    return
  }

  try {
    const body = await readJson(request)
    const keys = ['studentRows', 'registrationRows', 'slotRows', 'hallRows', 'facultyRows']
    if (!body || keys.some((key) => !Array.isArray(body[key])))
      throw Object.assign(new Error('All five exam workbook tables are required.'), { status: 400 })
    const exams = generateExamTimetable(
      body.studentRows,
      body.registrationRows,
      body.slotRows,
      body.hallRows,
      body.facultyRows,
    )
    send(response, 200, { exams })
  } catch (error) {
    send(response, error.status || 422, { error: error.message || 'Could not create the timetable.' })
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`ExamFlow backend listening at http://127.0.0.1:${port}`)
})
