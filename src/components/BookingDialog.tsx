import { useState, type FormEvent } from 'react'
import { ArrowLeft, Bell, CalendarCheck2, CreditCard, Store } from 'lucide-react'
import type { Booking, Business } from '../lib/model'
import { contactDetails } from '../lib/schedule'
import { errorText, rpc, useAction, useData } from '../lib/store'
import { AppointmentSummary } from './AppointmentSummary'
import { payAfterBooking } from '../lib/payments'
import { Dialog, ErrorMessage, useToast } from './ui'

const headings = { details: 'Your details', success: 'Booking requested' }

export function BookingDialog({ business, appointment, onClose }: {
  business: Business; appointment: Pick<Booking, 'date' | 'start' | 'service'>; onClose: () => void
}) {
  const { bookings } = useData()
  const recent = bookings.findLast(b => b.mine)
  const notify = useToast()
  const [name, setName] = useState(recent?.name ?? '')
  const [phone, setPhone] = useState(recent?.phone ?? '')
  const [online, setOnline] = useState(false)
  const [reminder, setReminder] = useState(business.pro)
  const [submitted, setSubmitted] = useState(false)
  const [stage, setStage] = useState<keyof typeof headings>('details')
  const { error, busy, run } = useAction()
  const contact = contactDetails(name, phone)
  const { nameError, phoneError } = contact

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (nameError || phoneError) return
    const { service, date, start } = appointment
    let bookingId = ''
    if (!await run(async () => {
      bookingId = await rpc<string>('book', {
        p_business: business.id, p_service: service.id, p_day: date, p_start: start,
        p_name: contact.name, p_phone: contact.phone, p_reminder: business.pro && reminder,
        p_expected_name: service.name, p_expected_price: service.price, p_expected_duration: service.duration,
      })
    })) return
    if (!online || !business.pro) { setStage('success'); return }
    // Close the native dialog before the hosted checkout opens its iframe.
    onClose()
    location.hash = '/bookings'
    notify('Booking requested. Opening test checkout…')
    try { await payAfterBooking(bookingId); notify('Test payment verified.') }
    catch (error) { notify(`Booking requested. ${errorText(error)}`) }
  }
  const summary = <AppointmentSummary business={business} booking={appointment} />
  return <Dialog title={headings[stage]} onClose={stage === 'success' ? () => { location.hash = '/bookings' } : onClose}>
    {stage === 'details' && <form noValidate onSubmit={submit} className="space-y-4">
      <div className="rounded-2xl bg-wash p-4">{summary}</div>
      <label className="field">Full name
        <input className="input" type="text" aria-label="Full name" autoComplete="name" placeholder="Enter your full name" value={name}
          maxLength={60} required aria-invalid={submitted && !!nameError} onChange={e => setName(e.target.value)} />
        {submitted && nameError && <span role="alert" className="text-xs text-red-700">{nameError}</span>}
      </label>
      <label className="field">Phone number
        <span className="input flex items-center gap-3" aria-invalid={submitted && !!phoneError}>
          <span className="border-r border-line pr-3 text-muted">+91</span>
          <input className="min-w-0 grow outline-none" type="tel" aria-label="Phone number" autoComplete="tel-national" inputMode="tel" value={phone}
            maxLength={18} placeholder="10-digit mobile number" required aria-invalid={submitted && !!phoneError}
            onChange={e => setPhone(e.target.value)} />
        </span>
        {submitted && phoneError && <span role="alert" className="text-xs text-red-700">{phoneError}</span>}
      </label>
      {business.pro ? <>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-2 text-sm font-semibold">Payment</legend>
          {[{ pay: false, label: 'Pay at venue', icon: Store }, { pay: true, label: 'Pay online', icon: CreditCard }].map(({ pay, label, icon: Icon }) =>
            <label key={label} className="radio-row justify-center px-2 text-[13px]">
              <input type="radio" name="payment" className="sr-only" checked={online === pay} onChange={() => setOnline(pay)} />
              <Icon size={17} />{label}
            </label>)}
        </fieldset>
        {online && <p className="text-[13px] text-muted">Your booking is requested first. Razorpay runs in test mode. If you skip payment you can still pay at the venue.</p>}
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input className="size-4 shrink-0" type="checkbox" checked={reminder} onChange={e => setReminder(e.target.checked)} />
          Remind me in the app 24 hours before <Bell size={16} className="text-muted" />
        </label>
      </> : <p className="flex items-center gap-2 text-sm text-muted"><Store size={17} />Pay at the venue after your visit.</p>}
      <ErrorMessage message={error} />
      <div className="flex flex-wrap gap-3 pt-1">
        <button className="button secondary" type="button" onClick={onClose}><ArrowLeft size={16} />Back</button>
        <button className="button primary grow" type="submit" disabled={busy}>{busy ? 'Saving…' : online && business.pro ? 'Book & pay online' : 'Confirm booking'}</button>
      </div>
    </form>}
    {stage === 'success' && <div className="space-y-5">
      <div className="flex items-center gap-3 text-sm leading-relaxed">
        <span className="icon-well size-12"><CalendarCheck2 size={23} /></span>
        <p>Your slot is held. {business.name} will review your request and confirm it here.</p>
      </div>
      <div className="rounded-2xl bg-wash p-4">{summary}
      </div>
      <a className="button primary w-full" href="#/bookings">View my bookings</a>
    </div>}
  </Dialog>
}
