import { BRAZILIAN_UFS, isValidPhone, isValidTaxId } from "@/lib/validation";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json, Tables } from "@/integrations/supabase/types";

export type CustomerProfile = Tables<"customer_profiles">;
export type CustomerAddress = Tables<"customer_addresses">;
export type CustomerOrder = Tables<"orders">;
export type CustomerOrderItem = Tables<"order_items">;

export type CustomerAddressForm = Pick<
  CustomerAddress,
  | "label"
  | "recipient_name"
  | "recipient_phone"
  | "postal_code"
  | "street"
  | "number"
  | "complement"
  | "neighborhood"
  | "city"
  | "state"
  | "is_default"
> & { id?: string };

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw error ?? new Error("Entre para acessar sua conta.");
  return data.user.id;
}

export async function loadCustomerProfile(): Promise<CustomerProfile> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("customer_profiles")
    .select("*")
    .eq("id", userId)
    .single();
  if (error) throw error;
  return data;
}

export async function updateCustomerProfile(values: {
  fullName: string;
  phone: string;
  taxId: string;
}): Promise<void> {
  if (!values.fullName.trim()) throw new Error("Informe o nome completo.");
  if (values.phone && !isValidPhone(values.phone)) throw new Error("Informe um telefone válido com DDD.");
  if (values.taxId && !isValidTaxId(values.taxId)) throw new Error("Informe um CPF ou CNPJ válido.");
  const userId = await requireUserId();
  const { error } = await supabase
    .from("customer_profiles")
    .update({
      full_name: values.fullName.trim() || null,
      phone: values.phone.replace(/\D/g, "") || null,
      tax_id: values.taxId.replace(/\D/g, "") || null,
    })
    .eq("id", userId);
  if (error) throw error;
}

export async function loadCustomerAddresses(): Promise<CustomerAddress[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("customer_addresses")
    .select("*")
    .eq("customer_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function saveCustomerAddress(values: CustomerAddressForm): Promise<void> {
  if ([values.label, values.recipient_name, values.street, values.number, values.neighborhood, values.city].some(value => !value.trim())) throw new Error("Preencha todos os campos obrigatórios do endereço.");
  if (!BRAZILIAN_UFS.includes(values.state.trim().toUpperCase())) throw new Error("Selecione uma UF válida.");
  if (!isValidPhone(values.recipient_phone ?? "")) throw new Error("Informe um telefone válido com DDD para o destinatário.");
  if (!/^\d{5}-?\d{3}$/.test(values.postal_code.trim())) throw new Error("Informe um CEP válido.");
  const userId = await requireUserId();
  const { count, error: countError } = await supabase
    .from("customer_addresses")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", userId);
  if (countError) throw countError;

  const shouldBeDefault = values.is_default || count === 0;
  if (shouldBeDefault) {
    const { error } = await supabase
      .from("customer_addresses")
      .update({ is_default: false })
      .eq("customer_id", userId);
    if (error) throw error;
  }

  const payload = {
    customer_id: userId,
    label: values.label.trim() || "Principal",
    recipient_name: values.recipient_name.trim(),
    recipient_phone: values.recipient_phone?.replace(/\D/g, "") || null,
    postal_code: values.postal_code.replace(/\D/g, ""),
    street: values.street.trim(),
    number: values.number.trim(),
    complement: values.complement?.trim() || null,
    neighborhood: values.neighborhood.trim(),
    city: values.city.trim(),
    state: values.state.trim().toUpperCase(),
    is_default: shouldBeDefault,
  };

  const query = values.id
    ? supabase.from("customer_addresses").update(payload).eq("id", values.id).eq("customer_id", userId)
    : supabase.from("customer_addresses").insert(payload);
  const { error } = await query;
  if (error) throw error;
}

export async function deleteCustomerAddress(address: CustomerAddress): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from("customer_addresses")
    .delete()
    .eq("id", address.id)
    .eq("customer_id", userId);
  if (error) throw error;

  if (address.is_default) {
    const { data: replacement, error: readError } = await supabase
      .from("customer_addresses")
      .select("id")
      .eq("customer_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (readError) throw readError;
    if (replacement) {
      const { error: updateError } = await supabase
        .from("customer_addresses")
        .update({ is_default: true })
        .eq("id", replacement.id)
        .eq("customer_id", userId);
      if (updateError) throw updateError;
    }
  }
}

export type CustomerShipment = Database["public"]["Functions"]["customer_shipments"]["Returns"][number];
// shipments null: a consulta das remessas falhou (o pedido aparece com o status do pagamento)
export type OrderWithShipments = CustomerOrder & { shipments: CustomerShipment[] | null };

export async function loadCustomerShipments(orderId?: string): Promise<CustomerShipment[]> {
  const shipments: CustomerShipment[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.rpc("customer_shipments", { target_order: orderId })
      .range(start, start + pageSize - 1);
    if (error) throw error;
    shipments.push(...data);
    if (data.length < pageSize) return shipments;
  }
}

export async function loadCustomerOrders(): Promise<OrderWithShipments[]> {
  const userId = await requireUserId();
  const [orders, shipments] = await Promise.all([
    supabase.from("orders").select("*").eq("customer_id", userId).order("created_at", { ascending: false }),
    loadCustomerShipments().catch(() => null),
  ]);
  if (orders.error) throw orders.error;
  if (!shipments) return orders.data.map(order => ({ ...order, shipments: null }));
  const byOrder = new Map<string, CustomerShipment[]>();
  for (const shipment of shipments) {
    const group = byOrder.get(shipment.order_id) ?? [];
    group.push(shipment);
    byOrder.set(shipment.order_id, group);
  }
  return orders.data.map(order => ({ ...order, shipments: byOrder.get(order.id) ?? [] }));
}

// O rastreio do Melhor Envio grava as datas sem mudar o status; a marcação manual muda os dois
function progress(s: CustomerShipment): "cancelled" | "delivered" | "shipped" | "preparing" {
  if (s.status === "cancelled") return "cancelled";
  if (s.status === "delivered" || s.delivered_at) return "delivered";
  if (s.status === "shipped" || s.shipped_at) return "shipped";
  return "preparing";
}

export function deliverySummary(shipments: CustomerShipment[]): string {
  if (!shipments.length) return "Preparando envio";
  if (shipments.every(s => progress(s) === "cancelled")) return "Cancelado";
  const delivered = shipments.every(s => progress(s) === "delivered");
  const dispatched = shipments.filter(s => progress(s) === "shipped" || progress(s) === "delivered");
  if (dispatched.length === shipments.length) {
    const dates = shipments.map(s => delivered ? s.delivered_at : s.shipped_at);
    const label = delivered ? "Entregue" : "Enviado";
    if (dates.some(date => !date)) return label;
    const latest = Math.max(...dates.map(date => Date.parse(date!)));
    return label + " em " + new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(latest);
  }
  if (dispatched.length) return "Parcialmente enviado";
  if (shipments.some(s => progress(s) === "cancelled")) return "Parcialmente cancelado";
  return "Preparando envio";
}

export async function loadCustomerOrder(orderId: string): Promise<{
  order: CustomerOrder;
  items: CustomerOrderItem[];
}> {
  const userId = await requireUserId();
  const [{ data: order, error: orderError }, { data: items, error: itemsError }] = await Promise.all([
    supabase.from("orders").select("*").eq("id", orderId).eq("customer_id", userId).maybeSingle(),
    supabase.from("order_items").select("*").eq("order_id", orderId).order("created_at"),
  ]);
  if (orderError) throw orderError;
  if (!order) throw new Error("Pedido não encontrado.");
  if (itemsError) throw itemsError;
  return { order, items: items ?? [] };
}

export function jsonObject(value: Json): Record<string, Json | undefined> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export const ORDER_STATUS_LABELS: Record<CustomerOrder["status"], string> = {
  draft: "Rascunho",
  awaiting_payment: "Aguardando pagamento",
  paid: "Pago",
  payment_failed: "Pagamento não aprovado",
  expired: "Expirado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};

export function orderStatusVariant(status: CustomerOrder["status"]): "default" | "secondary" | "destructive" | "outline" {
  if (status === "paid") return "default";
  if (status === "payment_failed" || status === "cancelled") return "destructive";
  if (status === "awaiting_payment") return "secondary";
  return "outline";
}

export function formatCents(value: number): string {
  return (value / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(value));
}
