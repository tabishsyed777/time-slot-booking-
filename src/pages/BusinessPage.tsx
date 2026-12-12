import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Clock3, CreditCard, MapPin } from 'lucide-react'
import { dayKey, formatDay, timeText, weekdayIndex, weekdays } from '../lib/calendar'
import { imageFor, money, type Booking, type Business } from '../lib/model'
import { useAuthPrompt } from '../components/Account'
import { useData } from '../lib/store'
import { BookingDialog } from '../components/BookingDialog'
import { SlotPicker, useSlots, type Slot } from '../components/SlotPicker'
import { CategoryIcon, Dialog, Rating, useNow } from '../components/ui'
import { SaveButton } from './Explore'

const backLabels: Record<string, string> = { explore: 'Explore', saved: 'Saved businesses', bookings: 'My bookings' }

function OpeningHours({ business }: { business: Business }) {
  const now = useNow()
  const [expanded, setExpanded] = useState(false)
  const holidays = business.holidays.filter(h => h.date >= dayKey(now))
  const today = weekdayIndex(dayKey(now))
  const span = business.hours[today]
  const closed = !span || holidays.some(h => h.date === dayKey(now))
  return <>
    <button className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-semibold text-brand hover:text-brand-dark"
      onClick={() => setExpanded(true)}>
      <span className="sr-only">View opening hours: </span>
      <Clock3 size={16} />{closed ? 'Closed today' : `Today: ${timeText(span.open)} – ${timeText(span.close)}`}<ChevronDown size={16} />
    </button>
    {expanded && <Dialog title="Opening hours" onClose={() => setExpanded(false)}>
      <ul className="divide-y divide-line">
        {[1, 2, 3, 4, 5, 6, 0].map(i => {
          const hours = business.hours[i]
          return <li key={i} className={`flex justify-between gap-3 py-3 text-sm ${i === today ? 'font-bold text-brand' : ''}`}>
            {weekdays[i]} <span>{hours ? `${timeText(hours.open)} – ${timeText(hours.close)}` : 'Closed'}</span>
          </li>
        })}
      </ul>
      {!!holidays.length && <div className="mt-4 space-y-2 rounded-xl bg-wash p-4 text-sm">
        <h3 className="font-bold">Closed for holidays</h3>
        {holidays.map(h => <p key={h.date} className="wrap-anywhere">{formatDay(h.date)} · {h.name}</p>)}
      </div>}
    </Dialog>}
  </>
}

export function BusinessPage({ business, back, serviceId }: { business: Business; back: string; serviceId?: string }) {
  const today = dayKey(useNow())
  const { role } = useData()
  const prompt = useAuthPrompt()
  const [selectedId, setSelectedId] = useState(serviceId ?? business.services[0].id)
  const selectedService = business.services.find(s => s.id === selectedId) ?? business.services[0]
  const [choice, setSlot] = useState<Slot | null>(null)
  const slot = choice && choice.date >= today ? choice : { date: today, start: null }
  const [appointment, setAppointment] = useState<Pick<Booking, 'service' | 'start' | 'date'> | null>(null)
  const availability = useSlots(business, selectedService, slot.date)
  // Start on the first bookable day, but never move a day the user chose.
  useEffect(() => {
    if ((!choice || choice.date < today) && availability.nextDay) {
      setSlot({ date: availability.nextDay, start: null })
    }
  }, [choice, today, availability.nextDay])
  const canContinue = slot.start !== null && availability.slots.includes(slot.start)

  return <main className="shell pt-5 sm:pt-6">
    <a href={`#/${back}`} className="text-link mb-4 text-muted"><ArrowLeft size={17} />Back to {backLabels[back].toLowerCase()}</a>
    <div className="mb-6 flex flex-wrap items-center gap-4 sm:mb-8 sm:gap-6">
      <img src={imageFor(business.cover)} className="h-36 w-full rounded-2xl object-cover sm:h-34 sm:w-52 lg:w-60" alt={business.name} />
      <div className="min-w-0 flex-1 space-y-2 wrap-anywhere sm:space-y-2.5">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-sm font-bold text-brand"><CategoryIcon category={business.category} />{business.category}</span>
          <span className="h-4 w-px bg-line" />
          <Rating business={business} />
        </div>
        <h1 className="page-title wrap-anywhere">{business.name}</h1>
        <p className="flex items-center gap-1.5 text-sm text-muted"><MapPin size={16} />{business.address}, {business.area}, Nagpur</p>
        <OpeningHours business={business} />
      </div>
      <div className="self-start"><SaveButton business={business} /></div>
    </div>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-6">
      <div className="panel p-4 sm:p-6">
        <fieldset>
          <legend className="section-title mb-4">Choose a service</legend>
          <div className="space-y-2.5">
            {business.services.map(service => <label className="radio-row" key={service.id}>
              <input type="radio" className="sr-only" name="service" checked={selectedService.id === service.id} onChange={() => {
                setSelectedId(service.id)
                setSlot({ date: slot.date, start: null })
              }} />
              <span className="radio-mark">{selectedService.id === service.id && <Check size={14} strokeWidth={3} />}</span>
              <span className="min-w-0 flex-1 wrap-anywhere">{service.name}
                <span className="mt-1 flex items-center gap-1.5 text-xs font-medium text-muted"><Clock3 size={13} />{service.duration} min</span>
              </span>
              <strong className="shrink-0">{money(service.price)}</strong>
            </label>)}
          </div>
        </fieldset>
        {business.pro && <p className="mt-5 flex items-center gap-2 text-sm text-muted"><CreditCard size={17} />Online payment available</p>}
      </div>
      <div className="panel p-4 sm:p-6">
        <SlotPicker availability={availability} value={slot} onChange={setSlot} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted">{selectedService.name}</p>
            <p className="mt-0.5 text-lg font-bold">{money(selectedService.price)}</p>
          </div>
          <button className="button primary px-6" disabled={!canContinue} onClick={() => {
            if (role==='guest') return prompt('login')
            if (slot.start !== null) setAppointment({ date: slot.date, start: slot.start, service: selectedService })
          }}>Continue <ArrowRight size={17} /></button>
        </div>
      </div>
    </div>
    {appointment && <BookingDialog business={business} appointment={appointment} onClose={() => setAppointment(null)} />}
  </main>
}
