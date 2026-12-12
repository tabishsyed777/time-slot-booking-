import { dayKey, validDay } from './calendar'
import type { Holiday, Hours, Service } from './model'

export function validateService(services: Service[], service: Service) {
  const name = service.name.trim().replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 60 || !/\p{L}/u.test(name)) {
    throw new Error('Use a service name with 2–60 characters, including at least one letter.')
  }
  if (services.some(s => s.id !== service.id && s.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('There’s already a service with that name.')
  }
  if (!Number.isInteger(service.price) || service.price < 1 || service.price > 100000) {
    throw new Error('Enter a whole price between ₹1 and ₹1,00,000.')
  }
  if (!Number.isInteger(service.duration) || service.duration < 5 || service.duration > 720) {
    throw new Error('Duration must be between 5 and 720 whole minutes.')
  }
}

export function validateHours(hours: Hours) {
  if (!hours.some(Boolean)) throw new Error('Keep at least one day open or add a holiday instead.')
  if (hours.length !== 7 || hours.some(h => h && (!Number.isInteger(h.open) || !Number.isInteger(h.close)
    || h.open < 0 || h.close >= 1440 || h.open >= h.close))) {
    throw new Error('Set both times for each open day. Closing time must be after opening time.')
  }
}

export function validateHoliday(holiday: Holiday) {
  const { date } = holiday
  if (!validDay(date) || date < dayKey(new Date())) throw new Error('Choose today or a future date.')
  const name = holiday.name.trim()
  if (!/\p{L}/u.test(name) || name.length > 45) throw new Error('Enter a holiday name up to 45 characters.')
}
