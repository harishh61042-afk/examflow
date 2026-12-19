import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import * as XLSX from 'xlsx'

const server = await preview({ preview: { port: 4201, host: '127.0.0.1' } })
const url = server.resolvedUrls.local[0].replace(/\/+$/, '')
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto(url)
  if (await page.getByRole('button', { name: 'Use temporarily' }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Use temporarily' }).click()
  }
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: '../.test-output/desktop.png', fullPage: true })

  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Roll Number', 'Class Number'],
    ['DEMO-101', 'BCA-1'],
    ['DEMO-102', 'BCA-1'],
    ['DEMO-201', 'BCA-2'],
  ]), 'Students')
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Class Number', 'Teacher Name'],
    ['BCA-1', 'Teacher One'],
    ['BCA-2', 'Teacher Two'],
  ]), 'Class Teachers')
  const workbook = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })

  await page.getByRole('button', { name: 'Import data' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Choose Excel or ZIP files').setInputFiles({
    name: 'examflow-ui-check.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: workbook,
  })
  await dialog.getByRole('region', { name: 'Files selected for import' }).getByRole('button', { name: 'Create timetable' }).click()
  await dialog.getByText('Timetable ready to create.').waitFor()
  await dialog.getByRole('button', { name: 'Create timetable' }).last().click()
  await page.getByRole('cell', { name: 'Teacher One' }).waitFor()
  assert.equal(await page.getByRole('row').count(), 3)
  assert.ok(await page.getByRole('cell', { name: /DEMO-101, DEMO-102/ }).count())

  await page.getByRole('button', { name: 'Publish timetable' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
  await page.getByText('Published', { exact: true }).waitFor()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '../.test-output/mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Exam timetable' }).click()
  await page.getByRole('heading', { name: 'Timetable' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log('Passed browser workbook import, timetable display, publication, mobile navigation, and runtime checks.')
} finally {
  await browser.close()
  await server.close()
}
