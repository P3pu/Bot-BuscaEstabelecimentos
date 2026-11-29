-- Leads cadastrados à mão (não vieram da busca no Google Maps).
-- Rodar (de dentro de cloudflare/): npx wrangler d1 execute prospeccao --remote --config ../wrangler.toml --file leads_manuais.sql
-- INSERT OR IGNORE: rodar de novo não apaga status nem observações.
INSERT OR IGNORE INTO leads (id, nicho, bairro, empresa, situacao, link_atual, telefone, whatsapp,
                             nota, avaliacoes, endereco, google_maps, mensagem, criado_em, obs)
VALUES ('essencial-sp', 'desentupidora', 'Embu das Artes', 'Grupo Essencial', 2,
        'https://lp.essencialsp.com.br/', '(11) 99339-1610', '5511993391610', NULL, 0,
        'R. Shyzue Tamura - Parque São Leonardo, Embu das Artes - SP, 06845-165', '', '',
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        'Já tem site (lp.essencialsp.com.br e essencialsp.com.br). Prévia de versão nova, mensagem F.');

INSERT OR IGNORE INTO leads (id, nicho, bairro, empresa, situacao, link_atual, telefone, whatsapp,
                             nota, avaliacoes, endereco, google_maps, mensagem, criado_em, obs)
VALUES ('aroma-cafe-centro', 'lanchonete', 'Centro', 'Aroma Café', 1,
        'https://www.instagram.com/aromacafe_mirantedovale/', '(11) 94081-2790', '5511940812790', NULL, 0,
        'Praça Pedro Lessa, 110, Loja 222 - Mirante do Vale, Centro, São Paulo - SP, 01031-000', '', '',
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        'Só Instagram (574 seguidores). WhatsApp (11) 94081-2790 confirmado pelo Pedro (a bio só tem o link wa.me/message). Também é o Aroma Burguer à noite.');
