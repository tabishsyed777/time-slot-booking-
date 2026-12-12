import { BillingError, Clients, type Config, type Fields, type Requester, validSignature } from './clients.ts'

const PRO_PAISE = 29900
const CURRENCY = 'INR'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

type Shop = { id: string; owner_id: string; pro_until: string | null }
type Visit = {
  id: string
  business_id: string
  customer_id: string
  price: number
  status: string
  payment: string
  day: string
  start_minute: number
}
type Link = {
  id: string
  payer_id: string
  business_id: string
  booking_id: string | null
  plan_id: string | null
  amount: number
}
type Plan = { id: string; period: string; interval: number; item: { amount: number; currency: string } }
type Subscription = {
  id: string
  status: string
  quantity: number
  plan_id: string
  paid_count: number
  current_start: number
  current_end: number
}
type Payment = {
  id: string
  amount: number
  currency: string
  status: string
  captured: boolean
  amount_refunded: number
  order_id: string
  created_at: number
}
type Event = {
  event: string
  payload: {
    subscription?: { entity: Subscription }
    payment?: { entity: Payment }
    refund?: { entity: { payment_id: string } }
  }
}

const terminal = ['expired', 'cancelled', 'completed']
const fields = 'id,payer_id,business_id,booking_id,plan_id,amount'
const denied = () => new BillingError('This checkout is not available for your account.', 403)
const eq = (v: string) => `eq.${v}`

function identifier(input: unknown, prefix: string) {
  if (typeof input !== 'string' || !new RegExp(`^${prefix}_[a-zA-Z0-9]{1,80}$`).test(input)) {
    throw new BillingError('Invalid payment reference.')
  }
  return input
}

async function subscription(client: Clients, uid: string, cancel: boolean) {
  const shop = await client.one<Shop>('businesses', { owner_id: eq(uid) }, 'id,owner_id,pro_until')
  if (!shop) throw denied()
  const active = shop.pro_until && Date.parse(shop.pro_until) > Date.now()
  if (active && !cancel) throw new BillingError('This business already has Pro.')
  const existing = await client.one<Link>('billing_links', {
    payer_id: eq(uid),
    business_id: eq(shop.id),
    booking_id: 'is.null',
    closed: 'eq.false',
  }, fields)
  let id: string | undefined
  if (existing) {
    const path = `subscriptions/${existing.id}`
    const current = await client.razor<Subscription>(path)
    if (terminal.includes(current.status)) await client.close(existing.id)
    else if (cancel) {
      // Cancel the mandate; do not take away the already-paid period.
      const ended = await client.razor<Subscription>(`${path}/cancel`, { cancel_at_cycle_end: 0 })
      if (ended.status !== 'cancelled') {
        throw new BillingError('Cancellation is still pending. Please check again.')
      }
      await client.close(existing.id)
    } else if (current.status === 'created' && current.plan_id === client.config.plan) id = existing.id
    else throw new BillingError('A subscription already exists. Check the payment status before retrying.', 409)
  }
  if (cancel) return { status: 'cancelled' }

  // Never accept price, period, plan or owner from the browser.
  const planId = identifier(client.config.plan, 'plan')
  const plan = await client.razor<Plan>(`plans/${planId}`)
  if (
    plan.id !== planId || plan.period !== 'monthly' || plan.interval !== 1 ||
    plan.item.amount !== PRO_PAISE || plan.item.currency !== CURRENCY
  ) {
    throw new BillingError('The configured test plan must be ₹299 per month.', 503)
  }
  if (!id) {
    const sub = await client.razor<Subscription>('subscriptions', {
      plan_id: planId,
      total_count: 120,
      quantity: 1,
      customer_notify: 1,
    })
    id = identifier(sub.id, 'sub')
    await client.createLink({ id, payer_id: uid, business_id: shop.id, amount: PRO_PAISE, plan_id: planId })
  }
  return { key: client.config.keyId, subscription_id: id }
}

async function visitPayment(client: Clients, uid: string, booking: unknown, refund: boolean) {
  if (typeof booking !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(booking)) throw denied()
  const visit = await client.one<Visit>(
    'bookings',
    { id: eq(booking) },
    'id,business_id,customer_id,price,status,payment,day,start_minute',
  )
  if (!visit || (!refund && uid !== visit.customer_id)) throw denied()
  const shop = await client.one<Shop>('businesses', { id: eq(visit.business_id) }, 'id,owner_id,pro_until')
  if (!shop) throw denied()
  const existing = await client.one<Link>('billing_links', { booking_id: eq(booking) }, fields)
  if (refund) {
    if (
      !existing || (uid !== visit.customer_id && uid !== shop.owner_id) ||
      !['rejected', 'cancelled'].includes(visit.status) ||
      visit.payment !== 'refund_pending'
    ) throw denied()
    const charge = await client.one<{ id: string }>('billing_payments', { link_id: eq(existing.id) }, 'id')
    if (!charge) throw denied()
    return refundCharge(client, existing, charge.id)
  }
  const start = Date.parse(`${visit.day}T00:00:00+05:30`) + visit.start_minute * 60000
  if (
    visit.payment !== 'venue' || !['pending', 'confirmed'].includes(visit.status) || !(start > Date.now()) ||
    !shop.pro_until || !(Date.parse(shop.pro_until) > Date.now())
  ) throw denied()
  const amount = visit.price * 100
  let id = existing?.id
  if (!id) {
    const order = await client.razor<{ id: string }>('orders', { amount, currency: CURRENCY, receipt: visit.id })
    id = identifier(order.id, 'order')
    await client.createLink({ id, payer_id: uid, business_id: shop.id, booking_id: booking, amount })
  }
  return { key: client.config.keyId, order_id: id, currency: CURRENCY, amount }
}

async function refundCharge(client: Clients, link: Link, paymentId: string) {
  const path = `payments/${paymentId}`
  const paid = await client.razor<Payment>(path)
  if (paid.order_id !== link.id || paid.amount !== link.amount || paid.currency !== CURRENCY) throw denied()
  if (paid.status !== 'refunded' || paid.amount_refunded !== link.amount) {
    if (paid.status !== 'captured' || paid.amount_refunded) throw new BillingError('Refund is still pending.', 409)
    const refund = await client.razor<{ status: string }>(`${path}/refund`, { amount: link.amount })
    if (refund.status !== 'processed') return { status: 'refund_pending' }
  }
  await client.refunded(paymentId)
  return { status: 'refunded' }
}

// Called only after authenticating a checkout response or a raw webhook.
// Both paths independently read the captured payment from Razorpay.
async function settle(client: Clients, link: Link, paymentId: string) {
  const payment = await client.razor<Payment>(`payments/${paymentId}`)
  if (
    payment.id !== paymentId || payment.currency !== CURRENCY || payment.amount !== link.amount ||
    (link.booking_id && payment.order_id !== link.id)
  ) throw new BillingError('Payment details did not match.', 400)
  if (payment.status === 'refunded') return { status: 'refunded' }
  if (!payment.captured || payment.status !== 'captured' || payment.amount_refunded !== 0) {
    throw new BillingError('Payment not yet captured. Please check again shortly.', 409)
  }
  let until: string | null = null
  if (!link.booking_id) {
    const sub = await client.razor<Subscription>(`subscriptions/${link.id}`)
    if (sub.id !== link.id || sub.plan_id !== link.plan_id || sub.quantity !== 1 || payment.amount !== PRO_PAISE) {
      throw denied()
    }
    if (
      !sub.paid_count || !sub.current_end || !sub.current_start || !['active', 'completed'].includes(sub.status)
    ) {
      throw new BillingError('Waiting for the first monthly charge to be confirmed.', 409)
    }
    // A delayed event for an older cycle must not grant a newer period.
    if (payment.created_at < sub.current_start - 3600) return { status: 'past_cycle' }
    until = new Date(sub.current_end * 1000).toISOString()
  }
  const status = await client.record({
    p_link: link.id,
    p_payment: paymentId,
    p_amount: payment.amount,
    p_currency: payment.currency,
    p_until: until,
  })
  // The customer or owner may have cancelled while Checkout was open.
  if (status === 'refund_pending') return refundCharge(client, link, paymentId)
  return { status }
}

async function checkout(client: Clients, uid: string, body: Fields) {
  switch (body.action) {
    case 'subscribe':
      return subscription(client, uid, false)
    case 'cancel':
      return subscription(client, uid, true)
    case 'order':
      return visitPayment(client, uid, body.booking, false)
    case 'refund':
      return visitPayment(client, uid, body.booking, true)
    case 'verify': {
      const payment = identifier(body.razorpay_payment_id, 'pay')
      const ref = body.razorpay_subscription_id
        ? identifier(body.razorpay_subscription_id, 'sub')
        : identifier(body.razorpay_order_id, 'order')
      const link = await client.one<Link>('billing_links', { id: eq(ref), payer_id: eq(uid) }, fields)
      if (!link) throw denied()
      // Razorpay uses opposite field orders for orders and subscriptions.
      const canonical = link.booking_id ? `${link.id}|${payment}` : `${payment}|${link.id}`
      if (!await validSignature(client.config.secret, canonical, body.razorpay_signature)) throw denied()
      return settle(client, link, payment)
    }
    default:
      throw new BillingError('Unknown checkout action.')
  }
}

async function webhook(client: Clients, event: Event) {
  const { payload } = event
  const subscription = payload.subscription?.entity
  const payment = payload.payment?.entity
  if (
    subscription &&
    ['subscription.cancelled', 'subscription.expired', 'subscription.completed'].includes(event.event)
  ) {
    await client.close(identifier(subscription.id, 'sub'))
  } else if (event.event === 'subscription.charged' || event.event === 'payment.captured') {
    const id = event.event === 'subscription.charged' ? identifier(subscription?.id, 'sub') : payment?.order_id
    if (payment && id && /^(sub|order)_[a-zA-Z0-9]+$/.test(id)) {
      const link = await client.one<Link>('billing_links', { id: eq(id) }, fields)
      if (link) return settle(client, link, identifier(payment.id, 'pay'))
    }
  } else if (event.event === 'refund.processed') {
    const paymentId = identifier(payload.refund?.entity.payment_id, 'pay')
    const paid = await client.razor<Payment>(`payments/${paymentId}`)
    if (paid.status === 'refunded' && paid.amount_refunded === paid.amount) await client.refunded(paymentId)
  }
  return { status: 'received' }
}

export function billingHandler(config: Config, mode: 'checkout' | 'webhook', request: Requester = fetch) {
  const client = new Clients(config, request)
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    try {
      if (req.method !== 'POST') throw new BillingError('POST required.', 405)
      if (
        !config.keyId.startsWith('rzp_test_') || !config.secret || !config.webhookSecret || !config.url ||
        !config.serviceKey
      ) {
        throw new BillingError('Test payments are not configured.', 503)
      }
      if (mode === 'webhook') {
        const raw = await req.text()
        if (!await validSignature(config.webhookSecret, raw, req.headers.get('x-razorpay-signature'))) {
          throw denied()
        }
        return Response.json(await webhook(client, JSON.parse(raw)), { headers: cors })
      }
      const uid = await client.user(req.headers.get('authorization'))
      return Response.json(await checkout(client, uid, await req.json()), { headers: cors })
    } catch (error) {
      const safe = error instanceof BillingError
        ? error
        : new BillingError('Unable to verify payment. Please try again.', 502)
      return Response.json({ error: safe.message }, { status: safe.status, headers: cors })
    }
  }
}
