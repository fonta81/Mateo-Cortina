# Traductor GTranslate bajo demanda + CSP

Fecha: 2026-12-21
Estado: propuesto (pendiente de aprobación)
Alcance: punto 3.1 de `vulnerabilidades.md` (script externo sin SRI en `Navbar.jsx`)

## Intención

Mantener el widget de GTranslate tal como funciona hoy (selector ES/EN en la
navbar, traducción de la página con Google) y reducir el riesgo de cadena de
suministro que supone ejecutar `cdn.gtranslate.net/widgets/latest/float.js` en
la visita de todo el mundo.

Por qué no se hace lo que sugería el informe (i18n local con `react-i18next`):
el autor quiere conservar la traducción automática de GTranslate.

## Hallazgos que condicionan el diseño

- `float.js` ya carga `lib.min.js` (el motor real, 112 KB) de forma diferida:
  al pasar el ratón por el selector o al enfocar, y al arrancar solo si hay
  un idioma destino guardado distinto de `es`.
- La URL `.../latest/...` es mutable: GTranslate sobrescribe el fichero en el
  mismo sitio (ETag `W/"6a9cda0f-…"`, `max-age=31536000`). **SRI no es viable**:
  cualquier hash fijo deja de coincidir en el siguiente despliegue suyo.
- `float.js` y `lib.min.js` no usan `eval`, `new Function` ni `document.write`.
- La traducción se pide a `translate-pa.googleapis.com`; las banderas salen de
  `cdn.gtranslate.net/flags/`.
- La preferencia de idioma se guarda en `localStorage.__GT_TRANSLATE_LANGS`
  (`{ tgtLang: 'en' }`); `float.js` la lee al arrancar y aplica la traducción.
- El repo tiene Docker + Nginx para producción, pero el README también nombra
  Vercel, Netlify y GitHub Pages.

## Enfoques considerados

| Enfoque | Qué hace | Por qué no / cuándo sí |
|---|---|---|
| **A. Carga bajo demanda + CSP** (elegido) | El widget no se pide hasta que el visitante pulsa el botón de idioma; CSP acota qué orígenes pueden ejecutar JS y a dónde se puede conectar la página. | Mantiene la funcionalidad, no toca código de GTranslate, sin dudas de términos. Si el CDN se compromete, quien traduzca sigue expuesto. |
| B. Autoalojar `float.js` y `lib.min.js` | Vendorizar ambos ficheros, cargar `lib.min.js` local, revisar el diff al actualizar. | Único que elimina el CDN en runtime, pero 133 KB de código ajeno en el repo, actualizaciones manuales y zona gris con los términos de GTranslate. |
| C. Solo CSP | Política de cabeceras sin cambiar la carga. | Barato, pero todo visitante sigue ejecutando el script del CDN. |
| Descartados | SRI en `latest/` (URL mutable), proxy propio del CDN (sigue sin verificar), iframe con `sandbox` (el widget necesita tocar el DOM padre). | — |

## Decisiones

1. **Gate por intención explícita.** Se sustituye la inyección automática de
   `float.js` en `useEffect` por un botón local en la navbar (mismo sitio y
   estilo que el selector actual) que pide el widget al pulsarse. Con una
   preferencia guardada en `__GT_TRANSLATE_LANGS` con `tgtLang != 'es'` se
   carga el widget al arrancar, para que el idioma elegido siga persistiendo.
2. **Sin auto-detección de idioma del navegador.** Se añade
   `detect_browser_language: false` a `window.gtranslateSettings`. Cambio
   deliberado de comportamiento: antes un navegador en inglés podía ver la
   página autotraducida sin pedirlo (y eso obligaba a cargar `lib.min.js` en
   la primera visita). Si se quiere conservar ese comportamiento, hay que
   quitar el gate o cargar el widget cuando `navigator.language` no sea `es`,
   lo que diluye la mitigación.
3. **React no posee el DOM que toca el widget.** El botón disparador y el
   contenedor `.gtranslate_wrapper` son hermanos; el widget solo escribe
   dentro del segundo y React nunca renderiza hijos ahí.
4. **La CSP es la línea de defensa secundaria.** Política propuesta (se
   verificará y se ajustará al mínimo que necesite el widget en producción):
   - `default-src 'self'`
   - `script-src 'self' https://cdn.gtranslate.net`
   - `connect-src 'self' https://translate-pa.googleapis.com https://translate.googleapis.com`
   - `img-src 'self' data: https://cdn.gtranslate.net`
   - `style-src 'self' 'unsafe-inline'` (necesario: el widget inyecta `<style>`)
   - `font-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
     `form-action 'self'`, `frame-ancestors 'none'`
   Si probarlo en el navegador obliga a `'unsafe-eval'` o a un origen más,
   se para y se avisa antes de ampliar la política.
5. **Dónde se aplica la CSP, sin depender del hosting:**
   - `public/_headers` con `/*` para Netlify / Cloudflare Pages (Vite lo copia
     a `dist/`; en Nginx queda como fichero estático inerte).
   - `deploy/nginx.conf` copiado en la imagen `prod` del `dockerfile`, con
     `add_header Content-Security-Policy "…" always;` y fallback de SPA
     (`try_files $uri $uri/ /index.html;`).
   - `vercel.json` solo si se despliega en Vercel (preguntar).
   No se tocan `X-Frame-Options`, `X-Content-Type-Options`,
   `Referrer-Policy` ni `Permissions-Policy` (punto 3.4, aparte).
6. **Fuera de alcance:** i18n local, limpieza del historial de Git (3.5),
   cabeceras del 3.4, banderas servidas desde otro sitio.

## Cómo queda al terminarlo

- `Navbar.jsx` (o un `LanguageSwitcher.jsx` extraído) muestra un botón
  "ES" con icono de globo y `aria-label`; al pulsarlo se inyecta `float.js`,
  se oculta el botón y el selector de GTranslate ocupa su lugar.
- Si la carga falla, el botón reaparece y se muestra un aviso accesible.
- Si el visitante tenía otro idioma guardado, la página se traduce al
  cargar, como hoy.
- `index.html`/`dist` siguen sin scripts inline; la CSP de producción se
  sirve en Nginx y en `_headers`.
- Se marca el punto 3.1 del checklist de `vulnerabilidades.md` explicando
  que se resolvió con gate + CSP, no con i18n local.

## Verificación

- `npm run build` y `npm run lint`.
- Levantar `docker compose up prod` (o `vite preview` + CSP del `_headers`),
  comprobar en DevTools: sin violaciones de CSP en carga inicial, al abrir el
  selector, al cambiar a inglés, al recargar (persistencia) y al volver a
  español.
- Confirmar en la pestaña Network que una visita que no pulsa el selector no
  pide nada a `cdn.gtranslate.net` ni a `translate-pa.googleapis.com`.
