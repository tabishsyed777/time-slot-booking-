export const categories = ['Salon', 'Clinic', 'Tutor'] as const
export type Category = typeof categories[number]

export interface Service {
  id: string
  name: string
  duration: number // minutes
  price: number // rupees
}

// Weekly hours are indexed like Date.getDay(). Times are local minutes from midnight.
export type Hours = ({ open: number; close: number } | null)[]
export type Holiday = { date: string; name: string }

export interface Business {
  id: string
  name: string
  cover: string
  category: Category
  area: string
  address: string
  rating: number
  reviews: number
  services: Service[]
  hours: Hours
  holidays: Holiday[]
  pro: boolean
  proUntil?: string | null
  renewing?: boolean
  notes: Record<string, string>
}

export type Status = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected'

export interface Booking {
  id: string
  businessId: string
  customerId: string
  rating: number | null
  // Store the service as booked. A later price or duration edit must not change it.
  service: Service
  name: string
  phone: string
  mine: boolean
  date: string // YYYY-MM-DD, not a UTC timestamp
  start: number
  status: Status
  payment: 'venue' | 'paid' | 'refund_pending' | 'refunded'
  reminder: boolean
}

export interface Data {
  businesses: Business[]
  bookings: Booking[]
  saved: string[]
  userId: string | null
  role: 'owner' | 'customer' | 'guest'
}

export const FREE_LIMIT = 30
export const PRO_PRICE = 299
export const imageFor = (id: string) => `/images/${id}.webp`
export const fromPrice = (business: Business) => Math.min(...business.services.map(s => s.price))
export const money = (price: number) => `₹${price.toLocaleString('en-IN')}`
export const phoneText = (phone: string) => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`

export function getBusiness(data: Data, id: string) {
  const business = data.businesses.find(b => b.id === id)
  if (!business) throw new Error('Business not found. Please select another business.')
  return business
}
