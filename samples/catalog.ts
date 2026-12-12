// Only loaded by the explicit, read-only sample preview. Never seeds Supabase.
import { atTime, shiftDay, weekdayIndex } from '../src/lib/calendar'
import type { Business, Hours, Service } from '../src/lib/model'

function hours(open: number, close: number, sunday: [number, number] | null = null): Hours {
  return Array.from({ length: 7 }, (_, day) => {
    const period = day ? [open, close] : sunday
    return period && { open: period[0] * 60, close: period[1] * 60 }
  })
}

function services(...items: [string, number, number][]): Service[] {
  return items.map(([name, duration, price], index) => ({ id: `s${index}`, name, duration, price }))
}

export function sampleBusinesses(): Business[] {
  return [
    {
      id: 'aura', cover: 'aura', name: 'Aura Hair Studio', category: 'Salon', area: 'Dharampeth',
      address: '24 West High Court Road', rating: 4.9, reviews: 128,
      hours: hours(9, 20, [10, 18]), holidays: [], pro: false, notes: {},
      services: services(['Haircut & styling', 45, 350], ['Wash & blow dry', 30, 450],
        ['Hair spa', 60, 850], ['Hair colour', 90, 1500]),
    },
    {
      id: 'pearl', cover: 'pearl', name: 'Pearl Dental Care', category: 'Clinic', area: 'Ramdaspeth',
      address: '12 Central Bazaar Road', rating: 4.8, reviews: 96,
      hours: hours(9, 19), holidays: [], pro: true, notes: {},
      services: services(['Dental consultation', 30, 500], ['Teeth cleaning', 45, 1200],
        ['Dental filling', 60, 1500], ['Teeth whitening', 90, 3500]),
    },
    {
      id: 'arjun', cover: 'arjun', name: 'Maths with Arjun', category: 'Tutor', area: 'Civil Lines',
      address: '8 Palm Road', rating: 4.9, reviews: 74,
      hours: hours(10, 21, [9, 16]), holidays: [], pro: false, notes: {},
      services: services(['Maths tutoring', 60, 600], ['Algebra & geometry', 60, 700],
        ['JEE maths prep', 90, 950]),
    },
    {
      id: 'barber', cover: 'barber', name: 'The Barber House', category: 'Salon', area: 'Sadar',
      address: '17 Mount Road', rating: 4.6, reviews: 215,
      hours: hours(9, 21, [9, 21]), holidays: [], pro: true, notes: {},
      services: services(['Beard trim', 30, 200], ["Men’s haircut", 30, 300], ['Haircut & shave', 60, 450]),
    },
    {
      id: 'revive', cover: 'revive', name: 'Revive Physiotherapy', category: 'Clinic', area: 'Dharampeth',
      address: '51 North Ambazari Road', rating: 4.7, reviews: 83,
      hours: hours(8, 18), holidays: [], pro: false, notes: {},
      services: services(['Physio consultation', 30, 400], ['Physiotherapy session', 45, 800],
        ['Sports rehabilitation', 60, 1100]),
    },
    {
      id: 'melody', cover: 'melody', name: 'Melody Music Academy', category: 'Tutor', area: 'Manish Nagar',
      address: '9 Beltarodi Road', rating: 4.8, reviews: 62,
      hours: hours(10, 20, [10, 16]), holidays: [], pro: true, notes: {},
      services: services(['Guitar lesson', 45, 500], ['Piano lesson', 60, 650], ['Vocal training', 60, 600]),
    },
    {
      id: 'glow', cover: 'glow', name: 'Glow Beauty Lounge', category: 'Salon', area: 'Civil Lines',
      address: '26 Temple Road', rating: 4.4, reviews: 112,
      hours: hours(10, 20, [10, 19]), holidays: [], pro: false, notes: {},
      services: services(['Classic manicure', 30, 400], ['Spa pedicure', 60, 700],
        ['Gel nails', 60, 950], ['Hydrating facial', 45, 900]),
    },
    {
      id: 'care', cover: 'care', name: 'Oak Family Clinic', category: 'Clinic', area: 'Manish Nagar',
      address: '32 Somalwada Road', rating: 4.9, reviews: 186,
      hours: hours(9, 19, [9, 14]), holidays: [], pro: true, notes: {},
      services: services(['General consultation', 30, 350], ['Health check-up', 60, 900],
        ['Follow-up visit', 30, 250]),
    },
    {
      id: 'fluent', cover: 'fluent', name: 'Fluent English Hub', category: 'Tutor', area: 'Sadar',
      address: '18 Residency Road', rating: 4.3, reviews: 57,
      hours: hours(10, 19), holidays: [], pro: false, notes: {},
      services: services(['Spoken English', 45, 400], ['Interview practice', 60, 550], ['IELTS preparation', 90, 800]),
    },
  ]
}

// Availability illustrations for the isolated preview, never connected to users.
export function sampleSlots(business: Business, service: Service, date: string) {
  const hours = business.hours[weekdayIndex(date)]
  const slots: number[] = []
  if (hours) {
    for (let t = hours.open; t + service.duration <= hours.close; t += 30) {
      if (+atTime(date, t) > Date.now()) slots.push(t)
    }
  }
  if (slots.length) return { slots }
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(date, i + 1))
  const nextDay = days.find(day => business.hours[weekdayIndex(day)])
  return { slots, nextDay, reason: 'No free slots on this day. Please choose another date.' }
}
