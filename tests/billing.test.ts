import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { billingHandler } from '../supabase/functions/_shared/billing.ts'
import type { Config, Requester } from '../supabase/functions/_shared/clients.ts'

// Ephemeral test values only. No network or provider account is required.
const settings: Config = {
  url: 'https://billing.invalid',
  keyId: 'rzp_test_fixture',
  plan: 'plan_monthly',
  serviceKey: crypto.randomUUID(),
  secret: crypto.randomUUID(),
  webhookSecret: crypto.randomUUID(),
}
const sign = (text: string, key = settings.secret) => createHmac('sha256', key).update(text).digest('hex')
const now = Math.floor(Date.now() / 1000)
const sub = {
  id: 'sub_one',
  plan_id: settings.plan,
  quantity: 1,
  paid_count: 1,
  current_start: now - 5,
  current_end: now + 2592000,
  status: 'active',
}
const charge = {
  id: 'pay_one',
  status: 'captured',
  captured: true,
  amount: 29900,
  currency: 'INR',
  amount_refunded: 0,
  created_at: now,
}
const verify = {
  action: 'verify',
  razorpay_subscription_id: sub.id,
  razorpay_payment_id: charge.id,
  razorpay_signature: sign('pay_one|sub_one'),
}

function gateway() {
  const writes: Record<string, unknown>[] = []
  const plan = { id: settings.plan, period: 'monthly', interval: 1, item: { amount: 29900, currency: 'INR' } }
  const shop = { id: 'shop', owner_id: 'owner', pro_until: null as string | null }
  const visit = {
    id: crypto.randomUUID(),
    business_id: shop.id,
    customer_id: 'customer',
    price: 450,
    day: '2099-01-01',
    start_minute: 720,
    status: 'pending',
    payment: 'venue',
  }
  const subscription = { ...sub }
  let existing = false
  const payment = { ...charge, order_id: 'order_one' }
  const link = {
    id: sub.id,
    plan_id: sub.plan_id,
    amount: charge.amount,
    payer_id: 'owner',
    booking_id: null as string | null,
  }
  const request: Requester = async (url, init) => {
    const { pathname, searchParams } = new URL(url)
    if (init?.body) writes.push(JSON.parse(String(init.body)))
    switch (pathname) {
      case '/auth/v1/user':
        return Response.json({ id: new Headers(init?.headers).get('authorization')?.slice(7) })
      case '/rest/v1/businesses':
        return Response.json(
          searchParams.get('owner_id') === 'eq.owner' || searchParams.get('id') === 'eq.shop' ? [shop] : [],
        )
      case '/rest/v1/bookings':
        return Response.json(searchParams.get('id') === `eq.${visit.id}` ? [visit] : [])
      case '/rest/v1/billing_payments':
        return Response.json([{ id: payment.id }])
      case '/rest/v1/billing_links': {
        if (init?.method === 'POST') {
          existing = true
          Object.assign(link, writes.at(-1))
          return Response.json({})
        }
        if (init?.method === 'PATCH') {
          existing = false
          return Response.json({})
        }
        if (existing && searchParams.has('booking_id')) return Response.json([link])
        const payer = searchParams.get('payer_id')
        return Response.json(
          searchParams.get('id') === `eq.${link.id}` && (!payer || payer === `eq.${link.payer_id}`) ? [link] : [],
        )
      }
      case '/rest/v1/rpc/slotly_record_charge':
        return Response.json(link.booking_id ? 'paid' : 'active')
      case '/rest/v1/rpc/slotly_record_refund':
        return Response.json({})
      case '/v1/orders':
        return Response.json({ id: payment.order_id })
      case '/v1/subscriptions/sub_one/cancel':
        return Response.json({ ...sub, status: 'cancelled' })
      case '/v1/payments/pay_one/refund':
        return Response.json({ status: 'processed' })
      case '/v1/plans/plan_monthly':
        return Response.json(plan)
      case '/v1/subscriptions':
      case '/v1/subscriptions/sub_one':
        return Response.json(subscription)
      case '/v1/payments/pay_one':
        return Response.json(payment)
      default:
        throw new Error('Unexpected request in test')
    }
  }
  async function checkout(body: object, user = 'owner', config = settings) {
    return billingHandler(config, 'checkout', request)(
      new Request('https://checkout.invalid', {
        method: 'POST',
        headers: user ? { Authorization: `Bearer ${user}` } : {},
        body: JSON.stringify(body),
      }),
    )
  }
  async function webhook(raw: string, signature: string) {
    return billingHandler(settings, 'webhook', request)(
      new Request('https://webhook.invalid', {
        method: 'POST',
        headers: { 'x-razorpay-signature': signature },
        body: raw,
      }),
    )
  }
  return { writes, checkout, webhook, plan, payment, link, shop, visit, subscription }
}

test('only an authenticated owner gets a server-bound test subscription at ₹299/month', async () => {
  const { writes, checkout, plan } = gateway()
  const body = { action: 'subscribe', amount: 1, plan_id: 'plan_ignored', business_id: 'another' }
  assert.equal((await checkout(body, '')).status, 401)
  assert.equal((await checkout(body, 'customer')).status, 403)
  assert.equal((await checkout(body, 'owner', { ...settings, keyId: 'not_test' })).status, 503)
  plan.item.amount = 299
  assert.equal((await checkout(body)).status, 503)
  plan.item.amount = 29900
  plan.period = 'yearly'
  assert.equal((await checkout(body)).status, 503)
  assert.equal(writes.length, 0)
  plan.period = 'monthly'
  const res = await checkout(body)
  assert.deepEqual(await res.json(), { key: settings.keyId, subscription_id: sub.id })
  assert.equal(writes[0].plan_id, settings.plan)
  assert.deepEqual(writes[1], {
    id: sub.id,
    plan_id: settings.plan,
    amount: 29900,
    payer_id: 'owner',
    business_id: 'shop',
  })
})

test('checkout verifies payer, signature, captured amount and currency before granting a provider cycle', async () => {
  const { writes, checkout, payment } = gateway()
  assert.equal((await checkout(verify, 'other')).status, 403)
  assert.equal((await checkout({ ...verify, razorpay_signature: sign('wrong') })).status, 403)
  payment.amount = 299
  assert.equal((await checkout(verify)).status, 400)
  payment.amount = 29900
  payment.currency = 'USD'
  assert.equal((await checkout(verify)).status, 400)
  payment.currency = 'INR'
  payment.captured = false
  assert.equal((await checkout(verify)).status, 409)
  payment.captured = true
  assert.equal(writes.length, 0)
  assert.equal((await checkout(verify)).status, 200)
  assert.deepEqual(writes[0], {
    p_link: sub.id,
    p_payment: charge.id,
    p_amount: 29900,
    p_currency: 'INR',
    p_until: new Date(sub.current_end * 1000).toISOString(),
  })
})

test('subscription renewals require a separately signed unmodified webhook body', async () => {
  const { writes, webhook } = gateway()
  const raw = JSON.stringify({
    event: 'subscription.charged',
    payload: { subscription: { entity: sub }, payment: { entity: charge } },
  })
  const valid = sign(raw, settings.webhookSecret)
  assert.equal((await webhook(raw, sign(raw))).status, 403)
  assert.equal((await webhook(raw + ' ', valid)).status, 403)
  assert.equal(writes.length, 0)
  assert.equal((await webhook(raw, valid)).status, 200)
  assert.equal(writes[0].p_amount, 29900)
})

test('booking checkout uses the order signature, captured price and stored order binding, never a Pro entitlement', async () => {
  const { checkout, link, payment, writes } = gateway()
  link.id = 'order_one'
  link.booking_id = 'appointment'
  link.amount = payment.amount = 50000
  const body = {
    action: 'verify',
    razorpay_order_id: link.id,
    razorpay_payment_id: charge.id,
    razorpay_signature: sign('order_one|pay_one'),
  }
  payment.order_id = 'order_other'
  assert.equal((await checkout(body)).status, 400)
  assert.equal(writes.length, 0)
  payment.order_id = link.id
  assert.equal((await checkout(body)).status, 200)
  assert.equal(writes[0].p_until, null)
  assert.equal(writes[0].p_amount, 50000)
})

test('an unsigned, unpaid or past subscription cycle cannot grant the next month', async () => {
  const { checkout, subscription, payment, writes } = gateway()
  assert.equal((await checkout({ ...verify, razorpay_signature: undefined })).status, 403)
  subscription.paid_count = 0
  assert.equal((await checkout(verify)).status, 409)
  subscription.paid_count = 1
  subscription.plan_id = 'plan_wrong'
  assert.equal((await checkout(verify)).status, 403)
  subscription.plan_id = settings.plan
  payment.created_at = now - 86400 * 30
  assert.deepEqual(await (await checkout(verify)).json(), { status: 'past_cycle' })
  assert.equal(writes.length, 0)
})

test('an existing open checkout is reused; only the owner can stop future renewals', async () => {
  const { checkout, subscription, shop, writes } = gateway()
  const start = { action: 'subscribe' }
  subscription.status = 'created'
  const initial = await (await checkout(start)).json()
  assert.deepEqual(await (await checkout(start)).json(), initial)
  assert.equal(writes.length, 2)
  subscription.status = 'active'
  shop.pro_until = new Date(subscription.current_end * 1000).toISOString()
  assert.equal((await checkout(start)).status, 400)
  assert.equal((await checkout({ action: 'cancel' }, 'customer')).status, 403)
  assert.deepEqual(await (await checkout({ action: 'cancel' })).json(), { status: 'cancelled' })
  assert.deepEqual(writes.slice(2), [{ cancel_at_cycle_end: 0 }, { closed: true }])
})

test('only an upcoming Pro booking can create an order, using the saved service price', async () => {
  const { checkout, visit, shop, writes } = gateway()
  const order = { action: 'order', booking: visit.id, amount: 1 }
  assert.equal((await checkout(order, 'customer')).status, 403)
  shop.pro_until = new Date(sub.current_end * 1000).toISOString()
  assert.equal((await checkout(order, 'other')).status, 403)
  visit.day = '2000-01-01'
  assert.equal((await checkout(order, 'customer')).status, 403)
  visit.day = '2099-01-01'
  assert.equal(writes.length, 0)
  const options = await (await checkout(order, 'customer')).json()
  assert.deepEqual(options, { key: settings.keyId, amount: 45000, currency: 'INR', order_id: 'order_one' })
  assert.deepEqual(await (await checkout(order, 'customer')).json(), options)
  assert.deepEqual(writes[0], { amount: 45000, currency: 'INR', receipt: visit.id })
  assert.deepEqual(writes[1], {
    id: 'order_one',
    payer_id: 'customer',
    business_id: shop.id,
    booking_id: visit.id,
    amount: 45000,
  })
  assert.equal(writes.length, 2)
})

test('refunds are scoped to a cancelled or rejected paid booking and its original amount', async () => {
  const { checkout, visit, shop, writes, payment } = gateway()
  shop.pro_until = new Date(sub.current_end * 1000).toISOString()
  payment.amount = visit.price * 100
  await checkout({ action: 'order', booking: visit.id }, 'customer')
  const refund = { action: 'refund', booking: visit.id }
  assert.equal((await checkout(refund, 'customer')).status, 403)
  visit.status = 'rejected'
  visit.payment = 'refund_pending'
  assert.equal((await checkout(refund, 'other')).status, 403)
  assert.deepEqual(await (await checkout(refund, 'owner')).json(), { status: 'refunded' })
  assert.deepEqual(writes.slice(2), [{ amount: 45000 }, { p_payment: payment.id }])
})
