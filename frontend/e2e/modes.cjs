const assert = require('node:assert/strict')
const { chromium } = require(process.env.TASKFLOW_PLAYWRIGHT_MODULE || 'playwright')

const mode = process.argv[2]
const address = process.argv[3]
assert(['demo', 'api'].includes(mode) && address, 'Usage: node modes.cjs <demo|api> <url>')
const demo = mode === 'demo'

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.TASKFLOW_BROWSER_PATH })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    const requests = []
    const failures = []
    page.on('request', request => requests.push(request))
    page.on('requestfailed', request => failures.push(request.url()))
    page.on('pageerror', error => failures.push(error.message))
    page.on('response', response => {
      if (response.status() >= 400) failures.push(response.url())
    })
    const button = name => page.getByRole('button', { name, exact: true })
    const title = 'Задача Playwright'
    const edit = 'Задача после редактирования'

    await page.goto(address)
    await page.locator('.card').first().waitFor()
    assert.equal(await page.locator('.card').count(), 18)
    assert.equal(await page.getByText('Данные сохраняются только в вашем браузере').count(), Number(demo))

    await button('Новая задача').click()
    await page.getByLabel('Название', { exact: true }).fill(title)
    await button('Сохранить').click()
    await button(title).click()
    await page.getByLabel('Название', { exact: true }).fill(edit)
    await button('Сохранить').click()
    const move = page.getByLabel('Изменить статус — ' + edit, { exact: true })
    await move.focus()
    await move.press('ArrowDown')
    await move.press('Enter')
    await page.getByRole('region', { name: 'В работе', exact: true }).getByRole('button', { name: edit }).waitFor()
    await page.reload()
    await button(edit).waitFor()
    await page.getByRole('searchbox').fill(edit)
    assert.equal(await page.locator('.card').count(), 1)
    await page.getByRole('searchbox').clear()
    await button(edit).click()
    await button('Удалить').click()
    await button('Подтвердить удаление').click()
    await button(edit).waitFor({ state: 'detached' })

    if (demo) {
      await button('Новая задача').click()
      await page.getByLabel('Название', { exact: true }).fill(edit)
      await button('Сохранить').click()
      await button(edit).waitFor()
      const peer = await context.newPage()
      await peer.goto(address)
      await peer.getByRole('button', { name: edit, exact: true }).waitFor()
      const reset = button('Восстановить демоданные')
      page.once('dialog', dialog => dialog.dismiss())
      await reset.click()
      assert.equal(await button(edit).count(), 1)
      page.once('dialog', dialog => dialog.accept())
      await reset.click()
      await button(edit).waitFor({ state: 'detached' })
      await peer.getByRole('button', { name: edit, exact: true }).waitFor({ state: 'detached' })
      assert.equal(await page.locator('.card').count(), 18)
      const site = new URL(address)
      for (const request of requests) {
        const url = new URL(request.url())
        assert.equal(url.origin, site.origin, url.href)
        assert(url.pathname.startsWith('/TaskFlow/'), url.href)
        assert(!['fetch', 'xhr'].includes(request.resourceType()), url.href)
      }
      assert(requests.some(request => request.resourceType() === 'script'))
      assert(requests.some(request => request.resourceType() === 'stylesheet'))
    } else {
      assert(requests.some(request => new URL(request.url()).pathname === '/api/tasks'))
    }

    assert.deepEqual(failures, [])
    console.log(`Playwright ${mode}: OK`)
  } finally {
    await browser.close()
  }
}

check().catch(error => {
  console.error(error)
  process.exitCode = 1
})
