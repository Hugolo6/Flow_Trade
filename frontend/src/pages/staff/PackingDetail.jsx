import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Printer, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StaffNav } from '@/components/StaffNav'
import { StatusPill } from '@/components/OrderStatus'
import { Thumb } from '@/components/Thumb'
import { kindFor } from '@/components/Garment'
import { packingDate } from '@/pages/staff/Packing'
import { staffErrorMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import { useToastStore } from '@/store/toastStore'
import { formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'

const CARRIERS = ['Estafeta', 'DHL', 'FedEx', 'Paquetexpress', 'Redpack', 'Correos de México', 'Otra']

const STEPS = [
  { key: 'created_at', label: 'Pagado' },
  { key: 'packed_at', label: 'Empaquetado' },
  { key: 'shipped_at', label: 'Enviado' },
  { key: 'delivered_at', label: 'Entregado' },
]

export default function PackingDetail() {
  const { id } = useParams()
  const role = useAuthStore((s) => s.role)
  const toast = useToastStore((s) => s.show)
  const [state, setState] = useState({ status: 'loading', order: null })
  const [checked, setChecked] = useState({})
  const [carrier, setCarrier] = useState(CARRIERS[0])
  const [tracking, setTracking] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle()
    if (err) return setState({ status: 'error', order: null })
    setState({ status: data ? 'ready' : 'missing', order: data })
  }, [id])

  useEffect(() => { load() }, [load])

  async function setStatus(status, extra = {}, okMessage) {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.rpc('staff_set_order_status', {
      p_order_id: id,
      p_status: status,
      p_carrier: extra.carrier ?? null,
      p_tracking: extra.tracking ?? null,
    })
    setBusy(false)
    if (err) {
      setError(staffErrorMessage(err))
      load()
      return
    }
    toast(okMessage)
    setConfirmCancel(false)
    await load()
  }

  const { status, order } = state

  return (
    <section aria-labelledby="titulo-envio" className="mx-auto max-w-[1040px] pb-10">
      <StaffNav />
      <Link to="/empaque" className="no-print inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Pedidos
      </Link>

      {status === 'loading' && <div aria-busy="true" className="mt-6 h-72 animate-pulse rounded-[18px] bg-stone" />}
      {(status === 'missing' || status === 'error') && (
        <div role="alert" className="mt-6 rounded-[18px] bg-card p-10 text-center ring-1 ring-line">
          <TriangleAlert className="mx-auto size-8 text-muted" aria-hidden />
          <p className="mt-3 font-semibold">{status === 'missing' ? 'No encontramos ese pedido.' : 'No pudimos cargar el pedido.'}</p>
        </div>
      )}

      {status === 'ready' && (() => {
        const items = order.order_items
        const allChecked = items.every((it) => checked[it.id])
        const a = order.shipping_address ?? {}
        const pieces = items.reduce((n, it) => n + it.quantity, 0)
        return (
          <>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 id="titulo-envio" className="text-[32px] font-bold leading-tight">Pedido #{order.order_number}</h1>
                <p className="text-muted">{packingDate(order.created_at)} · {pieces} {pieces === 1 ? 'pieza' : 'piezas'} · {formatPrice(order.total)}</p>
              </div>
              <div className="flex items-center gap-3">
                <StatusPill status={order.status} />
                <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}>
                  <Printer className="size-4" aria-hidden />Imprimir hoja
                </Button>
              </div>
            </div>

            <ol aria-label="Avance del pedido" className="no-print mt-6 grid gap-2 sm:grid-cols-4">
              {STEPS.map((s) => {
                const at = order[s.key]
                return (
                  <li key={s.key} className={cn('rounded-[12px] px-4 py-3 text-sm ring-1 ring-line', at ? 'bg-done-bg text-done' : 'bg-card text-muted')}>
                    <span className="flex items-center gap-2 font-semibold">{at && <Check className="size-4" aria-hidden />}{s.label}</span>
                    <span className="text-xs">{at ? packingDate(at) : 'Pendiente'}</span>
                  </li>
                )
              })}
            </ol>

            <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
              <div className="space-y-6">
                <div className="rounded-[18px] bg-card p-5 ring-1 ring-line">
                  <h2 className="text-lg font-bold">Artículos a empacar</h2>
                  {order.status === 'pagado' && <p className="no-print text-sm text-muted">Marca cada artículo cuando lo metas a la caja.</p>}
                  <ul className="mt-3 divide-y divide-line">
                    {items.map((it) => (
                      <li key={it.id} className="flex items-center gap-4 py-3">
                        {order.status === 'pagado' && (
                          <input
                            type="checkbox"
                            checked={!!checked[it.id]}
                            onChange={(e) => setChecked((c) => ({ ...c, [it.id]: e.target.checked }))}
                            aria-label={`Empacado: ${it.product_name}, ${it.color_name}, talla ${it.size}`}
                            className="no-print size-5 shrink-0 accent-ink"
                          />
                        )}
                        <Thumb kind={kindFor({ name: it.product_name, categorySlug: it.category_slug })} color={it.color_hex} className="size-16" />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">{it.product_name}</p>
                          <p className="text-sm text-muted">{it.color_name} · Talla {it.size}</p>
                        </div>
                        <p className="rounded-full bg-ink px-3 py-1 text-sm font-bold tabular-nums text-white">× {it.quantity}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-[18px] bg-card p-5 ring-1 ring-line">
                  <h2 className="text-lg font-bold">Enviar a</h2>
                  <p className="mt-2 font-medium leading-relaxed">
                    {a.full_name}<br />
                    {a.street}, {a.neighborhood}<br />
                    {a.city}{a.state ? `, ${a.state}` : ''}, CP {a.postal_code}
                  </p>
                  <p className="mt-2 text-sm text-muted">{a.phone} · {a.email}</p>
                </div>
              </div>

              <aside aria-label="Acciones" className="no-print h-fit space-y-4 rounded-[18px] bg-card p-5 ring-1 ring-line">
                <h2 className="text-lg font-bold">Siguiente paso</h2>

                {order.status === 'pagado' && (
                  <>
                    <p className="text-sm text-muted">{allChecked ? 'Todo está en la caja.' : `Faltan ${items.filter((it) => !checked[it.id]).length} de ${items.length} artículos por marcar.`}</p>
                    <Button className="w-full" size="lg" disabled={!allChecked || busy} onClick={() => setStatus('empaquetado', {}, 'Pedido marcado como empaquetado')}>
                      {busy ? 'Guardando…' : 'Marcar como empaquetado'}
                    </Button>
                  </>
                )}

                {order.status === 'empaquetado' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      setStatus('enviado', { carrier, tracking }, 'Pedido marcado como enviado')
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label htmlFor="paqueteria" className="mb-1.5 block text-sm font-semibold">Paquetería</label>
                      <select
                        id="paqueteria"
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value)}
                        className="h-11 w-full rounded-[10px] border border-line bg-white px-3 text-sm focus-visible:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/15"
                      >
                        {CARRIERS.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="guia" className="mb-1.5 block text-sm font-semibold">Número de guía</label>
                      <Input id="guia" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Ej. 1Z999AA10123456784" autoComplete="off" />
                    </div>
                    <Button type="submit" className="w-full" size="lg" disabled={busy || !tracking.trim()}>{busy ? 'Guardando…' : 'Marcar como enviado'}</Button>
                    <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => setStatus('pagado', {}, 'Pedido regresado a por empaquetar')}>
                      Regresar a por empaquetar
                    </Button>
                  </form>
                )}

                {order.status === 'enviado' && (
                  <>
                    <p className="text-sm">
                      <span className="text-muted">{order.carrier}</span><br />
                      <span className="font-mono text-[15px] font-semibold">{order.tracking_number}</span>
                    </p>
                    <Button className="w-full" size="lg" disabled={busy} onClick={() => setStatus('entregado', {}, 'Pedido marcado como entregado')}>
                      {busy ? 'Guardando…' : 'Marcar como entregado'}
                    </Button>
                  </>
                )}

                {order.status === 'entregado' && (
                  <p className="text-sm text-muted">Este pedido ya fue entregado{order.tracking_number ? ` (${order.carrier}, guía ${order.tracking_number})` : ''}.</p>
                )}
                {(order.status === 'cancelado' || order.status === 'fallido') && <p className="text-sm text-muted">Este pedido está cancelado: no requiere envío.</p>}

                {role === 'admin' && (order.status === 'pagado' || order.status === 'empaquetado') && (
                  <div className="border-t border-line pt-4">
                    {!confirmCancel ? (
                      <button onClick={() => setConfirmCancel(true)} className="text-sm font-medium text-alert hover:underline">Cancelar pedido</button>
                    ) : (
                      <div className="space-y-2 text-sm">
                        <p>Se cancelará y las piezas regresan al stock. ¿Continuar?</p>
                        <div className="flex gap-4">
                          <button onClick={() => setStatus('cancelado', {}, 'Pedido cancelado')} disabled={busy} className="font-semibold text-alert hover:underline">Sí, cancelar</button>
                          <button onClick={() => setConfirmCancel(false)} className="font-medium hover:underline">No</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {error && (
                  <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-cancel-bg px-3 py-2 text-sm text-cancel">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{error}
                  </p>
                )}
              </aside>
            </div>
          </>
        )
      })()}
    </section>
  )
}
