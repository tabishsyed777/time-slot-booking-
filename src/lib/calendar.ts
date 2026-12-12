// All listings are in Nagpur. Use the same Indian Standard Time calendar as
// PostgreSQL even when a customer or the hosting platform is in another zone.
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const pad = (value: number) => String(value).padStart(2, '0')

export function dayKey(date: Date) {
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10)
}

export function atTime(date: string, minutes = 0) {
  return new Date(Date.parse(`${date}T00:00:00+05:30`) + minutes * 60000)
}

export function validDay(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+atTime(date)) && dayKey(atTime(date)) === date
}

export const shiftDay = (date: string, days: number) => dayKey(atTime(date, days * 1440))
export const weekdayIndex = (day: string) => atTime(day, 720).getUTCDay()

export const formatDay = (date: string, options: Intl.DateTimeFormatOptions = {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
}) => atTime(date).toLocaleDateString('en-IN', { ...options, timeZone: 'Asia/Kolkata' })

export function relativeDay(date: string, now: Date) {
  const today = dayKey(now)
  if (date === today) return 'Today'
  if (date === shiftDay(today, 1)) return 'Tomorrow'
  return formatDay(date)
}

export const inputTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

export function readTime(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}

export function timeText(minutes: number) {
  return `${Math.floor(minutes / 60) % 12 || 12}:${pad(minutes % 60)} ${minutes < 720 ? 'AM' : 'PM'}`
}
