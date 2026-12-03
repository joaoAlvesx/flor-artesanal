import { recordAccess } from "../_shared/access-log.ts";
import { corsHeaders, errorResponse, jsonResponse } from "../_shared/http.ts";
import { createAdminClient, requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (request) => {
  const cors = corsHeaders(request);
  if (!cors) return errorResponse("ORIGIN_NOT_ALLOWED", "Origem não autorizada.", 403);
  const headers = { ...cors, "Cache-Control": "no-store" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return errorResponse("METHOD_NOT_ALLOWED", "Método não permitido.", 405, headers);

  const user = await requireAuthenticatedUser(request).catch(() => null);
  if (!user) return errorResponse("UNAUTHORIZED", "Entre novamente para continuar.", 401, headers);
  const body = await request.json().catch(() => null);
  if (body?.action !== "delete" && body?.action !== "export") {
    return errorResponse("INVALID_ACTION", "Escolha exportar os dados ou excluir a conta.", 400, headers);
  }

  try {
    const admin = createAdminClient();
    const args = { target_customer_id: user.id };
    if (body.action === "export") {
      const { data, error } = await admin.rpc("export_customer_data", args);
      if (error?.message === "EXPORT_LIMIT") return errorResponse("EXPORT_LIMIT", "Você pode exportar os dados até três vezes por hora. Tente mais tarde.", 429, headers);
      if (error) throw error;
      await recordAccess(admin, request, user.id, "account_export");
      return jsonResponse(data, 200, headers);
    }
    if (!user.email || typeof body.confirmEmail !== "string" || body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      return errorResponse("EMAIL_MISMATCH", "Digite o e-mail da sua conta para confirmar.", 400, headers);
    }
    await recordAccess(admin, request, user.id, "account_delete");
    const { error } = await admin.rpc("anonymize_customer", args);
    if (error?.message === "CHECKOUT_IN_PROGRESS") {
      return errorResponse("CHECKOUT_IN_PROGRESS", "Você tem um pedido aguardando pagamento. Conclua o pagamento ou aguarde o encerramento do pedido.", 409, headers);
    }
    if (error) throw error;
    // O perfil anonimizado já bloqueia novos uploads. Remova também fotos de uploads interrompidos.
    // Limite de voltas: se o Storage não apagar, falha com erro em vez de girar até estourar o tempo
    for (let round = 0; ; round++) {
      const { data: files, error: listError } = await admin.rpc("customer_review_files", args);
      if (listError) throw listError;
      if (!files.length) break;
      if (round === 50) throw new Error("REVIEW_PHOTOS_NOT_REMOVED");
      const { error: storageError } = await admin.storage.from("review-images").remove(
        files.map((file: { path: string }) => file.path),
      );
      if (storageError) throw storageError;
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError && deleteError.code !== "user_not_found") throw deleteError;
    return jsonResponse({ deleted: true }, 200, headers);
  } catch {
    return errorResponse("ACCOUNT_REQUEST_FAILED", "Não foi possível concluir a solicitação. Tente novamente.", 500, headers);
  }
});
