-- Flow Trade · Paneles de administrador y empaquetado
-- Ya está aplicado en el proyecto FlowTrade (migraciones "estado_pedido_empaquetado" y "roles_paneles_admin_empaque").
-- Se deja aquí como documentación y para recrear el proyecto desde cero.

-- 1) Nuevo estado de pedido (debe ir solo, antes de lo demás)
alter type public.order_status add value if not exists 'empaquetado' after 'pagado';

-- 2) Roles: cliente (por defecto), admin, empaquetado
alter table public.profiles add column if not exists role text not null default 'cliente';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('cliente','admin','empaquetado'));

create or replace function public.user_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'cliente')
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$ select public.user_role() = 'admin' $$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$ select public.user_role() in ('admin','empaquetado') $$;

-- Nadie puede cambiarse el rol desde la app; solo desde el SQL Editor de Supabase
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'ROLE_FORBIDDEN';
  end if;
  return new;
end $$;
drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role before update on public.profiles
for each row execute function public.protect_profile_role();

-- 3) Datos de envío del pedido
alter table public.orders
  add column if not exists carrier text,
  add column if not exists tracking_number text,
  add column if not exists packed_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists packed_by uuid;

-- 4) Permisos: el administrador gestiona el catálogo
create policy admin_categorias_todo on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_productos_todo on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_variantes_todo on public.product_variants for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_banners_todo on public.banners for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- El personal (admin y empaquetado) lee todos los pedidos
create policy staff_pedidos_lectura on public.orders for select to authenticated using (public.is_staff());
create policy staff_items_lectura on public.order_items for select to authenticated using (public.is_staff());

-- Imágenes del bucket "catalog": solo el administrador sube, cambia o borra
create policy catalog_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'catalog' and public.is_admin());
create policy catalog_admin_update on storage.objects for update to authenticated using (bucket_id = 'catalog' and public.is_admin()) with check (bucket_id = 'catalog' and public.is_admin());
create policy catalog_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'catalog' and public.is_admin());

-- 5) Cambio de estado con reglas (pagado → empaquetado → enviado → entregado; cancelar solo admin)
create or replace function public.staff_set_order_status(
  p_order_id uuid, p_status public.order_status, p_carrier text default null, p_tracking text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_role text := public.user_role();
begin
  if auth.uid() is null or v_role not in ('admin','empaquetado') then
    raise exception 'FORBIDDEN';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if o.status = 'pagado' and p_status = 'empaquetado' then
    update public.orders set status = 'empaquetado', packed_at = now(), packed_by = auth.uid(), updated_at = now() where id = o.id;
  elsif o.status = 'empaquetado' and p_status = 'pagado' then
    update public.orders set status = 'pagado', packed_at = null, packed_by = null, updated_at = now() where id = o.id;
  elsif o.status = 'empaquetado' and p_status = 'enviado' then
    if coalesce(trim(p_carrier), '') = '' or coalesce(trim(p_tracking), '') = '' then
      raise exception 'TRACKING_REQUIRED';
    end if;
    update public.orders set status = 'enviado', carrier = trim(p_carrier), tracking_number = trim(p_tracking), shipped_at = now(), updated_at = now() where id = o.id;
  elsif o.status = 'enviado' and p_status = 'entregado' then
    update public.orders set status = 'entregado', delivered_at = now(), updated_at = now() where id = o.id;
  elsif p_status = 'cancelado' and o.status in ('pagado','empaquetado') and v_role = 'admin' then
    update public.product_variants pv set stock = pv.stock + oi.quantity
      from public.order_items oi where oi.order_id = o.id and oi.variant_id = pv.id;
    update public.orders set status = 'cancelado', updated_at = now() where id = o.id;
  else
    raise exception 'INVALID_TRANSITION';
  end if;

  return (select to_jsonb(x) from (select id, order_number, status, carrier, tracking_number from public.orders where id = o.id) x);
end $$;
revoke all on function public.staff_set_order_status(uuid, public.order_status, text, text) from public, anon;
grant execute on function public.staff_set_order_status(uuid, public.order_status, text, text) to authenticated;

-- 6) Asignar roles (ejecutar en el SQL Editor de Supabase, cambiando el correo)
-- update public.profiles set role = 'admin'       where id = (select id from auth.users where email = 'correo-del-admin@ejemplo.com');
-- update public.profiles set role = 'empaquetado' where id = (select id from auth.users where email = 'correo-de-empaque@ejemplo.com');
