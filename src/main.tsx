import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import { MicroPillWindow } from './components/SmartMiniPill'
import './index.css'

// =========================================================================
// TimeTracker Pro (v1.1.0) — נקודת כניסה ראשית (src/main.tsx)
// מפריד לחלוטין בין החלון הראשי (<App />) לבין חלון הפס הצף הזעיר (#/micro-pill)
// כדי למנוע כפילות טיימרים או דריסת localStorage.
// =========================================================================

const isMicroPillRoute =
  typeof window !== 'undefined' &&
  window.location.hash.replace(/^#/, '').startsWith('/micro-pill')

if (isMicroPillRoute) {
  // רקע שקוף לחלוטין עבור החלון הצף ללא מסגרת (Frameless Transparent Window)
  document.documentElement.style.background = 'transparent'
  document.body.style.background = 'transparent'
  document.body.style.margin = '0'
  document.body.style.overflow = 'hidden'
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isMicroPillRoute ? <MicroPillWindow /> : <App />}
  </React.StrictMode>,
)

// האזנה להודעות תהליך ראשי רק בחלון האפליקציה המלא
if (!isMicroPillRoute && window.ipcRenderer) {
  window.ipcRenderer.on('main-process-message', (_event, message) => {
    console.log(message)
  })
}
