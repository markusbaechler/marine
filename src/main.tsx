import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { registerServiceWorker } from './lib/swUpdate'

if (import.meta.env.PROD) {
  registerServiceWorker()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary scope="app">
      <App />
    </AppErrorBoundary>
  </StrictMode>
)
