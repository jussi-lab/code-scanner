export const app = document.querySelector<HTMLElement>('#app')!
export const header = document.querySelector<HTMLElement>('#header')!
export const dialog = document.querySelector<HTMLDialogElement>('#dialog')!
const feedback = document.querySelector<HTMLParagraphElement>('#feedback')!
let feedbackTimeout: number | undefined
const markup = new WeakMap<HTMLElement, string>()

export function paint(element: HTMLElement, template: string) {
  if (markup.get(element) === template) return
  markup.set(element, template)
  element.innerHTML = template
}

export function html(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

export function button(text: string, action: string, style = '', disabled = false) {
  return `<button type="button" class="${style}" data-action="${action}" ${disabled ? 'disabled' : ''}>${html(text)}</button>`
}

export function say(text: string, tone = 'ok') {
  feedback.textContent = text
  feedback.dataset.tone = tone
  clearTimeout(feedbackTimeout)
  feedbackTimeout = window.setTimeout(() => { feedback.textContent = '' }, 3600)
}

export function clearFeedback() {
  clearTimeout(feedbackTimeout)
  feedback.textContent = ''
}

export function openDialog(title: string, content: string, submit?: (data: FormData) => Promise<void>) {
  dialog.innerHTML = `<form><h2 id="dialog-title">${html(title)}</h2>${content}<p class="form-error" role="alert"></p></form>`
  const form = dialog.querySelector('form')!
  form.onsubmit = async event => {
    event.preventDefault()
    if (!submit) return
    const buttons = Array.from(form.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    buttons.forEach(button => { button.disabled = true })
    try {
      await submit(new FormData(form))
    } finally {
      buttons.forEach(button => { button.disabled = false })
    }
  }
  if (!dialog.open) dialog.showModal()
  else form.querySelector<HTMLElement>('input, textarea, select, button')?.focus()
}

export function formError(text: string, tone = 'error') {
  const target = dialog.querySelector<HTMLElement>('.form-error')
  if (target) {
    target.textContent = text
    target.dataset.tone = tone
  }
}
