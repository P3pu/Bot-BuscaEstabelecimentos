-- Leads encontrados. status/obs são editados pelo painel e nunca sobrescritos pelo cron.
CREATE TABLE IF NOT EXISTS leads (
  id            TEXT PRIMARY KEY,          -- cid do Google Maps
  nicho         TEXT NOT NULL,
  bairro        TEXT NOT NULL,
  empresa       TEXT NOT NULL,
  situacao      INTEGER NOT NULL,          -- 0 = sem site, 1 = só rede social/link, 2 = já tem site (lead manual)
  link_atual    TEXT NOT NULL DEFAULT '',
  telefone      TEXT NOT NULL DEFAULT '',
  whatsapp      TEXT NOT NULL DEFAULT '',  -- número no formato 55DDXXXXXXXXX, ou vazio
  nota          REAL,
  avaliacoes    INTEGER NOT NULL DEFAULT 0,
  endereco      TEXT NOT NULL DEFAULT '',
  google_maps   TEXT NOT NULL DEFAULT '',
  mensagem      TEXT NOT NULL DEFAULT '',
  criado_em     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'novo',
  obs           TEXT NOT NULL DEFAULT '',
  atualizado_em TEXT
);

-- Contador de requisições à Places API por mês (AAAA-MM).
CREATE TABLE IF NOT EXISTS uso (
  mes          TEXT PRIMARY KEY,
  requisicoes  INTEGER NOT NULL
);

-- Fila de buscas (nicho x bairro). O cron pega as nunca feitas ou as mais antigas.
CREATE TABLE IF NOT EXISTS buscas (
  consulta         TEXT PRIMARY KEY,
  nicho            TEXT NOT NULL,
  bairro           TEXT NOT NULL,
  ultima_execucao  TEXT,
  resultados       INTEGER
);

-- Ajustes feitos pelo painel. busca_pausada = '1' faz o cron não chamar a API do Google.
CREATE TABLE IF NOT EXISTS config (
  chave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL
);
