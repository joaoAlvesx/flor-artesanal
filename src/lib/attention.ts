import { supabase } from "@/integrations/supabase/client";

async function allPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  const size = 100;
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

export async function loadAttention() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [refunds, events] = await Promise.all([
    allPages((from, to) => supabase.from("refunds")
      .select("id, amount_cents, reason, status, created_at, orders(order_number), payment_attempts(provider_order_id, provider_payment_id)")
      .in("status", ["pending", "error"]).order("created_at", { ascending: false }).order("id").range(from, to)),
    allPages((from, to) => supabase.from("order_events")
      .select("id, event_type, created_at, orders(order_number)")
      .eq("payload->>requires_admin_attention", "true").gte("created_at", since)
      .order("created_at", { ascending: false }).order("id").range(from, to)),
  ]);
  return { refunds, events };
}
