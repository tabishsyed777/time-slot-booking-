import { atTime } from './calendar'
import type { Booking } from './model'

export const occupiesSlot = (b: Booking) => b.status !== 'cancelled' && b.status !== 'rejected'
export const isActive = (b: Booking) => b.status === 'pending' || b.status === 'confirmed'
export const inFuture = (b: Booking, now: Date) => atTime(b.date, b.start) > now
export const chronological = (a: Booking, b: Booking) => a.date.localeCompare(b.date) || a.start - b.start

export function monthlyCount(bookings: Booking[], businessId: string, date: string, exceptId?: string) {
  const month = date.slice(0, 7)
  return bookings.filter(b => b.businessId === businessId && b.id !== exceptId &&
    b.date.startsWith(month) && occupiesSlot(b)).length
}

export function contactDetails(name: string, phone: string) {
  const cleanName = name.trim().replace(/\s+/g, ' ')
  const cleanPhone = phone.replace(/[\s()-]/g, '').replace(/^(?:\+91|0)(?=\d{10}$)/, '')
  const nameError = cleanName.length > 60 || !/^[\p{L}][\p{L}\p{M} .’'-]*$/u.test(cleanName)
    || (cleanName.match(/\p{L}/gu)?.length ?? 0) < 2
    ? 'Enter a name with 2–60 characters, using letters and spaces.' : ''
  const phoneError = /^[6-9]\d{9}$/.test(cleanPhone) ? '' : 'Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.'
  return { name: cleanName, phone: cleanPhone, nameError, phoneError }
}
