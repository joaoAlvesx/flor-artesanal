import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useOrderReviews(orderId: string) {
  return useQuery({
    queryKey: ["order-reviews", orderId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("reviewable_items", { target_order: orderId });
      if (error) throw error;
      if (!data.length) return [];
      const reviews = await supabase
        .from("product_reviews")
        .select("*")
        .in(
          "item_id",
          data.map((i) => i.item_id),
        );
      if (reviews.error) throw reviews.error;
      return data.map((i) => ({ ...i, review: reviews.data.find((r) => r.item_id === i.item_id) ?? null }));
    },
  });
}
