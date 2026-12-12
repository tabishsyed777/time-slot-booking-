import { createContext, useContext, useState, type FormEvent } from 'react'
import { ArrowRight, Check, LockKeyhole, MailCheck, Store, UserRound } from 'lucide-react'
import { errorText, finishRecovery, sampleMode, supabase, useAccount } from '../lib/store'
import { Dialog, ErrorMessage } from './ui'

type AuthScreen = 'login' | 'signup' | 'forgot' | 'reset'
export const AuthPrompt = createContext<(screen: 'login' | 'signup') => void>(() => {})
export const useAuthPrompt = () => useContext(AuthPrompt)

const titles = { login: 'Welcome back', signup: 'Create your account', forgot: 'Reset password', reset: 'Choose a new password' }

export function AuthDialog({ start, onClose }: { start: AuthScreen; onClose: () => void }) {
  const [screen, setScreen] = useState(start)
  const [role, setRole] = useState<'customer' | 'owner'>('customer')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function switchTo(next: AuthScreen) {
    setError(''); setMessage(''); setPassword(''); setScreen(next)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(''); setBusy(true)
    try {
      const auth = supabase().auth
      const credentials = { email: email.trim(), password }
      const redirectTo = location.origin + location.pathname
      if (screen === 'signup') {
        const { data, error } = await auth.signUp({ ...credentials, options: { data: { account_type: role }, emailRedirectTo: redirectTo } })
        if (error) throw error
        if (data.session) onClose()
        else setMessage('Check your inbox for a confirmation link, then sign in with this email address.')
      } else if (screen === 'forgot') {
        const { error } = await auth.resetPasswordForEmail(credentials.email, { redirectTo })
        if (error) throw error
        setMessage('If this address has an account, a password reset link is on its way.')
      } else if (screen === 'reset') {
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        finishRecovery(); onClose()
      } else {
        const { error } = await auth.signInWithPassword(credentials)
        if (error) throw error
        onClose()
      }
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  if (sampleMode) return <Dialog title="Sample listings" onClose={onClose}>
    <p className="text-sm leading-relaxed text-muted">This read-only preview is separate from real accounts. To sign in, configure the Supabase project in <strong>.env.local</strong> and start Slotly with <strong>npm run dev</strong>. Setup steps are in the README.</p>
    <button className="button primary mt-6 w-full" onClick={onClose}>Back to preview</button>
  </Dialog>
  return <Dialog title={message ? 'Check your email' : titles[screen]} onClose={onClose}>
    {message ? <div className="space-y-5">
      <MailCheck size={36} className="text-brand" /><p className="text-sm leading-relaxed text-muted">{message}</p>
      <button className="button primary w-full" onClick={() => switchTo('login')}>Back to sign in</button>
    </div> : <form onSubmit={submit} className="space-y-4">
      {screen === 'signup' && <fieldset>
        <legend className="mb-2 text-sm font-semibold">Account type</legend>
        <div className="space-y-2">
          {(['customer','owner'] as const).map(kind => <label className="radio-row" key={kind}>
            <input className="sr-only" type="radio" name="account" checked={role === kind} onChange={() => setRole(kind)} />
            {kind === 'customer' ? <UserRound size={19} /> : <Store size={19} />}
            {kind === 'customer' ? 'Customer' : 'Business owner'}
            <span className="radio-mark ml-auto">{role===kind && <Check size={14} />}</span>
          </label>)}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">Each email has one account type. Owners set up their business after signing in.</p>
      </fieldset>}
      {screen !== 'reset' && <label className="field">Email
        <input className="input" type="email" placeholder="you@example.com" required autoComplete="email" maxLength={254}
          value={email} onChange={e => setEmail(e.target.value)} />
      </label>}
      {screen !== 'forgot' && <label className="field">Password
        <input className="input" type="password" required autoComplete={screen==='login' ? 'current-password' : 'new-password'}
          minLength={screen==='login' ? 1 : 8} placeholder={screen==='login' ? 'Your password' : 'At least 8 characters'}
          value={password} onChange={e => setPassword(e.target.value)} />
      </label>}
      {screen === 'login' && <button type="button" className="text-link" onClick={() => switchTo('forgot')}>Forgot password?</button>}
      <ErrorMessage message={error} />
      <button className="button primary w-full" disabled={busy} type="submit">
        {busy ? 'Please wait…' : { login: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[screen]}
        <ArrowRight size={17} />
      </button>
      {screen !== 'reset' && <p className="text-center text-sm text-muted">
        {screen === 'login' ? 'New to Slotly? ' : ''}
        <button type="button" className="text-link" onClick={() => switchTo(screen==='login' ? 'signup' : 'login')}>
          {screen === 'login' ? 'Create an account' : 'Back to sign in'}
        </button>
      </p>}
    </form>}
  </Dialog>
}

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const { email, data } = useAccount()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function signOut() {
    setBusy(true)
    try {
      const { error } = await supabase().auth.signOut({ scope: 'local' })
      if (error) throw error
      location.hash = '/explore'
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return <Dialog title="Your account" onClose={onClose}>
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="icon-well size-12"><LockKeyhole size={21} /></span>
        <div className="text-sm"><strong>{data?.role==='owner' ? 'Business owner' : 'Customer'}</strong>
          <p className="mt-1 wrap-anywhere text-muted">{email}</p></div>
      </div>
      <ErrorMessage message={error} />
      <button className="button secondary w-full" disabled={busy} onClick={signOut}>Sign out</button>
    </div>
  </Dialog>
}
