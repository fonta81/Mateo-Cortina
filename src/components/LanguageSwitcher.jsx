import { useEffect, useState } from 'react'
import { hasStoredTranslation, loadWidget, waitForWidgetRender } from '../lib/gtranslate.js'

export default function LanguageSwitcher() {
  const [status, setStatus] = useState(() => (hasStoredTranslation() ? 'loading' : 'idle'))

  useEffect(() => {
    if (status !== 'loading') return
    let active = true
    const load = async () => {
      try {
        await loadWidget()
      } catch {
        if (active) setStatus('error')
        return
      }
      const rendered = await waitForWidgetRender()
      if (!active) return
      if (rendered) {
        setStatus('ready')
      } else {
        loadWidget.reset()
        setStatus('error')
      }
    }
    load()
    return () => {
      active = false
    }
  }, [status])

  return (
    <div className="language-switcher">
      {status !== 'ready' && (
        <button
          type="button"
          className="lang-trigger"
          aria-label="Traducir el sitio"
          disabled={status === 'loading'}
          onClick={() => setStatus('loading')}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18" />
            <path d="M12 3a15 15 0 0 1 0 18" />
            <path d="M12 3a15 15 0 0 0 0 18" />
          </svg>
          <span>ES</span>
        </button>
      )}
      <div className="gtranslate_wrapper" role="group" aria-label="Selector de idioma" />
      <span className="lang-error" role="status">
        {status === 'error' ? 'No se pudo cargar el traductor' : ''}
      </span>
    </div>
  )
}
