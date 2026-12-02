// Valida o PC-21 (aceite dos Termos de Uso e da Política de Privacidade).
// Rode depois de npm run local:setup, com as Edge Functions servidas (supabase functions serve).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = "TesteLocal123!";
const LEGAL_VERSION = readFileSync("supabase/functions/_shared/legal-version.ts", "utf8").match(/LEGAL_VERSION = "([^"]+)"/)[1];
const PREVIOUS_VERSION = new Date(Date.parse(LEGAL_VERSION) - 86400000).toISOString().slice(0, 10);
const failures = [];

// Não para no primeiro erro: cada regra aparece como ✓ ou ✗.
function assert(condition, message) {
  if (!condition) failures.push(message);
  console.log(`${condition ? "✓" : "✗"} ${message}`);
}

function localStatus() {
  const output = execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const status = JSON.parse(output);
  if (!status.API_URL?.startsWith("http://127.0.0.1:")) throw new Error("validação limitada ao Supabase local");
  return status;
}

async function checkout(apiUrl, key, token) {
  const response = await fetch(`${apiUrl}/functions/v1/checkout-session`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${token}`, "content-type": "application/json", origin: "http://127.0.0.1:8080" },
    // Corpo válido no formato: o aceite é conferido antes de carregar endereço e cotação.
    body: JSON.stringify({ quoteSessionId: randomUUID(), addressId: randomUUID(), idempotencyKey: randomUUID(), selections: [] }),
  });
  return { status: response.status, code: (await response.json().catch(() => ({})))?.error?.code };
}

async function consentDocuments(client, userId, version) {
  const { data, error } = await client.from("consent_records").select("document, source").eq("user_id", userId).eq("version", version);
  if (error) return { error, documents: [] };
  return { documents: data.map(({ document }) => document).sort(), sources: data.map(({ source }) => source) };
}

async function main() {
  const status = localStatus();
  const publicKey = status.PUBLISHABLE_KEY || status.ANON_KEY;
  const serviceKey = status.SECRET_KEY || status.SERVICE_ROLE_KEY;
  const service = createClient(status.API_URL, serviceKey, { auth: { persistSession: false } });
  const created = [];

  try {
    // 1. Cadastro por e-mail com terms_version.
    const signupClient = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
    const signupEmail = `aceite-signup-${randomUUID()}@local.test`;
    const { data: signup, error: signupError } = await signupClient.auth.signUp({
      email: signupEmail,
      password: PASSWORD,
      options: { data: { full_name: "Aceite Cadastro", terms_version: LEGAL_VERSION } },
    });
    if (signupError || !signup.user) throw signupError ?? new Error("signUp não criou o usuário");
    created.push(signup.user.id);
    // O cadastro local pode exigir confirmação de e-mail (sem sessão); o registro é lido pelo service_role.
    const signupConsent = await consentDocuments(service, signup.user.id, LEGAL_VERSION);
    assert(
      signupConsent.documents.join(",") === "privacy,terms" && signupConsent.sources.every((source) => source === "signup"),
      "cadastro com terms_version registra Termos e Política (source signup)",
    );

    // 2. Conta sem aceite (como Google ou conta antiga) é barrada no checkout.
    const legacyEmail = `aceite-legacy-${randomUUID()}@local.test`;
    const { data: legacyUser, error: legacyError } = await service.auth.admin.createUser({
      email: legacyEmail,
      password: PASSWORD,
      email_confirm: true,
    });
    if (legacyError || !legacyUser.user) throw legacyError ?? new Error("admin API não criou o usuário");
    created.push(legacyUser.user.id);
    const legacyClient = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
    const { data: legacySession, error: legacySignInError } = await legacyClient.auth.signInWithPassword({ email: legacyEmail, password: PASSWORD });
    if (legacySignInError) throw legacySignInError;
    const legacyConsent = await consentDocuments(legacyClient, legacyUser.user.id, LEGAL_VERSION);
    assert(!legacyConsent.error && legacyConsent.documents.length === 0, "conta criada sem terms_version não tem registro de aceite");
    const blocked = await checkout(status.API_URL, publicKey, legacySession.session.access_token);
    assert(blocked.status === 409 && blocked.code === "TERMS_NOT_ACCEPTED", `checkout-session recusa conta sem aceite com 409 TERMS_NOT_ACCEPTED (${blocked.status} ${blocked.code})`);

    // 3. RPC grava, é idempotente e o cliente não escreve direto na tabela.
    const { error: directInsertError } = await legacyClient.from("consent_records").insert({
      user_id: legacyUser.user.id,
      document: "terms",
      version: LEGAL_VERSION,
      source: "post_login",
    });
    assert(Boolean(directInsertError), "cliente não insere direto em consent_records");
    const { error: acceptError } = await legacyClient.rpc("accept_legal_documents", { target_version: LEGAL_VERSION });
    const { error: repeatError } = await legacyClient.rpc("accept_legal_documents", { target_version: LEGAL_VERSION });
    const accepted = await consentDocuments(legacyClient, legacyUser.user.id, LEGAL_VERSION);
    assert(
      !acceptError && !repeatError && accepted.documents.join(",") === "privacy,terms"
        && accepted.sources.every((source) => source === "post_login"),
      "accept_legal_documents grava os dois documentos e repetir não duplica",
    );
    const allowed = await checkout(status.API_URL, publicKey, legacySession.session.access_token);
    assert(allowed.code !== "TERMS_NOT_ACCEPTED", `depois do aceite o checkout segue para as próximas validações (${allowed.status} ${allowed.code})`);
    const { error: badVersionError } = await legacyClient.rpc("accept_legal_documents", { target_version: "qualquer" });
    assert(Boolean(badVersionError), "versão em formato inválido é recusada");
    const anonymous = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
    const { error: anonymousRpcError } = await anonymous.rpc("accept_legal_documents", { target_version: LEGAL_VERSION });
    assert(Boolean(anonymousRpcError), "visitante não chama accept_legal_documents");

    // 4. Ninguém lê o aceite de outra pessoa.
    const otherClient = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
    await otherClient.auth.signInWithPassword({ email: "cliente@local.test", password: PASSWORD });
    const { data: foreign } = await otherClient.from("consent_records").select("id").eq("user_id", legacyUser.user.id);
    const { data: own } = await otherClient.from("consent_records").select("id");
    assert(
      (foreign ?? []).length === 0 && (own ?? []).length === 2,
      "outro usuário não lê os registros de aceite de ninguém (só os 2 próprios)",
    );
    const { data: anonymousRows } = await anonymous.from("consent_records").select("id");
    assert((anonymousRows ?? []).length === 0, "visitante não lê consent_records");

    // 5. Duas versões já publicadas têm registros independentes.
    const beforePrevious = await consentDocuments(legacyClient, legacyUser.user.id, PREVIOUS_VERSION);
    await legacyClient.rpc("accept_legal_documents", { target_version: PREVIOUS_VERSION });
    const afterPrevious = await consentDocuments(legacyClient, legacyUser.user.id, PREVIOUS_VERSION);
    const keptCurrent = await consentDocuments(legacyClient, legacyUser.user.id, LEGAL_VERSION);
    assert(
      beforePrevious.documents.length === 0 && afterPrevious.documents.join(",") === "privacy,terms" && keptCurrent.documents.length === 2,
      "aceite vale por versão: cada versão publicada tem o próprio registro",
    );
  } finally {
    for (const userId of created) await service.auth.admin.deleteUser(userId);
  }

  // Exclusão da conta apaga o histórico de aceite (on delete cascade).
  if (created.length) {
    const { data: orphans } = await service.from("consent_records").select("id").in("user_id", created);
    assert((orphans ?? []).length === 0, "excluir a conta apaga os registros de aceite");
  }

  if (failures.length) throw new Error(`${failures.length} verificação(ões) de aceite falharam.`);
  console.log("Validação de aceite concluída.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
