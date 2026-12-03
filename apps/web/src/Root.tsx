import { useEffect, useState, lazy, Suspense } from 'react'
import { AppProvider } from './context/AppContext'
import App from './App'
import type { JourneyState } from './types/journey'
import type { JourneyPersist } from './types/app'

const ApiPartyPortal = lazy(() => import('./portal/ApiPartyPortal').then(m => ({ default: m.ApiPartyPortal })))

// Main application state survives a same-tab visit to a director / joint-applicant portal (demo).
let mainSnapshot: JourneyState | null = null
const mainMemory: JourneyPersist = { load: () => mainSnapshot, save: (s) => { mainSnapshot = s } }

// #party-<token>: a director's / joint applicant's private portal (Lumio API)
const portalToken = () => window.location.hash.match(/^#party-([A-Za-z0-9_-]{20,})$/)?.[1] ?? null

export function Root() {
  const [token, setToken] = useState(portalToken)
  useEffect(() => {
    const onHash = () => { setToken(portalToken()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  if (token) return <Suspense fallback={null}><ApiPartyPortal key={token} token={token} /></Suspense>
  return <AppProvider persist={mainMemory}><App /></AppProvider>
}

