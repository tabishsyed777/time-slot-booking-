import { useState } from 'react'
import { dayKey, formatDay, shiftDay } from '../lib/calendar'
import { money, type Booking } from '../lib/model'
import { Dropdown, useNow } from './ui'

export function Earnings({ bookings }: { bookings: Booking[] }) {
  const [period, setPeriod] = useState('week')
  const now = useNow()
  const week = period === 'week'
  const [year, month] = dayKey(now).split('-').map(Number)
  const completed = bookings.filter(b => b.status === 'completed')
  const bars = Array.from({ length: week ? 7 : 6 }, (_, i) => {
    const date = week ? shiftDay(dayKey(now), i - 6) : dayKey(new Date(Date.UTC(year, month - 6 + i, 1)))
    const prefix = week ? date : date.slice(0, 7)
    return {
      label: formatDay(date, week ? { weekday: 'short' } : { month: 'short' }),
      date: formatDay(date, week ? { day: 'numeric', month: 'short' } : { month: 'long', year: 'numeric' }),
      value: completed.reduce((sum, b) => sum + (b.date.startsWith(prefix) ? b.service.price : 0), 0),
    }
  })
  const max = Math.max(...bars.map(b => b.value))
  const total = bars.reduce((sum, b) => sum + b.value, 0)
  return <section className="panel p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="section-title">Earnings</h2>
      <Dropdown label="Earnings period" value={period} onChange={setPeriod}
        options={[{ value: 'week', label: 'Last 7 days' }, { value: 'months', label: 'Last 6 months' }]}
        triggerClass="select-trigger min-h-9 rounded-lg px-2.5 text-xs" />
    </div>
    <p className="mt-3 text-[28px] font-extrabold tracking-tight">{money(total)}</p>
    <p className="mt-0.5 text-[13px] text-muted">From completed bookings</p>
    {total > 0 ? <ul className="mt-5 flex justify-between gap-1" aria-label="Earnings by period">
      {bars.map(bar => <li key={bar.date} className="flex min-w-0 flex-1 flex-col items-center gap-2" title={`${bar.date}: ${money(bar.value)}`}
        aria-label={`${bar.date}: ${money(bar.value)}`}>
        <div className="flex h-31 w-full flex-col items-center justify-end border-b border-line">
          <span className="mb-1.5 text-[10px] font-bold text-muted">{bar.value >= 1000 ? `${+(bar.value / 1000).toFixed(1)}k` : bar.value}</span>
          <div className="w-[65%] max-w-7 rounded-t-md bg-brand/65 transition-[height] duration-300 hover:bg-brand"
            style={{ height: `${Math.max(1, bar.value * 80 / max)}%` }} />
        </div>
        <span className="text-[11px] font-semibold text-muted">{bar.label}</span>
      </li>)}
    </ul> : <p className="mt-5 rounded-xl bg-wash p-5 text-center text-sm text-muted">No earnings yet for this period.</p>}
  </section>
}
