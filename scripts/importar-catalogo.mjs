// Importa produtores e produtos de produtores.csv e catalogo-produtos.csv (raiz do projeto, separados por ";"),
// com as fotos de src/assets. Usa a sessão de um super admin (access_token do navegador), nunca a chave mestra.
// Produtos com "FICTÍCIO" na observação entram pausados (visíveis, sem venda): o preço e as medidas ainda
// não são reais e o produtor ainda não tem origem de envio. Libere cada um no painel depois de conferir.
// Produtor com o mesmo nome já existente: para, a não ser com --retomar (continuar uma importação que caiu).
// Uso: node --env-file=.env scripts/importar-catalogo.mjs [--retomar]   (precisa do ImageMagick: "magick")
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const ASSETS = "src/assets/";
const BUCKET = "catalog-images";
const RESUME = process.argv.includes("--retomar");
const MAX_DOWNLOAD = 20 * 1024 * 1024;
if (!URL || !KEY) throw new Error("Rode com --env-file=.env (VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY).");

// CSV com ";" e campos entre aspas (como o Excel/LibreOffice salvam)
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ";") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((name, index) => [name.trim(), (cells[index] ?? "").trim()])));
}

export function number(value, field, product) {
  const parsed = Number(String(value).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`"${product}": ${field} inválido (${value || "vazio"}).`);
  return parsed;
}

// Fila de linhas: com a entrada redirecionada, respostas que chegam antes da pergunta não se perdem
const rl = createInterface({ input: process.stdin, terminal: false });
const lines = [];
let waiting = null;
let ended = false;
rl.on("line", (line) => (waiting ? (waiting.resolve(line), (waiting = null)) : lines.push(line)));
rl.on("close", () => { ended = true; waiting?.reject(new Error("Entrada encerrada antes da resposta.")); });
// O eco volta em qualquer saída (Ctrl+C incluído)
const echo = (on) => { if (process.stdin.isTTY) execFileSync("stty", [on ? "echo" : "-echo"], { stdio: "inherit" }); };
process.on("exit", () => echo(true));
process.on("SIGINT", () => process.exit(130));
async function ask(question, hidden = false) {
  if (hidden) echo(false);
  process.stdout.write(question);
  try {
    const line = lines.length ? lines.shift()
      : await new Promise((resolve, reject) => (ended ? reject(new Error("Entrada encerrada antes da resposta.")) : (waiting = { resolve, reject })));
    return line.trim();
  } finally {
    if (hidden) { echo(true); process.stdout.write("\n"); }
  }
}

// Imagens externas (site do produtor) baixadas e conferidas antes de gravar qualquer coisa
const downloads = new Map();
async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Não foi possível baixar ${url} (${response.status}).`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_DOWNLOAD) throw new Error(`${url} passa de 20 MB.`);
    chunks.push(chunk);
  }
  downloads.set(url, Buffer.concat(chunks));
}

// Mesmo tratamento do painel: no máximo 1800 px, WebP. Com "fundo" (logo transparente e largo, que some no
// fundo claro e é cortado no círculo): centralizado num quadrado dessa cor.
async function webp(source, fundo) {
  const input = downloads.get(source) ?? readFileSync(ASSETS + source);
  const square = fundo ? ["-resize", "1300x1300", "-background", fundo, "-gravity", "center", "-extent", "1800x1800", "-flatten"] : [];
  return execFileSync("magick", ["-", "-auto-orient", ...square, "-resize", "1800x1800>", "-strip", "-quality", "82", "webp:-"], { input, maxBuffer: 64 * 1024 * 1024 });
}

// Todas as fotos convertidas antes da primeira gravação: foto corrompida ou página HTML no lugar da imagem
// para tudo antes de criar qualquer conta
const converted = new Map();
const imageKey = (source, fundo) => `${source}\n${fundo ?? ""}`;
async function convert(source, fundo) {
  const key = imageKey(source, fundo);
  if (!converted.has(key)) {
    try { converted.set(key, await webp(source, fundo)); }
    catch { throw new Error(`Não foi possível converter a imagem ${source}.`); }
  }
}

async function upload(db, source, folder, sent, fundo) {
  const path = `${folder}/${randomUUID()}.webp`;
  sent.push(path); // antes do envio: uma resposta perdida também deixa o arquivo para trás
  const { error } = await db.storage.from(BUCKET).upload(path, converted.get(imageKey(source, fundo)), { contentType: "image/webp", upsert: false });
  if (error) throw new Error(`Falha ao enviar ${source}: ${error.message}`);
  return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// Só quando o upload falha, antes de qualquer gravação no banco; o que não sair fica listado para remoção manual
async function discard(db, sent) {
  if (!sent.length) return;
  const { error } = await db.storage.from(BUCKET).remove(sent);
  if (error) console.error(`  Aviso: não consegui apagar ${sent.join(", ")} do bucket ${BUCKET}; apague pelo painel.`);
}

async function main() {
  const producers = parseCsv(readFileSync("produtores.csv", "utf8"));
  const products = parseCsv(readFileSync("catalogo-produtos.csv", "utf8"));
  // Valida tudo antes de gravar qualquer coisa
  for (const p of products) {
    if (!producers.some((r) => r.produtor === p.produtor)) throw new Error(`"${p.produto}": produtor "${p.produtor}" não está em produtores.csv.`);
    for (const field of ["preco", "estoque", "peso_g", "altura_cm", "largura_cm", "comprimento_cm"]) number(p[field], field, p.produto);
    if (!p.fotos) throw new Error(`"${p.produto}": sem fotos.`);
  }
  for (const r of producers) {
    if (!r.email_login.includes("@")) throw new Error(`"${r.produtor}": e-mail de login vazio.`);
    if (r.logo_fundo && !/^#[0-9a-f]{6}$/i.test(r.logo_fundo)) throw new Error(`"${r.produtor}": logo_fundo deve ser uma cor como #3b1d14.`);
  }
  const sources = [...producers.map((r) => r.logo), ...products.flatMap((p) => p.fotos.split("|"))].map((s) => s.trim()).filter(Boolean);
  for (const source of new Set(sources)) if (/^https:\/\//.test(source)) await download(source);
  for (const r of producers) if (r.logo) await convert(r.logo, r.logo_fundo || undefined);
  for (const source of new Set(products.flatMap((p) => p.fotos.split("|")).map((s) => s.trim()).filter(Boolean))) await convert(source);
  const paused = products.filter((p) => /fict[ií]cio/i.test(p.observacao ?? "")).length;

  console.log(`Destino: ${URL}\n${producers.length} produtores e ${products.length} produtos (${paused} pausados por valores fictícios).`);
  if ((await ask('Digite "importar" para continuar: ')) !== "importar") return console.log("Cancelado. Nada foi gravado.");
  const token = await ask("Cole o access_token da sua sessão de admin (não aparece na tela): ", true);

  const db = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

  for (const r of producers) {
    let { data: producer, error } = await db.from("producers").select("id, image").eq("name", r.produtor).maybeSingle();
    if (error) throw error;
    if (producer) {
      // Sem --retomar, um homônimo pode ser outro cadastro: os produtos iriam para a conta de outra pessoa
      if (!RESUME) throw new Error(`Já existe um produtor "${r.produtor}". Se é de uma importação anterior que caiu, rode de novo com --retomar.`);
      console.log(`= ${r.produtor}: já existe, mantido.`);
    } else {
      // Senha aleatória com maiúscula, minúscula e número (exigência do create-producer)
      const password = `Gm${randomBytes(9).toString("base64url")}7a`;
      const bio = r.descricao ? readFileSync(ASSETS + r.descricao, "utf8").trim() : null;
      const created = await db.functions.invoke("create-producer", { body: { name: r.produtor, email: r.email_login, password, location: r.cidade || null, bio } });
      if (created.error) {
        const detail = await created.error.context?.json?.().catch(() => null);
        throw new Error(`${r.produtor}: ${detail?.message ?? created.error.message}`);
      }
      producer = created.data.producer;
      // Mostrada já: se algo falhar depois, a senha não se perde
      console.log(`+ ${r.produtor}: criado. Login ${r.email_login}, senha ${password} (anote agora; não fica salva)`);
    }
    if (r.logo && !producer.image) {
      const sent = [];
      let image;
      try {
        image = await upload(db, r.logo, `producers/${producer.id}`, sent, r.logo_fundo || undefined);
      } catch (error) {
        await discard(db, sent);
        throw error;
      }
      const { error: imageError } = await db.from("producers").update({ image }).eq("id", producer.id);
      if (imageError) {
        // Não apaga: se a gravação chegou a acontecer, o cadastro ficaria apontando para um arquivo inexistente
        console.error(`  Aviso: confira o logo de ${r.produtor} no painel; se não aparecer, apague ${sent[0]} do bucket ${BUCKET}.`);
        throw imageError;
      }
      console.log("  logo enviado.");
    }

    for (const p of products.filter((item) => item.produtor === r.produtor)) {
      const { data: existing, error: findError } = await db.from("products").select("id").eq("producer_id", producer.id).eq("name", p.produto).maybeSingle();
      if (findError) throw findError;
      if (existing) { console.log(`  = ${p.produto}: já existe.`); continue; }
      const id = randomUUID();
      const image = [];
      const sent = [];
      try {
        for (const source of p.fotos.split("|").map((s) => s.trim()).filter(Boolean)) image.push(await upload(db, source, `products/${producer.id}/${id}`, sent));
      } catch (error) {
        await discard(db, sent);
        throw error;
      }
      const { error: insertError } = await db.from("products").insert({
        id, name: p.produto, category: p.categoria, description: p.descricao || null, image, producer_id: producer.id,
        price: number(p.preco, "preco", p.produto),
        stock_quantity: Math.round(number(p.estoque, "estoque", p.produto)),
        weight_grams: Math.round(number(p.peso_g, "peso_g", p.produto)),
        height_cm: number(p.altura_cm, "altura_cm", p.produto),
        width_cm: number(p.largura_cm, "largura_cm", p.produto),
        length_cm: number(p.comprimento_cm, "comprimento_cm", p.produto),
        checkout_status: /fict[ií]cio/i.test(p.observacao ?? "") ? "paused" : "available",
      });
      if (insertError) {
        // Não apaga: se a gravação chegou a acontecer, o produto ficaria com as fotos quebradas
        console.error(`  Aviso: confira "${p.produto}" (id ${id}) no painel; se não existir, apague a pasta products/${producer.id}/${id} do bucket ${BUCKET}.`);
        throw new Error(`${p.produto}: ${insertError.message}`);
      }
      console.log(`  + ${p.produto} (${image.length} foto${image.length > 1 ? "s" : ""})`);
    }
  }

  console.log("\nPronto.");
}

main().catch((error) => { console.error(`\nErro: ${error.message}`); process.exitCode = 1; }).finally(() => rl.close());
