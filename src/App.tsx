import { useEffect, useState } from 'react'
import { CircleCheck, Loader, LockKeyhole, SearchX } from 'lucide-react'
import { AuthDialog, AuthPrompt, AccountDialog } from './components/Account'
import { Header } from './components/Header'
import { ClockContext, EmptyState, ToastContext } from './components/ui'
import { configured, finishRecovery, refresh, sampleMode, useAccount, useData } from './lib/store'
import { BusinessPage } from './pages/BusinessPage'
import { Customers } from './pages/Customers'
import { Dashboard } from './pages/Dashboard'
import { Explore, initialFilters, Saved } from './pages/Explore'
import { Manage } from './pages/Manage'
import { MyBookings, ReminderBanner } from './pages/MyBookings'
import { Onboarding } from './pages/Onboarding'
import { Pricing } from './pages/Pricing'

const currentPath = () => location.hash.startsWith('#/') ? location.hash.slice(2) : 'explore'

function SessionApp() {
  const [path, setPath] = useState(currentPath)
  const [now, setNow] = useState(() => new Date())
  const [filters, setFilters] = useState(initialFilters)
  const [toast, setToast] = useState('')
  const [auth, setAuth] = useState<'login' | 'signup' | null>(null)
  const { error, recovery } = useAccount()
  const { businesses, role } = useData()
  const owner = role === 'owner'
  const [page, id, service] = path.split('/')

  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = setInterval(tick, 30000)
    const onHash = () => { setPath(currentPath()); tick(); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('focus', tick)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('focus', tick)
      clearInterval(timer)
    }
  }, [])
  useEffect(() => {
    if (owner && page!=='owner') location.hash='/owner'
    if (!owner && page==='owner') location.hash='/explore'
  }, [owner, page])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  function screen() {
    if (owner) {
      const business = businesses[0]
      if (!business) return <Onboarding />
      switch (path) {
        case 'owner/manage': return <Manage business={business} />
        case 'owner/customers': return <Customers business={business} />
        case 'owner/pricing': return <Pricing business={business} />
        default: return <Dashboard business={business} />
      }
    }
    if (path === 'pricing') return <Pricing />
    if (path === 'explore' || page==='owner') return <Explore filters={filters} changeFilters={setFilters} />
    if (role === 'guest' && ['bookings','saved'].includes(page)) {
      return <main className="shell page-space"><EmptyState icon={LockKeyhole} title="Sign in to continue"
        description="Your bookings and saved places are private to your customer account.">
        <button className="button primary" onClick={() => setAuth('login')}>Sign in</button>
      </EmptyState></main>
    }
    if (path === 'bookings') return <MyBookings />
    if (path === 'saved') return <Saved />
    const shop = businesses.find(b => b.id === id)
    if (shop && ['explore', 'saved', 'bookings'].includes(page)) {
      return <BusinessPage key={path} business={shop} back={page} serviceId={service} />
    }
    return <main className="shell page-space">
      <EmptyState icon={SearchX} title="Page not found" description="This page or business isn’t available.">
        <a href="#/explore" className="button primary">Explore businesses</a>
      </EmptyState>
    </main>
  }

  return <AuthPrompt.Provider value={setAuth}><ClockContext.Provider value={now}>
    <ToastContext.Provider value={setToast}>
      <Header active={owner ? path : page} owner={owner} />
      {error && <p role="alert" className="bg-amber-50 p-3 text-center text-sm text-amber-900">{error} <button className="underline" onClick={refresh}>Retry</button></p>}
      {role === 'customer' && <ReminderBanner />}
      {screen()}
      {(auth || recovery) && <AuthDialog start={recovery ? 'reset' : auth!} onClose={() => { setAuth(null); finishRecovery() }} />}
      {toast && <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 mx-auto flex w-fit items-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm text-white shadow-lg min-[960px]:bottom-6">
        <CircleCheck size={19} />{toast}
      </div>}
    </ToastContext.Provider>
  </ClockContext.Provider></AuthPrompt.Provider>
}

export default function App() {
  const { data, email, error } = useAccount()
  const [account, setAccount] = useState(false)
  if (data) return <SessionApp key={data.userId ?? 'guest'} />
  const setup = !configured && !sampleMode
  return <main className="shell flex min-h-dvh flex-col items-center justify-center">
    <div className="brand"><img src="/slotly.svg" alt="" />Slotly</div>
    {setup || error ? <EmptyState icon={LockKeyhole} title={setup ? 'Connect your Supabase project' : 'Unable to load Slotly'}
      description={setup ? 'Set the public Supabase URL and publishable key, then restart the app. See the setup guide in README.md.' : error}>
      {setup && import.meta.env.DEV && <a href="?sample" className="button primary">Preview sample listings</a>}
      {!setup && <button className="button primary" onClick={refresh}>Try again</button>}
      {email && <button className="text-link mt-3" onClick={() => setAccount(true)}>Your account</button>}
    </EmptyState> : <Loader role="status" aria-label="Loading" className="mt-5 animate-spin text-brand" />}
    {account && <AccountDialog onClose={() => setAccount(false)} />}
  </main>
}
