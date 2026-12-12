import { CreditCard, RotateCcw } from 'lucide-react'
import type { Booking } from '../lib/model'
import { checkout, requestRefund } from '../lib/payments'
import { useAction } from '../lib/store'
import { ErrorMessage, useToast } from './ui'

export const paymentLabels = { venue: 'Pay at venue', paid: 'Paid online · Test', refund_pending: 'Refund pending', refunded: 'Refunded · Test' }

export function PaymentButton({ booking }: { booking: Booking }) {
  const { run, error, busy } = useAction()
  const notify = useToast()
  const refund = booking.payment === 'refund_pending'
  async function submit() {
    if (await run(() => refund ? requestRefund(booking.id) : checkout(booking.id))) {
      notify(refund ? 'Refund requested.' : 'Test payment verified.')
    }
  }
  return <div className="space-y-2">
    <button disabled={busy} className="button small secondary" onClick={submit}>
      {refund ? <RotateCcw size={15} /> : <CreditCard size={15} />}
      {busy ? 'Please wait…' : refund ? 'Retry refund' : 'Pay online · Test'}
    </button>
    <ErrorMessage message={error} />
  </div>
}
