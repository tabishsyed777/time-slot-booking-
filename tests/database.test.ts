import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, before, beforeEach, test } from 'node:test'
import type { Business, Data } from '../src/lib/model'

// PostgreSQL runs the actual migrations, policies and functions. Only Auth's
// user table, request identity and predefined Supabase roles are stubbed.
const db = new PGlite({ extensions: { btree_gist } })
const [alice, bob, customer, other] = Array.from({ length: 4 }, () => crypto.randomUUID())
const year = new Date().getUTCFullYear() + 2
const day = `${year}-01-02`
const allDays = JSON.stringify(Array(7).fill({ open: 540, close: 1080 }))
let shop: Business
let second: Business

async function scalar<T>(sql: string, ...params: unknown[]) {
  const result = await db.query<{ value: T }>(`select (${sql}) as value`, params)
  return result.rows[0].value
}
async function asUser(id?: string) {
  await db.exec(`reset role; set role ${id ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${id || ''}'`)
}
const state = () => scalar<Data>('slotly_state()')
const slots = (business: Business, date = day, omit: string | null = null) =>
  scalar<{ slots: number[]; reason?: string; nextDay?: string }>(
    'slotly_slots($1,$2,$3,$4)',
    business.id,
    business.services[0].id,
    date,
    omit,
  )
function book(start = 600, date = day, business = shop, remind = false, price = 500) {
  return scalar<string>(
    `slotly_book($1,$2,$3,$4,'Mira Rao','9000000111','Visit',$5,45,$6)`,
    business.id,
    business.services[0].id,
    date,
    start,
    price,
    remind,
  )
}
const action = (id: string, command: string, date = day, start = 600) =>
  scalar('slotly_booking_action($1,$2,$3,$4)', id, command, date, start)
const createShop = (name: string) =>
  scalar(`slotly_open_business($1,'Clinic','Sadar','12 Main Road','care','Visit',500,45)`, name)

before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    create schema auth; create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon,authenticated;`)
  for (const name of readdirSync('supabase/migrations').sort()) {
    await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'))
  }
  for (const id of [alice, bob, customer, other]) {
    await db.query('insert into auth.users values($1,$2)', [id, {
      account_type: [alice, bob].includes(id) ? 'owner' : 'customer',
    }])
  }
})

beforeEach(async () => {
  await db.exec('reset role; truncate public.businesses cascade')
  for (const [owner, name] of [[alice, 'Clinic One'], [bob, 'Clinic Two']]) {
    await asUser(owner)
    await createShop(name)
    await scalar('slotly_hours($1)', allDays)
    const business = (await state()).businesses[0]
    if (owner === alice) shop = business
    else second = business
  }
  await asUser(customer)
})
after(async () => db.close())

test('immutable roles, public projections, RLS and owner isolation', async () => {
  await scalar('slotly_favorite($1,true)', shop.id)
  const id = await book()
  assert.deepEqual((await state()).saved, [shop.id])
  await assert.rejects(createShop('Not an owner'), /owner account/)
  await assert.rejects(db.exec("update profiles set account_type='owner'"), /permission denied/)
  await assert.rejects(db.exec('insert into bookings default values'), /permission denied/)
  await assert.rejects(db.exec('select * from billing_links'), /permission denied/)
  await assert.rejects(action(id, 'confirmed'), /no longer available/)
  await db.exec(
    `reset role; update auth.users set raw_user_meta_data='{"account_type":"owner"}' where id='${customer}'`,
  )
  await asUser(customer)
  assert.equal((await state()).role, 'customer')
  await asUser(other)
  assert.equal((await state()).bookings.length, 0)
  assert.equal((await state()).saved.length, 0)
  await assert.rejects(action(id, 'cancelled'), /not found/)
  await assert.rejects(slots(shop, day, id), /no longer available/)
  await asUser(bob)
  assert.deepEqual((await state()).businesses.map((b) => b.id), [second.id])
  assert.equal(await scalar('select count(*)::int from businesses'), 1)
  assert.equal(await scalar('select count(*)::int from bookings'), 0)
  await assert.rejects(action(id, 'confirmed'), /not found/)
  await assert.rejects(scalar("slotly_service($1,'Other',100,45)", shop.services[0].id), /not found/)
  await assert.rejects(book(), /customer account/)
  await asUser(alice)
  assert.equal((await state()).bookings[0].id, id)
  await assert.rejects(db.exec('update businesses set pro_until=now()'), /permission denied/)
  await assert.rejects(scalar("slotly_note($1,'notes')", customer), /Pro/)
  await asUser()
  assert.equal((await scalar<Business[]>('slotly_directory()')).length, 2)
  assert.ok(!JSON.stringify(await slots(shop)).includes('Mira'))
  await assert.rejects(state(), /permission denied/)
  await assert.rejects(book(), /permission denied/)
})

test('overlap constraints include partial overlaps and both calendars, releasing only cancelled/rejected slots', async () => {
  const id = await book()
  await assert.rejects(book(630, day, second), /customer_no_overlap/)
  await asUser(other)
  for (const start of [570, 600, 630]) await assert.rejects(book(start), /business_no_overlap/)
  const free = await slots(shop)
  assert.ok(!free.slots.includes(630) && free.slots.includes(660))
  await book(660)
  await asUser(alice)
  await action(id, 'confirmed')
  await asUser(customer)
  await assert.rejects(action(id, 'reschedule', day, 630), /business_no_overlap/)
  assert.equal((await state()).bookings[0].status, 'confirmed')
  await action(id, 'reschedule', day, 570)
  await asUser(alice)
  await assert.rejects(action(id, 'confirmed'), /appointment has changed/)
  await action(id, 'rejected', day, 570)
  await asUser(customer)
  const replacement = await book()
  await action(replacement, 'cancelled')
  await book()
})

test('server validates time, availability, holiday, contact, reminder eligibility and immutable service price', async () => {
  await assert.rejects(book(600, '2000-01-01'), /future/)
  for (const start of [525, 561, 1050]) await assert.rejects(book(start), /outside/)
  await assert.rejects(book(600, day, shop, true), /Reminders/)
  await assert.rejects(book(600, day, shop, false, 1), /changed/)
  await assert.rejects(
    scalar(`slotly_book($1,$2,$3,540,'Invalid','123','Visit',500,45)`, shop.id, shop.services[0].id, day),
    /check constraint/,
  )
  await book()
  await asUser(alice)
  await assert.rejects(scalar(`slotly_holiday(null,'2001-01-01','Holiday')`), /future/)
  await scalar(`slotly_holiday(null,$1,'Day off')`, day)
  await assert.rejects(scalar("slotly_hours('[null,null,null,null,null,null,null]')"), /check constraint/)
  await asUser(customer)
  assert.equal((await slots(shop)).reason, 'Closed for Day off. Please pick another day.')
  await assert.rejects(book(780), /Day off/)
  await asUser(alice)
  await scalar(`slotly_holiday($1,null,null)`, day)
  await scalar(`slotly_service($1,'Consultation',750,90)`, shop.services[0].id)
  assert.equal((await state()).bookings[0].service.price, 500)
  await asUser(customer)
  await assert.rejects(book(780), /changed/)
})

test('30 per business per month, atomic moves, verified subscription expiry, idempotency and private notes', async () => {
  let original = ''
  for (let n = 1; n <= 10; n++) {
    for (const start of [540, 600, 660]) {
      original = await book(start, `${year}-01-${String(n).padStart(2, '0')}`)
    }
  }
  await assert.rejects(book(840), /30-booking/)
  await action(original, 'reschedule', day, 840)
  const february = await book(960, `${year}-02-02`)
  await assert.rejects(action(february, 'reschedule', day, 960), /30-booking/)
  assert.equal((await slots(shop)).nextDay, `${year}-02-01`)
  await book(900, day, second)
  await action(original, 'cancelled')
  await book(840)
  const charge = (amount = 29900, days = 28) =>
    scalar(`slotly_record_charge('sub_first','pay_first',$1,'INR',now()+$2::int*interval '1 day')`, amount, days)
  await asUser(alice)
  await assert.rejects(charge(), /permission denied/)
  await db.exec('reset role;set role service_role')
  await db.query(
    `insert into billing_links(id,business_id,payer_id,amount,plan_id) values ('sub_first',$1,$2,29900,'plan_pro')`,
    [shop.id, alice],
  )
  await assert.rejects(charge(100), /amount/)
  await assert.rejects(charge(29900, -1), /paid period/)
  await assert.rejects(charge(29900, 90), /paid period/)
  assert.equal(await charge(), 'active')
  const expiry = await scalar('select pro_until::text from businesses where id=$1', shop.id)
  assert.equal(await charge(29900, 31), 'recorded')
  assert.equal(await scalar('select pro_until::text from businesses where id=$1', shop.id), expiry)
  await asUser(alice)
  await scalar("slotly_note($1,'prefers mornings')", customer)
  assert.equal((await state()).businesses[0].notes[customer], 'prefers mornings')
  await asUser(bob)
  assert.equal(await scalar('select count(*)::int from customer_notes'), 0)
  assert.equal((await state()).businesses[0].pro, false)
  await asUser(customer)
  assert.equal(await scalar('select count(*)::int from customer_notes'), 0)
  assert.ok(!JSON.stringify(await state()).includes('prefers mornings'))
  await book(960, day, shop, true)
  await db.exec(`reset role; update businesses set pro_until=now()-interval '1 hour'`)
  await asUser(alice)
  assert.equal(await scalar('select count(*)::int from customer_notes'), 0)
  assert.equal((await state()).businesses[0].pro, false)
  await asUser(customer)
  await assert.rejects(book(1020), /30-booking/)
})

test('only a matching captured ledger entry marks a booking paid; cancellation requests a refund', async () => {
  const booking = await book()
  await db.exec('reset role;set role service_role')
  await db.query(
    `insert into billing_links(id,business_id,payer_id,booking_id,amount) values ('order_visit',$1,$2,$3,50000)`,
    [shop.id, customer, booking],
  )
  const charge = () => scalar(`slotly_record_charge('order_visit','pay_visit',50000,'INR',null)`)
  assert.equal(await charge(), 'paid')
  await asUser(customer)
  assert.equal(await action(booking, 'cancelled'), 'refund_pending')
  assert.equal((await state()).bookings[0].payment, 'refund_pending')
  await db.exec('reset role;set role service_role')
  assert.equal(await charge(), 'refund_pending')
  await scalar("slotly_record_refund('pay_visit')")
  await asUser(customer)
  assert.equal((await state()).bookings[0].payment, 'refunded')
})

test('adjacent bookings are allowed and deleted services keep their booking snapshots', async () => {
  const id = await book()
  await asUser(alice)
  const service = shop.services[0].id
  await assert.rejects(scalar('slotly_delete_service($1)', service), /at least one/)
  await scalar("slotly_service(null,'Short visit',100,30)")
  await scalar('slotly_delete_service($1)', service)
  await asUser(customer)
  const short = (await state()).businesses.find((b) => b.id === shop.id)!.services[0]
  assert.equal(short.name, 'Short visit')
  await scalar(`slotly_book($1,$2,$3,570,'Riya Shah','9123456789','Short visit',100,30)`, shop.id, short.id, day)
  assert.ok((await slots(shop, day, id)).slots.includes(660))
  await action(id, 'reschedule', day, 660)
  assert.deepEqual((await state()).bookings.find((b) => b.id === id)!.service, shop.services[0])
  await assert.rejects(scalar("slotly_booking_action($1,'reminder',p_enabled=>true)", id), /Pro/)
  await assert.rejects(scalar("slotly_booking_action($1,'rate',p_rating=>5)", id), /no longer available/)
  await asUser(alice)
  await action(id, 'confirmed', day, 660)
  await assert.rejects(action(id, 'completed', day, 660), /no longer available/)
})

test('a payment captured after rejection is refundable, not a new reservation', async () => {
  const booking = await book()
  await asUser(alice)
  await action(booking, 'rejected')
  await db.exec('reset role; set role service_role')
  await db.query(
    `insert into billing_links(id,business_id,payer_id,booking_id,amount) values ('order_late',$1,$2,$3,50000)`,
    [shop.id, customer, booking],
  )
  assert.equal(await scalar("slotly_record_charge('order_late','pay_late',50000,'INR',null)"), 'refund_pending')
  await asUser(customer)
  assert.equal((await state()).bookings[0].status, 'rejected')
  assert.ok((await slots(shop)).slots.includes(600))
})
