import { useEffect, useState } from 'react'
import { CalendarDays, CalendarX2, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { dayKey, formatDay, shiftDay, timeText, validDay, weekdayIndex, weekdays } from '../lib/calendar'
import type { Booking, Business, Service } from '../lib/model'
import { errorText, rpc, sampleMode } from '../lib/store'
import { ErrorMessage, useNow } from './ui'

export interface Slot { date: string; start: number | null }

function DateStrip({ date, onSelect }: { date: string; onSelect: (date: string) => void }) {
  const today = dayKey(useNow())
  const [small, setSmall] = useState(() => window.innerWidth < 580)
  const [error, setError] = useState('')
  const count = small ? 5 : 7
  const [first, setFirst] = useState(today)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 579px)')
    const update = () => setSmall(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (first < today || date < first || date >= shiftDay(first, count)) {
      setFirst(date < shiftDay(today, count) ? today : date)
    }
  }, [date, first, count, today])

  function select(day: string) {
    if (!validDay(day) || day < today) return setError('Choose today or a future date.')
    setError('')
    onSelect(day)
  }
  function move(days: number) {
    const next = shiftDay(first, days)
    const start = next < today ? today : next
    select(start)
    setFirst(start)
  }
  return <div>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-1.5">
      <h2 className="section-title">Choose a date</h2>
      <label className="date-trigger">
        <CalendarDays size={17} />{formatDay(date, { day: 'numeric', month: 'short', year: 'numeric' })}<ChevronDown size={15} />
        <input aria-label="Choose date" type="date" value={date} min={today} onChange={e => select(e.target.value)} />
      </label>
    </div>
    <div className="date-strip">
      <button type="button" className="icon-button" disabled={first <= today} onClick={() => move(-count)} aria-label="Previous dates">
        <ChevronLeft size={20} />
      </button>
      {Array.from({ length: count }, (_, i) => {
        const day = shiftDay(first, i)
        const dayNumber = Number(day.slice(-2))
        return <button key={day} type="button" className="day" title={formatDay(day)} aria-pressed={date === day}
          disabled={day < today} onClick={() => select(day)}>
          {day === today ? 'Today' : weekdays[weekdayIndex(day)].slice(0, 3)}
          <strong>{dayNumber}<span className="sr-only"> {formatDay(day, { month: 'short', year: 'numeric' })}</span></strong>
        </button>
      })}
      <button type="button" className="icon-button" onClick={() => move(count)} aria-label="Next dates"><ChevronRight size={20} /></button>
    </div>
    {error && <div className="mt-2"><ErrorMessage message={error} /></div>}
  </div>
}

interface Availability { slots: number[]; reason?: string; nextDay?: string }

export function useSlots(business: Business, service: Service, date: string, original?: Booking) {
  const [retry, setRetry] = useState(0)
  const key = [business.id, service.id, service.duration, original?.id, date, retry].join(':')
  const [result, setResult] = useState<{ key: string; data?: Availability; error?: string }>()
  const now = useNow()
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = import.meta.env.DEV && sampleMode ? (await import('../../samples/catalog')).sampleSlots(business, service, date)
          : await rpc<Availability>('slots', { p_business: business.id, p_service: service.id, p_day: date, p_booking: original?.id ?? null })
        if (active) setResult({ key, data })
      } catch (error) { if (active) setResult({ key, error: errorText(error) }) }
    }
    void load()
    return () => { active = false }
  }, [key, now, business, service, date, original?.id])
  const current = key === result?.key ? result : undefined
  return { ...current?.data, slots: current?.data?.slots ?? [], loading: !current, error: current?.error, retry: () => setRetry(n => n+1) }
}

export function SlotPicker({ availability, value, onChange }: {
  availability: ReturnType<typeof useSlots>; value: Slot; onChange: (slot: Slot) => void
}) {
  const { date, start } = value
  const { slots: options, loading, reason, nextDay, error, retry } = availability
  const selectDate = (day: string) => onChange({ date: day, start: null })
  return <div className="space-y-6">
    <DateStrip date={date} onSelect={selectDate} />
    <div>
      <h2 className="section-title mb-4">Available slots <span className="text-xs font-medium text-muted">IST</span></h2>
      {loading ? <p role="status" className="text-sm text-muted">Checking availability…</p> : error ? <>
        <ErrorMessage message={error} /><button type="button" className="text-link" onClick={retry}>Try again</button>
      </> : options.length ? <div className="slot-grid">
        {options.map(time => <button type="button" className="time-slot" key={time} aria-pressed={time === start}
          onClick={() => onChange({ date, start: time })}>{timeText(time)}</button>)}
      </div> : <div className="flex flex-col items-center gap-2 rounded-2xl bg-wash px-4 py-7 text-center text-sm text-muted">
        <CalendarX2 className="mb-1 text-brand" />
        <p>{reason ?? 'No other slots are free on this day.'}</p>
        {nextDay && <button type="button" className="text-link" onClick={() => selectDate(nextDay)}>
          Next available: {formatDay(nextDay, { day: 'numeric', month: 'short' })}<ChevronRight size={16} />
        </button>}
      </div>}
      {!loading && !error && start !== null && !options.includes(start) && <div className="mt-3">
        <ErrorMessage message="That time is no longer available. Choose another slot." />
      </div>}
    </div>
  </div>
}
