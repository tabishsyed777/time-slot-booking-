import { useState } from 'react'
import { ArrowRight, CalendarCheck, CalendarDays, Check, Crown, Phone, X } from 'lucide-react'
import { dayKey, formatDay, relativeDay, timeText } from '../lib/calendar'
import { FREE_LIMIT, PRO_PRICE, money, phoneText, type Booking, type Business } from '../lib/model'
import { chronological, inFuture, isActive, monthlyCount, occupiesSlot } from '../lib/schedule'
import { useAction, useData } from '../lib/store'
import { changeStatus as decide } from '../lib/payments'
import { PaymentButton, paymentLabels } from '../components/Payment'
import { Earnings } from '../components/Earnings'
import { OwnerHeading } from '../components/OwnerHeading'
import { Badge, ConfirmDialog, EmptyState, ErrorMessage, useNow, useToast } from '../components/ui'

function OwnerBooking({ booking }: { booking: Booking }) {
  const now = useNow()
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run, clearError } = useAction()
  const notify = useToast()
  const { date, start, service, name, phone, status, payment } = booking
  async function changeStatus(next: 'confirmed' | 'rejected' | 'completed') {
    if (await run(() => decide(booking, next))) {
      setConfirm(false)
      notify(next === 'completed' ? `Completed. ${money(service.price)} added to earnings.` : `Booking ${next}.`)
    }
  }

  return <article className="py-5">
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 sm:gap-x-6">
      <div className="flex w-full justify-between gap-1 sm:w-32 sm:flex-col">
        <p className="font-bold tracking-tight sm:text-lg">{timeText(start)}</p>
        <p className="text-[13px] font-semibold text-brand">{relativeDay(date, now)}</p>
      </div>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <h3 className="text-base font-bold tracking-tight wrap-anywhere">{name}</h3>
        <p className="wrap-anywhere">{service.name} · {service.duration} min</p>
        <p className="flex items-center gap-1.5 text-[13px] text-muted"><Phone size={13} />{phoneText(phone)}</p>
      </div>
      <div className="space-y-1.5 text-right text-sm">
        <Badge status={status} />
        <p className="font-bold">{money(service.price)}</p>
        {payment !== 'venue' && <p className="text-xs text-muted">{paymentLabels[payment]}</p>}
      </div>
    </div>
    {status === 'pending' && <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
      {!inFuture(booking, now) && <span className="mr-auto text-xs text-muted">Request expired</span>}
      <button className="button small secondary text-red-700" onClick={() => { clearError(); setConfirm(true) }}><X size={16} />Reject</button>
      {inFuture(booking, now) && <button className="button small primary" disabled={busy} onClick={() => changeStatus('confirmed')}>
        <Check size={16} />Accept
      </button>}
    </div>}
    {status === 'confirmed' && date <= dayKey(now) && <div className="mt-3 flex justify-end">
      <button className="button small soft" disabled={busy} onClick={() => changeStatus('completed')}>
        <CalendarCheck size={16} />Mark complete
      </button>
    </div>}
    {payment === 'refund_pending' && <PaymentButton booking={booking} />}
    {confirm ? <ConfirmDialog title="Reject booking?" onClose={() => { clearError(); setConfirm(false) }}
      action="Reject booking" busy={busy} error={error} onConfirm={() => changeStatus('rejected')}>
      <p className="wrap-anywhere">This will release the slot for {name} on {formatDay(date)} at {timeText(start)}.</p>
      {payment === 'paid' && <p>A test refund of {money(service.price)} will be requested.</p>}
    </ConfirmDialog> : <ErrorMessage message={error} />}
  </article>
}

const schedulePages = ['Today', 'Upcoming', 'Requests', 'History'] as const
type SchedulePage = typeof schedulePages[number]
const emptyCopy = {
  Today: ['No bookings today', 'New appointments for today will appear here.'],
  Upcoming: ['Nothing scheduled yet', 'Future appointments will appear here.'],
  Requests: ['All caught up', 'You have no pending booking requests.'],
  History: ['No past bookings', 'Completed, rejected and cancelled bookings will appear here.'],
}

function Schedule({ bookings }: { bookings: Booking[] }) {
  const [tab, setTab] = useState<SchedulePage>('Today')
  const [count, setCount] = useState(6)
  const today = dayKey(useNow())
  const groups = {
    Today: bookings.filter(b => b.date === today && occupiesSlot(b)),
    Upcoming: bookings.filter(b => b.date > today && isActive(b)),
    Requests: bookings.filter(b => b.status === 'pending'),
    History: bookings.filter(b => !isActive(b) || b.date < today).reverse(),
  }
  const list = groups[tab]
  return <section className="panel min-w-0 px-4 pt-5 sm:px-6 sm:pt-6">
    <h2 className="section-title">Bookings</h2>
    <div className="schedule-tabs" role="group" aria-label="Booking filters">
      {schedulePages.map(page => <button key={page} aria-pressed={tab === page} onClick={() => { setTab(page); setCount(6) }}>
        {page}
        {page !== 'History' && <span className={page === 'Requests' ? '' : 'hidden sm:inline'}>{groups[page].length}</span>}
      </button>)}
    </div>
    {list.length ? <div className="divide-y divide-line">
      {list.slice(0, count).map(b => <OwnerBooking key={b.id} booking={b} />)}
      {list.length > count && <div className="py-4 text-center">
        <button className="button small secondary" onClick={() => setCount(count + 6)}>Show more bookings</button>
      </div>}
    </div> : <EmptyState icon={CalendarDays} title={emptyCopy[tab][0]} description={emptyCopy[tab][1]} />}
  </section>
}

function PlanUsage({ business, bookings }: { business: Business; bookings: Booking[] }) {
  const today = dayKey(useNow())
  const count = monthlyCount(bookings, business.id, today)
  return <section className="space-y-4 rounded-[18px] bg-iris p-5 sm:p-6">
    <h2 className="flex items-center gap-2 text-base font-bold text-brand-dark"><Crown size={20} />{business.pro ? 'Pro' : 'Free'} plan</h2>
    <div className="space-y-2.5">
      <p className="flex flex-wrap justify-between gap-1 text-sm">{formatDay(today, { month: 'long' })} bookings
        <strong>{count} / {business.pro ? 'Unlimited' : FREE_LIMIT}</strong>
      </p>
      {!business.pro && <div className="h-2 overflow-hidden rounded-full bg-brand/10">
        <div className="h-full rounded-full bg-brand" style={{ width: `${count / FREE_LIMIT * 100}%` }} />
      </div>}
    </div>
    {business.pro ? <p className="text-sm leading-relaxed text-muted">Online payment, in-app reminders and customer records are active.</p> : <>
      <p className="text-sm leading-relaxed text-muted">Get unlimited bookings and online payments for {money(PRO_PRICE)}/month.</p>
      <a className="button primary w-full" href="#/owner/pricing">Upgrade to Pro <ArrowRight size={16} /></a>
    </>}
  </section>
}

export function Dashboard({ business }: { business: Business }) {
  const now = useNow()
  const bookings = useData().bookings.filter(b => b.businessId === business.id).sort(chronological)
  return <main className="shell page-space">
    <OwnerHeading title="Business dashboard" subtitle={formatDay(dayKey(now), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(330px,1fr)] lg:gap-6">
      <Schedule bookings={bookings} />
      <aside className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-1 lg:gap-6">
        <Earnings bookings={bookings} />
        <PlanUsage business={business} bookings={bookings} />
      </aside>
    </div>
  </main>
}
