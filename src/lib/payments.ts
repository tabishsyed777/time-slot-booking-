import type { Booking } from './model'
import { refresh, rpc, supabase } from './store'

interface CheckoutOptions {
  key: string
  subscription_id?: string
  order_id?: string
  amount?: number
  currency?: string
}
interface CheckoutResponse {
  razorpay_payment_id: string
  razorpay_signature: string
  razorpay_order_id?: string
  razorpay_subscription_id?: string
}
type Razorpay = new (
  options: CheckoutOptions & {
    name: string
    description: string
    theme: { color: string }
    modal: { ondismiss: () => void }
    handler: (response: CheckoutResponse) => void
  },
) => { open: () => void }

declare global {
  interface Window {
    Razorpay?: Razorpay
  }
}

let script: Promise<Razorpay> | undefined
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  if (!script) {
    script = new Promise<Razorpay>((resolve, reject) => {
      const tag = document.createElement('script')
      const failed = () => {
        tag.remove()
        script = undefined
        reject(new Error('Could not load Razorpay. Check your connection and retry.'))
      }
      tag.src = 'https://checkout.razorpay.com/v1/checkout.js'
      tag.onload = () => window.Razorpay ? resolve(window.Razorpay) : failed()
      tag.onerror = failed
      document.head.appendChild(tag)
    })
  }
  return script
}

async function billing<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().functions.invoke('payments', { body })
  if (error) {
    const details = error.context instanceof Response ? await error.context.json().catch(() => null) : null
    throw new Error(details?.error || 'Payment service unavailable. Please try again.')
  }
  return data
}

export async function checkout(booking?: string) {
  const Razorpay = await loadCheckout()
  const options = await billing<CheckoutOptions>(booking ? { action: 'order', booking } : { action: 'subscribe' })
  if (!options.key?.startsWith('rzp_test_')) throw new Error('Test checkout is not available.')
  const result = await new Promise<CheckoutResponse>((resolve, reject) => {
    new Razorpay({
      ...options,
      name: 'Slotly',
      theme: { color: '#6743f3' },
      description: booking ? 'Appointment · Test payment' : 'Slotly Pro · ₹299/month · Test subscription',
      modal: { ondismiss: () => reject(new Error('Checkout closed. No payment was confirmed.')) },
      handler: resolve,
    }).open()
  })
  // A client callback alone never changes a plan or marks a visit as paid.
  const { status } = await billing<{ status: string }>({ ...result, action: 'verify' })
  const expected = booking ? ['paid'] : ['active', 'recorded']
  if (!expected.includes(status)) throw new Error('Check your latest payment status before trying again.')
}

export const stopRenewal = () => billing({ action: 'cancel' })
export const requestRefund = (booking: string) => billing({ action: 'refund', booking })

export async function changeStatus(booking: Booking, next: 'confirmed' | 'cancelled' | 'completed' | 'rejected') {
  const payment = await rpc<Booking['payment']>('booking_action', {
    p_booking: booking.id,
    p_action: next,
    p_day: booking.date,
    p_start: booking.start,
  })
  if (payment === 'refund_pending') {
    // The decision already committed. A failed refund remains visible and retryable.
    await requestRefund(booking.id).catch(() => undefined)
  }
}

export async function payAfterBooking(bookingId: string) {
  try {
    await checkout(bookingId)
  } finally {
    await refresh()
  }
}
