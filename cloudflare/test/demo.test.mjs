// Testes do acesso de demonstração (somente leitura).  Rodar: npm test  (em cloudflare/)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { criarD1 } from "./d1.mjs";

const SENHA = "senha-do-dono", DEMO = "senha-de-demo";
const DB = criarD1();
const env = { PAINEL_SENHA: SENHA, DEMO_SENHA: DEMO, DB, LIMITE_REQUISICOES_MES: "800", DIAS_ACOMPANHAMENTO: "3" };
const B = "https://painel.test";

async function entrar(senha, ip = "203.0.113.9") {
  const r = await worker.fetch(new Request(`${B}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ senha }),
  }), env);
  return { destino: r.headers.get("Location"), cookie: (r.headers.get("Set-Cookie") || "").split(";")[0] };
}
const pedir = (cookie, caminho, init = {}) =>
  worker.fetch(new Request(B + caminho, { ...init, headers: { Cookie: cookie, "Content-Type": "application/json", ...(init.headers || {}) } }), env);

let demo, dono;
before(async () => {
  dono = await entrar(SENHA);
  demo = await entrar(DEMO);
  DB.db.exec(`INSERT INTO leads (id, nicho, bairro, empresa, situacao, status, criado_em) VALUES ('x1', 'Padaria', 'Mooca', 'Padaria Teste', 0, 'novo', '2026-12-01T00:00:00Z')`);
});

test("a senha de demonstração entra no painel e vê os mesmos dados", async () => {
  assert.equal(demo.destino, "/");
  assert.match(demo.cookie, /^sessao=\d+\.demo\./);
  assert.equal((await pedir(demo.cookie, "/")).status, 200);
  const leadsDemo = await (await pedir(demo.cookie, "/api/leads")).json();
  const leadsDono = await (await pedir(dono.cookie, "/api/leads")).json();
  assert.deepEqual(leadsDemo, leadsDono);
  assert.equal((await pedir(demo.cookie, "/leads.csv")).status, 200);
  assert.equal((await (await pedir(demo.cookie, "/api/config")).json()).demo, true);
  assert.equal((await (await pedir(dono.cookie, "/api/config")).json()).demo, false);
});

test("a demonstração não grava nada nem religa a busca", async () => {
  for (const [caminho, corpo] of [
    ["/api/status", { id: "x1", status: "contatado" }],
    ["/api/acompanhamento", { id: "x1" }],
    ["/api/busca", { pausada: false }],
    ["/api/importar", [{ id: "novo", e: "Empresa nova" }]],
  ]) {
    const r = await pedir(demo.cookie, caminho, { method: "POST", body: JSON.stringify(corpo) });
    assert.equal(r.status, 403, caminho);
    assert.equal(r.headers.get("X-Demo"), "1");
  }
  const lead = DB.db.prepare("SELECT status, acompanhado_em FROM leads WHERE id = 'x1'").get();
  assert.equal(lead.status, "novo");
  assert.equal(lead.acompanhado_em, null);
  assert.equal(DB.db.prepare("SELECT COUNT(*) c FROM leads").get().c, 1);
  // O dono continua gravando normalmente.
  assert.equal((await pedir(dono.cookie, "/api/status", { method: "POST", body: JSON.stringify({ id: "x1", status: "contatado" }) })).status, 200);
});

test("cookie de demonstração adulterado não vale", async () => {
  const [, valor] = demo.cookie.split("=");
  const [exp, , sig] = valor.split(".");
  const post = (cookie) => pedir(cookie, "/api/status", { method: "POST", body: JSON.stringify({ id: "x1", obs: "x" }) });
  // Tirar o ".demo" deixa o cookie no formato do dono: a assinatura de demonstração não pode valer como do dono.
  assert.equal((await post(`sessao=${exp}.${sig}`)).status, 401);
  // Mantendo o ".demo." e trocando um caractere da assinatura, o cookie também não vale.
  const outra = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
  assert.equal((await pedir(`sessao=${exp}.demo.${outra}`, "/api/leads")).status, 401);
  // Esticar a validade sem assinar de novo também não vale.
  assert.equal((await pedir(`sessao=${Number(exp) + 864e5}.demo.${sig}`, "/api/leads")).status, 401);
});

test("login de demonstração não zera as tentativas erradas da senha do dono", async () => {
  const ip = "203.0.113.50";
  const tentar = (senha) => worker.fetch(new Request(`${B}/login`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ senha }),
  }), env).then((r) => r.headers.get("Location"));
  for (let i = 0; i < 9; i++) assert.equal(await tentar("chute"), "/login?erro=senha");
  assert.equal(await tentar(DEMO), "/"); // entra como demonstração e não gasta tentativa
  assert.equal(await tentar("chute"), "/login?erro=senha"); // 10º chute ainda é conferido
  // Sem o conserto, o login de demonstração zerava a contagem e os chutes recomeçavam do zero.
  assert.equal(await tentar("chute"), "/login?erro=bloqueado");
  assert.equal(await tentar(DEMO), "/login?erro=bloqueado");
  assert.equal(await tentar(SENHA), "/login?erro=bloqueado");
});

test("muitos logins de demonstração no mesmo IP não bloqueiam o dono", async () => {
  const ip = "203.0.113.60";
  const tentar = (senha) => worker.fetch(new Request(`${B}/login`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ senha }),
  }), env).then((r) => r.headers.get("Location"));
  for (let i = 0; i < 25; i++) assert.equal(await tentar(DEMO), "/");
  assert.equal(await tentar(SENHA), "/");
});

// Segura no contador de tentativas tudo que não seja a contagem (INSERT ... ON CONFLICT) até soltar,
// para encaixar outro pedido no meio de um login: é assim que dois pedidos de verdade se cruzam no D1.
// A leitura do login de demonstração também fica presa, então ele está mesmo no meio do caminho.
function comPortao(db) {
  let chegou, soltar;
  const chegada = new Promise((r) => { chegou = r; });
  const liberado = new Promise((r) => { soltar = r; });
  const segurar = (sql) => /login_falhas/.test(sql) && !/^\s*INSERT/i.test(sql);
  const embrulhar = (st) => ({
    bind: (...a) => embrulhar(st.bind(...a)),
    first: async () => { if (segurar(st.sql)) { chegou(); await liberado; } return st.first(); },
    all: () => st.all(),
    run: async () => { if (segurar(st.sql)) { chegou(); await liberado; } return st.run(); },
  });
  return { DB: { ...db, prepare: (sql) => embrulhar(db.prepare(sql)) }, chegada, soltar };
}
const tentarEm = (e, ip, senha) => worker.fetch(new Request(`${B}/login`, {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
  body: new URLSearchParams({ senha }),
}), e).then((r) => r.headers.get("Location"));

test("login de demonstração no meio do login do dono não bloqueia a senha certa", async () => {
  const ip = "203.0.113.70";
  for (let i = 0; i < 9; i++) assert.equal(await tentarEm(env, ip, "chute"), "/login?erro=senha");
  const p = comPortao(DB);
  const demoP = tentarEm({ ...env, DB: p.DB }, ip, DEMO);
  await p.chegada; // a demonstração está parada no meio do login
  // Sem o conserto, a demonstração já tinha somado 1 (10) e o dono via 11: bloqueado.
  assert.equal(await tentarEm(env, ip, SENHA), "/");
  p.soltar();
  assert.equal(await demoP, "/");
});

test("login de demonstração não apaga a tentativa errada que abriu uma janela nova", async () => {
  const ip = "203.0.113.80";
  for (let i = 0; i < 5; i++) assert.equal(await tentarEm(env, ip, "chute"), "/login?erro=senha");
  const p = comPortao(DB);
  const demoP = tentarEm({ ...env, DB: p.DB }, ip, DEMO);
  await p.chegada; // a demonstração está parada no meio do login
  // A janela de 15 minutos vence e um chute errado abre uma janela nova com 1 tentativa.
  DB.db.prepare("UPDATE login_falhas SET desde = '2000-01-01T00:00:00.000Z' WHERE ip = ?").run(ip);
  assert.equal(await tentarEm(env, ip, "chute"), "/login?erro=senha");
  p.soltar();
  assert.equal(await demoP, "/");
  // Sem o conserto, o desconto da demonstração caía na janela nova e zerava esse chute.
  assert.equal(DB.db.prepare("SELECT n FROM login_falhas WHERE ip = ?").get(ip).n, 1);
});

test("sem DEMO_SENHA vale a senha padrão do README; igual à do dono, a demonstração não existe", async () => {
  const sem = { ...env, DEMO_SENHA: undefined };
  const l = await worker.fetch(new Request(`${B}/login`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": "198.51.100.8" },
    body: new URLSearchParams({ senha: "senha-temporaria" }),
  }), sem);
  assert.equal(l.headers.get("Location"), "/");
  assert.match(l.headers.get("Set-Cookie"), /\.demo\./);
  const igual = { ...env, DEMO_SENHA: SENHA };
  const l2 = await worker.fetch(new Request(`${B}/login`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": "198.51.100.9" },
    body: new URLSearchParams({ senha: SENHA }),
  }), igual);
  assert.doesNotMatch(l2.headers.get("Set-Cookie"), /\.demo\./);
});

test("Basic Auth com a senha de demonstração não entra", async () => {
  const r = await worker.fetch(new Request(`${B}/api/leads`, { headers: { Authorization: "Basic " + btoa("x:" + DEMO) } }), env);
  assert.equal(r.status, 401);
});
