import { CalendarDays, Clock3 } from 'lucide-react'
import { formatDay, timeText } from '../lib/calendar'
import { money, type Business, type Booking } from '../lib/model'

export function AppointmentSummary({ business, booking }: {
  business: Business; booking: Pick<Booking, 'service' | 'date' | 'start'>
}) {
  const { service, date, start } = booking
  return <div className="space-y-2 text-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-bold wrap-anywhere">{service.name}</h3>
        <p className="mt-1 text-muted">{business.name}</p>
      </div>
      <strong className="shrink-0 text-base">{money(service.price)}</strong>
    </div>
    <p className="flex items-center gap-2"><CalendarDays size={16} className="text-brand" />{formatDay(date)}</p>
    <p className="flex items-center gap-2"><Clock3 size={16} className="text-brand" />
      {timeText(start)} – {timeText(start + service.duration)}
    </p>
  </div>
}
