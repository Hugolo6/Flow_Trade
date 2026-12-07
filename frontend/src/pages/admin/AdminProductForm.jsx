import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ImagePlus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StaffNav } from '@/components/StaffNav'
import { Garment, kindFor } from '@/components/Garment'
import { staffErrorMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { useCatalogStore } from '@/store/catalogStore'
import { useToastStore } from '@/store/toastStore'
import { cn } from '@/lib/utils'

const AUDIENCES = [
  { value: 'unisex', label: 'Unisex' },
  { value: 'hombre', label: 'Hombre' },
  { value: 'mujer', label: 'Mujer' },
  { value: 'ninos', label: 'Niños' },
]
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Única', '25', '26', '27', '28', '29', '30', '32', '34']
const MAX_IMAGE = 2 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/webp', 'image/jpeg']

const slugify = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

let keySeed = 0
const newVariant = (v = {}) => ({
  key: `v${keySeed++}`,
  id: v.id ?? null,
  color_name: v.color_name ?? '',
  color_hex: v.color_hex ?? '#111111',
  size: v.size ?? 'M',
  stock: v.stock ?? 0,
})

const EMPTY = {
  name: '', slug: '', description: '', category_id: '', audience: 'unisex',
  price: '', compare_at_price: '', image_url: '', is_featured: false, is_active: true,
}

function Field({ label, htmlFor, hint, error, children, className }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-alert">{error}</p>}
    </div>
  )
}

const selectClass =
  'h-11 w-full rounded-[10px] border border-line bg-white px-3 text-sm focus-visible:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/15'

export default function AdminProductForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const navigate = useNavigate()
  const toast = useToastStore((s) => s.show)
  const refreshCatalog = useCatalogStore((s) => s.refresh)
  const fileRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [slugTouched, setSlugTouched] = useState(false)
  const [variants, setVariants] = useState([newVariant()])
  const [original, setOriginal] = useState([]) // variantes que ya existían (para saber cuáles se quitaron)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function init() {
      const cats = await supabase.from('categories').select('id, name, slug').order('sort_order')
      if (cancelled) return
      setCategories(cats.data ?? [])
      if (!editing) return setLoading(false)
      const { data, error } = await supabase.from('products').select('*, product_variants(*)').eq('id', id).maybeSingle()
      if (cancelled) return
      if (error || !data) {
        setFormError('No encontramos ese producto.')
        return setLoading(false)
      }
      setForm({
        name: data.name, slug: data.slug, description: data.description ?? '', category_id: data.category_id,
        audience: data.audience, price: String(data.price), compare_at_price: data.compare_at_price == null ? '' : String(data.compare_at_price),
        image_url: data.image_url ?? '', is_featured: data.is_featured, is_active: data.is_active,
      })
      setSlugTouched(true)
      const vs = data.product_variants.map((v) => newVariant(v))
      setVariants(vs.length ? vs : [newVariant()])
      setOriginal(data.product_variants.map((v) => v.id))
      setLoading(false)
    }
    init()
    return () => { cancelled = true }
  }, [editing, id])

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const category = categories.find((c) => c.id === form.category_id)
  const previewColor = variants[0]?.color_hex
  const kind = useMemo(() => kindFor({ name: form.name, categorySlug: category?.slug }), [form.name, category])

  function onName(e) {
    const name = e.target.value
    set({ name, ...(slugTouched ? {} : { slug: slugify(name) }) })
  }

  const updateVariant = (key, patch) => setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)))
  const removeVariant = (key) => setVariants((vs) => (vs.length > 1 ? vs.filter((v) => v.key !== key) : vs))

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setErrors((er) => ({ ...er, image: undefined }))
    if (!IMAGE_TYPES.includes(file.type)) return setErrors((er) => ({ ...er, image: 'Usa una imagen PNG, WebP o JPG.' }))
    if (file.size > MAX_IMAGE) return setErrors((er) => ({ ...er, image: 'La imagen pesa más de 2 MB. Comprímela e inténtalo de nuevo.' }))
    setUploading(true)
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `productos/${slugify(form.slug || form.name || 'producto')}-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('catalog').upload(path, file, { contentType: file.type, upsert: false })
    setUploading(false)
    if (error) return setErrors((er) => ({ ...er, image: staffErrorMessage(error) }))
    set({ image_url: supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl })
  }

  function validate() {
    const er = {}
    if (!form.name.trim()) er.name = 'Escribe el nombre del producto.'
    if (!form.slug.trim()) er.slug = 'La URL no puede quedar vacía.'
    if (!form.category_id) er.category_id = 'Elige una categoría.'
    const price = Number(form.price)
    if (form.price === '' || !(price >= 0)) er.price = 'Escribe un precio válido.'
    if (form.compare_at_price !== '' && !(Number(form.compare_at_price) > price)) er.compare_at_price = 'Debe ser mayor que el precio actual.'
    const seen = new Set()
    const vErr = {}
    variants.forEach((v) => {
      const k = `${v.color_name.trim().toLowerCase()}|${String(v.size).trim().toLowerCase()}`
      if (!v.color_name.trim()) vErr[v.key] = 'Falta el nombre del color.'
      else if (!String(v.size).trim()) vErr[v.key] = 'Falta la talla.'
      else if (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0) vErr[v.key] = 'El stock debe ser un número entero, 0 o más.'
      else if (seen.has(k)) vErr[v.key] = 'Ya hay otra variante con ese color y talla.'
      seen.add(k)
    })
    if (Object.keys(vErr).length) er.variants = vErr
    setErrors(er)
    return Object.keys(er).length === 0
  }

  async function onSubmit(e) {
    e.preventDefault()
    setFormError('')
    if (!validate()) return setFormError('Revisa los campos marcados.')
    setSaving(true)

    const product = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      description: form.description.trim() || null,
      category_id: form.category_id,
      audience: form.audience,
      price: Number(form.price),
      compare_at_price: form.compare_at_price === '' ? null : Number(form.compare_at_price),
      image_url: form.image_url.trim() || null,
      is_featured: form.is_featured,
      is_active: form.is_active,
      updated_at: new Date().toISOString(),
    }
    const toRow = (v, productId) => ({
      product_id: productId,
      color_name: v.color_name.trim(),
      color_hex: v.color_hex,
      size: String(v.size).trim(),
      stock: Number(v.stock),
    })

    try {
      if (!editing) {
        const { data, error } = await supabase.from('products').insert(product).select('id').single()
        if (error) throw error
        const { error: vErr } = await supabase.from('product_variants').insert(variants.map((v) => toRow(v, data.id)))
        if (vErr) {
          await supabase.from('products').delete().eq('id', data.id) // no dejar un producto sin variantes
          throw vErr
        }
      } else {
        const { error } = await supabase.from('products').update(product).eq('id', id)
        if (error) throw error
        const keep = new Set(variants.filter((v) => v.id).map((v) => v.id))
        const removed = original.filter((vid) => !keep.has(vid))
        if (removed.length) {
          const { error: dErr } = await supabase.from('product_variants').delete().in('id', removed)
          if (dErr) throw dErr
        }
        for (const v of variants.filter((x) => x.id)) {
          const { error: uErr } = await supabase.from('product_variants').update(toRow(v, id)).eq('id', v.id)
          if (uErr) throw uErr
        }
        const added = variants.filter((v) => !v.id)
        if (added.length) {
          const { error: iErr } = await supabase.from('product_variants').insert(added.map((v) => toRow(v, id)))
          if (iErr) throw iErr
        }
      }
    } catch (err) {
      setSaving(false)
      return setFormError(staffErrorMessage(err))
    }

    toast(editing ? 'Producto actualizado' : 'Producto creado')
    refreshCatalog()
    navigate('/admin')
  }

  if (loading) return <div aria-busy="true" className="h-96 animate-pulse rounded-[18px] bg-stone" />

  return (
    <section aria-labelledby="titulo-producto" className="mx-auto max-w-[1040px] pb-10">
      <StaffNav />
      <Link to="/admin" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Productos
      </Link>
      <h1 id="titulo-producto" className="mt-3 text-[32px] font-bold leading-tight">{editing ? 'Editar producto' : 'Nuevo producto'}</h1>

      <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <div className="grid gap-4 rounded-[18px] bg-card p-5 ring-1 ring-line sm:grid-cols-2">
            <Field label="Nombre" htmlFor="p-nombre" error={errors.name} className="sm:col-span-2">
              <Input id="p-nombre" value={form.name} onChange={onName} placeholder="Sudadera Oversize" aria-invalid={!!errors.name} />
            </Field>
            <Field label="URL del producto (slug)" htmlFor="p-slug" error={errors.slug} hint="Se genera con el nombre; debe ser única." className="sm:col-span-2">
              <Input id="p-slug" value={form.slug} onChange={(e) => { setSlugTouched(true); set({ slug: slugify(e.target.value) }) }} aria-invalid={!!errors.slug} />
            </Field>
            <Field label="Descripción" htmlFor="p-desc" className="sm:col-span-2">
              <textarea
                id="p-desc"
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                rows={3}
                className="w-full rounded-[10px] border border-line bg-white px-4 py-3 text-sm focus-visible:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/15"
              />
            </Field>
            <Field label="Categoría" htmlFor="p-cat" error={errors.category_id}>
              <select id="p-cat" value={form.category_id} onChange={(e) => set({ category_id: e.target.value })} className={selectClass} aria-invalid={!!errors.category_id}>
                <option value="">Elige una categoría</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Para" htmlFor="p-aud">
              <select id="p-aud" value={form.audience} onChange={(e) => set({ audience: e.target.value })} className={selectClass}>
                {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </Field>
            <Field label="Precio (MXN)" htmlFor="p-precio" error={errors.price}>
              <Input id="p-precio" type="number" min="0" step="0.01" inputMode="decimal" value={form.price} onChange={(e) => set({ price: e.target.value })} aria-invalid={!!errors.price} />
            </Field>
            <Field label="Precio anterior (opcional)" htmlFor="p-antes" error={errors.compare_at_price} hint="Si lo llenas, se muestra tachado como oferta.">
              <Input id="p-antes" type="number" min="0" step="0.01" inputMode="decimal" value={form.compare_at_price} onChange={(e) => set({ compare_at_price: e.target.value })} aria-invalid={!!errors.compare_at_price} />
            </Field>
          </div>

          <div className="rounded-[18px] bg-card p-5 ring-1 ring-line">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Variantes y stock</h2>
                <p className="text-sm text-muted">Una fila por cada combinación de color y talla.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setVariants((vs) => [...vs, newVariant({ color_hex: vs.at(-1)?.color_hex })])}>
                <Plus className="size-4" aria-hidden />Agregar
              </Button>
            </div>
            <datalist id="tallas">{SIZES.map((s) => <option key={s} value={s} />)}</datalist>
            <ul className="mt-4 space-y-3">
              {variants.map((v, i) => (
                <li key={v.key}>
                  <div className="grid grid-cols-[auto_1fr_90px_90px_auto] items-end gap-2 max-sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${v.key}-hex`} className="mb-1.5 block text-xs font-medium text-muted">Color</label>
                      <input id={`${v.key}-hex`} type="color" value={v.color_hex} onChange={(e) => updateVariant(v.key, { color_hex: e.target.value })} className="h-11 w-12 cursor-pointer rounded-[10px] border border-line bg-white p-1" aria-label={`Color de la variante ${i + 1}`} />
                    </div>
                    <div>
                      <label htmlFor={`${v.key}-name`} className="mb-1.5 block text-xs font-medium text-muted">Nombre del color</label>
                      <Input id={`${v.key}-name`} value={v.color_name} onChange={(e) => updateVariant(v.key, { color_name: e.target.value })} placeholder="Negro" />
                    </div>
                    <div>
                      <label htmlFor={`${v.key}-size`} className="mb-1.5 block text-xs font-medium text-muted">Talla</label>
                      <Input id={`${v.key}-size`} list="tallas" value={v.size} onChange={(e) => updateVariant(v.key, { size: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor={`${v.key}-stock`} className="mb-1.5 block text-xs font-medium text-muted">Stock</label>
                      <Input id={`${v.key}-stock`} type="number" min="0" step="1" inputMode="numeric" value={v.stock} onChange={(e) => updateVariant(v.key, { stock: e.target.value })} />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeVariant(v.key)}
                      disabled={variants.length === 1}
                      aria-label={`Quitar variante ${i + 1}`}
                      className="grid size-11 place-items-center rounded-[10px] text-muted hover:bg-stone hover:text-alert disabled:opacity-40"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                  {errors.variants?.[v.key] && <p className="mt-1 text-xs text-alert">{errors.variants[v.key]}</p>}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="h-fit space-y-6">
          <div className="rounded-[18px] bg-card p-5 ring-1 ring-line">
            <h2 className="text-lg font-bold">Imagen</h2>
            <div className="mt-3 grid aspect-[4/5] place-items-center overflow-hidden rounded-[14px] bg-stone p-4">
              {form.image_url
                ? <img src={form.image_url} alt="Vista previa del producto" className="size-full object-contain" />
                : <Garment kind={kind} color={previewColor} className="h-auto w-3/4" />}
            </div>
            {!form.image_url && <p className="mt-2 text-xs text-muted">Sin imagen: la tienda muestra esta ilustración.</p>}
            <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} onChange={onFile} className="sr-only" id="p-imagen" aria-label="Subir imagen del producto" />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                <ImagePlus className="size-4" aria-hidden />{uploading ? 'Subiendo…' : form.image_url ? 'Cambiar' : 'Subir imagen'}
              </Button>
              {form.image_url && <Button type="button" variant="ghost" size="sm" onClick={() => set({ image_url: '' })}>Quitar</Button>}
            </div>
            <p className="mt-2 text-xs text-muted">PNG, WebP o JPG, máximo 2 MB. Recomendado 1200 × 1500 px.</p>
            {errors.image && <p role="alert" className="mt-2 text-xs text-alert">{errors.image}</p>}
          </div>

          <div className="space-y-3 rounded-[18px] bg-card p-5 ring-1 ring-line">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={form.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="mt-0.5 size-4 accent-ink" />
              <span><strong className="block">Visible en la tienda</strong><span className="text-muted">Si lo apagas, los clientes ya no lo ven.</span></span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={form.is_featured} onChange={(e) => set({ is_featured: e.target.checked })} className="mt-0.5 size-4 accent-ink" />
              <span><strong className="block">Destacado</strong><span className="text-muted">Aparece en el inicio.</span></span>
            </label>
          </div>

          {formError && (
            <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-cancel-bg px-4 py-3 text-sm text-cancel">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{formError}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" size="lg" className={cn('flex-1')} disabled={saving || uploading}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear producto'}
            </Button>
            <Button asChild variant="outline" size="lg"><Link to="/admin">Cancelar</Link></Button>
          </div>
        </aside>
      </form>
    </section>
  )
}
