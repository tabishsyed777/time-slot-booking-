import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { CategoryIcon, ErrorMessage } from '../components/ui'
import { categories, imageFor, type Category } from '../lib/model'
import { validateService } from '../lib/management'
import { rpc, useAction } from '../lib/store'

const covers = { Salon: ['aura','barber','glow'], Clinic: ['pearl','revive','care'], Tutor: ['arjun','melody','fluent'] }

export function Onboarding() {
  const [category, setCategory] = useState<Category>('Salon')
  const [cover, setCover] = useState(0)
  const { busy, error, run } = useAction()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim().replace(/\s+/g, ' ')
    if (await run(async () => {
      if (text('name').length < 2 || !/\p{L}/u.test(text('name'))) {
        throw new Error('Use a business name with 2–60 characters, including at least one letter.')
      }
      if (text('area').length < 2 || text('address').length < 3 ||
        !['area', 'address'].every(key => /[\p{L}\p{N}]/u.test(text(key)))) {
        throw new Error('Please enter your area and street address.')
      }
      const service = { id: '', name: text('service'), duration: Number(text('duration')), price: Number(text('price')) }
      validateService([], service)
      await rpc('open_business', {
        p_name: text('name'), p_area: text('area'), p_address: text('address'), p_category: category, p_cover: covers[category][cover],
        p_service: service.name, p_price: service.price, p_duration: service.duration,
      })
    })) {
      location.hash = '/owner'
      window.scrollTo(0, 0)
    }
  }
  return <main className="shell page-space max-w-2xl">
    <h1 className="page-title">Set up your business</h1>
    <p className="mt-2 mb-6 text-sm text-muted">Create your listing in Nagpur and publish your first service.</p>
    <form className="panel space-y-5 p-4 sm:p-6" onSubmit={submit}>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Category">
        {categories.map(item => <button className="category-button" type="button" key={item} aria-pressed={category===item} onClick={() => setCategory(item)}>
          <CategoryIcon category={item} />{item}</button>)}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Cover image</legend>
        <div className="grid grid-cols-3 gap-3">
          {covers[category].map((key, i) => <button key={key} type="button" onClick={() => setCover(i)} aria-label={`Cover ${i+1}`}
            className="relative overflow-hidden rounded-xl aria-pressed:ring-2 aria-pressed:ring-brand" aria-pressed={cover===i}>
            <img alt="" className="aspect-video w-full object-cover" src={imageFor(key)} />
            {cover===i && <Check size={20} className="absolute right-1 bottom-1 rounded-full bg-brand p-0.5 text-white" />}
          </button>)}
        </div>
      </fieldset>
      <label className="field">Business name<input className="input" name="name" minLength={2} maxLength={60} required /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">Area in Nagpur<input className="input" name="area" minLength={2} maxLength={50} required /></label>
        <label className="field">Street address<input className="input" name="address" minLength={3} maxLength={150} required /></label>
      </div>
      <label className="field">Service name<input name="service" className="input" maxLength={60} required /></label>
      <div className="grid grid-cols-2 gap-4">
        <label className="field">Price (₹)<input name="price" className="input" type="number" min={1} max={100000} required /></label>
        <label className="field">Duration (min)<input name="duration" className="input" type="number" min={5} max={720} required /></label>
      </div>
      <p className="text-sm text-muted">Initial hours: Monday–Saturday, 9 AM–6 PM IST. You can edit these in Manage.</p>
      <ErrorMessage message={error} />
      <button className="button primary w-full" disabled={busy}>Publish business</button>
    </form>
  </main>
}
