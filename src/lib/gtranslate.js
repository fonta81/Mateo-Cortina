export const STORAGE_KEY = '__GT_TRANSLATE_LANGS'
export const WIDGET_URL = 'https://cdn.gtranslate.net/widgets/latest/float.js'
const DEFAULT_LANGUAGE = 'es'

const WIDGET_SETTINGS = {
  default_language: DEFAULT_LANGUAGE,
  languages: ['es', 'en'],
  wrapper_selector: '.gtranslate_wrapper',
  switcher_horizontal_position: 'inline',
  switcher_vertical_position: 'top',
  flag_size: 16,
  flag_style: '2d',
  detect_browser_language: false,
}

export function hasStoredTranslation(storage = globalThis.localStorage) {
  if (!storage) return false
  try {
    const stored = JSON.parse(storage.getItem(STORAGE_KEY))
    return typeof stored?.tgtLang === 'string' && stored.tgtLang !== DEFAULT_LANGUAGE
  } catch {
    return false
  }
}

export function createWidgetLoader() {
  let pending = null
  function loadWidget(doc = document) {
    if (pending) return pending
    const win = doc.defaultView
    win.gtranslateSettings = { ...WIDGET_SETTINGS }
    pending = new Promise((resolve, reject) => {
      const script = doc.createElement('script')
      script.src = WIDGET_URL
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        pending = null
        reject(new Error('GTranslate widget failed to load'))
      }
      doc.head.appendChild(script)
    })
    return pending
  }
  loadWidget.reset = () => {
    pending = null
  }
  return loadWidget
}

export function waitForWidgetRender(
  doc = document,
  { timeoutMs = 4000, Observer = globalThis.MutationObserver } = {},
) {
  const wrapper = doc.querySelector('.gtranslate_wrapper')
  if (!wrapper) return Promise.resolve(false)
  if (wrapper.childNodes.length > 0) return Promise.resolve(true)
  if (typeof Observer !== 'function') return Promise.resolve(false)
  return new Promise((resolve) => {
    let done = false
    let timer
    const finish = (rendered) => {
      if (done) return
      done = true
      observer.disconnect()
      clearTimeout(timer)
      resolve(rendered)
    }
    const observer = new Observer(() => {
      if (wrapper.childNodes.length > 0) finish(true)
    })
    observer.observe(wrapper, { childList: true })
    timer = setTimeout(() => finish(false), timeoutMs)
  })
}

export const loadWidget = createWidgetLoader()
