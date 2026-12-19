import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({ preview: { port: 4201, host: '127.0.0.1' } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true })
  const dialog = page.getByRole('dialog')
  await page.goto(url)
  await button('Save on device').click()
  await page.locator('.toast').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => window.scrollY), 0)
  await page.getByText('3 active').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: '../.test-output/desktop.png', fullPage: true })
  await button('Review conflicts').click()
  await dialog.getByText('Generate timetable').click()
  await dialog.getByText('3 exams moved · 45 unchanged · 0 conflicts').waitFor()
  await button('Apply draft').click()
  await button('Publish timetable').click()
  await button('Confirm publication').click()
  await page.reload()
  await page.getByText('Published', { exact: true }).waitFor()
  await button('Next week').click()
  await button('Previous week').click()
  await page.locator('.exam-row').nth(1).click()
  await dialog.getByLabel('Hall').selectOption('6')
  await button('Save draft').click()
  await page.getByText('Draft', { exact: true }).waitFor()
  await link('Timetable').click()
  await page.getByRole('searchbox').fill('Machine Learning')
  assert.equal(await page.locator('button.exam-row').count(), 1)
  await button('Calendar').click()
  await link('Resources').click()
  await link('Invigilators').click()
  await page.locator('.resources button').first().click()
  await button('Back to resources').click()
  await link('What-if').click()
  await button('Run simulation').click()
  await dialog.getByText(/exams moved/).waitFor()
  await page.keyboard.press('Escape')
  await link('Analytics').click()
  await page.getByText('Exams by date').waitFor()
  await page.locator('.recharts-wrapper').waitFor()
  await link('Reports').click()
  const download = page.waitForEvent('download')
  await button('Export CSV').click()
  assert.ok((await download).suggestedFilename().endsWith('.csv'))
  await button('Import data').click()
  const sample = page.waitForEvent('download')
  await button('Download sample CSV').click()
  await page.getByLabel('Timetable CSV').setInputFiles(await (await sample).path())
  await dialog.getByRole('checkbox').check()
  await button('Replace timetable').click()
  await link('Overview').click()
  await button('Settings').click()
  await page.getByRole('checkbox').check()
  await button('Close').click()
  await page.getByText('13:30', { exact: true }).first().waitFor()
  await button('End Semester · January 2027').click()
  await button('Mid Semester · March 2027').click()
  await page.getByText('March 2027', { exact: true }).waitFor()
  console.log(
    'Passed desktop navigation, generation, publication, refresh, editing, filtering, simulation, reports, import and preferences.',
  )
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  mobile.setDefaultTimeout(5000)
  mobile.on('pageerror', (e) => errors.push(e.message))
  await mobile.goto(url)
  await mobile.getByText('Use temporarily').click()
  await mobile.locator('.toast').waitFor({ state: 'hidden' })
  await mobile.getByText('3 active').waitFor()
  await mobile.evaluate(() => document.fonts.ready)
  await mobile.screenshot({ path: '../.test-output/mobile.png', fullPage: true })
  await mobile.locator('.week button').nth(1).click()
  assert.equal(await mobile.locator('button.exam-row').count(), 2)
  await mobile.getByLabel('Open navigation').click()
  await mobile.getByRole('dialog').getByText('Timetable').click()
  await mobile.getByRole('searchbox').waitFor()
  for (const width of [320, 375, 390, 520, 720, 768, 950, 960, 1080, 1280, 1440]) {
    await page.setViewportSize({ width, height: 880 })
    for (const route of [
      '/',
      '/timetable',
      '/what-if',
      '/analytics',
      '/resources',
      '/reports',
      '/help',
      '/terms',
      '/privacy',
      '/refunds',
      '/cookies',
      '/invalid',
    ]) {
      await page.goto(url + '#' + route)
      await page.waitForFunction(
        (route) =>
          document
            .querySelector('h1')
            .textContent.toLowerCase()
            .startsWith(
              { '/': 'exam', '/refunds': 'refund', '/cookies': 'cookie', '/invalid': '404' }[
                route
              ] ?? route.slice(1),
            ),
        route,
      )
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      assert.equal(overflow, false, 'Overflow on ' + route + ' at ' + width + 'px')
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed mobile navigation and page width checks for 12 destinations at 11 viewport sizes. No browser errors.',
  )
} finally {
  await browser.close()
  await server.close()
}
