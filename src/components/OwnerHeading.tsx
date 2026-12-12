import { imageFor } from '../lib/model'
import { useData } from '../lib/store'

export function OwnerHeading({ title, subtitle }: { title: string; subtitle: string }) {
  const { role, businesses } = useData()
  const shop = role === 'owner' && businesses[0]
  return <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
    <div>
      <h1 className="page-title">{title}</h1>
      <p className="mt-1.5 text-sm text-muted sm:text-[15px]">{subtitle}</p>
    </div>
    {shop && <span className="flex max-w-xs items-center gap-3 rounded-[14px] border border-line py-2 pr-4 pl-2 text-sm font-semibold">
      <img src={imageFor(shop.cover)} alt="" className="size-8 rounded-lg object-cover" />
      <span className="truncate">{shop.name}</span>
    </span>}
  </div>
}
