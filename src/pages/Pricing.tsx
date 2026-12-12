import { useState } from 'react'
import { ArrowRight, CalendarCheck, Check, CircleCheck, Crown } from 'lucide-react'
import { dayKey, formatDay } from '../lib/calendar'
import { FREE_LIMIT, PRO_PRICE, money, type Business } from '../lib/model'
import { checkout, stopRenewal } from '../lib/payments'
import { useAction, useData } from '../lib/store'
import { useAuthPrompt } from '../components/Account'
import { OwnerHeading } from '../components/OwnerHeading'
import { ConfirmDialog, Dialog, ErrorMessage, useToast } from '../components/ui'

const freeFeatures = [
  `Up to ${FREE_LIMIT} bookings per month`, 'Services, opening hours and holidays',
  'Dashboard and booking approvals', 'Booking history and earnings chart',
]
const proFeatures = [
  'Unlimited bookings', 'In-app appointment reminders', 'Online payments', 'Customer records with private notes',
]

export function Pricing({ business }: { business?: Business }) {
  const [dialog, setDialog] = useState<'start' | 'stop' | null>(null)
  const { busy, error, run } = useAction()
  const { role } = useData()
  const prompt = useAuthPrompt()
  const notify = useToast()
  async function start() {
    setDialog(null)
    if (await run(() => checkout())) notify('Razorpay test charge verified. Pro is active.')
  }
  async function cancel() {
    setDialog(null)
    if (await run(stopRenewal)) notify('Subscription cancelled. No further renewals.')
  }
  return <main className="shell page-space max-w-[960px]">
    <OwnerHeading title="Business plans" subtitle="Plans apply to one business. Customers only pay for their service." />
    <div className="grid gap-5 md:grid-cols-2 md:gap-6">
      {[false, true].map(pro => {
        const Icon = pro ? Crown : CalendarCheck
        const active = business?.pro === pro
        return <section key={String(pro)} className={`panel flex flex-col p-5 sm:p-8 ${pro ? 'border-2 border-brand bg-linear-to-b from-iris/70 to-white to-40%' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-3 text-xl font-bold"><span className={`icon-well size-11 ${pro ? 'bg-brand text-white' : ''}`}><Icon size={22} /></span>{pro ? 'Pro' : 'Free'}</h2>
            {active && <span className="flex items-center gap-1.5 rounded-full bg-iris px-3 py-2 text-xs font-bold text-brand-dark"><CircleCheck size={14} />Current plan</span>}
          </div>
          <div className="mt-6 flex items-baseline gap-1.5">
            <span className="text-[38px] leading-tight font-extrabold tracking-[-.045em]">{money(pro ? PRO_PRICE : 0)}</span>
            <span className="text-sm text-muted">/ month</span>
          </div>
          <p className="mt-2 text-sm text-muted">{pro ? 'All Free features, plus:' : 'For businesses starting out.'}</p>
          <ul className="mt-6 mb-7 flex-1 space-y-4 border-t border-line pt-6">
            {(pro ? proFeatures : freeFeatures).map(feature => <li key={feature} className="flex items-center gap-2.5 text-sm">
              <Check size={18} className="text-brand" strokeWidth={2.5} /> {feature}
            </li>)}
          </ul>
          {active && <a href="#/owner" className={`button w-full ${pro ? 'primary' : 'secondary'}`}>View dashboard <ArrowRight size={17} /></a>}
          {business && !active && pro && <button className="button primary w-full" disabled={busy} onClick={() => setDialog('start')}>
            {busy ? 'Please wait…' : business.renewing ? 'Resume checkout' : 'Upgrade to Pro'} <ArrowRight size={17} />
          </button>}
          {pro && role==='guest' && <button className="button primary" onClick={() => prompt('signup')}>Create an account<ArrowRight size={17} /></button>}
          {pro && role==='customer' && <p className="text-sm text-muted">Subscriptions are available to business owners only.</p>}
        </section>
      })}
    </div>
    <div className="mt-5 text-center">
      <ErrorMessage message={error} />
      {business?.pro && business.proUntil && <p className="mt-3 text-sm font-semibold">Pro active until {formatDay(dayKey(new Date(business.proUntil)))}.</p>}
      {business?.renewing && <button className="text-link mt-1" disabled={busy} onClick={() => setDialog('stop')}>Cancel subscription</button>}
    </div>
    <p className="mx-auto mt-5 max-w-xl text-center text-[13px] leading-relaxed text-muted">
      Bookings count toward the month of the appointment. Cancelled and rejected bookings don’t count. Razorpay is in test mode. No real money moves.
    </p>
    {dialog==='start' && <Dialog title="Upgrade to Pro" onClose={() => setDialog(null)}>
      <p className="text-sm leading-relaxed text-muted">Start a Razorpay test subscription for <strong className="text-ink">{business?.name}</strong> at ₹299 a month. It renews monthly for up to 120 cycles unless cancelled. Access starts after a verified charge.</p>
      <button className="button primary mt-5 w-full" onClick={start}>Continue to Razorpay <ArrowRight size={17} /></button>
    </Dialog>}
    {dialog==='stop' && <ConfirmDialog title="Cancel subscription?" onClose={() => setDialog(null)} onConfirm={cancel} action="Cancel subscription">
      <p>This stops future charges. Your current paid period will be honoured.</p>
    </ConfirmDialog>}
  </main>
}
