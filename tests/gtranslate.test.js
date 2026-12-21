import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STORAGE_KEY,
  WIDGET_URL,
  hasStoredTranslation,
  createWidgetLoader,
  waitForWidgetRender,
} from '../src/lib/gtranslate.js'

const storageWith = (value) => ({
  getItem: (key) => (key === STORAGE_KEY ? value : null),
})

function fakeDoc() {
  const scripts = []
  const win = {}
  const doc = {
    defaultView: win,
    createElement(tag) {
      return { tag, attrs: {} }
    },
    head: {
      appendChild(el) {
        scripts.push({ el, settingsAtAppend: Boolean(win.gtranslateSettings), srcAtAppend: el.src, asyncAtAppend: el.async })
      },
    },
  }
  return { doc, win, scripts }
}

test('hasStoredTranslation acepta un idioma destino distinto de es', () => {
  assert.equal(hasStoredTranslation(storageWith('{"tgtLang":"en"}')), true)
})

test('hasStoredTranslation rechaza es, vacío, JSON roto y ausencia de storage', () => {
  assert.equal(hasStoredTranslation(storageWith('{"tgtLang":"es"}')), false)
  assert.equal(hasStoredTranslation(storageWith(null)), false)
  assert.equal(hasStoredTranslation(storageWith('{')), false)
  assert.equal(hasStoredTranslation(undefined), false)
})

test('loadWidget configura ajustes antes de insertar el script esperado', async () => {
  const { doc, win, scripts } = fakeDoc()
  const loadWidget = createWidgetLoader()
  const promise = loadWidget(doc)

  assert.equal(scripts.length, 1)
  assert.equal(scripts[0].settingsAtAppend, true)
  assert.equal(scripts[0].srcAtAppend, WIDGET_URL)
  assert.equal(scripts[0].asyncAtAppend, true)
  assert.deepEqual(win.gtranslateSettings, {
    default_language: 'es',
    languages: ['es', 'en'],
    wrapper_selector: '.gtranslate_wrapper',
    switcher_horizontal_position: 'inline',
    switcher_vertical_position: 'top',
    flag_size: 16,
    flag_style: '2d',
    detect_browser_language: false,
  })

  scripts[0].el.onload()
  await promise
})

test('loadWidget reutiliza la promesa pendiente y no duplica el script', async () => {
  const { doc, scripts } = fakeDoc()
  const loadWidget = createWidgetLoader()
  const first = loadWidget(doc)
  const second = loadWidget(doc)

  assert.equal(first, second)
  assert.equal(scripts.length, 1)
  scripts[0].el.onload()
  await first
})

test('loadWidget rechaza si falla la carga y permite reintentar', async () => {
  const { doc, scripts } = fakeDoc()
  const loadWidget = createWidgetLoader()
  const failing = loadWidget(doc)

  scripts[0].el.onerror()
  await assert.rejects(failing, /GTranslate widget failed to load/)

  const retry = loadWidget(doc)
  assert.equal(scripts.length, 2)
  assert.equal(scripts[1].settingsAtAppend, true)
  scripts[1].el.onload()
  await retry
})

test('loadWidget devuelve la misma promesa resuelta sin inyectar otro script', async () => {
  const { doc, scripts } = fakeDoc()
  const loadWidget = createWidgetLoader()
  const first = loadWidget(doc)
  scripts[0].el.onload()
  await first

  assert.equal(loadWidget(doc), first)
  assert.equal(scripts.length, 1)
})

test('loadWidget.reset permite reintentar tras un widget que no se renderizó', async () => {
  const { doc, scripts } = fakeDoc()
  const loadWidget = createWidgetLoader()
  const first = loadWidget(doc)
  scripts[0].el.onload()
  await first

  loadWidget.reset()
  const retry = loadWidget(doc)
  assert.equal(scripts.length, 2)
  scripts[1].el.onload()
  await retry
})

function wrapperDoc(childCount = 0) {
  const childNodes = { length: childCount }
  const wrapper = { childNodes }
  return { doc: { querySelector: () => wrapper }, wrapper }
}

function fakeObserverFactory() {
  const observers = []
  class FakeObserver {
    constructor(cb) {
      this.cb = cb
      this.disconnected = false
      observers.push(this)
    }
    observe(target, opts) {
      this.target = target
      this.opts = opts
    }
    disconnect() {
      this.disconnected = true
    }
  }
  return { FakeObserver, observers }
}

test('waitForWidgetRender resuelve true si el wrapper ya tiene hijos', async () => {
  const { doc } = wrapperDoc(1)
  assert.equal(await waitForWidgetRender(doc, { timeoutMs: 5 }), true)
})

test('waitForWidgetRender espera a que el widget escriba en el wrapper', async () => {
  const { doc, wrapper } = wrapperDoc(0)
  const { FakeObserver, observers } = fakeObserverFactory()
  const promise = waitForWidgetRender(doc, { timeoutMs: 1000, Observer: FakeObserver })

  assert.equal(observers.length, 1)
  wrapper.childNodes.length = 1
  observers[0].cb()
  assert.equal(await promise, true)
  assert.equal(observers[0].disconnected, true)
})

test('waitForWidgetRender resuelve false si el widget no pinta nada a tiempo', async () => {
  const { doc } = wrapperDoc(0)
  const { FakeObserver } = fakeObserverFactory()
  assert.equal(await waitForWidgetRender(doc, { timeoutMs: 5, Observer: FakeObserver }), false)
})

test('waitForWidgetRender resuelve false sin wrapper', async () => {
  const doc = { querySelector: () => null }
  assert.equal(await waitForWidgetRender(doc, { timeoutMs: 5 }), false)
})
