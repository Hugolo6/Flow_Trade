import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StaffNav } from '@/components/StaffNav'
import { Thumb } from '@/components/Thumb'
import { kindFor } from '@/components/Garment'
import { formatPrice } from '@/lib/format'
import { staffErrorMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { useCatalogStore } from '@/store/catalogStore'
import { useToastStore } from '@/store/toastStore'
import { cn } from '@/lib/utils'

const LOW_STOCK = 5
const FILTERS = [
  { key: 'all', label: 'Todos' },
  { key: 'active', label: 'Activos' },
  { key: 'inactive', label: 'Inactivos' },
  { key: 'low', label: 'Poco stock' },
]

const totalStock = (p) => (p.product_variants ?? []).reduce((n, v) => n + v.stock, 0)

function PriceCell({ product, onSave }) {
  const [value, setValue] = useState(String(product.price))
  const [saving, setSaving] = useState(false)
  const changed = Number(value) !== Number(product.price)
  const invalid = !(Number(value) >= 0) || value === '' || (product.compare_at_price && Number(value) >= Number(product.compare_at_price))

  async function save() {
    if (!changed || invalid) return
    setSaving(true)
    await onSave(product, Number(value))
    setSaving(false)
  }

  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`precio-${product.id}`}>Precio de {product.name}</label>
      <span className="text-muted" aria-hidden>$</span>
      <input
        id={`precio-${product.id}`}
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        aria-invalid={invalid}
        className={cn(
          'h-9 w-24 rounded-[8px] border bg-white px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/15',
          invalid ? 'border-alert' : 'border-line',
        )}
      />
      {changed && (
        <Button size="sm" className="h-9 px-3" onClick={save} disabled={saving || invalid}>
          {saving ? '…' : 'Guardar'}
        </Button>
      )}
    </div>
  )
}

function DeleteButton({ product, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) {
    return <button onClick={() => setConfirming(true)} className="text-sm font-medium text-alert hover:underline">Eliminar</button>
  }
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-muted">¿Seguro?</span>
      <button onClick={() => onDelete(product)} className="font-semibold text-alert hover:underline">Sí, eliminar</button>
      <button onClick={() => setConfirming(false)} className="font-medium hover:underline">No</button>
    </span>
  )
}

export default function AdminProducts() {
  const toast = useToastStore((s) => s.show)
  const refreshCatalog = useCatalogStore((s) => s.refresh)
  const [state, setState] = useState({ status: 'loading', products: [] })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('products')
      .select('*, categories(name, slug), product_variants(*)')
      .order('created_at', { ascending: false })
    if (err) return setState({ status: 'error', products: [] })
    setState({ status: 'ready', products: data })
  }, [])

  useEffect(() => { load() }, [load])

  async function mutate(promise, okMessage) {
    setError('')
    const { error: err } = await promise
    if (err) {
      setError(staffErrorMessage(err))
      return false
    }
    toast(okMessage)
    await load()
    refreshCatalog()
    return true
  }

  const savePrice = (p, price) =>
    mutate(supabase.from('products').update({ price, updated_at: new Date().toISOString() }).eq('id', p.id), 'Precio actualizado')
  const toggleActive = (p) =>
    mutate(
      supabase.from('products').update({ is_active: !p.is_active, updated_at: new Date().toISOString() }).eq('id', p.id),
      p.is_active ? 'Producto oculto de la tienda' : 'Producto visible en la tienda',
    )
  const remove = (p) => mutate(supabase.from('products').delete().eq('id', p.id), 'Producto eliminado')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return state.products.filter((p) => {
      if (q && !`${p.name} ${p.categories?.name ?? ''}`.toLowerCase().includes(q)) return false
      if (filter === 'active') return p.is_active
      if (filter === 'inactive') return !p.is_active
      if (filter === 'low') return totalStock(p) <= LOW_STOCK
      return true
    })
  }, [state.products, query, filter])

  const stats = useMemo(() => ({
    total: state.products.length,
    active: state.products.filter((p) => p.is_active).length,
    low: state.products.filter((p) => totalStock(p) <= LOW_STOCK).length,
  }), [state.products])

  return (
    <section aria-labelledby="titulo-admin" className="pb-10">
      <StaffNav />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="titulo-admin" className="text-[32px] font-bold leading-tight">Administración de productos</h1>
          <p className="mt-1 text-muted">Sube productos nuevos, cambia precios y controla qué se muestra en la tienda.</p>
        </div>
        <Button asChild><Link to="/admin/productos/nuevo"><Plus className="size-4" aria-hidden />Nuevo producto</Link></Button>
      </div>

      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ['Productos', stats.total],
          ['Visibles en la tienda', stats.active],
          [`Con ${LOW_STOCK} o menos piezas`, stats.low],
        ].map(([label, n]) => (
          <div key={label} className="rounded-[14px] bg-card px-5 py-4 ring-1 ring-line">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <label htmlFor="buscar-admin" className="sr-only">Buscar producto</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input id="buscar-admin" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre o categoría" className="pl-10" />
        </div>
        <div role="group" aria-label="Filtrar productos" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                'rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line',
                filter === f.key ? 'bg-ink text-white ring-ink' : 'bg-card hover:bg-stone',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-[10px] bg-cancel-bg px-4 py-3 text-sm text-cancel">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{error}
        </p>
      )}

      {state.status === 'loading' && <div aria-busy="true" className="mt-6 h-72 animate-pulse rounded-[18px] bg-stone" />}
      {state.status === 'error' && (
        <p role="alert" className="mt-6 rounded-[18px] bg-card p-8 text-center ring-1 ring-line">No pudimos cargar los productos. Recarga la página.</p>
      )}

      {state.status === 'ready' && (
        <div className="relative mt-6 overflow-x-auto rounded-[18px] bg-card ring-1 ring-line">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="px-5 py-3 font-medium">Producto</th>
                <th scope="col" className="px-3 py-3 font-medium">Categoría</th>
                <th scope="col" className="px-3 py-3 font-medium">Precio</th>
                <th scope="col" className="px-3 py-3 font-medium">Stock</th>
                <th scope="col" className="px-3 py-3 font-medium">En tienda</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-muted">No hay productos con ese filtro.</td></tr>
              )}
              {visible.map((p) => {
                const stock = totalStock(p)
                const first = p.product_variants?.[0]
                return (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Thumb
                          kind={kindFor({ name: p.name, categorySlug: p.categories?.slug })}
                          color={first?.color_hex}
                          imageUrl={p.image_url}
                          className="size-14"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{p.name}</p>
                          {p.compare_at_price && <p className="text-xs text-muted">Antes {formatPrice(p.compare_at_price)}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-muted">{p.categories?.name}</td>
                    <td className="px-3 py-3"><PriceCell key={`${p.id}-${p.price}`} product={p} onSave={savePrice} /></td>
                    <td className="px-3 py-3 tabular-nums">
                      <span className={cn(stock <= LOW_STOCK && 'font-semibold text-alert')}>{stock === 0 ? 'Agotado' : `${stock} pzas`}</span>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        role="switch"
                        aria-checked={p.is_active}
                        aria-label={`${p.name} visible en la tienda`}
                        onClick={() => toggleActive(p)}
                        className={cn('relative h-6 w-11 rounded-full transition-colors', p.is_active ? 'bg-done' : 'bg-sand-deep')}
                      >
                        <span className={cn('absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform', p.is_active && 'translate-x-5')} />
                      </button>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-4">
                        <Link to={`/admin/productos/${p.id}`} className="text-sm font-semibold hover:underline">Editar</Link>
                        <DeleteButton product={p} onDelete={remove} />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
