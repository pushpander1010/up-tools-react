import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import App from './App.jsx'
import './index.css'

// Static tool pages carry crawlable JSON-LD before JavaScript loads. Remove that
// prerender copy immediately before React mounts; ToolLayout now emits the same
// schemas from live props, preventing duplicate FAQ/breadcrumb/application sets.
document.querySelectorAll('script[data-prerender-schema]').forEach(el => el.remove())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>,
)
