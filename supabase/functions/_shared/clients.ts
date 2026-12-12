export interface Config {
  url: string
  serviceKey: string
  keyId: string
  secret: string
  plan: string
  webhookSecret: string
}

// Only explicitly safe messages may be sent back to checkout. Never forward
// upstream responses, headers, database errors or payment credentials.
export class BillingError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

export type Requester = (url: string, init?: RequestInit) => Promise<Response>
export type Fields = Record<string, unknown>

export async function validSignature(secret: string, message: string, signature: unknown) {
  if (!secret || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const bytes = Uint8Array.from(signature.match(/../g)!, (hex) => parseInt(hex, 16))
  return crypto.subtle.verify('HMAC', key, bytes, encoder.encode(message))
}

export class Clients {
  constructor(readonly config: Config, private request: Requester) {}

  async user(authorization: string | null): Promise<string> {
    const denied = new BillingError('Please sign in again.', 401)
    if (!authorization?.startsWith('Bearer ')) throw denied
    const user = await this.request(`${this.config.url}/auth/v1/user`, {
      headers: { apikey: this.config.serviceKey, Authorization: authorization },
    })
    if (!user.ok) throw denied
    const { id } = await user.json()
    if (!id) throw denied
    return id
  }

  private async db(path: string, method: string, body?: Fields) {
    const key = this.config.serviceKey
    const response = await this.request(`${this.config.url}/rest/v1/${path}`, {
      method,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    if (response.status === 409) throw new BillingError('Checkout already started. Please retry.', 409)
    if (!response.ok) throw new BillingError('Could not update the payment record. Please retry.', 502)
    return response
  }

  async one<T>(table: string, where: Record<string, string>, select: string): Promise<T | undefined> {
    const params = new URLSearchParams({ ...where, select, limit: '1' })
    return (await (await this.db(`${table}?${params}`, 'GET')).json())[0]
  }
  async createLink(fields: Fields) {
    await this.db('billing_links', 'POST', fields)
  }
  async close(id: string) {
    await this.db(`billing_links?id=eq.${encodeURIComponent(id)}`, 'PATCH', { closed: true })
  }
  async record(fields: Fields): Promise<string> {
    return (await this.db('rpc/slotly_record_charge', 'POST', fields)).json()
  }
  async refunded(payment: string) {
    await this.db('rpc/slotly_record_refund', 'POST', { p_payment: payment })
  }

  async razor<T>(path: string, body?: Fields): Promise<T> {
    const { keyId, secret } = this.config
    const res = await this.request(`https://api.razorpay.com/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    if (!res.ok) throw new BillingError('Razorpay could not process this request. Please try again.', 502)
    return res.json()
  }
}
