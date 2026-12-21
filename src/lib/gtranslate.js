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
  return function loadWidget(doc = document) {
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
}

export const loadWidget = createWidgetLoader()
