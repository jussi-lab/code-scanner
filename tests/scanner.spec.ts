import { expect, test, devices, type BrowserContext, type Page } from '@playwright/test'
import { toBuffer } from 'bwip-js/node'
import { unzipSync, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { SupabaseFixture } from './mock-supabase'

const path = '/code-scanner/'

async function login(page: Page, email = 'scanner@example.invalid', password = 'test-password') {
  await page.goto(path)
  await page.getByLabel('Sähköposti').fill(email)
  await page.getByLabel('Salasana', { exact: true }).fill(password)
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
      if (mode !== 'blank') {
        const label = new Image()
        label.src = 'data:image/png;base64,' + images[mode as 'qr' | 'barcode']
        await label.decode()
        drawing.drawImage(label, (1200 - label.width) / 2, (900 - label.height) / 2)
      }
      const stream = canvas.captureStream(10)
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
      const zoom = sessionStorage.getItem('camera-zoom')
      if (zoom) {
        let actual = 1
        Object.defineProperties(track, {
          getCapabilities: { value: () => ({ zoom: { min: 1, max: 3, step: 0.1 } }) },
          getSettings: { value: () => ({ zoom: actual }) },
          applyConstraints: {
            value: async (constraints: { advanced: { zoom?: number }[] }) => {
              if (zoom === 'native' && constraints.advanced[0].zoom !== undefined) actual = constraints.advanced[0].zoom
            },
          },
        })
      }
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

test('QR and Code 128 via live synthetic video', async ({ page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await syntheticCamera(context)
  await login(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  for (const [mode, title, code] of [
    ['qr', 'QR tags', '000041'], ['barcode', 'Barcode tags', 'BAR00042'],
  ] as const) {
    await newList(page, title, mode)
    await page.getByRole('button', { name: title }).click()
    await page.evaluate(value => sessionStorage.setItem('camera-label', value), mode)
    await page.getByRole('button', { name: 'Avaa kamera' }).click()
    await expect(page.locator('#camera-last')).toHaveText(code, { timeout: 9000 })
    await expect.poll(() => fixture.codes.filter(row => row.code === code).length).toBe(1)
    await page.getByRole('button', { name: '← ' + title }).click()
    await page.getByRole('button', { name: '← Listat' }).click()
  }
  expect(fixture.writes).toBe(2)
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

test('corrects and cancels offline additions, then delivers retained codes to an archived list', async ({ browser, page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  const other = await browser.newContext()
  await fixture.attach(other)
  const device = await other.newPage()
  try {
    await login(page)
    await login(device)
    await newList(page, 'Arkistointi offline')
    await page.getByRole('button', { name: 'Arkistointi offline' }).click()
    await device.getByRole('button', { name: 'Arkistointi offline' }).click()
    await other.setOffline(true)
    await manual(device, '00001234')
    await manual(device, 'TO-CANCEL')
    await device.getByRole('row').filter({ hasText: '00001234' }).getByRole('button', { name: 'Muokkaa' }).click()
    await device.getByLabel('Koodi', { exact: true }).fill('00004567')
    await device.getByRole('button', { name: 'Tallenna', exact: true }).click()
    await device.getByRole('row').filter({ hasText: 'TO-CANCEL' }).getByRole('button', { name: 'Poista' }).click()
    await device.getByRole('dialog').getByRole('button', { name: 'Poista' }).click()
    await expect(device.locator('.syncbar')).toContainText('Synkronoimatta 1')
    expect(fixture.writes).toBe(0)
    await page.getByRole('button', { name: 'Arkistoi', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Avaa uudelleen' })).toBeVisible()
    await other.setOffline(false)
    await expect(page.getByRole('cell', { name: '00004567', exact: true })).toBeVisible()
    await expect(device.getByRole('button', { name: 'Avaa kamera' })).toBeDisabled()
    expect(fixture.codes.map(code => code.code)).toEqual(['00004567'])
    expect(fixture.writes).toBe(1)
  } finally { await other.close() }
})

test('targets the Excel notice by list presence and stops live scanning on archive', async ({ browser, page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  const phone = await browser.newContext(devices['iPhone 13'])
  await fixture.attach(phone)
  await syntheticCamera(phone)
  const device = await phone.newPage()
  try {
    await login(page)
    await login(device)
    await newList(page, 'Aktiivinen luku')
    await newList(page, 'Toinen lista')
    await device.evaluate(() => sessionStorage.setItem('camera-label', 'blank'))
    await device.getByRole('button', { name: 'Aktiivinen luku' }).click()
    await device.getByRole('button', { name: 'Avaa kamera' }).click()
    await expect(device.getByRole('slider', { name: 'Zoomaus' })).toBeEnabled()
    await expect(page.locator('.syncbar .phone')).toBeVisible()
    await page.getByRole('button', { name: 'Toinen lista' }).click()
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.locator('[data-export-notice]')).toHaveClass('export-warning')
    await page.getByRole('button', { name: 'Peruuta' }).click()
    await page.getByRole('button', { name: '← Listat' }).click()
    await page.getByRole('button', { name: 'Aktiivinen luku' }).click()
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.locator('[data-export-notice]')).toContainText('voi vielä olla synkronoimattomia koodeja')
    await expect(page.locator('[data-export-notice]')).not.toHaveClass('export-warning')
    await page.getByRole('button', { name: 'Peruuta' }).click()
    await page.getByRole('button', { name: 'Arkistoi', exact: true }).click()
    await expect(device.locator('video')).toHaveCount(0)
    await expect(device.locator('#feedback')).toContainText('Lista arkistoitiin')
    await expect(device.getByRole('button', { name: 'Avaa kamera' })).toBeDisabled()
    await expect(page.locator('.syncbar .phone')).toHaveCount(0)
  } finally { await phone.close() }
})

test('verifies native zoom and uses digital zoom when hardware ignores constraints', async ({ page, context }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await syntheticCamera(context)
  await login(page)
  await newList(page, 'Zoom')
  await page.getByRole('button', { name: 'Avaa lista Zoom', exact: true }).click()
  for (const mode of ['native', 'ignored']) {
    await page.evaluate(value => {
      sessionStorage.setItem('camera-label', 'blank')
      sessionStorage.setItem('camera-zoom', value)
      localStorage.setItem('code-scanner-zoom', '1')
    }, mode)
    await page.getByRole('button', { name: 'Avaa kamera' }).click()
    await expect(page.getByRole('slider', { name: 'Zoomaus' })).toBeEnabled()
    await page.locator('#zoom').fill('2')
    const readZoom = () => page.locator('video').evaluate(video => {
      const media = video as HTMLVideoElement
      const settings = (media.srcObject as MediaStream).getVideoTracks()[0].getSettings()
      return { hardware: (settings as MediaTrackSettings & { zoom: number }).zoom, digital: media.style.transform }
    })
    await expect.poll(readZoom).toEqual(mode === 'native'
      ? { hardware: 2, digital: 'none' } : { hardware: 1, digital: 'scale(2)' })
    await page.getByRole('button', { name: '← Zoom' }).click()
  }
})

test('limits the worker to Code Scanner and leaves sibling cache storage intact', async ({ context, page }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await page.goto(path + 'manifest.webmanifest')
  await page.evaluate(async () => {
    const cache = await caches.open('another-application:fixture')
    await cache.put('/sibling-only', new Response('untouched'))
    const old = await caches.open('code-scanner:old-fixture')
    await old.put('/code-scanner/ocr/eng.traineddata.gz', new Response('obsolete'))
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('keyval-store')
      request.onupgradeneeded = () => request.result.createObjectStore('keyval')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('keyval', 'readwrite')
        tx.objectStore('keyval').put('obsolete', 'code-scanner-ocr/eng.traineddata')
        tx.objectStore('keyval').put('untouched', './eng.traineddata')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => reject(tx.error)
      }
    })
  })
  await login(page)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  const result = await page.evaluate(async () => {
    const worker = await navigator.serviceWorker.ready
    const sibling = await caches.open('another-application:fixture')
    const languageKeys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const open = indexedDB.open('keyval-store')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const request = db.transaction('keyval').objectStore('keyval').getAllKeys()
        request.onsuccess = () => { db.close(); resolve(request.result) }
        request.onerror = () => { db.close(); reject(request.error) }
      }
    })
    return {
      scope: new URL(worker.scope).pathname,
      languageKeys,
      sibling: await (await sibling.match('/sibling-only'))?.text(),
      cacheNames: await caches.keys(),
      outside: Boolean(await navigator.serviceWorker.getRegistration('/sibling-only')),
    }
  })
  expect(result).toMatchObject({ scope: '/code-scanner/', sibling: 'untouched', outside: false })
  expect(result.languageKeys).toEqual(['./eng.traineddata'])
  expect(result.cacheNames).not.toContain('code-scanner:old-fixture')
  expect(result.cacheNames.filter(name => name.startsWith('code-scanner:'))).toHaveLength(1)
})

test('opens the whole list card and its localized button on desktop and mobile', async ({ context, page }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await login(page)
  const title = 'PitkäListanNimiIlmanVälilyöntejä'.repeat(3)
  await newList(page, title)

  for (const [language, theme, label, back] of [
    ['fi', 'light', 'Avaa lista', '← Listat'],
    ['en', 'dark', 'Open list', '← Lists'],
  ] as const) {
    await page.getByRole('button', { name: 'Asetukset', exact: true }).click()
    await page.getByLabel('Kieli').selectOption(language)
    await page.getByLabel('Teema').selectOption(theme)
    await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)

    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 })
      const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: title }) })
      const open = card.getByRole('button', { name: label + ' ' + title, exact: true })
      await expect(open).toHaveText(label + ' →')
      expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(width)
      await open.focus()
      await open.press('Enter')
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: back }).click()
      await card.locator('.export-state').click()
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await page.getByRole('button', { name: back }).click()
    }
  }
})

test('keeps lists, settings, Presence, drafts and Excel file handles separate when switching accounts', async ({ context, page, browser }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await context.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: async () => (await navigator.storage.getDirectory()).getFileHandle('fixture.xlsx', { create: true }),
    })
  })
  const phone = await browser.newContext(devices['iPhone 13'])
  await fixture.attach(phone)
  await syntheticCamera(phone)
  try {
    await login(page)
    await newList(page, 'Ensimmäisen käyttäjän lista')
    await page.getByRole('button', { name: 'Ensimmäisen käyttäjän lista' }).click()
    await manual(page, '001-PRIVATE')
    await expect.poll(() => fixture.codes.map(row => row.code)).toEqual(['001-PRIVATE'])
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await page.getByRole('button', { name: 'Tallenna nimellä' }).click()
    await expect(page.locator('#feedback')).toContainText('tallennettu')
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.getByRole('button', { name: 'Päivitä aiempi tiedosto' })).toBeVisible()
    await page.getByRole('button', { name: 'Peruuta' }).click()

    const cameraPage = await phone.newPage()
    await login(cameraPage)
    await cameraPage.evaluate(() => sessionStorage.setItem('camera-label', 'blank'))
    await cameraPage.getByRole('button', { name: 'Ensimmäisen käyttäjän lista' }).click()
    await cameraPage.getByRole('button', { name: 'Avaa kamera' }).click()
    await expect(page.locator('.syncbar .phone')).toBeVisible()

    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
    await context.setOffline(true)
    await manual(page, 'A-OFFLINE')
    await expect(page.locator('.syncbar')).toContainText('Synkronoimatta 1')
    await page.getByRole('button', { name: 'Kirjaudu ulos' }).click()
    await expect(page.getByRole('heading', { name: 'Kirjaudu sisään' })).toBeVisible()
    await context.setOffline(false)

    await login(page, 'second@example.invalid')
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.locator('.syncbar .phone')).toHaveCount(0)
    await expect(page.locator('.syncbar')).not.toContainText('Synkronoimatta')
    await newList(page, 'Toisen käyttäjän lista')
    await page.getByRole('button', { name: 'Toisen käyttäjän lista' }).click()
    await manual(page, 'B-ONLY')
    await expect.poll(() => fixture.second.codes.map(row => row.code)).toEqual(['B-ONLY'])
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.getByRole('button', { name: 'Päivitä aiempi tiedosto' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Peruuta' }).click()
    await page.getByRole('button', { name: 'Asetukset', exact: true }).click()
    await page.getByLabel('Teema').selectOption('dark')
    await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByRole('button', { name: 'Kirjaudu ulos' }).click()
    await expect(page.getByRole('heading', { name: 'Kirjaudu sisään' })).toBeVisible()

    await login(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'auto')
    await expect(page.getByRole('button', { name: /Toisen käyttäjän lista/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'Ensimmäisen käyttäjän lista' }).click()
    await expect(page.getByRole('cell', { name: 'A-OFFLINE', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'B-ONLY' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Excel-vienti' }).click()
    await expect(page.getByRole('button', { name: 'Päivitä aiempi tiedosto' })).toBeVisible()
    expect(fixture.second.codes.map(row => row.code)).toEqual(['B-ONLY'])
  } finally { await phone.close() }
})

test('a recovery link changes only the intended account password', async ({ context, page }) => {
  const fixture = new SupabaseFixture()
  await fixture.attach(context)
  await login(page)
  await newList(page, 'Ensimmäinen')
  await page.goto('about:blank')
  await page.goto(fixture.recoveryLink('second@example.invalid'))
  await expect(page.getByRole('heading', { name: 'Uusi salasana' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ensimmäinen' })).toHaveCount(0)
  await page.getByLabel('Uusi salasana').fill('second-updated-password')
  await page.getByRole('button', { name: 'Uusi salasana' }).click()
  await expect(page.getByRole('heading', { name: 'Listat', exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
  expect(fixture.second.password).toBe('second-updated-password')
  expect(fixture.password).toBe('test-password')
  await page.getByRole('button', { name: 'Kirjaudu ulos' }).click()
  await expect(page.getByRole('heading', { name: 'Kirjaudu sisään' })).toBeVisible()
  await page.getByLabel('Sähköposti').fill('second@example.invalid')
  await page.getByLabel('Salasana', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Kirjaudu sisään' }).click()
  await expect(page.getByRole('alert')).toContainText('Kirjautuminen epäonnistui')
  await login(page, 'second@example.invalid', 'second-updated-password')
})

test('opens, edits and exports an existing OCR list using manual entry only', async ({ context, page }) => {
  const fixture = new SupabaseFixture()
  const id = 'legacy-list'
  const at = '2026-07-16T10:00:33.000Z'
  fixture.lists.push({ id, name: 'Vanha lista', code_type: 'general', scan_method: 'ocr',
    revision: 1, updated_at: at, archived_at: null, last_exported_at: null, last_exported_revision: null })
  fixture.codes.push({ id: 'legacy-code', list_id: id, code: '000123', normalized_code: '000123',
    scanned_at: at, updated_at: at })
  await fixture.attach(context)
  await login(page)
  await page.getByRole('button', { name: 'Uusi lista' }).click()
  await expect(page.getByLabel('Lukutapa').locator('option')).toHaveText(['QR-koodi', 'Viivakoodi'])
  await page.getByRole('button', { name: 'Peruuta' }).click()
  await page.getByRole('button', { name: 'Avaa lista Vanha lista' }).click()
  await expect(page.getByText('Yleinen koodi · Manuaalinen syöttö')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Avaa kamera' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: '000123', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Nimeä uudelleen' }).click()
  await page.getByLabel('Listan nimi').fill('Päivitetty vanha lista')
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Päivitetty vanha lista' })).toBeVisible()
  await page.getByRole('row').filter({ hasText: '000123' }).getByRole('button', { name: 'Muokkaa' }).click()
  await page.getByLabel('Koodi', { exact: true }).fill('000124')
  await page.getByRole('button', { name: 'Tallenna', exact: true }).click()
  await manual(page, '000125')
  await expect.poll(() => fixture.codes.map(row => row.code)).toEqual(['000124', '000125'])
  expect(fixture.codes[0].scanned_at).toBe(at)

  await page.getByRole('button', { name: 'Excel-vienti' }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Lataa Excel' }).click()
  const download = await downloaded
  const files = unzipSync(new Uint8Array(await readFile((await download.path())!)))
  const strings = strFromU8(files['xl/sharedStrings.xml'])
  expect(strings).toContain('Päivitetty vanha lista')
  expect(strings).toContain('000124')
  expect(strings).toContain('000125')
})
