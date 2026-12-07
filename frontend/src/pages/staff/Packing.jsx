import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { StaffNav } from '@/components/StaffNav'
import { formatPrice } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

export const PACKING_TABS = [
  { key: 'pagado', label: 'Por empaquetar', empty: 'No hay pedidos esperando empaque.' },
  { key: 'empaquetado', label: 'Listos para enviar', empty: 'No hay pedidos empaquetados pendientes de envío.' },
  { key: 'enviado', label: 'Enviados', empty: 'Todavía no hay pedidos enviados.' },
  { key: 'entregado', label: 'Entregados', empty: 'Todavía no hay pedidos entregados.' },
]

export const packingDate = (iso) =>
  new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const pieces = (order) => order.order_items.reduce((n, it) => n + it.quantity, 0)

export default function Packing() {
  const [params, setParams] = useSearchParams()
  const tab = PACKING_TABS.some((t) => t.key === params.get('estado')) ? params.get('estado') : 'pagado'
  const [state, setState] = useState({ status: 'loading', orders: [] })

  useEffect(() => {
    let cancelled = false
    supabase
      .from('orders')
      .select('id, order_number, status, created_at, total, shipping_address, carrier, tracking_number, order_items(quantity)')
      .in('status', PACKING_TABS.map((t) => t.key))
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (cancelled) return
        setState(error ? { status: 'error', orders: [] } : { status: 'ready', orders: data })
      })
    return () => { cancelled = true }
  }, [])

  const counts = useMemo(() => {
    const c = {}
    state.orders.forEach((o) => { c[o.status] = (c[o.status] ?? 0) + 1 })
    return c
  }, [state.orders])

  // Los más antiguos primero en "por empaquetar" para respetar el orden de llegada
  const list = useMemo(() => {
    const rows = state.orders.filter((o) => o.status === tab)
    return tab === 'pagado' ? [...rows].reverse() : rows
  }, [state.orders, tab])

  const current = PACKING_TABS.find((t) => t.key === tab)

  return (
    <section aria-labelledby="titulo-empaque" className="pb-10">
      <StaffNav />
      <h1 id="titulo-empaque" className="text-[32px] font-bold leading-tight">Empaquetado y envíos</h1>
      <p className="mt-1 text-muted">Prepara cada pedido, regístralo como empaquetado y captura la guía al enviarlo.</p>

      <div role="tablist" aria-label="Estado del pedido" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {PACKING_TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setParams(t.key === 'pagado' ? {} : { estado: t.key }, { replace: true })}
            className={cn(
              'relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-[15px] font-medium transition-colors',
              tab === t.key ? 'border-bronze text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {t.label}
            {counts[t.key] > 0 && (
              <span className={cn('rounded-full px-2 py-0.5 text-xs tabular-nums', t.key === 'pagado' ? 'bg-ink text-white' : 'bg-stone')}>{counts[t.key]}</span>
            )}
          </button>
        ))}
      </div>

      {state.status === 'loading' && <div aria-busy="true" className="mt-6 h-48 animate-pulse rounded-[18px] bg-stone" />}
      {state.status === 'error' && (
        <p role="alert" className="mt-6 rounded-[18px] bg-card p-8 text-center ring-1 ring-line">No pudimos cargar los pedidos. Recarga la página.</p>
      )}
      {state.status === 'ready' && list.length === 0 && (
        <div className="mt-6 rounded-[18px] bg-card p-10 text-center ring-1 ring-line"><p className="text-muted">{current.empty}</p></div>
      )}
      {state.status === 'ready' && list.length > 0 && (
        <ul role="tabpanel" className="mt-6 space-y-3">
          {list.map((o) => (
            <li key={o.id}>
              <Link
                to={`/empaque/${o.id}`}
                className="group grid items-center gap-x-6 gap-y-1 rounded-[18px] bg-card p-4 ring-1 ring-line transition-shadow hover:shadow-md sm:grid-cols-[130px_1fr_auto_auto_auto] sm:px-5"
              >
                <div>
                  <p className="font-bold">Pedido #{o.order_number}</p>
                  <p className="text-sm text-muted">{packingDate(o.created_at)}</p>
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{o.shipping_address?.full_name}</p>
                  <p className="truncate text-sm text-muted">{o.shipping_address?.city}{o.shipping_address?.state ? `, ${o.shipping_address.state}` : ''}</p>
                </div>
                <p className="text-sm text-muted">{pieces(o)} {pieces(o) === 1 ? 'pieza' : 'piezas'}</p>
                <p className="font-semibold tabular-nums">{formatPrice(o.total)}</p>
                <span className="flex items-center gap-1 text-sm font-semibold">
                  {o.tracking_number ? <span className="font-mono text-[13px] font-normal text-muted">{o.tracking_number}</span> : tab === 'pagado' ? 'Empaquetar' : 'Ver'}
                  <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
