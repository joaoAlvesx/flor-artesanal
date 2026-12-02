import { recordAccess } from "../_shared/access-log.ts";
import { corsHeaders, errorResponse } from "../_shared/http.ts";
import { createAdminClient, requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (!headers) return errorResponse("ORIGIN_NOT_ALLOWED", "Origem não autorizada.", 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return errorResponse("METHOD_NOT_ALLOWED", "Método não permitido.", 405, headers);
  const user = await requireAuthenticatedUser(request).catch(() => null);
  if (!user) return errorResponse("UNAUTHORIZED", "Entre novamente para continuar.", 401, headers);

  const body = await request.json().catch(() => null);
  const event = body?.event;
  if (event !== "login" && event !== "admin_access") return errorResponse("INVALID_EVENT", "Evento inválido.", 400, headers);
  const admin = createAdminClient();
  if (event === "admin_access") {
    const { data, error } = await admin.from("user_roles").select("role")
      .eq("user_id", user.id).in("role", ["super_admin", "producer"]).limit(1);
    if (error) return errorResponse("ROLE_CHECK_FAILED", "Não foi possível verificar o acesso.", 500, headers);
    if (!data.length) return errorResponse("FORBIDDEN", "Acesso restrito.", 403, headers);
  }
  await recordAccess(admin, request, user.id, event);
  return new Response(null, { status: 204, headers });
});
