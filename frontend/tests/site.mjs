import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const server = await preview({ preview: { port: 4203, host: '127.0.0.1' } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(5500)
  const errors = [],
    requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith('blob:')) requests.push(r.url())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const state = () =>
    page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      cookies: document.cookie,
    }))
  await page.goto(url + '?utm_source=test&utm_medium=email')
  await button('Use temporarily').waitFor()
  assert.deepEqual(await state(), { local: [], session: [], cookies: '' })
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to content')
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'content')
  await button('Use temporarily').click()
  await page.waitForFunction(() => !location.search)
  assert.deepEqual(await state(), { local: ['examflow.preferences'], session: [], cookies: '' })
  await page.keyboard.press('Control+k')
  await dialog.getByRole('searchbox').fill('CS301')
  await dialog.getByRole('button', { name: /Machine Learning/ }).click()
  await dialog.getByText('Save draft').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Storage settings' }).click()
  await dialog.getByRole('checkbox').check()
  await dialog.getByText('Save on device').click()
  await page.goto(url + '?utm_campaign=calendar')
  await page.waitForFunction(() => sessionStorage.getItem('examflow.campaign') === 'calendar')
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  const links = await page
    .locator('a[href]')
    .evaluateAll((els) => els.map((a) => a.getAttribute('href')))
  const paths = [...new Set(links.filter((s) => s.startsWith('#/')).concat('#/resources/halls'))]
  const failures = new Set()
  const scan = async (label) => {
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
    )
    for (const v of violations) failures.add(label + ' ' + JSON.stringify(v))
  }
  const icon = await page.locator('link[rel=icon]').getAttribute('href')
  assert.match(await (await page.request.get(new URL(icon, url).href)).text(), /<svg/)
  for (const mode of ['light', 'dark']) {
    if (mode === 'dark') await button('Dark mode').click()
    for (const path of paths) {
      await page.goto(url + path)
      await page.waitForFunction(
        (p) =>
          location.hash === p &&
          document.querySelector('main h1') &&
          document.title.startsWith(document.querySelector('main h1').innerText),
        path,
      )
      assert.doesNotMatch(await page.title(), /not found/i)
      assert.ok(await page.locator('meta[name=description]').getAttribute('content'))
      if (path === '#/analytics') await page.getByText('Exams by date').waitFor()
      if (path === '#/terms') {
        for (const link of await page.locator('a[href$=".txt"]').all()) {
          const response = await page.request.get(url + (await link.getAttribute('href')).slice(1))
          assert.match(await response.text(), /License/i)
        }
      }
      await scan(mode + ' ' + path)
    }
    await page.goto(url + '#/')
    for (const name of [
      'Site search',
      'Settings',
      'Import data',
      'Review conflicts',
      'Storage settings',
    ]) {
      await button(name).click()
      await dialog.waitFor()
      await scan(mode + ' ' + name)
      await page.keyboard.press('Escape')
    }
  }
  console.log('Checked ' + paths.length + ' destinations in both themes.')
  console.log([...failures])
  await page.goto(url + '#/privacy')
  await page.locator('main').getByText('Delete my data').click()
  await Promise.all([page.waitForEvent('load'), button('Confirm deletion').click()])
  await button('Use temporarily').waitFor()
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  await scan('Cookie choice')
  assert.deepEqual(await state(), { local: [], session: [], cookies: '' })
  await page.goto(url + '#/help')
  await page.locator('summary').first().click()
  assert.ok(
    await page
      .locator('details')
      .first()
      .evaluate((el) => el.open),
  )
  await page.goto(url + '#/missing')
  await page.getByText('404 · Page not found').waitFor()
  await page.getByText('Go to overview').click()
  await page.getByText('Exam overview').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  assert.equal(failures.size, 0, Array.from(failures).join('\n'))
  console.log('Storage, keyboard, search, links, accessibility and deletion checks passed.')
} finally {
  await browser.close()
  await server.close()
}
