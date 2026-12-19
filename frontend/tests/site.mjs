import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const server = await preview({ preview: { port: 4203, host: '127.0.0.1' } })
const url = server.resolvedUrls.local[0].replace(/\/+$/, '')
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const routes = [
  '#/', '#/timetable', '#/resources', '#/resources/halls', '#/resources/faculty',
  '#/resources/groups', '#/what-if', '#/reports', '#/privacy', '#/terms',
  '#/refunds', '#/cookies', '#/help', '#/not-a-page',
]
const routeTitles = {
  '#/': 'Timetable',
  '#/timetable': 'Timetable',
  '#/resources': 'Resources',
  '#/resources/halls': 'Exam halls',
  '#/resources/faculty': 'Invigilators',
  '#/resources/groups': 'Exam groups',
  '#/what-if': 'What-if simulation',
  '#/reports': 'Reports',
  '#/privacy': 'Privacy policy',
  '#/terms': 'Terms and conditions',
  '#/refunds': 'Refund policy',
  '#/cookies': 'Cookie policy',
  '#/help': 'Help and contact',
  '#/not-a-page': '404 · Page not found',
}
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } })
  page.setDefaultTimeout(8000)
  const errors = []
  const violations = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const scan = async (label) => {
    await page.waitForTimeout(220)
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const found = await page.evaluate(async () => (await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    })).violations.map((item) => ({
      id: item.id,
      targets: item.nodes.map((node) => ({ selector: node.target, html: node.html })),
      summary: item.nodes[0]?.failureSummary,
    })))
    for (const item of found) violations.push({ page: label, ...item })
  }
  const routeTo = async (path) => {
    await page.evaluate((route) => {
      window.location.hash = route.slice(1)
    }, path)
    await page.waitForFunction(([route, expected]) => {
      const heading = document.querySelector('main h1')
      const titlePrefix = route === '#/not-a-page' ? 'Page not found' : expected
      return location.hash === route && heading?.textContent.trim() === expected && document.title.startsWith(titlePrefix)
    }, [path, routeTitles[path]])
  }

  await page.goto(url + '/?utm_source=design-check')
  await page.locator('a.skip').waitFor()
  await page.getByRole('heading', { name: 'Timetable', exact: true }).waitFor()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('skip')), true)
  assert.ok(await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 2))
  await button('Use temporarily').click()

  const previewImage = page.locator('meta[property="og:image"]')
  assert.equal(await previewImage.getAttribute('content'), '/social-preview.png')
  const imageResponse = await page.request.get(new URL('/social-preview.png', url).href)
  assert.equal(imageResponse.status(), 200)
  assert.match(imageResponse.headers()['content-type'], /image\/png/)
  const imageSize = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  }, '/social-preview.png')
  assert.deepEqual(imageSize, [1200, 630])

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await button('Dark mode').click()
    for (const path of routes) {
      await routeTo(path)
      assert.ok((await page.locator('meta[name="description"]').getAttribute('content')).length > 20, path)
      assert.equal(await page.locator('meta[property="og:title"]').getAttribute('content'), await page.title())
      assert.equal(await page.locator('meta[name="twitter:description"]').getAttribute('content'), await page.locator('meta[name="description"]').getAttribute('content'))
      await scan(`${theme} ${path}`)
    }
  }

  for (const width of [320, 360, 375, 390, 520, 720, 768, 950, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    for (const path of routes) {
      await routeTo(path)
      const dimensions = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }))
      assert.ok(dimensions.document <= width && dimensions.body <= width, `${path} at ${width}px: ${JSON.stringify(dimensions)}`)
      const wrappedAction = await page.locator('.btn').evaluateAll((buttons) => buttons.find((item) => getComputedStyle(item).whiteSpace !== 'nowrap'))
      assert.equal(wrappedAction, undefined, `Action text may wrap on ${path} at ${width}px`)
    }
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await routeTo('#/')
  await button('Import data').click()
  await dialog.waitFor()
  await scan('import dialog')
  await page.keyboard.press('Escape')
  await button('Site search').click()
  await dialog.getByRole('searchbox').waitFor()
  await scan('search dialog')
  await page.keyboard.press('Escape')
  await button('Settings').click()
  await dialog.waitFor()
  await scan('settings dialog')
  await page.keyboard.press('Escape')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('Notifications').click()
  const animationDuration = await dialog.evaluate((item) => getComputedStyle(item).animationDuration)
  assert.ok(animationDuration.split(',').every((duration) => ['0s', '0ms'].includes(duration.trim())))
  await page.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  assert.equal(violations.length, 0, JSON.stringify(violations, null, 2))
  console.log(`Passed ${routes.length} routes in both themes, 11 viewport widths, SEO/share preview, reduced motion, keyboard focus, and axe checks.`)
} finally {
  await browser.close()
  await server.close()
}
