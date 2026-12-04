import { expect, test, devices, type BrowserContext, type Page } from '@playwright/test'
import { toBuffer } from 'bwip-js/node'
import { unzipSync, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { SupabaseFixture } from './mock-supabase'

const path = '/code-scanner/'

async function login(page: Page) {
  await page.goto(path)
  await page.getByLabel('Sähköposti').fill('scanner@example.invalid')
  await page.getByLabel('Salasana', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Kirjaudu sisään' }).click()
  await expect(page.getByRole('heading', { name: 'Listat', exact: true })).toBeVisible()
  await expect(page.locator('.syncbar')).toContainText('Yhdistetty')
}

async function newList(page: Page, name: string, method = 'qr', kind = 'general') {
  await page.getByRole('button', { name: 'Uusi lista' }).click()
  await page.getByLabel('Listan nimi').fill(name)
  await page.getByLabel('Koodityyppi').selectOption(kind)
  await page.getByLabel('Lukutapa').selectOption(method)
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await expect(page.getByRole('button', { name })).toBeVisible()
}

async function manual(page: Page, code: string) {
  await page.getByRole('button', { name: 'Syötä käsin' }).click()
  await page.getByLabel('Koodi', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
}

async function syntheticCamera(context: BrowserContext) {
  const values = {
    qr: (await toBuffer({ bcid: 'qrcode', text: '000041', scale: 8, padding: 3, backgroundcolor: 'FFFFFF' })).toString('base64'),
    barcode: (await toBuffer({ bcid: 'code128', text: 'BAR00042', scale: 4, padding: 12, backgroundcolor: 'FFFFFF' })).toString('base64'),
  }
  await context.addInitScript(images => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      const mode = sessionStorage.getItem('camera-label') ?? 'qr'
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 900
      const drawing = canvas.getContext('2d')!
      drawing.fillStyle = 'white'
      drawing.fillRect(0, 0, canvas.width, canvas.height)
      drawing.fillStyle = 'black'
      if (mode === 'ocr') {
        drawing.font = 'bold 100px monospace'
        drawing.textAlign = 'center'
        drawing.textBaseline = 'middle'
        drawing.fillText('OCR8042', 600, 450)
      } else {
        const label = new Image()
        label.src = 'data:image/png;base64,' + images[mode as 'qr' | 'barcode']
        await label.decode()
        drawing.drawImage(label, (1200 - label.width) / 2, (900 - label.height) / 2)
      }
      const stream = canvas.captureStream(10)
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
      track.requestFrame()
      const id = window.setInterval(() => {
        if (track.readyState === 'ended') window.clearInterval(id)
        else track.requestFrame()
      }, 100)
      return stream
    } })
  }, values)
}

test('login, password reset and leaving the account', async ({ context, page }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await page.goto(path)
  await page.getByLabel('Sähköposti').fill('scanner@example.invalid')
  await page.getByLabel('Salasana', { exact: true }).fill('wrong-password')
  await page.getByRole('button', { name: 'Kirjaudu sisään' }).click()
  await expect(page.getByRole('alert')).toContainText('Kirjautuminen epäonnistui')
  await page.getByRole('button', { name: 'Palauta salasana' }).click()
  await page.getByRole('dialog').getByLabel('Sähköposti').fill('scanner@example.invalid')
  await page.getByRole('button', { name: 'Lähetä palautuslinkki' }).click()
  await expect(page.locator('#feedback')).toContainText('palautuslinkin')
  expect(fixture.recovery).toBe(1)
  await login(page)
  await newList(page, 'Omat tiedot')
  await page.getByRole('button', { name: 'Kirjaudu ulos' }).click()
  await expect(page.getByRole('heading', { name: 'Kirjaudu sisään' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Omat tiedot' })).toHaveCount(0)
})

test('two devices, offline reload and reconnect, code CRUD and Excel freshness', async ({ browser, page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  const phone = await browser.newContext(devices['iPhone 13'])
  await fixture.attach(phone)
  const mobilePage = await phone.newPage()
  try {
    await login(page)
    await login(mobilePage)
    await newList(page, 'Laitetunnisteet')
    await page.getByRole('button', { name: 'Laitetunnisteet' }).click()
    await mobilePage.getByRole('button', { name: 'Laitetunnisteet' }).click()
    await manual(mobilePage, '00001234')
    await expect(page.getByRole('cell', { name: '00001234' })).toBeVisible({ timeout: 5000 })
    await manual(mobilePage, '00001234')
    await expect(mobilePage.getByRole('dialog')).toContainText('Koodi on jo listalla.')
    await mobilePage.getByRole('button', { name: 'Peruuta' }).click()
    await expect.poll(() => fixture.writes).toBe(1)
    await mobilePage.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await mobilePage.reload()
    await expect.poll(() => mobilePage.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
    await mobilePage.getByRole('button', { name: 'Laitetunnisteet' }).click()

    await phone.setOffline(true)
    await manual(mobilePage, '=9+4')
    await expect(mobilePage.locator('.syncbar')).toContainText('Synkronoimatta 1')
    expect(fixture.codes).toHaveLength(1)
    await mobilePage.reload()
    await mobilePage.getByRole('button', { name: 'Laitetunnisteet' }).click()
    await expect(mobilePage.getByRole('cell', { name: '=9+4 Synkronoimatta' })).toBeVisible()
    await expect(mobilePage.locator('.syncbar')).toContainText('Ei verkkoyhteyttä')
    await phone.setOffline(false)
    await expect(page.getByRole('cell', { name: '=9+4', exact: true })).toBeVisible({ timeout: 5000 })
    await expect(mobilePage.locator('.syncbar')).toContainText('Kaikki paikalliset koodit synkronoitu')
    expect(await mobilePage.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390)

    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.getByRole('dialog')).toContainText('Listalta saattaa puuttua')
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Lataa Excel' }).click()
    const download = await downloaded
    expect(download.suggestedFilename()).toBe('Laitetunnisteet.xlsx')
    const workbook = unzipSync(new Uint8Array(await readFile((await download.path())!)))
    expect(strFromU8(workbook['xl/sharedStrings.xml'])).toContain('00001234')
    await expect(page.locator('.list-meta')).toContainText('Excel muodostettu ja lataus käynnistetty')

    const checkedTime = fixture.codes.find(code => code.code === '=9+4')!.scanned_at
    const codeRow = mobilePage.getByRole('row').filter({ hasText: '=9+4' })
    await codeRow.getByRole('button', { name: 'Muokkaa' }).click()
    await mobilePage.getByLabel('Koodi', { exact: true }).fill('CORRECTED')
    await mobilePage.getByRole('button', { name: 'Tallenna', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'CORRECTED' })).toBeVisible({ timeout: 5000 })
    await expect(page.locator('.list-meta')).toContainText('Listaa muutettu viimeisimmän Excel-viennin jälkeen')
    expect(fixture.codes.find(code => code.code === 'CORRECTED')!.scanned_at).toBe(checkedTime)

    await page.getByRole('row').filter({ hasText: 'CORRECTED' }).getByRole('button', { name: 'Poista' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Poista' }).click()
    await expect(mobilePage.getByRole('cell', { name: 'CORRECTED' })).toHaveCount(0, { timeout: 5000 })
  } finally { await phone.close() }
})

test('list copy, rename, archive, reopen, deletion and synced settings', async ({ page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await login(page)
  await newList(page, 'Ensimmäinen')
  await page.getByRole('button', { name: 'Ensimmäinen' }).click()
  await manual(page, 'AbC')
  await expect(page.getByRole('cell', { name: 'AbC', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Kopioi', exact: true }).click()
  await page.getByLabel('Listan nimi').fill('Kopioitu')
  await page.getByLabel('Kopioitava sisältö').selectOption('yes')
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await page.getByRole('button', { name: 'Listat', exact: false }).click()
  await page.getByRole('button', { name: 'Kopioitu' }).click()
  await expect(page.getByRole('cell', { name: 'AbC', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Nimeä uudelleen' }).click()
  await page.getByLabel('Listan nimi').fill('Arkistoitava')
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Arkistoitava' })).toBeVisible()
  await page.getByRole('button', { name: 'Arkistoi', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Avaa uudelleen' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Avaa kamera' })).toBeDisabled()
  await page.getByRole('button', { name: 'Avaa uudelleen' }).click()
  await expect(page.getByRole('button', { name: 'Avaa kamera' })).toBeEnabled()
  await page.getByRole('button', { name: 'Poista', exact: true }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Poista' }).click()
  await expect(page.getByRole('button', { name: 'Arkistoitava' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Asetukset' }).click()
  await page.getByLabel('Kieli').selectOption('en')
  await page.getByLabel('Teema').selectOption('dark')
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Lists', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('QR and Code 128 via live synthetic video, plus local OCR confirmation offline', async ({ page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await syntheticCamera(context)
  await login(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  for (const [mode, title, code] of [
    ['qr', 'QR tags', '000041'], ['barcode', 'Barcode tags', 'BAR00042'], ['ocr', 'OCR tags', 'OCR8042'],
  ] as const) {
    await newList(page, title, mode)
    await page.getByRole('button', { name: title }).click()
    await page.evaluate(value => sessionStorage.setItem('camera-label', value), mode)
    await page.getByRole('button', { name: 'Avaa kamera' }).click()
    if (mode === 'ocr') {
      await page.getByRole('button', { name: 'Tunnista teksti' }).click()
      await expect(page.getByRole('dialog').getByLabel('Koodi', { exact: true })).toHaveValue(code, { timeout: 25_000 })
      expect(fixture.codes.find(row => row.code === code)).toBeUndefined()
      await page.getByRole('button', { name: 'Peruuta' }).click()
      await page.getByRole('button', { name: '← ' + title }).click()
      await context.setOffline(true)
      await page.getByRole('button', { name: 'Avaa kamera' }).click()
      await page.getByRole('button', { name: 'Tunnista teksti' }).click()
      await expect(page.getByRole('dialog').getByLabel('Koodi', { exact: true })).toHaveValue(code, { timeout: 15_000 })
      await page.getByRole('button', { name: 'Hyväksy ja tallenna' }).click()
      await expect(page.locator('.syncbar')).toContainText('Synkronoimatta 1')
      await context.setOffline(false)
    }
    await expect(page.locator('#camera-last')).toHaveText(code, { timeout: 9000 })
    await expect.poll(() => fixture.codes.filter(row => row.code === code).length).toBe(1)
    await page.getByRole('button', { name: '← ' + title }).click()
    await page.getByRole('button', { name: '← Listat' }).click()
  }
  expect(fixture.writes).toBe(3)
})

test('preserves a queued code if another device deletes the list', async ({ browser, page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  const other = await browser.newContext()
  await fixture.attach(other)
  const device = await other.newPage()
  try {
    await login(page)
    await login(device)
    await newList(page, 'Poistettava lista')
    await page.getByRole('button', { name: 'Poistettava lista' }).click()
    await device.getByRole('button', { name: 'Poistettava lista' }).click()
    await other.setOffline(true)
    await manual(device, 'KEPT-OFFLINE')
    await expect(device.locator('.syncbar')).toContainText('Synkronoimatta 1')
    await page.getByRole('button', { name: 'Poista', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Poista' }).click()
    await expect.poll(() => fixture.lists.length).toBe(0)
    await other.setOffline(false)
    await expect(device.locator('.conflicts')).toContainText('KEPT-OFFLINE')
    await expect(device.locator('.conflicts')).toContainText('Listaa ei enää ole palvelimella')
    await expect(device.locator('.syncbar')).toContainText('Synkronoimatta 1')
    expect(fixture.lists).toHaveLength(0)
    expect(fixture.codes).toHaveLength(0)
  } finally { await other.close() }
})
