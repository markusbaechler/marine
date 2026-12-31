import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { registerServiceWorker } from './lib/swUpdate'

if (import.meta.env.PROD) {
  registerServiceWorker()
}


// v58: Seitenzoom erkennen, ohne etwas zu senden. Ein Pinch auf der Karte kann die Seite vergroessern.
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport
  const report = () => {
    if (vv.scale > 1.01 || Math.abs(vv.offsetLeft) > 0.5) {
      console.info('visualViewport', { scale: vv.scale, offsetLeft: vv.offsetLeft, offsetTop: vv.offsetTop })
    }
  }
  vv.addEventListener('resize', report)
  vv.addEventListener('scroll', report)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary scope="app">
      <App />
    </AppErrorBoundary>
  </StrictMode>
)
