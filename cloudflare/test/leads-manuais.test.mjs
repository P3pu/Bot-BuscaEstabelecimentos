// Leads cadastrados à mão (leads_manuais.sql).  Rodar: npm test  (em cloudflare/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { criarD1 } from "./d1.mjs";

const SENHA = "senha-de-teste";
const DB = criarD1();
const env = { PAINEL_SENHA: SENHA, DB, LIMITE_REQUISICOES_MES: "800", DIAS_ACOMPANHAMENTO: "3" };
const B = "https://painel.test";
const auth = { Authorization: "Basic " + btoa("x:" + SENHA) };

async function preparar() {
  // O primeiro pedido cria as tabelas; depois roda o SQL dos leads manuais como no wrangler d1 execute.
  await worker.fetch(new Request(`${B}/login`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": "192.0.2.9" },
    body: new URLSearchParams({ senha: "preparo" }),
  }), env);
  DB.db.exec(readFileSync(new URL("../leads_manuais.sql", import.meta.url), "utf8"));
}

test("Grupo Essencial entra como 'já tem site', não como 'só rede social'", async () => {
  await preparar();
  const csv = await (await worker.fetch(new Request(`${B}/leads.csv`, { headers: auth }), env)).text();
  const linha = csv.split("\n").find((l) => l.includes("Grupo Essencial"));
  assert.ok(linha, "lead manual não apareceu no CSV");
  assert.match(linha, /"já tem site"/);
  assert.doesNotMatch(linha, /só rede social/);

  const leads = await (await worker.fetch(new Request(`${B}/api/leads`, { headers: auth }), env)).json();
  const l = leads.find((x) => x.id === "essencial-sp");
  assert.equal(l.s, 2);
  assert.equal(l.v, "F");
});
