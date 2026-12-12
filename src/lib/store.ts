import { useState, useSyncExternalStore } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import type { Business, Data } from './model'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const sampleMode = import.meta.env.DEV && (import.meta.env.MODE === 'sample' ||
  (!url && !publicKey && new URLSearchParams(location.search).has('sample')))
export const configured =
  !!(url && /^https?:\/\//.test(url) && URL.canParse(url) && publicKey?.startsWith('sb_publishable_'))
const client = !sampleMode && configured ? createClient(url!, publicKey!) : null

export function supabase() {
  if (!client) throw new Error('Connect Supabase to use accounts and bookings.')
  return client
}

export async function rpc<T = void>(operation: string, params: Record<string, unknown> = {}): Promise<T> {
  const { error, data } = await supabase().rpc(`slotly_${operation}`, params)
  if (error) {
    switch (error.code) {
      case '23P01':
        throw new Error('That time is no longer available. Please choose another slot.')
      case '23505':
        throw new Error('This item already exists. Please check your entries.')
      case '23514':
      case '23502':
      case '22P02':
      case '22008':
        throw new Error('Check your entries and try again.')
      case 'P0001':
        throw new Error(error.message)
      case '42501':
        throw new Error('This account cannot perform that action.')
      default:
        throw new Error('Could not reach Slotly. Check your connection and try again.')
    }
  }
  return data as T
}

interface Snapshot {
  data: Data | null
  email: string
  recovery: boolean
  error: string
}
let snapshot: Snapshot = { data: null, email: '', recovery: false, error: '' }
const listeners = new Set<() => void>()
let currentId: string | null = null
let requestId = 0

function publish(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch }
  listeners.forEach((notify) => notify())
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
export const useAccount = () => useSyncExternalStore(subscribe, () => snapshot)
export const useData = () => useAccount().data!
export const finishRecovery = () => publish({ recovery: false })

export async function refresh() {
  const request = ++requestId
  const uid = currentId
  try {
    let result: Data
    if (uid) result = await rpc<Data>('state')
    else {
      // Sample data is an explicit read-only development entry point. No
      // production import, database seeding or fallback on connection failure.
      const businesses = import.meta.env.DEV && sampleMode
        ? (await import('../../samples/catalog')).sampleBusinesses()
        : await rpc<Business[]>('directory')
      result = { userId: null, role: 'guest', businesses, bookings: [], saved: [] }
    }
    if (request === requestId && uid === result.userId) publish({ data: result, error: '' })
  } catch {
    if (request === requestId) {
      publish({ error: 'Could not refresh data. Check your connection or Supabase setup.' })
    }
  }
}

function sessionChanged(session: Session | null, recovery: boolean) {
  const id = session?.user.id ?? null
  if (currentId !== id) {
    // Drop all private state before a different identity can render, including
    // on sign-out events from other tabs. Ignore previous in-flight reads.
    requestId++
    currentId = id
    publish({ data: null, error: '', recovery: false })
  }
  publish({ email: session?.user.email ?? '', recovery: recovery || snapshot.recovery })
  // Supabase auth callbacks must return before calling other client methods.
  setTimeout(refresh, 0)
}

export function initialize() {
  if (sampleMode) {
    void refresh()
    return
  }
  if (!client) return
  client.auth.onAuthStateChange((event, session) => sessionChanged(session, event === 'PASSWORD_RECOVERY'))
  window.addEventListener('focus', refresh)
  window.setInterval(() => {
    if (!document.hidden) void refresh()
  }, 30000)
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Unable to save. Please try again.'

export function useAction() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(change: () => Promise<unknown>) {
    if (busy) return false
    setError('')
    setBusy(true)
    try {
      await change()
      await refresh()
      return true
    } catch (error) {
      setError(errorText(error))
      void refresh()
      return false
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, run, clearError: () => setError('') }
}
