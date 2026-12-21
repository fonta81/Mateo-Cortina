# Informe de Auditoría de Seguridad y Buenas Prácticas

Fecha de análisis: Noviembre de 2026  
Proyecto: Portafolio Personal (`Mateo-Cortina`)  
Tecnologías: React 19, Vite, SPA Estática  

---

## 1. Resumen Ejecutivo

La aplicación es una Single Page Application (SPA) estática construida con React 19 y empaquetada con Vite. Al no contar con una base de datos propia ni un servidor backend dinámico en este repositorio, se reducen notablemente vectores de ataque tradicionales como inyecciones SQL, SSRF o ejecución remota de comandos en el servidor.

No obstante, antes de publicar el proyecto y su código fuente en internet, se han identificado puntos de atención relacionados con:

- **Seguridad en la cadena de suministro (Supply Chain)** por scripts externos.
- **Privacidad y exposición de datos personales** (riesgo de spam/phishing).
- **Disponibilidad e integridad de recursos** (hotlinking a URLs externas).
- **Cabeceras defensivas HTTP** en la capa de despliegue.
- **Optimización y limpieza del historial de Git**.

---

## 2. Puntos Fuertes Detectados

- **`npm audit` limpio**: 0 vulnerabilidades conocidas en las dependencias directas y transitivas del árbol de `npm`.
- **Mitigación de Reverse Tabnabbing**: Los enlaces externos en `Contact.jsx` y `ProjectCard.jsx` cuentan con `rel="noopener noreferrer"`.
- **Sin credenciales expuestas**: No se identificaron claves de API, tokens de acceso ni contraseñas en el código fuente actual.
- **Configuración de `.gitignore`**: Excluye adecuadamente `node_modules/`, `dist/`, `.env` y archivos del sistema operativo o editor.

---

## 3. Hallazgos y Riesgos Potenciales

### 3.1. Carga de script externo sin SRI (Cadena de Suministro)

- **Severidad:** Media / Advertencia
- **Ubicación:** `src/components/Navbar.jsx` (Líneas 28–35)
- **Descripción:** Se inyecta dinámicamente un archivo JavaScript externo desde un CDN de terceros:

  ```javascript
  const script = document.createElement('script')
  script.src = 'https://cdn.gtranslate.net/widgets/latest/float.js'
  script.async = true
  document.head.appendChild(script)
  ```

- **Impacto:** Si el CDN o el dominio de `gtranslate.net` se ve comprometido o es víctima de un ataque a la cadena de suministro, un atacante podría ejecutar JavaScript arbitrario en el navegador de cualquier visitante de tu sitio web.
- **Recomendación:**
  1. **Alternativa recomendada:** Implementar traducción local e interna (i18n) mediante un contexto simple de React o librerías estándar como `react-i18next`, manteniendo el código completamente autocontenido.
  2. Si se mantiene el widget, restringir su ejecución utilizando políticas de Content Security Policy (CSP) en el hosting.

---

### 3.2. Enlace de recursos por Hotlinking y Dependencia Externa

- **Severidad:** Baja / Robustez y Privacidad
- **Ubicación:** `src/components/Projects.jsx` (Líneas 17, 24, 31, 38) y `src/components/Hero.jsx` (Línea 11)
- **Descripción:**
  - En `Projects.jsx` las imágenes se cargan a través de URLs crudas de GitHub:

    ```javascript
    image: 'https://github.com/fonta81/Mateo-Cortina/blob/master/src/assets/Linux.png?raw=true'
    ```

  - En `Hero.jsx` el avatar se obtiene de `https://unavatar.io/github/fonta81`.
- **Impacto:**
  - Los archivos de imagen ya residen dentro de `src/assets/`. Las URLs crudas de GitHub pueden fallar si el repositorio cambia de nombre, rama, se vuelve privado o si GitHub impone límites de peticiones (*rate limiting*).
  - Los servicios externos de avatares reciben la dirección IP y cabeceras de navegación de tus visitantes.
- **Recomendación:** Importar directamente los activos locales dentro de los componentes para que Vite se encargue de optimizarlos, procesarlos y generar hashes de caché:

  ```javascript
  import linuxImg from '../assets/Linux.png'
  import goPlayerImg from '../assets/GoPlayer.png'
  import nixOsImg from '../assets/NixOs.png'
  import videoPlayerImg from '../assets/VideoPlayer.png'
  ```

---

### 3.3. Exposición de Correo Electrónico y Riesgo de Spam

- **Severidad:** Baja / Privacidad
- **Ubicación:** `src/components/Contact.jsx` (Línea 14)
- **Descripción:** La dirección de correo personal se encuentra en texto plano dentro de una URL de Gmail:

  ```javascript
  href: 'https://mail.google.com/mail/?view=cm&fs=1&to=cortinamateo211%40gmail.com'
  ```

- **Impacto:** Los bots de rastreo e indexación recopilan direcciones de correo expuestas en páginas web públicas, lo que suele derivar en un incremento significativo de spam y campañas de phishing dirigidas. Además, ese enlace específico sólo funciona de manera óptima si el usuario está en un navegador de escritorio con sesión activa en Gmail.
- **Recomendación:**
  - Como mínimo, usar el protocolo universal `mailto:cortinamateo211@gmail.com`.
  - Como solución ideal, implementar un formulario de contacto utilizando un backend serverless o servicios con protección contra bots/captchas (por ejemplo, Formspree, Resend o Web3Forms).

---

### 3.4. Ausencia de Cabeceras HTTP de Seguridad

- **Severidad:** Media / Configuración del Entorno de Despliegue
- **Ubicación:** Configuración del proveedor de hosting (Netlify, Vercel, Cloudflare Pages, etc.)
- **Descripción:** Los servidores de páginas estáticas por defecto suelen enviar únicamente cabeceras básicas, prescindiendo de cabeceras defensivas modernas recomendadas por OWASP.
- **Impacto:** Mayor exposición a ataques como Clickjacking (incrustación en iframes maliciosos) o interpretación incorrecta de tipos MIME.
- **Recomendación:** Añadir cabeceras de seguridad según la plataforma elegida:

#### Ejemplo para Netlify (`public/_headers`)

```text
/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
```

#### Ejemplo para Vercel (`vercel.json`)

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
      ]
    }
  ]
}
```

---

### 3.5. Historial de Git con artefactos residuales

- **Severidad:** Informativa / Higiene del Repositorio
- **Ubicación:** Commit inicial `bce4125` ("Frist-commit")
- **Descripción:** En el primer commit se añadieron accidentalmente las carpetas completas `node_modules/` y `dist/` (más de 2.300 archivos). Aunque fueron eliminadas en el commit `50c934a`, el historial de Git conserva esos objetos, incrementando el peso del repositorio `.git` a ~26 MB.
- **Impacto:** No supone una fuga de secretos (son dependencias públicas), pero ralentiza clonaciones y deja código desactualizado en el histórico.
- **Recomendación:** Si se busca un repositorio ligero antes de hacerlo público, se puede recrear el historial de Git o reescribirlo con herramientas como `git filter-repo`.

---

## 4. Checklist de Acciones Recomendadas

- [X] Reemplazar las URLs de imágenes crudas de GitHub por importaciones directas desde `src/assets/`.
- [X] Sustituir la URL directa a web Gmail por `mailto:` o un formulario con protección anti-spam.
- [X] Resuelto sin quitar GTranslate: carga bajo demanda (botón "ES") + CSP en Netlify (punto 3.1). Ver docs/superpowers/specs/2026-12-21-gtranslate-bajo-demanda-csp-design.md.
- [ ] Configurar las cabeceras HTTP de seguridad (`_headers` o `vercel.json`) en el servicio de hosting elegido.
- [ ] (Opcional) Limpiar el historial de Git para eliminar los residuos de `node_modules` del commit inicial.
