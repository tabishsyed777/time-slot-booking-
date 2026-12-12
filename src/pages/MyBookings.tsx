import { useState } from 'react'
import { Bell, BellOff, CalendarDays, CalendarPlus, CalendarX2, Clock3, MapPin, Star, UserRound, X } from 'lucide-react'
import { atTime, formatDay, timeText } from '../lib/calendar'
import { getBusiness, imageFor, money, phoneText, type Booking, type Business } from '../lib/model'
import { chronological, inFuture, isActive } from '../lib/schedule'
import { rpc, useAction, useData } from '../lib/store'
import { changeStatus } from '../lib/payments'
import { PaymentButton, paymentLabels } from '../components/Payment'
import { SlotPicker, useSlots, type Slot } from '../components/SlotPicker'
import { Badge, ConfirmDialog, Dialog, EmptyState, ErrorMessage, useNow, useToast } from '../components/ui'

function RescheduleDialog({ booking, business, onClose }: { booking: Booking; business: Business; onClose: () => void }) {
  const [slot, setSlot] = useState<Slot>({ date: booking.date, start: null })
  const { busy, error, run, clearError } = useAction()
  const availability = useSlots(business, booking.service, slot.date, booking)
  const notify = useToast()
  const canSave = slot.start !== null && availability.slots.includes(slot.start)
  async function submit() {
    const { date, start } = slot
    if (start !== null && await run(() => rpc('booking_action', { p_booking: booking.id, p_action: 'reschedule', p_day: date, p_start: start }))) {
      onClose()
      notify('Rescheduled. Waiting for confirmation.')
    }
  }
  return <Dialog title="Reschedule booking" onClose={onClose} wide>
    <div className="mb-5 rounded-xl bg-wash p-4 text-sm">
      <strong className="wrap-anywhere">{booking.service.name} · {business.name}</strong>
      <p className="mt-1 text-muted">Current slot: {formatDay(booking.date)}, {timeText(booking.start)}</p>
    </div>
    <SlotPicker availability={availability} value={slot} onChange={v => { clearError(); setSlot(v) }} />
    <div className="mt-5 space-y-4">
      <p className="text-[13px] text-muted">The business will review your new slot. Your price and payment will stay the same.</p>
      <ErrorMessage message={error} />
      <button className="button primary w-full" onClick={submit} disabled={!canSave || busy}>Confirm reschedule</button>
    </div>
  </Dialog>
}

function BookingCard({ booking, upcoming }: { booking: Booking; upcoming: boolean }) {
  const data = useData()
  const business = getBusiness(data, booking.businessId)
  const [dialog, setDialog] = useState<'cancel' | 'move' | null>(null)
  const { error, busy, run, clearError } = useAction()
  const notify = useToast()
  const { service, start, payment, status, reminder } = booking
  function close() { setDialog(null); clearError() }
  async function cancelBooking() {
    if (await run(() => changeStatus(booking, 'cancelled'))) {
      close()
      notify(payment === 'paid' ? 'Booking cancelled. Check refund status in History.' : 'Booking cancelled.')
    }
  }
  async function toggleReminder() {
    if (await run(() => rpc('booking_action', { p_booking: booking.id, p_action: 'reminder', p_enabled: !reminder }))) {
      notify(reminder ? 'Reminder turned off.' : 'In-app reminder set for 24 hours before your visit.')
    }
  }
  async function rate(stars: number) {
    if (await run(() => rpc('booking_action', { p_booking: booking.id, p_action: 'rate', p_rating: stars }))) notify('Rating saved.')
  }
  return <article className="panel p-4 wrap-anywhere sm:p-6">
    <div className="flex items-start gap-3 sm:gap-5">
      <img src={imageFor(business.cover)} alt="" className="size-16 rounded-xl object-cover sm:h-28 sm:w-36" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="section-title">{business.name}</h2>
          <Badge status={status} />
        </div>
        <p className="mt-1.5 text-sm font-semibold wrap-anywhere">{service.name} · {service.duration} min · {money(service.price)}</p>
        <p className="mt-2 hidden items-center gap-1.5 text-sm text-muted sm:flex"><MapPin size={15} />{business.address}, {business.area}, Nagpur</p>
        <p className="mt-1.5 hidden items-center gap-1.5 text-sm wrap-anywhere text-muted sm:flex"><UserRound size={15} />{booking.name} · {phoneText(booking.phone)}</p>
      </div>
      <p className="hidden text-sm font-medium text-muted md:block">
        {payment !== 'venue' || upcoming ? paymentLabels[payment] : ''}
      </p>
    </div>
    <div className="mt-4 space-y-2 text-[13px] text-muted sm:hidden">
      <p className="flex items-center gap-2"><MapPin size={15} />{business.address}, {business.area}, Nagpur</p>
      <p className="flex flex-wrap items-center gap-x-2 wrap-anywhere"><UserRound size={15} />{booking.name} · {phoneText(booking.phone)}</p>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-wash px-3.5 py-3 text-sm font-semibold">
      <p className="inline-flex items-center gap-2"><CalendarDays size={16} className="text-brand" />{formatDay(booking.date)}</p>
      <p className="inline-flex items-center gap-2"><Clock3 size={16} className="text-brand" />{timeText(start)} – {timeText(start + service.duration)}</p>
      {payment !== 'venue' && <p className="font-medium text-muted md:hidden">{paymentLabels[payment]}</p>}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
      {payment === 'refund_pending' && <PaymentButton booking={booking} />}
      {status === 'completed' && <div role="group" aria-label="Rate your visit" className="mr-auto flex items-center gap-1">
        {[1,2,3,4,5].map(n => <button key={n} disabled={busy} onClick={() => rate(n)} aria-label={`Rate ${n} stars`}
          className="p-1.5 text-amber-500" aria-pressed={booking.rating===n}>
          <Star size={19} fill={n <= (booking.rating ?? 0) ? 'currentColor' : 'none'} />
        </button>)}
      </div>}
      {upcoming ? <>
        {business.pro && payment==='venue' && <PaymentButton booking={booking} />}
        {business.pro && <button disabled={busy} onClick={toggleReminder} aria-pressed={reminder} className="text-link mr-auto min-h-10 text-[13px]">
          {reminder ? <Bell size={16} /> : <BellOff size={16} />} Reminder {reminder ? 'on' : 'off'}
        </button>}
        <button className="button small secondary" onClick={() => setDialog('cancel')}>Cancel</button>
        <button className="button small soft" onClick={() => setDialog('move')}>Reschedule</button>
      </> : <a href={`#/bookings/${business.id}/${service.id}`} className="button small soft">Book again</a>}
    </div>
    {!dialog && <ErrorMessage message={error} />}
    {dialog === 'move' && <RescheduleDialog booking={booking} business={business} onClose={close} />}
    {dialog === 'cancel' && <ConfirmDialog title="Cancel booking?" onClose={close} onConfirm={cancelBooking}
      action="Cancel booking" busy={busy} error={error}>
      <p>Your slot at <strong className="text-ink">{business.name}</strong> on {formatDay(booking.date)} at {timeText(start)} will be released.</p>
      {payment === 'paid' && <p>A test refund of {money(service.price)} will be requested.</p>}
    </ConfirmDialog>}
  </article>
}

export function MyBookings() {
  const data = useData()
  const now = useNow()
  const [upcoming, setUpcoming] = useState(true)
  const mine = data.bookings.filter(b => b.mine).sort(chronological)
  const isUpcoming = (b: Booking) => isActive(b) && inFuture(b, now)
  const next = mine.filter(isUpcoming)
  const visible = upcoming ? next : mine.filter(b => !isUpcoming(b)).reverse()
  return <main className="shell page-space max-w-[920px]">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="page-title">My bookings</h1>
      <a href="#/explore" className="button small primary"><CalendarPlus size={16} />Book a slot</a>
    </div>
    <div role="group" className="tabs mb-5" aria-label="Booking list">
      <button aria-pressed={upcoming} onClick={() => setUpcoming(true)}>Upcoming ({next.length})</button>
      <button aria-pressed={!upcoming} onClick={() => setUpcoming(false)}>History</button>
    </div>
    <div className="space-y-5">
      {visible.map(booking => <BookingCard key={booking.id} booking={booking} upcoming={upcoming} />)}
      {!visible.length && <div className="panel"><EmptyState icon={CalendarX2} title={upcoming ? 'No upcoming bookings' : 'No past bookings'}
        description={upcoming ? 'Book a time with a salon, clinic or tutor to see it here.' : 'Past, cancelled and rejected appointments will appear here.'}>
        <a className="button primary" href="#/explore">Explore businesses</a>
      </EmptyState></div>}
    </div>
  </main>
}

export function ReminderBanner() {
  const data = useData()
  const now = useNow()
  const [dismissed, setDismissed] = useState<string[]>([])
  const reminders = data.bookings.filter(b => b.mine && b.status === 'confirmed' && b.reminder && getBusiness(data,b.businessId).pro && inFuture(b, now)
    && atTime(b.date, b.start).getTime() - now.getTime() <= 86400000 && !dismissed.includes(b.id)).sort(chronological)
  if (!reminders.length) return null
  return <aside aria-label="Appointment reminders" className="bg-iris text-sm text-brand-dark">
    {reminders.map(b => <div key={b.id} className="shell flex items-center gap-3 py-1">
      <Bell size={17} />
      <a className="min-w-0 flex-1 py-2 wrap-anywhere hover:underline" href="#/bookings">Reminder: {getBusiness(data, b.businessId).name} · {formatDay(b.date)} at {timeText(b.start)}</a>
      <button aria-label="Dismiss reminder" className="icon-button" onClick={() => setDismissed([...dismissed, b.id])}><X size={16} /></button>
    </div>)}
  </aside>
}
