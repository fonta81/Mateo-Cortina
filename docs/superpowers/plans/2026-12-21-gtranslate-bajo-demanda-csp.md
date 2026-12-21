# Traductor GTranslate bajo demanda + CSP en Netlify — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mantener el widget de GTranslate pero cargarlo solo cuando el visitante pide traducir (o ya tiene un idioma guardado) y acotar con CSP en Netlify qué orígenes pueden ejecutar código.

**Architecture:** Un módulo `src/lib/gtranslate.js` concentra la decisión de "hay traducción guardada" y la inyección memoizada de `float.js`; un componente `LanguageSwitcher` en la navbar muestra un botón local "ES" hasta que el widget se carga y deja siempre montado el `.gtranslate_wrapper` que GTranslate rellena. La CSP vive en `public/_headers`, que Netlify aplica al desplegar `dist/`.

**Tech Stack:** React 19 + Vite 8, Node `node:test` para helpers (sin dependencias nuevas), `oxlint`, Netlify `_headers`.

**Spec:** `docs/superpowers/specs/2026-12-21-gtranslate-bajo-demanda-csp-design.md`

## Global Constraints

- No añadir dependencias nuevas (`package.json` solo gana el script `test`).
- No tocar i18n, historial de Git ni cabeceras del punto 3.4 de `vulnerabilidades.md`.
- El wrapper `.gtranslate_wrapper` debe estar en el DOM desde el primer render y React nunca renderiza hijos dentro de él.
- `window.gtranslateSettings` debe asignarse antes de insertar el `<script>` y su `wrapper_selector` es `.gtranslate_wrapper`.
- La CSP no puede incorporar `'unsafe-eval'` ni orígenes extra sin avisar antes.
- Los textos visibles y `aria-label` van en español, como el resto de la UI.

## Review Focus

- El visitante pulsa traducir con la red caída o el script bloqueado: debe ver un aviso accesible y poder reintentar con el botón; un fallo no debe envenenar la promesa memoizada.
- Un visitante que vuelve con inglés guardado en `localStorage.__GT_TRANSLATE_LANGS` debe ver la página traducida sin pulsar nada.
- El widget se ejecuta en el `<script>` `onload` y consulta `.gtranslate_wrapper` en ese instante: si el contenedor se montara solo tras `status === 'ready'`, el selector no aparecería.
- La CSP puede bloquear algo que el widget sí necesita en producción (banderas, API de Google): verificar en el preview de Netlify y ampliar solo lo justificado; `tests/headers.test.js` impide que se cuele `'unsafe-eval'`.
- Doble clic, StrictMode o HMR no deben inyectar el script dos veces; el loader reutiliza la promesa pendiente.

---

### Task 1: Helpers de GTranslate (`src/lib/gtranslate.js`) con tests

**Files:**
- Create: `src/lib/gtranslate.js`
- Create: `tests/gtranslate.test.js`
- Modify: `package.json` (añadir `"test": "node --test"` en `scripts`)

**Interfaces:**
- Produces:
  - `STORAGE_KEY = '__GT_TRANSLATE_LANGS'`
  - `WIDGET_URL = 'https://cdn.gtranslate.net/widgets/latest/float.js'`
  - `hasStoredTranslation(storage = globalThis.localStorage): boolean`
  - `createWidgetLoader(): (doc = document) => Promise<void>`
  - `loadWidget = createWidgetLoader()` (singleton para la app)

- [ ] **Step 1: Escribir los tests que fallan** en `tests/gtranslate.test.js`

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STORAGE_KEY,
  WIDGET_URL,
  hasStoredTranslation,
  createWidgetLoader,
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
  scripts[1].el.onload()
  await retry
})
```

- [ ] **Step 2: Ejecutar los tests y ver el fallo**

Run: `npm test`
Expected: FAIL porque `src/lib/gtranslate.js` no existe.

- [ ] **Step 3: Implementar `src/lib/gtranslate.js`**

```js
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
```

Nota: `script.onerror` (no `addEventListener`) a propósito, para que los tests lo invoquen como función; `pending = null` permite reintentar.

- [ ] **Step 4: Ejecutar tests y lint**

Run: `npm test && npm run lint`
Expected: los 5 tests pasan y oxlint sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/lib/gtranslate.js tests/gtranslate.test.js package.json
git commit -m "feat(i18n): helper de carga bajo demanda del widget GTranslate"
```

---

### Task 2: `LanguageSwitcher` en la navbar

**Files:**
- Create: `src/components/LanguageSwitcher.jsx`
- Modify: `src/components/Navbar.jsx` (quitar `useEffect`, la promesa de módulo y el `.gtranslate_wrapper` propio; importar `LanguageSwitcher` y renderizarlo en su lugar)
- Modify: `src/App.css` (estilos `.language-switcher`, `.lang-trigger`, `.lang-error` junto a los de `.gtranslate_wrapper`)

**Interfaces:**
- Consumes: `hasStoredTranslation`, `loadWidget` de `src/lib/gtranslate.js`.
- Produces: `<LanguageSwitcher />` sin props; `Navbar` sigue exportando por defecto `Navbar({ setTheme })`.

- [ ] **Step 1: Crear `src/components/LanguageSwitcher.jsx`**

Estados: `'idle' | 'loading' | 'ready' | 'error'`, inicializado con `() => (hasStoredTranslation() ? 'loading' : 'idle')`.
Efecto: cuando `status === 'loading'`, llama a `loadWidget()`; si resuelve y el efecto sigue activo pone `'ready'`; si falla pone `'error'` (bandera `active` con cleanup para el desmontaje).

Render:
- `<div className="language-switcher">` con:
  - botón `<button type="button" className="lang-trigger" aria-label="Traducir el sitio" disabled={status === 'loading'} onClick={() => setStatus('loading')}>` visible solo si `status !== 'ready'`; contiene un SVG de globo `14x14` con `aria-hidden="true"` (círculo + meridianos, `stroke="currentColor"`) y `<span>ES</span>`.
  - `<div className="gtranslate_wrapper" role="group" aria-label="Selector de idioma" />` **siempre montado**, sin hijos de React.
  - si `status === 'error'`, `<span className="lang-error" role="status">No se pudo cargar el traductor</span>`.

- [ ] **Step 2: Integrarlo en `Navbar.jsx`**

Sustituir el bloque `useEffect` + `translationWidgetPromise` + `window.gtranslateSettings` + el `div.gtranslate_wrapper` por `<LanguageSwitcher />` en el mismo sitio (al final de `.navbar-menu`). El `useEffect` de Navbar desaparece; se conserva `useState` para `isOpen`.

- [ ] **Step 3: Estilos en `src/App.css`** (después del bloque `.gtranslate_wrapper …`)

```css
.language-switcher {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.lang-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 0.4rem;
  background: transparent;
  color: var(--text-h);
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s;
}

.lang-trigger:hover:not(:disabled),
.lang-trigger:focus-visible {
  border-color: var(--accent-border);
  color: var(--accent);
}

.lang-trigger:disabled {
  opacity: 0.6;
  cursor: progress;
}

.lang-error {
  font-size: 0.7rem;
  color: var(--text);
}
```

- [ ] **Step 4: Verificar**

Run: `npm test && npm run lint && npm run build`
Expected: tests y lint en verde, build genera `dist/` sin errores. Revisar en `dist/index.html` que no hay scripts inline.

- [ ] **Step 5: Commit**

```bash
git add src/components/LanguageSwitcher.jsx src/components/Navbar.jsx src/App.css
git commit -m "feat(navbar): carga GTranslate solo al pedir traducción"
```

---

### Task 3: CSP en Netlify y checklist de la auditoría

**Files:**
- Create: `public/_headers`
- Create: `tests/headers.test.js`
- Modify: `vulnerabilidades.md` (marcar el ítem 3.1 del checklist)

**Interfaces:**
- Consumes: `WIDGET_URL` conceptualmente (origen `https://cdn.gtranslate.net`); sin imports.
- Produces: cabecera `Content-Security-Policy` para todas las rutas de `dist/`.

- [ ] **Step 1: Test que falla** en `tests/headers.test.js`

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')

test('_headers aplica CSP a todas las rutas', () => {
  assert.match(headers, /^\/\*\s*$/m)
  const csp = headers.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? ''
  assert.match(csp, /default-src 'self'/)
  assert.match(csp, /script-src 'self' https:\/\/cdn\.gtranslate\.net/)
  assert.match(csp, /connect-src [^;]*https:\/\/translate-pa\.googleapis\.com/)
  assert.match(csp, /img-src [^;]*https:\/\/cdn\.gtranslate\.net/)
  assert.doesNotMatch(csp, /unsafe-eval/)
})
```

- [ ] **Step 2: Ejecutar y ver el fallo**

Run: `npm test`
Expected: FAIL porque `public/_headers` no existe.

- [ ] **Step 3: Crear `public/_headers`**

```text
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.gtranslate.net; connect-src 'self' https://translate-pa.googleapis.com https://translate.googleapis.com; img-src 'self' data: https://cdn.gtranslate.net; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- [ ] **Step 4: Actualizar `vulnerabilidades.md`**

En el checklist de la sección 4, cambiar el ítem 3.1 a:

`- [X] Resuelto sin quitar GTranslate: carga bajo demanda (botón "ES") + CSP en Netlify (punto 3.1). Ver docs/superpowers/specs/2026-12-21-gtranslate-bajo-demanda-csp-design.md.`

- [ ] **Step 5: Verificar**

Run: `npm test && npm run lint && npm run build && cmp public/_headers dist/_headers && grep -c "unsafe-eval" dist/_headers || true`
Expected: tests y lint en verde; `cmp` sin salida (idénticos); `grep` devuelve 0.

- [ ] **Step 6: Commit**

```bash
git add public/_headers tests/headers.test.js vulnerabilidades.md
git commit -m "feat(security): CSP de Netlify para el traductor GTranslate"
```

---

### Verificación final (manual en preview de Netlify)

Publicar la rama en un deploy preview de Netlify y comprobar en DevTools:

1. Carga inicial sin pulsar nada: consola sin violaciones de CSP; Network sin peticiones a `cdn.gtranslate.net` ni `translate-pa.googleapis.com` (salvo que el navegador ya tuviera idioma guardado).
2. Pulsar "ES": aparece el selector de GTranslate en su sitio; sin violaciones de CSP.
3. Cambiar a inglés: la página se traduce; recargar mantiene el inglés (se carga el widget solo) y volver a español funciona.
4. Respuesta de la página incluye la cabecera `content-security-policy` (pestaña Network → documento).
5. Bloquear `cdn.gtranslate.net` en DevTools y pulsar "ES": aparece el aviso "No se pudo cargar el traductor" y el botón permite reintentar.
