import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './style.css'

// Let the first render use the system Gujarati font while the web font loads.
const font=document.querySelector<HTMLLinkElement>('#gujarati-font')
if(font)font.media='all'

// Keep the editorial login/admin bundle out of the public news homepage.
const Admin = lazy(() => import('./Admin'))
const isAdminRoute = /^\/admin(?:\/|$)/.test(window.location.pathname)

class PageBoundary extends React.Component<React.PropsWithChildren,{failed:boolean}> {
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(this.state.failed)return <main className="page" role="alert"><h1>પાનું ખોલી શકાયું નથી</h1><p>જોડાણ તપાસીને પાનું ફરી ખોલો.</p><button onClick={()=>window.location.reload()}>ફરી ખોલો</button> <a href="/">મુખ્ય પાનું</a></main>
  return this.props.children
 }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PageBoundary>{isAdminRoute ? (
      <Suspense fallback={<main className="loading" role="status">સંપાદકીય પાનું લોડ થઈ રહ્યું છે…</main>}>
        <Admin />
      </Suspense>
    ) : <App />}</PageBoundary>
  </React.StrictMode>
)
