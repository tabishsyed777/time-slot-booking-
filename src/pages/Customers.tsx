import { useState, type FormEvent } from 'react'
import { ChevronRight, Crown, Search, Users, X } from 'lucide-react'
import { formatDay, timeText } from '../lib/calendar'
import { money, phoneText, type Booking, type Business } from '../lib/model'
import { chronological } from '../lib/schedule'
import { rpc, useAction, useData } from '../lib/store'
import { OwnerHeading } from '../components/OwnerHeading'
import { Badge, Dialog, EmptyState, ErrorMessage, useToast } from '../components/ui'

function customersFor(bookings: Booking[]) {
  const grouped = new Map<string, Booking[]>()
  for (const booking of bookings) {
    const history = grouped.get(booking.customerId) ?? []
    history.push(booking)
    grouped.set(booking.customerId, history)
  }
  return Array.from(grouped, ([id, history]) => {
    const { name, phone } = history[history.length - 1]
    history.sort((a, b) => chronological(b, a))
    const completed = history.filter(b => b.status === 'completed')
    const spent = completed.reduce((sum, b) => sum + b.service.price, 0)
    return { id, phone, name, history, completed, spent }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

type Customer = ReturnType<typeof customersFor>[number]

function CustomerRecord({ customer, business, onClose }: { customer: Customer; business: Business; onClose: () => void }) {
  const { id, phone, history, name, spent, completed } = customer
  const [note, setNote] = useState(business.notes[id] ?? '')
  const { error, busy, run } = useAction()
  const notify = useToast()
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (await run(() => rpc('note', { p_customer: id, p_body: note.trim() }))) {
      onClose()
      notify('Customer record updated.')
    }
  }
  return <Dialog title="Customer history" onClose={onClose} wide>
    <div className="mb-5 rounded-xl bg-wash p-4 text-sm">
      <h3 className="text-base font-bold wrap-anywhere">{name}</h3>
      <p className="mt-1 text-muted">{phoneText(phone)}</p>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-muted">
        <span>Completed visits: <strong className="text-ink">{completed.length}</strong></span>
        <span>Total spent: <strong className="text-ink">{money(spent)}</strong></span>
      </div>
    </div>
    {business.pro ? <form onSubmit={submit} className="space-y-2">
      <label className="field">Private customer notes
        <textarea maxLength={500} rows={3} className="input resize-y" placeholder="Preferences or follow-up notes" value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <ErrorMessage message={error} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted">{note.length}/500</span>
        <button type="submit" className="button small primary" disabled={busy || note.trim() === (business.notes[id] ?? '')}>Save notes</button>
      </div>
    </form> : <a className="flex items-center gap-2.5 rounded-xl bg-iris p-4 text-sm font-semibold text-brand-dark" href="#/owner/pricing">
      <Crown size={18} />Add private customer notes with Pro <ChevronRight size={18} className="ml-auto" />
    </a>}
    <h3 className="mt-6 font-bold">Appointments ({history.length})</h3>
    <ul className="divide-y divide-line">
      {history.map(b => <li className="flex items-center gap-2.5 py-4 text-sm" key={b.id}>
        <div className="min-w-0 flex-1">
          <p className="font-bold wrap-anywhere">{b.service.name} · {money(b.service.price)}</p>
          <p className="mt-1 text-xs text-muted">{formatDay(b.date)} · {timeText(b.start)}</p>
        </div>
        <Badge status={b.status} />
      </li>)}
    </ul>
  </Dialog>
}

export function Customers({ business }: { business: Business }) {
  const bookings = useData().bookings.filter(b => b.businessId === business.id)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const customers = customersFor(bookings)
  const selected = customers.find(c => c.id === selectedId)
  const search = query.toLowerCase().replace(/\s/g, '')
  const visible = customers.filter(c => `${c.name} ${phoneText(c.phone)}`.toLowerCase().replace(/\s/g, '').includes(search))
  return <main className="shell page-space max-w-[1000px]">
    <OwnerHeading title="Customers" subtitle="View appointment history and spending by customer." />
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
        <h2 className="section-title">All customers ({visible.length})</h2>
        <div className="input flex w-full items-center gap-2 text-muted sm:w-72">
          <Search size={18} />
          <input className="min-w-0 flex-1 text-ink outline-none" aria-label="Search customers" placeholder="Search by name or phone" type="text" maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
          {query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={16} /></button>}
        </div>
      </div>
      {visible.length ? <>
        <div className="customer-layout hidden bg-wash py-3 text-[13px] font-semibold text-muted sm:grid">
          <span>Customer</span><span>Visits</span><span>Last visit</span><span>Total spent</span>
        </div>
        <ul className="divide-y divide-line">
          {visible.map(c => <li key={c.id}>
            <button className="customer-layout grid w-full items-center py-4 text-left text-sm hover:bg-wash/70 focus-visible:outline-offset-[-3px]" onClick={() => setSelectedId(c.id)}>
              <span className="flex min-w-0 items-center gap-3">
                <span className="icon-well size-10 rounded-full text-sm font-bold" aria-hidden="true">
                  {c.name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                </span>
                <span className="min-w-0">
                  <strong className="block truncate">{c.name}</strong>
                  <span className="mt-1 block text-xs text-muted sm:text-[13px]">{phoneText(c.phone)}</span>
                </span>
              </span>
              <span className="hidden sm:inline">{c.completed.length}</span>
              <span className="hidden sm:inline">{c.completed.length ? formatDay(c.completed[0].date, { day: 'numeric', month: 'short', year: 'numeric' }) : 'No visits'}</span>
              <span className="font-semibold">{money(c.spent)}</span>
              <ChevronRight size={17} className="text-muted" />
            </button>
          </li>)}
        </ul>
      </> : <EmptyState icon={Users} title={query ? 'No matching customers' : 'No customers yet'}
        description={query ? 'Try a different name or phone number.' : 'Customers will appear here after their first booking.'} />}
    </section>
    {selected && <CustomerRecord business={business} customer={selected} onClose={() => setSelectedId('')} />}
  </main>
}
