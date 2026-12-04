import type { Session } from '@supabase/supabase-js'
import { api, appUrl } from './auth'
import { Camera } from './camera'
import { fileHandle, type SaveFileHandle } from './local'
import { defaults, duplicate, filename, formatTime, isDraft, ocrCandidates, validate, type Code, type ExportKind, type List, type Settings } from './model'
import { translator, type Key } from './strings'
import { Sync } from './sync'
import { app, header, dialog, button, html, paint, say, clearFeedback, openDialog, formError } from './ui'
import './style.css'

let t = translator('fi')
let settings = defaults
let sync: Sync | undefined
let listId: string | undefined
let camera: Camera | undefined
let cameraStatus = ''
let cameraActive = false
let audio: AudioContext | undefined
let userId: string | undefined
let recovery = false
let working = false

const kinds = ['imei', 'serial', 'mac', 'general'] as const
const methods = ['qr', 'barcode', 'ocr'] as const
const cancel = () => button(t('cancel'), 'close', 'secondary')
const actions = (submit: Key = 'save') =>
  `<div class="actions">${cancel()}<button class="primary" type="submit">${t(submit)}</button></div>`
const selected = () => sync?.snapshot.lists.find(list => list.id === listId)
const rows = (list: List) => sync?.rows.filter(row => row.list_id === list.id) ?? []
const online = () => navigator.onLine
const options = (keys: readonly Key[], current?: string) => keys.map(key =>
  `<option value="${key}" ${key === current ? 'selected' : ''}>${t(key)}</option>`).join('')
const issueLabels: Record<string, Key> = { DUPLICATE: 'duplicate', LIST_MISSING: 'listMissing', CODE_CHANGED: 'codeChanged', CODE_KEY_CONFLICT: 'syncFailed', CODE_INVALID: 'serverRejected' }
const typeLabel = (list: List) => translator('fi')(list.code_type)

function publish(key: Key, tone?: string) { say(t(key), tone) }

function updateSession(session: Session | null, offlineIdentity?: string) {
  const identity = session?.user.id ?? offlineIdentity
  if (identity === userId && sync && !recovery) return
  exitCamera()
  sync?.close()
  sync = undefined
  userId = identity
  listId = undefined
  settings = defaults
  if (!recovery && dialog.open) dialog.close()
  clearFeedback()
  if (identity && api && !recovery) {
    const current = new Sync(api, identity, render, () => publish('duplicate', 'warn'))
    sync = current
    void current.start().catch(() => publish('localError', 'error'))
  }
  render()
}

function render() {
  settings = sync?.snapshot.settings ?? defaults
  t = translator(settings.language)
  document.documentElement.lang = settings.language
  document.documentElement.dataset.theme = settings.theme
  paint(header, `<div class="topbar"><a class="brand" href="${import.meta.env.BASE_URL}" data-action="home">
    <img alt="" src="${import.meta.env.BASE_URL}icon-192.png">Code Scanner</a>
    ${sync ? `<nav aria-label="${t('manage')}">${button(t('settings'), 'settings', 'quiet')}${button(t('signOut'), 'logout', 'quiet')}</nav>` : ''}
    </div>${sync ? statusBar(sync) : ''}`)

  if (!api) {
    paint(app, `<section class="signin panel"><h1>Code Scanner</h1><p role="alert">${t('noConfig')}</p></section>`)
    return
  }
  if (recovery || !sync) {
    renderAuth()
    return
  }
  const list = selected()
  const notice = dialog.querySelector<HTMLElement>('[data-export-notice]')
  if (dialog.open && notice && list) renderExportNotice(notice, sync, list)
  if (camera) {
    if (list && !list.archived_at) {
      paintCamera(list)
      return
    }
    exitCamera()
    if (list?.archived_at) publish('archiveWhileScanning', 'warn')
  }
  if (list) renderList(list)
  else renderHome(sync.snapshot.lists)
}

function statusBar(state: Sync) {
  let key: Key = 'connecting'
  if (!online()) key = 'offline'
  else if (state.error || state.queue.some(item => item.issue)) key = 'syncFailed'
  else if (state.busy && state.queue.length) key = 'syncing'
  else if (state.connected) key = 'connected'
  else if (state.healthy && !state.queue.length) key = 'synced'
  const detail = state.queue.length ? `${t('pendingCount')} <strong>${state.queue.length}</strong>`
    : key === 'connected' && state.healthy ? t('synced') : ''
  return `<div class="syncbar" role="status"><span class="sync-dot ${state.connected && online() ? 'online' : ''}"></span>
    <strong>${t(key)}</strong>${detail ? `<span>${detail}</span>` : ''}
    ${state.activeScanner && !camera && online() ? `<span class="phone">${t('phone')}</span>` : ''}</div>`
}

function renderAuth() {
  const title = recovery ? 'newPassword' : 'signIn'
  if (app.querySelector(`form[data-mode="${title}"]`)) return
  paint(app, `<section class="signin panel"><h1>${t(title)}</h1>
    <form data-mode="${title}">
      ${recovery ? '' : `<label>${t('email')}<input type="email" name="email" required autocomplete="username"></label>`}
      <label>${t(recovery ? 'newPassword' : 'password')}<input type="password" name="password" required
        ${recovery ? 'minlength="6" autocomplete="new-password"' : 'autocomplete="current-password"'}></label>
      <p class="form-error" role="alert"></p>
      <button class="primary" type="submit">${t(title)}</button>
      ${button(t(recovery ? 'cancel' : 'restore'), recovery ? 'logout' : 'reset', 'quiet')}
    </form></section>`)
  const form = app.querySelector('form')!
  form.onsubmit = async event => {
    event.preventDefault()
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!
    submit.disabled = true
    const data = new FormData(form)
    const password = String(data.get('password'))
    const errorBox = form.querySelector('.form-error')!
    errorBox.textContent = ''
    try {
      if (recovery) {
        const { data, error } = await api!.auth.updateUser({ password })
        if (error || !data.user) throw error
        recovery = false
        const { data: sessionData } = await api!.auth.getSession()
        updateSession(sessionData.session)
        publish('passwordSaved')
      } else {
        const { error } = await api!.auth.signInWithPassword({ email: String(data.get('email')), password })
        if (error) throw error
        form.reset()
      }
    } catch {
      errorBox.textContent = t(recovery ? 'requestFailed' : 'loginError')
    } finally {
      submit.disabled = false
    }
  }
}

function exportKey(user: string, list: string) { return 'code-scanner-export:' + user + ':' + list }

function queueVersion(state: Sync, list: List) {
  return state.queue.filter(op => op.row.list_id === list.id).map(op => op.id).sort().join(',')
}

function exportState(list: List): string {
  const state = sync!
  let local: { at: string; revision: number; queue: string; kind: ExportKind } | undefined
  try { local = JSON.parse(localStorage.getItem(exportKey(state.user, list.id)) ?? 'null') ?? undefined } catch { /* Optional metadata. */ }
  const queue = queueVersion(state, list)
  if (local && (!list.last_exported_at || Date.parse(local.at) > Date.parse(list.last_exported_at))) {
    return t(local.revision !== list.revision || local.queue !== queue ? 'stale'
      : local.kind === 'file' ? 'written' : 'downloaded')
  }
  if (list.last_exported_revision === null) return t('noExport')
  if (list.last_exported_revision !== list.revision || queue) return t('stale')
  return t(list.last_export_kind === 'file' ? 'written' : list.last_export_kind === 'download' ? 'downloaded' : 'exported')
}

function renderHome(lists: List[]) {
  const section = (archived: boolean) => {
    const entries = lists.filter(list => Boolean(list.archived_at) === archived)
    return `<section aria-labelledby="${archived ? 'archived' : 'active'}">
      <h2 id="${archived ? 'archived' : 'active'}" class="section-title">${t(archived ? 'archived' : 'active')}</h2>
      ${entries.length ? `<div class="cards">${entries.map(list => `<article class="card panel" data-action="list:${list.id}">
        <div class="card-heading">
          <h3 id="list-title-${list.id}">${html(list.name)}</h3>
          <button type="button" class="primary list-open" aria-labelledby="list-open-${list.id} list-title-${list.id}">
            <span id="list-open-${list.id}">${t('open')} <span aria-hidden="true">→</span></span>
          </button>
        </div>
        <p class="muted">${t(list.code_type)} <span aria-hidden="true">·</span> ${t(list.scan_method)}</p>
        <dl><div><dt>${t('count')}</dt><dd>${rows(list).length}</dd></div>
        <div><dt>${t('modified')}</dt><dd>${formatTime(list.updated_at)}</dd></div></dl>
        <p class="export-state">${exportState(list)}</p>
      </article>`).join('')}</div>` : `<p class="empty panel">${t('emptyLists')}</p>`}
    </section>`
  }
  paint(app, `<div class="page-title"><h1>${t('lists')}</h1>${button('+ ' + t('newList'), 'new', 'primary')}</div>
    ${conflicts()}${section(false)}${section(true)}`)
}

function conflicts() {
  const failed = sync?.queue.filter(operation => operation.issue) ?? []
  if (!failed.length) return ''
  return `<section class="panel conflicts"><h2>${t('localChanges')}</h2>
    ${failed.map(op => `<div class="conflict"><div><strong class="code-value">${html(op.row.code)}</strong>
      <p>${t(issueLabels[op.issue!] ?? 'syncFailed')}</p></div>
      ${button(t('discard'), 'discard:' + op.id, 'secondary')}</div>`).join('')}</section>`
}

function renderList(list: List) {
  const items = rows(list)
  const pendingFor = (row: Code) => sync?.queue.find(op => op.row.id === row.id)
  const locked = (row: Code) => !isDraft(pendingFor(row)) && Boolean(list.archived_at || pendingFor(row))
  paint(app, `<div class="back">${button('← ' + t('lists'), 'home', 'quiet')}</div>
    <div class="page-title"><div><h1>${html(list.name)}</h1>
    <p class="muted">${t(list.code_type)} · ${t(list.scan_method)}${list.archived_at ? ' · ' + t('archived') : ''}</p></div>
    <div class="toolbar">
      ${button(t('camera'), 'camera', 'primary', Boolean(list.archived_at))}
      ${button(t('manual'), 'manual', 'secondary', Boolean(list.archived_at))}
      ${button(t('export'), 'export', 'secondary')}
    </div></div>
    <div class="list-meta"><span>${t('count')} <strong>${items.length}</strong></span><span>${exportState(list)}</span></div>
    <div class="toolbar list-actions" aria-label="${t('manage')}">
      ${button(t('rename'), 'rename', 'quiet')}${button(t('copy'), 'copy', 'quiet')}
      ${button(t(list.archived_at ? 'reopen' : 'archive'), 'archive', 'quiet')}${button(t('delete'), 'deleteList', 'quiet danger')}
    </div>${conflicts()}
    <section class="panel results"><h2>${t('codes')}</h2>
    ${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">#</th><th scope="col">${t('code')}</th>
      <th scope="col">${t('time')}</th><th scope="col"><span class="sr-only">${t('manage')}</span></th></tr></thead><tbody>
      ${items.map((row, i) => `<tr><td>${i + 1}</td><td class="code-value">${html(row.code)}${pendingFor(row) ? `<small>${t('pendingCount')}</small>` : ''}</td>
        <td>${formatTime(row.scanned_at)}</td><td><div class="row-actions">
        ${button(t('edit'), 'edit:' + row.id, 'quiet', locked(row))}
        ${button(t('delete'), 'deleteCode:' + row.id, 'quiet danger', locked(row))}
        </div></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('emptyCodes')}</p>`}</section>`)
}

function startCamera(list: List) {
  warmFeedback()
  paint(app, `<div class="back">${button('← ' + list.name, 'leaveCamera', 'quiet')}</div>
    <div class="page-title scanner-title"><div><h1>${t(list.scan_method)}</h1><p class="muted">${html(list.name)}</p></div>
    <strong id="camera-count" class="counter"></strong></div>
    <div class="camera-layout">
      <div class="finder"><video playsinline muted autoplay></video><div class="scan-frame ${list.scan_method}"></div></div>
      <aside class="scan-tools panel">
        <p id="camera-status" role="status"></p>
        <p class="last-label">${t('last')} <strong id="camera-last" class="code-value">—</strong></p>
        <label class="zoom">${t('zoom')}<input id="zoom" type="range" min="1" max="4" step=".1" value="1"></label>
        ${list.scan_method === 'ocr' ? button(t('capture'), 'capture', 'primary') : ''}
        ${button(t('manual'), 'manual', 'secondary')}
        <div class="toolbar"><button type="button" class="quiet" id="switch">${t('cameraSwitch')}</button>
        <button type="button" class="quiet" id="torch" aria-pressed="false" hidden>${t('torch')}</button>
        ${button(t('camera'), 'restartCamera', 'quiet')}</div>
      </aside>
    </div>`)
  camera = new Camera(app.querySelector('video')!, app.querySelector('.scan-frame')!, list.scan_method,
    app.querySelector('#zoom')!, app.querySelector('#torch')!, app.querySelector('#switch')!,
    () => dialog.open || working, text => fromCamera(list, text), key => {
      cameraStatus = key
      paintCamera(list)
    }, active => {
      cameraActive = active
      sync?.scanning(active ? list.id : undefined)
      paintCamera(list)
    })
  paintCamera(list)
  void camera.start()
}

function paintCamera(list: List) {
  const count = app.querySelector('#camera-count')
  if (!count) return
  const items = rows(list)
  count.textContent = `${t('count')} ${items.length}`
  app.querySelector('#camera-last')!.textContent = items.at(-1)?.code ?? '—'
  app.querySelector('#camera-status')!.textContent = cameraStatus ? t(cameraStatus as Key) : ''
  const restart = app.querySelector<HTMLButtonElement>('[data-action=restartCamera]')!
  restart.hidden = cameraActive || cameraStatus === 'cameraStarting'
  const capture = app.querySelector<HTMLButtonElement>('[data-action=capture]')
  if (capture) capture.disabled = !cameraActive || cameraStatus === 'ocrLoading'
}

function exitCamera() {
  camera?.close()
  camera = undefined
  cameraStatus = ''
  cameraActive = false
}

async function fromCamera(list: List, text: string) {
  const captured = new Date().toISOString()
  if (list.scan_method === 'ocr') {
    const candidates = ocrCandidates(list.code_type, text)
    const code = candidates.find(value => !validate(list.code_type, value).issue) ?? candidates[0] ?? text
    codeDialog(list, { raw: code, candidates, captured })
  } else {
    const check = validate(list.code_type, text)
    if (check.issue) codeDialog(list, { raw: text, captured })
    else await storeCode(list, check.code, undefined, captured)
  }
}

function warmFeedback() {
  if (!settings.sound_enabled || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
  } catch { /* Audio availability varies by device. */ }
}

function pulse() {
  if (settings.sound_enabled && audio?.state === 'running') {
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = 720
    volume.gain.value = 0.06
    tone.connect(volume).connect(audio.destination)
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.1)
    tone.start()
    tone.stop(audio.currentTime + 0.11)
  }
  if (settings.vibration_enabled) navigator.vibrate?.(55)
}

async function storeCode(list: List, code: string, existing?: Code, captured = new Date().toISOString()) {
  const state = sync
  if (!state || working) return false
  if (state.snapshot.lists.find(item => item.id === list.id)?.archived_at &&
      !isDraft(state.queue.find(op => op.row.id === existing?.id))) {
    if (dialog.open) formError(t('archiveWhileScanning'))
    return false
  }
  const row: Code = {
    id: existing?.id ?? crypto.randomUUID(), list_id: list.id, code, normalized_code: code,
    scanned_at: existing?.scanned_at ?? captured, updated_at: new Date().toISOString(),
  }
  if (duplicate(state.rows, row)) {
    if (dialog.open) formError(t('duplicate'), 'warn')
    publish('duplicate', 'warn')
    return false
  }
  working = true
  try {
    const result = await state.put({ id: crypto.randomUUID(), action: existing ? 'edit' : 'add', row, expected: existing?.updated_at ?? null })
    if (state !== sync) return false
    if (result !== 'ok') {
      if (dialog.open) formError(t(result), result === 'duplicate' ? 'warn' : 'error')
      publish(result, 'warn')
      return false
    }
    publish('stored')
    if (!existing) pulse()
    return true
  } catch {
    publish('localError', 'error')
    return false
  } finally { working = false }
}

interface CodeForm { raw?: string; row?: Code; candidates?: string[]; captured?: string }

function codeDialog(list: List, input: CodeForm = {}) {
  const title = input.candidates ? 'ocrConfirm' : input.row ? 'edit' : 'manual'
  const warning = input.raw !== undefined ? validate(list.code_type, input.raw).issue : null
  let overridden = ''
  openDialog(t(title), `
    ${input.candidates ? `<p class="muted">${t('ocrHint')}</p>
      ${input.candidates.length > 1 ? `<label>${t('ocrAlternatives')}<select id="ocr-alternative">
        <option value="">—</option>${input.candidates.map((text, index) => `<option value="${index}">${html(text)}</option>`).join('')}
      </select></label>` : ''}` : ''}
    <label>${t('code')}<textarea name="code" rows="2" required autofocus spellcheck="false"
      autocapitalize="off" autocomplete="off"></textarea></label>
    <p class="validation" role="alert" ${warning ? '' : 'hidden'}>${warning ? t(warning) : ''}</p>
    ${actions(input.candidates ? 'confirmSave' : 'save')}`, async data => {
    const raw = String(data.get('code'))
    const alert = dialog.querySelector<HTMLElement>('.validation')!
    const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
    if (retainedCode !== undefined && raw === displayedCode) {
      await saveChecked(retainedCode, alert, submit)
    } else {
      await saveChecked(raw, alert, submit)
    }
  })
  // Textareas normalize CRLF and remove a leading newline in HTML. Preserve the
  // original byte sequence if the user submits it unchanged.
  const field = dialog.querySelector('textarea')!
  const retainedCode = input.raw ?? input.row?.code
  field.value = retainedCode ?? ''
  const displayedCode = field.value
  const choice = dialog.querySelector<HTMLSelectElement>('#ocr-alternative')
  if (choice) choice.onchange = () => {
    if (choice.value !== '') field.value = input.candidates![Number(choice.value)]
  }
  field.oninput = () => {
    overridden = ''
    dialog.querySelector<HTMLElement>('.validation')!.hidden = true
    dialog.querySelector<HTMLButtonElement>('[type=submit]')!.textContent = t(input.candidates ? 'confirmSave' : 'save')
  }
  async function saveChecked(raw: string, alert: HTMLElement, submit: HTMLButtonElement) {
    const { issue, code } = validate(list.code_type, raw)
    if (issue && (overridden !== raw || issue === 'empty' || issue === 'nullCharacter')) {
      overridden = raw
      alert.hidden = false
      alert.textContent = t(issue)
      if (issue !== 'empty' && issue !== 'nullCharacter') submit.textContent = t('saveAnyway')
      return
    }
    if (await storeCode(list, code, input.row, input.captured) && dialog.open) dialog.close()
  }
}

async function cloud(task: () => PromiseLike<{ error: unknown }>) {
  if (!online()) {
    if (dialog.open) formError(t('onlineRequired'))
    else publish('onlineRequired', 'warn')
    return false
  }
  try {
    const { error } = await task()
    if (error) throw error
    sync?.kick()
    return true
  } catch {
    if (dialog.open) formError(t('requestFailed'))
    else publish('requestFailed', 'error')
    return false
  }
}

function listDialog(action: 'new' | 'rename' | 'copy', list?: List) {
  const title = action === 'new' ? 'newList' : action
  openDialog(t(title), `<label>${t('name')}<input name="name" required autofocus value="${action === 'rename' ? html(list!.name) : ''}"></label>
    ${action === 'new' ? `<label>${t('kind')}<select name="kind">${options(kinds)}</select></label>
      <label>${t('method')}<select name="method">${options(methods)}</select></label>` : ''}
    ${action === 'copy' ? `<label>${t('copyKind')}<select name="include"><option value="no">${t('copyConfig')}</option>
      <option value="yes">${t('copyAll')}</option></select></label>` : ''}${actions()}`, async data => {
    if (action === 'copy' && data.get('include') === 'yes' && queueVersion(sync!, list!)) {
      formError(t('copyPending'))
      return
    }
    const name = String(data.get('name')).trim()
    if (!name) { formError(t('name')); return }
    const ok = await cloud(() => {
      if (action === 'new') return api!.from('lists').insert({ name, code_type: data.get('kind'), scan_method: data.get('method') })
      if (action === 'rename') return api!.from('lists').update({ name }).eq('id', list!.id).select('id').single()
      return api!.rpc('scanner_copy', { source: list!.id, title: name, include_codes: data.get('include') === 'yes' })
    })
    if (ok) dialog.close()
  })
}

function ask(title: Key, message: Key, run: () => Promise<boolean>) {
  openDialog(t(title), `<p>${t(message)}</p>${actions(title)}`, async () => {
    if (await run()) dialog.close()
  })
}

function showSettings() {
  const check = (label: 'sound' | 'vibration', name: keyof Settings) =>
    `<label class="checkbox"><input type="checkbox" name="${name}" ${settings[name] ? 'checked' : ''}>${t(label)}</label>`
  openDialog(t('settings'), `
    <label>${t('language')}<select name="language"><option value="fi" ${settings.language === 'fi' ? 'selected' : ''}>Suomi</option>
    <option value="en" ${settings.language === 'en' ? 'selected' : ''}>English</option></select></label>
    <label>${t('theme')}<select name="theme">${options(['auto', 'light', 'dark'], settings.theme)}</select></label>
    ${check('sound', 'sound_enabled')}${check('vibration', 'vibration_enabled')}
    <p class="muted">${t('install')}</p>${actions()}`, async data => {
    if (await cloud(() => api!.from('user_settings').upsert({
      user_id: userId, language: data.get('language'), theme: data.get('theme'),
      sound_enabled: data.has('sound_enabled'), vibration_enabled: data.has('vibration_enabled'),
      updated_at: new Date().toISOString(),
    }))) {
      dialog.close()
      publish('settingsSaved')
    }
  })
}

type FilePicker = (options: {
  suggestedName: string; types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<SaveFileHandle>
const picker = (window as Window & { showSaveFilePicker?: FilePicker }).showSaveFilePicker
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function renderExportNotice(element: HTMLElement, state: Sync, list: List) {
  const scanner = state.hasActiveScanner(list.id)
  element.classList.toggle('export-warning', !scanner)
  element.textContent = t(scanner ? 'exportScannerActive' : 'exportWarning')
}

async function exportDialog(list: List) {
  const state = sync!
  const existing = picker ? await fileHandle(state.user, list.id).catch(() => undefined) : undefined
  if (state !== sync || list.id !== listId) return
  openDialog(t('export'), `<p data-export-notice></p>
    ${!state.healthy || state.queue.some(op => op.row.list_id === list.id) ? `<p>${t('exportLocal')}</p>` : ''}
    <div class="actions">${cancel()}${picker ? `${existing ? button(t('updateFile'), 'exportUpdate', 'secondary') : ''}
      ${button(t('saveAs'), 'exportSave', 'primary')}` : ''}${button(t('download'), 'exportDownload', picker ? 'secondary' : 'primary')}</div>`)
  renderExportNotice(dialog.querySelector<HTMLElement>('[data-export-notice]')!, state, list)
  dialog.querySelectorAll<HTMLButtonElement>('[data-action^=export]').forEach(control => {
    control.onclick = event => {
      event.stopPropagation()
      const mode = control.dataset.action!
      const latest = selected()
      if (latest) void exportExcel(state, latest, mode, existing)
    }
  })
}

async function exportExcel(state: Sync, list: List, mode: string, prior?: SaveFileHandle) {
  const children = [...dialog.querySelectorAll<HTMLButtonElement>('button')]
  children.forEach(control => { control.disabled = true })
  const title = filename(list.name)
  const captured = rows(list)
  const queue = queueVersion(state, list)
  const mark = state.healthy && !queue
  try {
    let target: SaveFileHandle | undefined
    if (mode === 'exportSave' && picker) target = await picker.call(window, {
      suggestedName: title, types: [{ description: 'Excel', accept: { [mime]: ['.xlsx'] } }],
    })
    if (mode === 'exportUpdate' && prior) {
      if (await prior.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Permission denied')
      target = prior
    }
    if (state !== sync) return
    const { makeExcel } = await import('./excel')
    const output = await makeExcel(list, captured, typeLabel(list))
    if (state !== sync) return
    if (target) {
      const writable = await target.createWritable()
      try {
        await writable.write(output)
        await writable.close()
      } catch (error) {
        await writable.abort().catch(() => undefined)
        throw error
      }
      await fileHandle(state.user, list.id, target).catch(() => undefined)
    } else {
      const url = URL.createObjectURL(output)
      const download = document.createElement('a')
      download.href = url
      download.download = title
      document.body.append(download)
      download.click()
      download.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    }
    if (state !== sync) return
    if (dialog.open) dialog.close()
    const at = new Date().toISOString()
    const kind = target ? 'file' : 'download'
    try {
      localStorage.setItem(exportKey(state.user, list.id), JSON.stringify({ at, kind, revision: list.revision, queue }))
    } catch { /* The actual export has already succeeded. */ }
    render()
    publish(target ? 'written' : 'downloaded')
    if (mark && online()) {
      const { error } = await api!.from('lists').update({
        last_exported_at: at, last_exported_revision: list.revision, last_export_kind: kind,
      }).eq('id', list.id).or(`last_exported_revision.is.null,last_exported_revision.lte.${list.revision}`)
      if (error) publish('exportStatusError', 'warn')
      else state.kick()
    }
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) formError(t(error instanceof RangeError && error.message === 'excelLimit' ? 'excelLimit' : 'fileError'))
  } finally {
    children.forEach(control => { control.disabled = false })
  }
}

function resetPassword() {
  openDialog(t('restore'), `<label>${t('email')}<input type="email" name="email" required autofocus autocomplete="email"></label>
    ${actions('sendLink')}`, async data => {
    if (await cloud(() => api!.auth.resetPasswordForEmail(String(data.get('email')), { redirectTo: appUrl }))) {
      dialog.close()
      publish('linkSent')
    }
  })
}

async function signOut() {
  if (!api) return
  const state = sync
  exitCamera()
  recovery = false
  localStorage.removeItem('code-scanner-offline-user')
  updateSession(null)
  const { error } = await api.auth.signOut({ scope: 'local' })
  if (error) {
    // Ensure a failed network revocation cannot restore the local session.
    localStorage.removeItem('code-scanner-auth')
    location.replace(appUrl)
  } else if (state) render()
}

document.addEventListener('click', event => {
  const trigger = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')
  if (!trigger) return
  event.preventDefault()
  const [action, id] = trigger.dataset.action!.split(':')
  const list = selected()
  const state = sync
  if (action === 'home') { exitCamera(); listId = undefined; render() }
  if (action === 'list') { listId = id; render() }
  if (action === 'close') dialog.close()
  if (action === 'logout') void signOut()
  if (action === 'reset') resetPassword()
  if (action === 'new' && state) listDialog('new')
  if (action === 'settings' && state) showSettings()
  if (action === 'discard' && state) ask('discard', 'discardConfirm', async () => {
    try { await state.dismiss(id); return true } catch { formError(t('localError')); return false }
  })
  if (!list || !state) return
  if (action === 'leaveCamera') { exitCamera(); render() }
  if (action === 'camera' && !list.archived_at) startCamera(list)
  if (action === 'restartCamera') void camera?.start()
  if (action === 'capture') void camera?.capture()
  if (action === 'manual' && !list.archived_at) { warmFeedback(); codeDialog(list) }
  if (action === 'rename' || action === 'copy') listDialog(action, list)
  if (action === 'archive') void cloud(() => api!.from('lists').update({
    archived_at: list.archived_at ? null : new Date().toISOString(),
  }).eq('id', list.id).select('id').single())
  if (action === 'deleteList') ask('delete', 'listDelete', async () => {
    const done = await cloud(() => api!.from('lists').delete().eq('id', list.id))
    if (done) { listId = undefined; render() }
    return done
  })
  if (action === 'export') void exportDialog(list)

  const row = id ? rows(list).find(code => code.id === id) : undefined
  if (!row || (list.archived_at && !isDraft(state.queue.find(op => op.row.id === row.id)))) return
  if (action === 'edit') codeDialog(list, { row })
  if (action === 'deleteCode') ask('delete', 'codeDelete', async () => {
    try {
      if (selected()?.archived_at && !isDraft(state.queue.find(op => op.row.id === row.id))) {
        formError(t('archiveWhileScanning'))
        return false
      }
      const result = await state.put({
        id: crypto.randomUUID(), row: { ...row, updated_at: new Date().toISOString() },
        action: 'delete', expected: row.updated_at,
      })
      if (result !== 'ok') { formError(t(result)); return false }
      return true
    } catch { formError(t('localError')); return false }
  })
})

function offlineUser() {
  if (navigator.onLine || recovery) return undefined
  try {
    const knownUser = localStorage.getItem('code-scanner-offline-user')
    const retained = JSON.parse(localStorage.getItem('code-scanner-auth') ?? 'null') as Session | null
    if (knownUser && retained?.user.id === knownUser && retained.refresh_token) return knownUser
  } catch { /* No usable local session. */ }
}

window.addEventListener('storage', event => {
  if (event.key === 'code-scanner-auth' && !event.newValue && userId) updateSession(null)
  if (event.key?.startsWith('code-scanner-export:')) render()
})
window.addEventListener('pagehide', exitCamera)
window.addEventListener('pageshow', event => { if (event.persisted) render() })
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && camera) { exitCamera(); render() }
})

if (api) {
  paint(app, `<p role="status">${t('initializing')}</p>`)
  const hash = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  if (hash.has('error') || query.has('error')) {
    history.replaceState(null, '', appUrl)
    publish('recoveryError', 'error')
  }
  if (!hash.size && !query.size) {
    const offlineIdentity = offlineUser()
    if (offlineIdentity) updateSession(null, offlineIdentity)
  }
  api.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true
    if (event === 'SIGNED_OUT') {
      recovery = false
      localStorage.removeItem('code-scanner-offline-user')
    }
    if (session?.user.id && !recovery) localStorage.setItem('code-scanner-offline-user', session.user.id)
    if (event !== 'TOKEN_REFRESHED') {
      setTimeout(() => updateSession(session, event === 'INITIAL_SESSION' ? offlineUser() : undefined), 0)
    }
  })
} else render()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL }).catch(() => undefined)
}
