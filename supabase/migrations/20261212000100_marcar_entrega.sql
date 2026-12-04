-- Painel "Pedidos": o super admin (todos) e o produtor (os dele) marcam envios de pedidos pagos como
-- enviados e entregues. Nada no sistema fazia isso: o rastreio do Melhor Envio grava delivered_at mas não
-- o status, e nenhuma tela ou rotina o chama. A avaliação de produtos exige status 'delivered'.

-- Lista só o necessário para despachar; produtores não leem a tabela de pedidos diretamente.
create function public.list_fulfillment_shipments()
returns table(
  shipment_id uuid,
  order_number bigint,
  paid_at timestamptz,
  status public.shipment_status,
  shipped_at timestamptz,
  delivered_at timestamptz,
  producer_name text,
  recipient_name text,
  destination text,
  items jsonb
)
language sql stable security definer set search_path = '' as $$
  select s.id, o.order_number, o.paid_at, s.status, s.shipped_at, s.delivered_at, p.name,
    s.destination_address_snapshot ->> 'recipient_name',
    concat_ws(' - ', s.destination_address_snapshot ->> 'city', s.destination_address_snapshot ->> 'state'),
    coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name, 'quantity', i.quantity) order by i.created_at, i.id)
      from public.order_items i where i.order_id = s.order_id and i.producer_id = s.producer_id), '[]')
  from public.shipments s
  join public.orders o on o.id = s.order_id
  join public.producers p on p.id = s.producer_id
  where o.status = 'paid'
    and (public.has_role('super_admin') or public.can_manage_producer(s.producer_id))
  order by (s.status = 'delivered'), o.paid_at desc nulls last, s.id
  -- shortcut: os 200 mais recentes, sem paginação; paginar quando houver mais pedidos em aberto que isso
  limit 200
$$;
revoke all on function public.list_fulfillment_shipments() from public, anon;
grant execute on function public.list_fulfillment_shipments() to authenticated;

create function public.set_shipment_status(target_shipment uuid, next_status public.shipment_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  shipment public.shipments;
  target_order uuid;
begin
  if next_status not in ('shipped', 'delivered') then
    raise exception 'INVALID_SHIPMENT_STATUS';
  end if;
  select order_id into target_order from public.shipments where id = target_shipment;
  -- Mesma ordem de trava do estorno (pedido, depois remessa): um estorno simultâneo ou vê a remessa já
  -- entregue (e gera o alerta de devolução) ou faz esta marcação falhar com o pedido não pago.
  perform 1 from public.orders where id = target_order and status = 'paid' for update;
  if not found then
    -- Sem revelar a remessa a quem não a gerencia
    if target_order is null or not exists (select 1 from public.shipments s where s.id = target_shipment
        and (public.has_role('super_admin') or public.can_manage_producer(s.producer_id))) then
      raise exception 'SHIPMENT_NOT_FOUND';
    end if;
    raise exception 'ORDER_NOT_PAID';
  end if;
  select * into shipment from public.shipments where id = target_shipment for update;
  if not found or not (public.has_role('super_admin') or public.can_manage_producer(shipment.producer_id)) then
    raise exception 'SHIPMENT_NOT_FOUND';
  end if;
  -- Só avança: entregue é final; enviado não volta a enviado; cancelado não muda
  if shipment.status in ('delivered', 'cancelled') or shipment.status = next_status then
    raise exception 'INVALID_SHIPMENT_TRANSITION';
  end if;

  update public.shipments set
    status = next_status,
    shipped_at = coalesce(shipped_at, now()),
    delivered_at = case when next_status = 'delivered' then coalesce(delivered_at, now()) else delivered_at end
  where id = target_shipment;

  insert into public.order_events(order_id, event_type, actor_type, actor_id, payload)
  values (shipment.order_id, 'shipment_marked_' || next_status, 'user', auth.uid(),
    jsonb_build_object('shipment_id', shipment.id, 'previous_status', shipment.status));
end;
$$;
revoke all on function public.set_shipment_status(uuid, public.shipment_status) from public, anon;
grant execute on function public.set_shipment_status(uuid, public.shipment_status) to authenticated;

-- Enviado e entregue não voltam atrás por nenhuma rotina (ex.: a impressão de etiqueta do fulfillment-worker
-- grava label_created, e uma falha de rastreio grava label_error, só pelo id da remessa). Entregue só muda
-- para cancelado; enviado só avança para entregue ou cancelado.
create function public.keep_shipment_progress() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.status = 'delivered' and new.status not in ('delivered', 'cancelled'))
    or (old.status = 'shipped' and new.status not in ('shipped', 'delivered', 'cancelled')) then
    new.status := old.status;
    new.label_error := old.label_error;
  end if;
  return new;
end;
$$;
create trigger keep_shipment_progress before update of status on public.shipments
  for each row execute function public.keep_shipment_progress();
