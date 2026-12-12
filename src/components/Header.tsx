import { CalendarDays, Compass, Heart, LayoutDashboard, Settings2, Store, Tag, UserRound, Users } from 'lucide-react'
import { useState } from 'react'
import { sampleMode, useAccount } from '../lib/store'
import { AccountDialog, useAuthPrompt } from './Account'

const customerLinks = [
  { path: 'explore', label: 'Explore', icon: Compass },
  { path: 'bookings', label: 'My bookings', icon: CalendarDays },
  { path: 'saved', label: 'Saved', icon: Heart },
  { path: 'pricing', label: 'Pricing', icon: Tag },
]
const ownerLinks = [
  { path: 'owner', label: 'Dashboard', icon: LayoutDashboard },
  { path: 'owner/manage', label: 'Manage', icon: Settings2 },
  { path: 'owner/customers', label: 'Customers', icon: Users },
  { path: 'owner/pricing', label: 'Pricing', icon: Tag },
]

export function Header({ active, owner }: { active: string; owner: boolean }) {
  const { email, data } = useAccount()
  const prompt = useAuthPrompt()
  const onboarding = owner && !data?.businesses.length
  const [account, setAccount] = useState(false)
  return <header className="border-b border-line bg-white">
    <div className="shell header-inner flex items-center justify-between">
      <a className="brand" href={owner ? '#/owner' : '#/explore'} aria-label="Slotly home">
        <img src="/slotly.svg" alt="" width="39" height="39" />Slotly
      </a>
      {!onboarding && <nav className="navigation" aria-label={owner ? 'Business owner' : 'Customer'}>
        {(owner ? ownerLinks : customerLinks).map(({ label, icon: Icon, path }) => <a key={path}
          href={`#/${path}`} aria-current={path === active ? 'page' : undefined}>
          <Icon size={19} strokeWidth={2} />{label}
        </a>)}
      </nav>}
      {data?.role === 'guest' ? <div className="flex items-center gap-3 sm:gap-5">
        {sampleMode && <span className="text-[10px] font-semibold text-muted sm:text-xs">Sample<span className="hidden sm:inline"> listings</span></span>}
        <button className="text-link text-ink" onClick={() => prompt('login')}>Sign in</button>
        <button className="button small primary" onClick={() => prompt('signup')}>Sign up</button>
      </div> : <button className="button small secondary max-w-[53%] rounded-full sm:max-w-60" onClick={() => setAccount(true)}>
        <span className="sr-only">Your account: </span>
        {owner ? <Store size={17} className="text-brand" /> : <UserRound size={17} className="text-brand" />}
        <span className="truncate">{email}</span>
      </button>}
      {account && <AccountDialog onClose={() => setAccount(false)} />}
    </div>
  </header>
}
