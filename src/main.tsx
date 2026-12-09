import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './style.css'

// Keep the editorial login/admin bundle out of the public news homepage.
const Admin = lazy(() => import('./Admin'))
const isAdminRoute = /^\/admin(?:\/|$)/.test(window.location.pathname)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isAdminRoute ? (
      <Suspense fallback={<main style={{ padding: 32 }}>Loading editorial dashboard…</main>}>
        <Admin />
      </Suspense>
    ) : <App />}
  </React.StrictMode>
)
