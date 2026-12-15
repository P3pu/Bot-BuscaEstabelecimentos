// Bot de prospecção no Cloudflare Workers.
//  - scheduled(): roda pelo Cron, busca empresas sem site e grava no D1,
//    respeitando um teto mensal de requisições (para não gerar cobrança).
//  - fetch(): serve o painel (protegido por senha) e a API que ele usa.

import PAINEL from "./painel.html";
import LOGIN from "./login.html";
import { VARIANTES, variantePara, mensagemPara, acompanhamentoPara } from "./mensagens.js";
import { renderPrevia, nichoPorSlug, linkPrevia, PREVIAS_PROPRIAS } from "./previa.js";

const NICHOS = [
  "barbearia", "confeitaria bolos", "restaurante", "sorveteria",
  "salão de beleza", "pet shop", "lanchonete", "padaria",
];
const BAIRROS = [
  "Tatuapé", "Mooca", "Santana", "Pinheiros", "Vila Mariana",
  "Itaquera", "Penha", "Butantã", "Lapa", "Santo Amaro",
];

const URL_PLACES = "https://places.googleapis.com/v1/places:searchText";
const CAMPOS = [
  "places.id", "places.displayName", "places.formattedAddress",
  "places.nationalPhoneNumber", "places.internationalPhoneNumber",
  "places.websiteUri", "places.rating", "places.userRatingCount",
  "places.googleMapsUri", "places.businessStatus", "nextPageToken",
].join(",");
const NAO_E_SITE = ["instagram.com", "facebook.com", "linktr.ee", "wa.me",
  "whatsapp.com", "ifood.com.br", "tiktok.com", "linkr.bio"];
const STATUS_VALIDOS = ["novo", "contatado", "respondeu", "interessado", "fechado", "sem_interesse"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mesAtual = () => new Date().toISOString().slice(0, 7);
const agora = () => new Date().toISOString();

// ---------------------------------------------------------------- schema

// Cria as tabelas na primeira execução (não precisa rodar schema.sql à mão).
// O uso inicial de 2026-11 registra as 239 requisições feitas pelo bot local,
// para o teto mensal contar o que já foi gasto antes do deploy.
let schemaPronto = false;
async function garantirSchema(env) {
  if (schemaPronto) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY, nicho TEXT NOT NULL, bairro TEXT NOT NULL, empresa TEXT NOT NULL,
      situacao INTEGER NOT NULL, link_atual TEXT NOT NULL DEFAULT '', telefone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '', nota REAL, avaliacoes INTEGER NOT NULL DEFAULT 0,
      endereco TEXT NOT NULL DEFAULT '', google_maps TEXT NOT NULL DEFAULT '',
      mensagem TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'novo', obs TEXT NOT NULL DEFAULT '', atualizado_em TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS uso (mes TEXT PRIMARY KEY, requisicoes INTEGER NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS buscas (consulta TEXT PRIMARY KEY, nicho TEXT NOT NULL,
      bairro TEXT NOT NULL, ultima_execucao TEXT, resultados INTEGER)`),
    env.DB.prepare(`INSERT OR IGNORE INTO uso (mes, requisicoes) VALUES ('2026-11', 239)`),
    // Ajustes feitos pelo painel (ex.: busca_pausada = '1').
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)`),
    // Senhas erradas por IP na página de login (bloqueio temporário contra força bruta).
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS login_falhas (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, desde TEXT NOT NULL)`),
  ]);
  // Coluna da variante da mensagem (teste A/B); ignora erro se já existir.
  try { await env.DB.prepare("ALTER TABLE leads ADD COLUMN variante TEXT").run(); } catch {}
  // Datas do primeiro contato e do acompanhamento.
  try { await env.DB.prepare("ALTER TABLE leads ADD COLUMN contatado_em TEXT").run(); } catch {}
  try { await env.DB.prepare("ALTER TABLE leads ADD COLUMN acompanhado_em TEXT").run(); } catch {}
  schemaPronto = true;
}

// Busca automática pausada pelo painel: o cron não chama a API do Google.
async function buscaPausada(env) {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE chave = 'busca_pausada'").first();
  return r?.valor === "1";
}

class LimiteAtingido extends Error {}
class BuscaPausada extends Error {}
class CotaGoogle extends Error {}

// ---------------------------------------------------------------- uso / limite

// Reserva 1 requisição no contador do mês ANTES de chamar o Google.
// Atômico: só incrementa se ainda estiver abaixo do teto.
async function reservarRequisicao(env) {
  const limite = Number(env.LIMITE_REQUISICOES_MES);
  const row = await env.DB.prepare(
    `INSERT INTO uso (mes, requisicoes) VALUES (?1, 1)
     ON CONFLICT(mes) DO UPDATE SET requisicoes = requisicoes + 1
     WHERE requisicoes < ?2
     RETURNING requisicoes`
  ).bind(mesAtual(), limite).first();
  if (!row || row.requisicoes > limite) {
    throw new LimiteAtingido(`Teto mensal de ${limite} requisições atingido`);
  }
}

// ---------------------------------------------------------------- busca

function situacaoSite(url) {
  if (!url) return 0;
  if (NAO_E_SITE.some((d) => url.toLowerCase().includes(d))) return 1;
  return null; // tem site de verdade
}

function numeroWhatsapp(telInt) {
  const n = (telInt || "").replace(/\D/g, "");
  return n.startsWith("55") && n.length === 13 ? n : "";
}

async function buscarPagina(env, texto, token) {
  // Pausa feita no painel durante a execução: nenhuma chamada nova ao Google.
  if (await buscaPausada(env)) throw new BuscaPausada();
  await reservarRequisicao(env);
  const corpo = { textQuery: texto, languageCode: "pt-BR", regionCode: "BR" };
  if (token) corpo.pageToken = token;
  const r = await fetch(URL_PLACES, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": env.GOOGLE_API_KEY,
      "X-Goog-FieldMask": CAMPOS,
    },
    body: JSON.stringify(corpo),
  });
  if (r.status === 429) throw new CotaGoogle("Cota diária do Google esgotada");
  if (!r.ok) throw new Error(`Places API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

function idDoLugar(p) {
  const cid = /cid=(\d+)/.exec(p.googleMapsUri || "");
  return cid ? cid[1] : p.id;
}

async function executarBusca(env, b, orcamento) {
  const texto = `${b.nicho} em ${b.bairro}, ${env.CIDADE}`;
  const minAval = Number(env.MIN_AVALIACOES);
  const leads = [];
  let token = null, paginas = 0, total = 0;
  do {
    if (orcamento.restante <= 0) break;
    orcamento.restante--;
    const dados = await buscarPagina(env, texto, token);
    paginas++;
    for (const p of dados.places || []) {
      total++;
      if ((p.businessStatus || "OPERATIONAL") !== "OPERATIONAL") continue;
      const sit = situacaoSite(p.websiteUri);
      if (sit === null) continue;
      const nAval = p.userRatingCount || 0;
      if (nAval < minAval) continue;
      const nome = p.displayName?.text || "";
      leads.push({
        id: idDoLugar(p), nicho: b.nicho, bairro: b.bairro, empresa: nome, situacao: sit,
        link_atual: p.websiteUri || "", telefone: p.nationalPhoneNumber || "",
        whatsapp: numeroWhatsapp(p.internationalPhoneNumber), nota: p.rating ?? null,
        avaliacoes: nAval, endereco: p.formattedAddress || "",
        google_maps: (p.googleMapsUri || "").split("&")[0],
        mensagem: "",
      });
    }
    token = dados.nextPageToken;
    if (token) await sleep(2000); // o token demora para ficar válido
  } while (token && paginas < 3);
  return { leads, total, completa: !token };
}

async function salvarLeads(env, leads) {
  if (!leads.length) return;
  const ts = agora();
  const stmt = env.DB.prepare(
    `INSERT INTO leads (id, nicho, bairro, empresa, situacao, link_atual, telefone, whatsapp,
                        nota, avaliacoes, endereco, google_maps, mensagem, criado_em)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
     ON CONFLICT(id) DO UPDATE SET
       telefone = excluded.telefone, whatsapp = excluded.whatsapp,
       nota = excluded.nota, avaliacoes = excluded.avaliacoes,
       link_atual = excluded.link_atual, situacao = excluded.situacao`
  );
  await env.DB.batch(leads.map((l) => stmt.bind(
    l.id, l.nicho, l.bairro, l.empresa, l.situacao, l.link_atual, l.telefone, l.whatsapp,
    l.nota, l.avaliacoes, l.endereco, l.google_maps, l.mensagem, ts)));
}

async function garantirFila(env) {
  const stmt = env.DB.prepare(
    "INSERT OR IGNORE INTO buscas (consulta, nicho, bairro) VALUES (?1, ?2, ?3)");
  const linhas = [];
  for (const n of NICHOS) for (const b of BAIRROS) linhas.push(stmt.bind(`${n}|${b}`, n, b));
  await env.DB.batch(linhas);
}

export async function rodarProspeccao(env) {
  const log = [];
  if (!env.GOOGLE_API_KEY) return ["GOOGLE_API_KEY não configurada; nada feito."];
  await garantirSchema(env);
  if (await buscaPausada(env)) return ["Busca pausada no painel; nenhuma requisição feita."];
  await garantirFila(env);
  const dias = Number(env.DIAS_PARA_REPETIR);
  const corte = new Date(Date.now() - dias * 864e5).toISOString();
  const { results: fila } = await env.DB.prepare(
    `SELECT consulta, nicho, bairro FROM buscas
     WHERE ultima_execucao IS NULL OR ultima_execucao < ?1
     ORDER BY ultima_execucao IS NOT NULL, ultima_execucao LIMIT 20`
  ).bind(corte).all();
  const orcamento = { restante: Number(env.LIMITE_REQUISICOES_EXECUCAO) };
  let novos = 0;
  for (const b of fila) {
    if (orcamento.restante <= 0) break;
    try {
      const r = await executarBusca(env, b, orcamento);
      if (await buscaPausada(env)) throw new BuscaPausada(); // não salva o que chegou depois da pausa
      const antes = await env.DB.prepare("SELECT COUNT(*) c FROM leads").first();
      await salvarLeads(env, r.leads);
      const depois = await env.DB.prepare("SELECT COUNT(*) c FROM leads").first();
      novos += depois.c - antes.c;
      // Só marca como feita se percorreu todas as páginas; senão tenta de novo amanhã.
      if (r.completa) {
        await env.DB.prepare("UPDATE buscas SET ultima_execucao = ?1, resultados = ?2 WHERE consulta = ?3")
          .bind(agora(), r.total, b.consulta).run();
      }
      log.push(`${b.nicho} em ${b.bairro}: ${r.leads.length} leads${r.completa ? "" : " (parcial)"}`);
    } catch (e) {
      if (e instanceof BuscaPausada) { log.push("Busca pausada no painel durante a execução; parei aqui."); break; }
      log.push(`${b.nicho} em ${b.bairro}: ${e.message}`);
      if (e instanceof LimiteAtingido || e instanceof CotaGoogle) break;
    }
  }
  const uso = await env.DB.prepare("SELECT requisicoes FROM uso WHERE mes = ?1").bind(mesAtual()).first();
  log.push(`Leads novos: ${novos}. Requisições no mês: ${uso?.requisicoes ?? 0}/${env.LIMITE_REQUISICOES_MES}`);
  return log;
}

// ---------------------------------------------------------------- painel / API

// ---------------------------------------------------------------- login / sessão

// Comparação em tempo constante (não revela quantos caracteres batem).
function igual(x, y) {
  const a = new TextEncoder().encode(x), b = new TextEncoder().encode(y);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const SESSAO_DIAS = 30;
const FALHAS_MAX = 10, FALHAS_JANELA_MIN = 15;

// Sessão = "<expira em ms>.<HMAC>" (dono) ou "<expira em ms>.demo.<HMAC>" (demonstração, só leitura).
// A chave vem da senha: trocar PAINEL_SENHA derruba todas as sessões.
async function assinar(env, dados) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("sessao:" + env.PAINEL_SENHA),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(dados)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function criarSessao(env, demo = false) {
  const exp = String(Date.now() + SESSAO_DIAS * 864e5);
  const dados = demo ? `${exp}.demo` : exp;
  return `${dados}.${await assinar(env, dados)}`;
}
function cookieSessao(req) {
  const m = /(?:^|;\s*)sessao=([^;]+)/.exec(req.headers.get("Cookie") || "");
  return m ? m[1] : "";
}
// Devolve "dono", "demo" ou null.
async function sessaoValida(req, env) {
  const partes = cookieSessao(req).split(".");
  const demo = partes.length === 3 && partes[1] === "demo";
  if (partes.length !== (demo ? 3 : 2)) return null;
  const exp = partes[0], sig = partes[partes.length - 1];
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  if (demo && !demoAtiva(env)) return null;
  if (!igual(sig, await assinar(env, demo ? `${exp}.demo` : exp))) return null;
  return demo ? "demo" : "dono";
}
// Acesso de demonstração: vê o mesmo painel, mas não altera nada. A senha é pública (está no README);
// o secret DEMO_SENHA, se existir, troca a senha. Nunca vale se for igual à PAINEL_SENHA.
const DEMO_SENHA_PADRAO = "senha-temporaria";
const senhaDemo = (env) => env.DEMO_SENHA || DEMO_SENHA_PADRAO;
const demoAtiva = (env) => senhaDemo(env) !== env.PAINEL_SENHA;
const COOKIE = (valor, idade) =>
  `sessao=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${idade}`;

// Sessão do navegador (cookie) ou, para scripts e curl, Basic Auth com a senha do dono.
// Devolve "dono", "demo" ou null.
async function autorizado(req, env) {
  if (!env.PAINEL_SENHA) return null;
  const s = await sessaoValida(req, env);
  if (s) return s;
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return null;
  let senha = "";
  try { senha = atob(h.slice(6)).split(":").slice(1).join(":"); } catch { return null; }
  return igual(senha, env.PAINEL_SENHA) ? "dono" : null;
}

const redirecionar = (para, extra = {}) => new Response(null, { status: 303, headers: { Location: para, ...extra } });
const CSP_LOGIN = "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

async function login(req, env) {
  if (req.method === "GET") {
    // Só o cookie conta aqui: Basic Auth guardado pelo navegador não pode pular a tela depois do "Sair".
    if (await sessaoValida(req, env)) return redirecionar("/");
    return new Response(LOGIN, { headers: {
      "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP_LOGIN,
      "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store",
    } });
  }
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  if (!env.PAINEL_SENHA) return new Response("PAINEL_SENHA não configurada", { status: 500 });
  await garantirSchema(env);
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  const corte = new Date(Date.now() - FALHAS_JANELA_MIN * 6e4).toISOString();
  let senha = "";
  try { senha = String((await req.formData()).get("senha") || ""); } catch {}
  // A senha de demonstração é pública, então pode ser conferida antes de contar: o login de demonstração
  // só lê o contador (bloqueado continua bloqueado) e nunca soma nem desconta tentativas do IP.
  // Assim não gasta o limite do dono, nem abre chutes extras na senha dele.
  if (senha && demoAtiva(env) && igual(senha, senhaDemo(env))) {
    const f = await env.DB.prepare("SELECT n FROM login_falhas WHERE ip = ?1 AND desde >= ?2").bind(ip, corte).first();
    if (f && f.n >= FALHAS_MAX) return redirecionar("/login?erro=bloqueado");
    return redirecionar("/", { "Set-Cookie": COOKIE(await criarSessao(env, true), SESSAO_DIAS * 86400) });
  }
  // Conta a tentativa ANTES de conferir a senha, num comando só (atômico no D1): pedidos em paralelo
  // recebem contagens diferentes e só os 10 primeiros da janela chegam a conferir a senha.
  // A contagem recomeça quando a janela de 15 minutos passa.
  const t = await env.DB.prepare(
    `INSERT INTO login_falhas (ip, n, desde) VALUES (?1, 1, ?2)
     ON CONFLICT(ip) DO UPDATE SET
       n = CASE WHEN login_falhas.desde < ?3 THEN 1 ELSE login_falhas.n + 1 END,
       desde = CASE WHEN login_falhas.desde < ?3 THEN ?2 ELSE login_falhas.desde END
     RETURNING n`
  ).bind(ip, agora(), corte).first();
  if (!t || t.n > FALHAS_MAX) return redirecionar("/login?erro=bloqueado");
  if (senha && igual(senha, env.PAINEL_SENHA)) {
    // Só o login do dono zera as tentativas.
    await env.DB.prepare("DELETE FROM login_falhas WHERE ip = ?1").bind(ip).run();
    return redirecionar("/", { "Set-Cookie": COOKIE(await criarSessao(env, false), SESSAO_DIAS * 86400) });
  }
  return redirecionar("/login?erro=senha");
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

// Leads com prévia montada do cardápio em PDF recebem a mensagem E, os que já têm site a F; os outros entram no sorteio.
const varianteInicial = (id) => {
  const p = PREVIAS_PROPRIAS[id];
  if (p?.cardapioPdf) return "E";
  if (p?.jaTemSite) return "F";
  return variantePara(id);
};
const varianteDe = (r) => r.variante || varianteInicial(r.id);
const textoDe = (env, r, base) => mensagemPara(env, r, varianteDe(r), linkPrevia(base, r));

// Rótulo de cada valor de leads.situacao. O 2 só aparece em leads cadastrados à mão (leads_manuais.sql).
const SITUACAO = { 0: "sem site", 1: "só rede social/link", 2: "já tem site" };

function csv(env, rows, base) {
  const cols = ["nicho", "bairro", "empresa", "situacao", "link_atual", "telefone", "nota",
    "avaliacoes", "endereco", "google_maps", "variante", "previa", "mensagem", "whatsapp", "status", "obs"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const linhas = rows.map((r) => cols.map((c) => {
    if (c === "situacao") return esc(SITUACAO[r.situacao] || SITUACAO[1]);
    if (c === "variante") return esc(varianteDe(r));
    if (c === "previa") return esc(linkPrevia(base, r));
    if (c === "mensagem") return esc(textoDe(env, r, base));
    if (c === "whatsapp") return esc(r.whatsapp ? `https://wa.me/${r.whatsapp}?text=${encodeURIComponent(textoDe(env, r, base))}` : "");
    return esc(r[c]);
  }).join(";"));
  return "﻿" + cols.join(";") + "\n" + linhas.join("\n");
}

async function api(req, env, url, acesso = "dono") {
  if (url.pathname === "/api/leads" && req.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM leads ORDER BY avaliacoes DESC").all();
    return json(results.map((r) => ({
      id: r.id, n: r.nicho, b: r.bairro, e: r.empresa, s: r.situacao, l: r.link_atual,
      t: r.telefone, w: r.whatsapp, r: r.nota, a: r.avaliacoes, end: r.endereco,
      m: r.google_maps, msg: textoDe(env, r, url.origin), v: varianteDe(r), c: r.criado_em,
      fmsg: acompanhamentoPara(env, r, linkPrevia(url.origin, r), varianteDe(r)), pv: linkPrevia(url.origin, r), pp: PREVIAS_PROPRIAS[r.id] ? 1 : 0,
      ce: r.contatado_em || (r.status !== "novo" ? r.atualizado_em : null), fu: r.acompanhado_em,
      status: r.status, obs: r.obs, upd: r.atualizado_em,
    })));
  }
  if (url.pathname === "/api/status" && req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
    const { id, status, obs } = body || {};
    if (typeof id !== "string" || (status !== undefined && !STATUS_VALIDOS.includes(status))
      || (obs !== undefined && (typeof obs !== "string" || obs.length > 2000))) {
      return json({ erro: "Dados inválidos" }, 400);
    }
    const ts = agora();
    const r = await env.DB.prepare(
      `UPDATE leads SET status = COALESCE(?1, status), obs = COALESCE(?2, obs), atualizado_em = ?3,
         variante = CASE WHEN ?1 IS NOT NULL AND ?1 <> 'novo' THEN COALESCE(variante, ?5) ELSE variante END,
         contatado_em = CASE WHEN ?1 IS NOT NULL AND ?1 <> 'novo' THEN COALESCE(contatado_em, ?3) ELSE contatado_em END
       WHERE id = ?4`).bind(status ?? null, obs ?? null, ts, id, varianteInicial(id)).run();
    if (!r.meta.changes) return json({ erro: "Lead não encontrado" }, 404);
    return json({ ok: true, upd: ts });
  }
  if (url.pathname === "/api/acompanhamento" && req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
    if (typeof body?.id !== "string") return json({ erro: "Dados inválidos" }, 400);
    const ts = agora();
    const r = await env.DB.prepare(
      "UPDATE leads SET acompanhado_em = COALESCE(acompanhado_em, ?1), atualizado_em = ?1 WHERE id = ?2"
    ).bind(ts, body.id).run();
    if (!r.meta.changes) return json({ erro: "Lead não encontrado" }, 404);
    return json({ ok: true, fu: ts });
  }
  if (url.pathname === "/api/config" && req.method === "GET") {
    return json({ variantes: VARIANTES, dias_acompanhamento: Number(env.DIAS_ACOMPANHAMENTO || 3), demo: acesso === "demo" });
  }
  if (url.pathname === "/api/variantes" && req.method === "GET") {
    return json(VARIANTES);
  }
  if (url.pathname === "/api/uso" && req.method === "GET") {
    const uso = await env.DB.prepare("SELECT requisicoes FROM uso WHERE mes = ?1").bind(mesAtual()).first();
    const f = await env.DB.prepare(
      "SELECT COUNT(*) total, SUM(ultima_execucao IS NOT NULL) feitas FROM buscas").first();
    return json({
      mes: mesAtual(), requisicoes: uso?.requisicoes ?? 0,
      limite: Number(env.LIMITE_REQUISICOES_MES),
      buscas_total: f?.total ?? 0, buscas_feitas: f?.feitas ?? 0,
      pausada: await buscaPausada(env),
    });
  }
  if (url.pathname === "/api/busca" && req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
    if (typeof body?.pausada !== "boolean") return json({ erro: "Dados inválidos" }, 400);
    await env.DB.prepare(
      `INSERT INTO config (chave, valor) VALUES ('busca_pausada', ?1)
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`).bind(body.pausada ? "1" : "0").run();
    return json({ ok: true, pausada: body.pausada });
  }
  if (url.pathname === "/api/importar" && req.method === "POST") {
    // Recebe a lista de leads no formato do painel (JSON) e grava sem tocar status existentes.
    let lista;
    try { lista = await req.json(); } catch { return json({ erro: "JSON inválido" }, 400); }
    if (!Array.isArray(lista)) return json({ erro: "Esperado um array de leads" }, 400);
    const leads = lista.filter((l) => l && typeof l.id === "string" && typeof l.e === "string").map((l) => ({
      id: l.id, nicho: String(l.n || ""), bairro: String(l.b || ""), empresa: l.e,
      situacao: l.s === 0 || l.s === 2 ? l.s : 1, link_atual: String(l.l || ""), telefone: String(l.t || ""),
      whatsapp: String(l.w || ""), nota: typeof l.r === "number" ? l.r : null,
      avaliacoes: Number(l.a) || 0, endereco: String(l.end || ""), google_maps: String(l.m || ""),
      mensagem: String(l.msg || ""),
    }));
    const antes = await env.DB.prepare("SELECT COUNT(*) c FROM leads").first();
    for (let i = 0; i < leads.length; i += 100) await salvarLeads(env, leads.slice(i, i + 100));
    const depois = await env.DB.prepare("SELECT COUNT(*) c FROM leads").first();
    return json({ recebidos: leads.length, novos: depois.c - antes.c, total: depois.c });
  }
  if (url.pathname === "/leads.csv" && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM leads ORDER BY avaliacoes DESC").all();
    return new Response(csv(env, results, url.origin), { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leads_sem_site.csv"',
    } });
  }
  return null;
}

const CSP_PREVIA = "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

async function previa(env, resto) {
  let nicho = null, lead = null;
  const partes = resto.split("/").map(decodeURIComponent);
  // Lead com prévia feita à mão: links antigos (/exemplo/<id>) vão para ela.
  if (partes.length === 1 && PREVIAS_PROPRIAS[partes[0]]) {
    return new Response(null, { status: 302, headers: { Location: `/previa/${PREVIAS_PROPRIAS[partes[0]].pasta}/` } });
  }
  if (partes[0] === "nicho" && partes[1]) {
    nicho = nichoPorSlug(partes[1]);
  } else if (/^[A-Za-z0-9_:-]{1,100}$/.test(partes[0] || "")) {
    lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?1").bind(partes[0]).first();
    nicho = lead?.nicho || null;
  }
  if (!nicho) return new Response("Prévia não encontrada", { status: 404 });
  return new Response(renderPrevia(env, nicho, lead), { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": CSP_PREVIA,
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "public, max-age=300",
  } });
}

// Prévias feitas à mão: pasta previas/<slug>/ servida em /previa/<slug>/ (pública).
async function previaEstatica(req, env, u) {
  const resto = u.pathname.slice("/previa/".length);
  const slug = resto.split("/")[0];
  if (!env.ASSETS || !/^[a-z0-9-]{1,80}$/.test(slug)) return new Response("Prévia não encontrada", { status: 404 });
  if (resto === slug) return Response.redirect(`${u.origin}/previa/${slug}/`, 301); // links relativos precisam da barra
  const r = await env.ASSETS.fetch(new Request(new URL("/" + resto, u.origin), req));
  const h = new Headers(r.headers);
  const loc = h.get("Location");
  if (loc && loc.startsWith("/")) h.set("Location", "/previa" + loc);
  h.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(r.body, { status: r.status, headers: h });
}

export default {
  async fetch(req, env) {
    // Prévias de site: públicas, para o dono da empresa abrir pelo link da mensagem.
    const u = new URL(req.url);
    if (req.method === "GET" && u.pathname.startsWith("/exemplo/")) {
      await garantirSchema(env);
      return previa(env, u.pathname.slice("/exemplo/".length));
    }
    if ((req.method === "GET" || req.method === "HEAD") && u.pathname.startsWith("/previa/")) {
      return previaEstatica(req, env, u);
    }
    if (u.pathname === "/login") return login(req, env);
    if (u.pathname === "/sair" && req.method === "POST") {
      return redirecionar("/login", { "Set-Cookie": COOKIE("", 0) });
    }
    const acesso = await autorizado(req, env);
    if (!acesso) {
      // Página do painel vai para o login; chamadas da API recebem 401 (o painel redireciona sozinho).
      if (req.method === "GET" && (u.pathname === "/" || u.pathname === "/leads.csv")) {
        return redirecionar(cookieSessao(req) ? "/login?erro=sessao" : "/login");
      }
      return json({ erro: "Sessão expirada. Entre de novo." }, 401);
    }
    await garantirSchema(env);
    const url = new URL(req.url);
    if (url.pathname === "/" ) {
      return new Response(PAINEL, { headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
      } });
    }
    // Demonstração é só leitura: nada que grave no banco ou religue a busca no Google.
    if (acesso === "demo" && req.method !== "GET" && req.method !== "HEAD") {
      return new Response(JSON.stringify({ erro: "Acesso de demonstração: somente leitura." }), {
        status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Demo": "1" },
      });
    }
    const r = await api(req, env, url, acesso);
    return r || new Response("Não encontrado", { status: 404 });
  },

  async scheduled(_evt, env, ctx) {
    ctx.waitUntil(rodarProspeccao(env).then((log) => console.log(log.join("\n"))));
  },
};
