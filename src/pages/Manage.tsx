import { useState, type FormEvent } from 'react'
import { CalendarOff, Clock3, Info, Pencil, Plus, Trash2 } from 'lucide-react'
import { dayKey, formatDay, inputTime, readTime, weekdays } from '../lib/calendar'
import { validateHoliday, validateHours, validateService } from '../lib/management'
import { money, type Business, type Holiday, type Service } from '../lib/model'
import { rpc, useAction } from '../lib/store'
import { OwnerHeading } from '../components/OwnerHeading'
import { CategoryIcon, ConfirmDialog, Dialog, EmptyState, ErrorMessage, useNow, useToast } from '../components/ui'

function ServiceEditor({ business, service, onClose }: { business: Business; service?: Service; onClose: () => void }) {
  const [name, setName] = useState(service?.name ?? '')
  const [price, setPrice] = useState(service?.price.toString() ?? '')
  const [duration, setDuration] = useState(service?.duration.toString() ?? '')
  const { busy, error, run } = useAction()
  const notify = useToast()
  async function submit(e: FormEvent) {
    e.preventDefault()
    const item = { id: service?.id ?? '', name: name.trim().replace(/\s+/g, ' '), duration: Number(duration), price: Number(price) }
    if (await run(async () => {
      validateService(business.services, item)
      await rpc('service', { p_id: service?.id ?? null, p_name: item.name, p_price: item.price, p_duration: item.duration })
    })) {
      onClose()
      notify(service ? 'Service updated.' : 'Service added.')
    }
  }
  return <Dialog title={service ? 'Edit service' : 'Add service'} onClose={onClose}>
    <form onSubmit={submit} noValidate className="space-y-5">
      <label className="field">Service name
        <input className="input" type="text" placeholder="Name of service" required maxLength={60} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-4">
        <label className="field">Price (₹)
          <input className="input" type="number" placeholder="500" inputMode="numeric" min={1} max={100000}
            required value={price} onChange={e => setPrice(e.target.value)} />
        </label>
        <label className="field">Duration (min)
          <input className="input" type="number" placeholder="30" inputMode="numeric" min={5} max={720}
            required value={duration} onChange={e => setDuration(e.target.value)} />
        </label>
      </div>
      <ErrorMessage message={error} />
      <button className="button primary w-full" disabled={busy} type="submit">Save service</button>
    </form>
  </Dialog>
}

function Services({ business }: { business: Business }) {
  const [editor, setEditor] = useState<Service | 'new' | null>(null)
  const [removing, setRemoving] = useState<Service | null>(null)
  const { error, busy, run, clearError } = useAction()
  const notify = useToast()
  async function remove() {
    if (await run(() => rpc('delete_service', { p_id: removing?.id }))) {
      notify('Service removed.')
      setRemoving(null)
    }
  }
  return <>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
      <h2 className="section-title">Services</h2>
      <button className="button small primary" onClick={() => setEditor('new')}><Plus size={16} /> Add service</button>
    </div>
    <ul className="divide-y divide-line">
      {business.services.map(service => <li key={service.id} className="flex items-center gap-3 py-4 sm:gap-4">
        <span className="icon-well hidden size-11 sm:grid"><CategoryIcon category={business.category} size={20} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold wrap-anywhere sm:text-base">{service.name}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted"><Clock3 size={13} />{service.duration} min</p>
        </div>
        <p className="text-sm font-bold sm:mr-4 sm:text-base">{money(service.price)}</p>
        <div className="flex items-center sm:gap-2">
          <button className="button small secondary px-2.5" aria-label={`Edit ${service.name}`} onClick={() => setEditor(service)}>
            <Pencil size={15} /><span className="hidden sm:inline">Edit</span>
          </button>
          {business.services.length > 1 && <button className="icon-button hover:text-red-600" aria-label={`Delete ${service.name}`} onClick={() => { clearError(); setRemoving(service) }}>
            <Trash2 size={17} />
          </button>}
        </div>
      </li>)}
    </ul>
    {editor && <ServiceEditor business={business} service={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} />}
    {removing && <ConfirmDialog title="Delete service?" onClose={() => setRemoving(null)} action="Delete service" onConfirm={remove} error={error} busy={busy}>
      <p className="wrap-anywhere">{removing.name} will no longer be available to book. Existing bookings will be kept.</p>
    </ConfirmDialog>}
  </>
}

function WorkingHours({ business }: { business: Business }) {
  const [days, setDays] = useState(() => business.hours.map(h => ({
    enabled: !!h, open: inputTime(h?.open ?? 540), close: inputTime(h?.close ?? 1080),
  })))
  const { error, busy, run, clearError } = useAction()
  const notify = useToast()
  function change(index: number, patch: Partial<typeof days[number]>) {
    clearError()
    setDays(days.map((value, i) => i === index ? { ...value, ...patch } : value))
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    const hours = days.map(d => d.enabled ? { open: readTime(d.open), close: readTime(d.close) } : null)
    if (await run(async () => {
      validateHours(hours)
      await rpc('hours', { p_hours: hours })
    })) notify('Opening hours saved.')
  }
  return <form onSubmit={submit} noValidate>
    <h2 className="section-title mb-2">Weekly opening hours</h2>
    <div className="divide-y divide-line">
      {[1, 2, 3, 4, 5, 6, 0].map(index => {
        const day = days[index]
        const name = weekdays[index]
        return <div key={index} className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 text-sm font-bold">
            <button type="button" role="switch" aria-label={`${name} open`} aria-checked={day.enabled} className="switch"
              onClick={() => change(index, { enabled: !day.enabled })}><span /></button>
            {name}
            {!day.enabled && <span className="ml-auto font-medium text-muted sm:hidden">Closed</span>}
          </div>
          {day.enabled ? <div className="flex items-center gap-2 text-sm text-muted sm:gap-4">
            <input className="input min-h-11 flex-1 px-2 sm:w-36" type="time" aria-label={`${name} opening time`} required value={day.open}
              onChange={e => change(index, { open: e.target.value })} />
            to
            <input className="input min-h-11 flex-1 px-2 sm:w-36" type="time" aria-label={`${name} closing time`} required value={day.close}
              onChange={e => change(index, { close: e.target.value })} />
          </div> : <span className="hidden min-h-11 items-center text-sm text-muted sm:flex">Closed</span>}
        </div>
      })}
    </div>
    <ErrorMessage message={error} />
    <div className="mt-4 flex justify-end">
      <button className="button primary w-full sm:w-auto" disabled={busy} type="submit">Save hours</button>
    </div>
  </form>
}

function HolidayEditor({ holiday, onClose }: { holiday?: Holiday; onClose: () => void }) {
  const today = dayKey(useNow())
  const [date, setDate] = useState(holiday?.date ?? '')
  const [name, setName] = useState(holiday?.name ?? '')
  const { error, busy, run } = useAction()
  const notify = useToast()
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (await run(async () => {
      validateHoliday({ name, date })
      await rpc('holiday', { p_original: holiday?.date ?? null, p_day: date, p_name: name })
    })) {
      onClose()
      notify(holiday ? 'Holiday updated.' : 'Holiday added.')
    }
  }
  return <Dialog title={holiday ? 'Edit holiday' : 'Add holiday'} onClose={onClose}>
    <form className="space-y-5" onSubmit={submit} noValidate>
      <label className="field">Holiday name
        <input className="input" placeholder="e.g. Diwali" type="text" required maxLength={45} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="field">Date
        <input className="input" type="date" min={today} value={date} required onChange={e => setDate(e.target.value)} />
      </label>
      <ErrorMessage message={error} />
      <button className="button primary w-full" type="submit" disabled={busy}>Save holiday</button>
    </form>
  </Dialog>
}

function Holidays({ business }: { business: Business }) {
  const now = useNow()
  const [editor, setEditor] = useState<Holiday | 'new' | null>(null)
  const [removing, setRemoving] = useState<Holiday | null>(null)
  const { error, busy, run } = useAction()
  const notify = useToast()
  const upcoming = business.holidays.filter(h => h.date >= dayKey(now))
  async function remove() {
    if (await run(() => rpc('holiday', { p_original: removing?.date, p_day: null, p_name: null }))) {
      notify('Holiday removed.')
      setRemoving(null)
    }
  }
  return <>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
      <h2 className="section-title">Holidays</h2>
      <button className="button small primary" onClick={() => setEditor('new')}><Plus size={16} />Add holiday</button>
    </div>
    {upcoming.length ? <ul className="divide-y divide-line">
      {upcoming.map(h => <li key={h.date} className="flex items-center gap-2 py-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold wrap-anywhere">{h.name}</h3>
          <p className="mt-1 text-sm text-muted">{formatDay(h.date)}</p>
        </div>
        <button className="button small secondary px-2.5" onClick={() => setEditor(h)} aria-label={`Edit ${h.name}`}>
          <Pencil size={15} /><span className="hidden sm:inline">Edit</span>
        </button>
        <button className="icon-button hover:text-red-600" onClick={() => setRemoving(h)} aria-label={`Delete ${h.name}`}><Trash2 size={17} /></button>
      </li>)}
    </ul> : <EmptyState icon={CalendarOff} title="No upcoming holidays" description="Add a holiday to block new bookings for the entire day." />}
    {editor && <HolidayEditor holiday={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} />}
    {removing && <ConfirmDialog title="Remove holiday?" onClose={() => setRemoving(null)} action="Remove holiday" onConfirm={remove} error={error} busy={busy}>
      <p>Your regular hours will apply on {formatDay(removing.date)}.</p>
    </ConfirmDialog>}
  </>
}

const sections = { Services, 'Opening hours': WorkingHours, Holidays }

export function Manage({ business }: { business: Business }) {
  const [tab, setTab] = useState<keyof typeof sections>('Services')
  const Section = sections[tab]
  return <main className="shell page-space max-w-[920px]">
    <OwnerHeading title="Manage business" subtitle="Set your services, prices and availability." />
    <div className="tabs mb-5" role="group" aria-label="Business settings">
      {Object.keys(sections).map(page => <button key={page} aria-pressed={page === tab} onClick={() => setTab(page as keyof typeof sections)}>{page}</button>)}
    </div>
    <section className="panel p-4 sm:p-6">
      <Section business={business} />
    </section>
    <p className="mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-muted"><Info size={16} className="mt-0.5" />
      Changes apply to new bookings. Existing appointments keep their original time and price.
    </p>
  </main>
}
