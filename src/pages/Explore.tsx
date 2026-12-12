import { useRef, type FormEvent } from 'react'
import { ArrowRight, ArrowUpDown, Heart, LayoutGrid, MapPin, Search, SearchX, Star, X } from 'lucide-react'
import { categories, fromPrice, imageFor, money, type Business, type Category } from '../lib/model'
import { useAuthPrompt } from '../components/Account'
import { rpc, useAction, useData } from '../lib/store'
import { CategoryIcon, Dropdown, EmptyState, Rating, useToast } from '../components/ui'

const ratings = [
  { value: '', label: 'Any rating' }, { value: '4.8', label: '4.8 & above' },
  { value: '4.5', label: '4.5 & above' }, { value: '4', label: '4.0 & above' },
]
const sortOptions = [
  { value: '', label: 'Recommended' }, { value: 'rating', label: 'Top rated' },
  { value: 'low', label: 'Price: low to high' }, { value: 'high', label: 'Price: high to low' },
]

export interface Filters { query: string; area: string; category: Category | ''; rating: string; sort: string }
export const initialFilters: Filters = { query: '', area: '', category: '', rating: '', sort: '' }

function filterBusinesses(businesses: Business[], { category, area, rating, query, sort }: Filters) {
  const words = query.toLowerCase().trim().split(/\s+/)
  const results = businesses.filter(business => {
    if (category && business.category !== category) return false
    if (area && business.area !== area) return false
    if (rating && business.rating < Number(rating)) return false
    const text = [business.name, `${business.category}s`, business.area, 'Nagpur',
      ...business.services.map(s => s.name)].join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  })
  if (sort === 'rating') results.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews)
  if (sort === 'low') results.sort((a, b) => fromPrice(a) - fromPrice(b))
  if (sort === 'high') results.sort((a, b) => fromPrice(b) - fromPrice(a))
  return results
}

function CalendarArt() {
  return <div className="hero-art" aria-hidden="true">
    <div>
      <svg viewBox="0 0 520 270" className="absolute inset-0 h-full w-full" fill="none">
        <defs>
          <linearGradient id="sparkle" x2="0.8" y2="1">
            <stop stopColor="#ae96ff"/><stop offset="1" stopColor="#7344f6"/>
          </linearGradient>
          <path id="shine" d="M0 -19Q2 -3 16 0Q2 2 0 19Q-3 2 -16 0Q-3 -2 0 -19Z" />
        </defs>
        <path d="M20 214C127 201 147 80 74 101C25 115 114 208 230 180S402 100 494 107C556 112 537 179 488 176C456 174 430 134 542 37"
          stroke="white" strokeWidth="2.25" strokeDasharray="6 7" strokeLinecap="round"/>
        <use href="#shine" transform="translate(117 57) rotate(10) scale(.94)" fill="url(#sparkle)" />
        <use href="#shine" transform="translate(442 71) rotate(12) scale(1.15)" fill="url(#sparkle)" />
        <use href="#shine" transform="translate(469 52) scale(.55)" fill="white" />
        <use href="#shine" transform="translate(136 211) scale(.63)" fill="white" />
        <use href="#shine" transform="translate(453 218) scale(.6)" fill="white" />
      </svg>
      <img src="/images/calendar.webp" alt="" fetchPriority="high" width="760" height="664" />
    </div>
  </div>
}

export function SaveButton({ business, overlay = false }: { business: Business; overlay?: boolean }) {
  const { saved, role } = useData()
  const prompt = useAuthPrompt()
  const { run, busy } = useAction()
  const notify = useToast()
  const isSaved = saved.includes(business.id)
  async function toggle() {
    if (role==='guest') return prompt('login')
    const ok = await run(() => rpc('favorite', { p_business: business.id, p_saved: !isSaved }))
    notify(ok ? (isSaved ? 'Removed from saved' : 'Business saved') : 'Could not save the change. Please try again.')
  }
  return <button className={`save-button ${overlay ? 'absolute top-3.5 right-3.5' : 'border border-line'}`}
    disabled={busy} onClick={toggle} aria-pressed={isSaved} aria-label={`${isSaved ? 'Unsave' : 'Save'} ${business.name}`}>
    <Heart size={19} fill={isSaved ? 'currentColor' : 'none'} />
  </button>
}

function BusinessGrid({ businesses, saved = false }: { businesses: Business[]; saved?: boolean }) {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:gap-6">
    {businesses.map((b, index) => <article className="business-card" key={b.id}>
      <a href={`#/${saved ? 'saved' : 'explore'}/${b.id}`} className="group flex h-full flex-col">
        <div className="card-photo">
          <img src={imageFor(b.cover)} width="1050" height="586" alt="" loading={index < 3 ? 'eager' : 'lazy'} />
          <span className="category-label"><CategoryIcon category={b.category} size={15} />{b.category}</span>
        </div>
        <div className="card-body flex flex-1 flex-col">
          <div className="flex items-center justify-between gap-2">
            <h2 className="card-name wrap-anywhere">{b.name}</h2>
            <Rating business={b} />
          </div>
          <p className="mt-1.5 mb-auto flex items-center gap-1.5 text-sm font-medium text-muted">
            <MapPin size={16} strokeWidth={1.9} />{b.area}, Nagpur
          </p>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3.5">
            <span className="flex items-baseline gap-1.5 text-sm font-medium text-muted">From
              <strong className="text-lg font-bold tracking-tight text-ink">{money(fromPrice(b))}</strong>
            </span>
            <span className="book-link">Book now <ArrowRight size={17} /></span>
          </div>
        </div>
      </a>
      <SaveButton business={b} overlay />
    </article>)}
  </div>
}

export function Explore({ filters, changeFilters }: { filters: Filters; changeFilters: (filters: Filters) => void }) {
  const { businesses, role } = useData()
  const prompt = useAuthPrompt()
  const section = useRef<HTMLElement>(null)
  const results = filterBusinesses(businesses, filters)
  const isFiltered = Object.values(filters).some(Boolean)
  const set = (values: Partial<Filters>) => changeFilters({ ...filters, ...values })
  const areas = [...new Set(businesses.map(b => b.area))].sort().map(area => ({ value: area, label: area }))
  function search(event: FormEvent) {
    event.preventDefault()
    section.current?.focus({ preventScroll: true })
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return <main className="shell marketplace">
    <section className="hero">
      <CalendarArt />
      <div className="hero-content">
        <h1>Book a slot. <span>Skip the wait.</span></h1>
        <p>Find and book salons, clinics, and tutors near you.</p>
        <form role="search" onSubmit={search} className="search-bar">
          <div className="search-text">
            <Search aria-hidden="true" size={21} strokeWidth={2} />
            <input type="text" aria-label="Search businesses or services" autoComplete="off" maxLength={100}
              placeholder="Search businesses or services" value={filters.query} onChange={e => set({ query: e.target.value })} />
            {filters.query && <button type="button" className="p-1" aria-label="Clear search" onClick={() => set({ query: '' })}><X size={16} /></button>}
          </div>
          <Dropdown label="Area" icon={MapPin} className="area-select" triggerClass="area-trigger" align="start"
            options={[{ value: '', label: 'All areas' }, ...areas]} value={filters.area} onChange={area => set({ area })} />
          <button className="button primary" type="submit">Search</button>
        </form>
      </div>
    </section>
    <section ref={section} tabIndex={-1} aria-label="Local businesses" className="scroll-mt-5 outline-none">
      <div className="filters">
        <div role="group" aria-label="Categories" className="category-buttons">
          <button className="category-button" aria-pressed={!filters.category} onClick={() => set({ category: '' })}>
            <LayoutGrid size={18} /> All
          </button>
          {categories.map(category => <button className="category-button" key={category}
            aria-pressed={filters.category === category} onClick={() => set({ category })}>
            <CategoryIcon category={category} /> {category}s
          </button>)}
        </div>
        <div className="sort-buttons">
          <Dropdown icon={Star} label="Minimum rating" placeholder={filters.rating ? `${filters.rating}+` : 'Rating'}
            options={ratings} value={filters.rating} align="start" onChange={rating => set({ rating })} />
          <Dropdown icon={ArrowUpDown} label="Sort by" placeholder={filters.sort ? undefined : 'Sort by'}
            options={sortOptions} value={filters.sort} onChange={sort => set({ sort })} />
        </div>
      </div>
      {isFiltered && results.length > 0 && <div className="mb-4 flex items-center justify-between text-sm font-semibold text-muted">
        <p role="status">{results.length} {results.length === 1 ? 'business' : 'businesses'} found</p>
        <button className="text-link" onClick={() => set(initialFilters)}>Clear filters <X size={16} /></button>
      </div>}
      {results.length > 0 ? <BusinessGrid businesses={results} /> : !businesses.length ? <EmptyState icon={Search} title="No businesses listed yet"
        description="New local businesses will appear here as soon as their owners publish them.">
        {role==='guest' && <button className="button primary" onClick={() => prompt('signup')}>Create an account</button>}
      </EmptyState> : <EmptyState icon={SearchX} title="No businesses found"
        description="Try a different search, area or rating, or clear your filters to see all businesses.">
        <button className="button primary" onClick={() => set(initialFilters)}>Clear filters</button>
      </EmptyState>}
    </section>
  </main>
}

export function Saved() {
  const { saved, businesses } = useData()
  const selected = businesses.filter(b => saved.includes(b.id))
  return <main className="shell page-space">
    <h1 className="page-title mb-6">Saved businesses</h1>
    {selected.length ? <BusinessGrid businesses={selected} saved /> : <div className="panel">
      <EmptyState icon={Heart} title="No saved businesses yet" description="Tap the heart on a business to keep it here for next time.">
        <a href="#/explore" className="button primary">Explore businesses</a>
      </EmptyState>
    </div>}
  </main>
}
