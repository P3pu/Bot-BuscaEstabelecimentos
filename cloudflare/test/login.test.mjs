// Testes da página de login e da sessão.  Rodar: npm test  (em cloudflare/)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { criarD1 } from "./d1.mjs";

const SENHA = "senha-de-teste";
const DB = criarD1(); // um banco para o arquivo todo: o Worker cria as tabelas só uma vez por processo
const env = { PAINEL_SENHA: SENHA, DB, LIMITE_REQUISICOES_MES: "800", DIAS_ACOMPANHAMENTO: "3" };
const B = "https://painel.test";
const basic = (senha) => ({ Authorization: "Basic " + btoa("x:" + senha) });

function postLogin(senha, ip = "203.0.113.7") {
  return worker.fetch(new Request(`${B}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ senha }),
  }), env);
}

beforeEach(async () => {
  await postLogin("preparo", "192.0.2.1"); // o POST cria as tabelas na primeira vez
  DB.db.exec("DELETE FROM login_falhas");
});

test("depois do Sair, Basic Auth guardado pelo navegador não pula a tela de login", async () => {
  const sair = await worker.fetch(new Request(`${B}/sair`, { method: "POST", headers: basic(SENHA) }), env);
  assert.equal(sair.status, 303);
  assert.equal(sair.headers.get("Location"), "/login");
  assert.match(sair.headers.get("Set-Cookie"), /^sessao=;.*Max-Age=0/);

  // O navegador segue o redirecionamento com GET, ainda mandando o Basic Auth que guardou.
  const tela = await worker.fetch(new Request(`${B}/login`, { headers: basic(SENHA) }), env);
  assert.equal(tela.status, 200, "deveria mostrar a página de login, não voltar para o painel");
  assert.match(await tela.text(), /Entrar no painel/);
});

test("com cookie de sessão válido, /login volta para o painel", async () => {
  const entrar = await postLogin(SENHA);
  assert.equal(entrar.headers.get("Location"), "/");
  const cookie = entrar.headers.get("Set-Cookie").split(";")[0];
  const tela = await worker.fetch(new Request(`${B}/login`, { headers: { Cookie: cookie } }), env);
  assert.equal(tela.status, 303);
  assert.equal(tela.headers.get("Location"), "/");
});

test("tentativas em paralelo não passam do limite de 10 senhas conferidas", async () => {
  const respostas = await Promise.all(Array.from({ length: 25 }, () => postLogin("errada")));
  const destinos = respostas.map((r) => r.headers.get("Location"));
  const conferidas = destinos.filter((d) => d === "/login?erro=senha").length;
  const bloqueadas = destinos.filter((d) => d === "/login?erro=bloqueado").length;
  assert.equal(conferidas, 10, `conferiu ${conferidas} senhas; o limite é 10`);
  assert.equal(bloqueadas, 15);

  // Bloqueado: nem a senha certa entra até a janela de 15 minutos passar.
  assert.equal((await postLogin(SENHA)).headers.get("Location"), "/login?erro=bloqueado");
  // Outro IP não é afetado.
  assert.equal((await postLogin(SENHA, "198.51.100.1")).headers.get("Location"), "/");
});

test("em sequência: 10 erros bloqueiam; antes disso a senha certa entra e zera a contagem", async () => {
  for (let i = 0; i < 9; i++) assert.equal((await postLogin("errada")).headers.get("Location"), "/login?erro=senha");
  assert.equal((await postLogin(SENHA)).headers.get("Location"), "/");
  for (let i = 0; i < 10; i++) assert.equal((await postLogin("errada")).headers.get("Location"), "/login?erro=senha");
  assert.equal((await postLogin("errada")).headers.get("Location"), "/login?erro=bloqueado");
});
