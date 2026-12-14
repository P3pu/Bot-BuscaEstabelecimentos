# Bot-BuscaEstabelecimentos

Bot de prospecção que encontra empresas **sem site** (ou só com rede social) em São Paulo usando a Google Places API (New) e gera uma planilha com mensagem pronta e link de WhatsApp.

## Acesso de demonstração

Painel: https://websites.pedrocxz.com.br/

Senha de demonstração: `senha-temporaria`

A tela de login só pede a senha. Com a senha de demonstração você entra no **mesmo painel** que o dono
vê, com os mesmos leads, gráficos, mensagens e a exportação em `/leads.csv`.

O acesso de demonstração é **somente leitura**. Com ele **não** é possível:

- ligar ou pausar a busca diária na API do Google (nenhuma chamada ao Google sai desse acesso);
- mudar o status de um lead (A contatar, Contatado, Respondeu etc.);
- escrever, editar ou apagar observações;
- registrar o envio da mensagem de acompanhamento;
- importar leads (`/api/importar`) ou alterar qualquer outro dado do banco;
- usar a senha de demonstração em scripts com Basic Auth (`curl -u`).

Se tentar alguma dessas ações, o painel avisa "Acesso de demonstração: só leitura. Nada foi alterado."
e o servidor responde 403 sem gravar nada.

## Como rodar

```bash
export GOOGLE_API_KEY="sua-chave"   # nunca coloque a chave no código
python3 bot_prospeccao.py
```

O resultado sai em `leads_sem_site.csv` (ignorado pelo git).

## Limite de custo

A busca com telefone/site usa o SKU *Enterprise* da Places API, que tem 1.000 chamadas grátis por mês.
O bot conta cada requisição em `uso_api.json` e para sozinho ao chegar em `LIMITE_REQUISICOES_MES` (800).
Recomenda-se também limitar a cota diária no Google Cloud Console.

## Versão automática (Cloudflare Workers)

A pasta `cloudflare/` tem o bot rodando sozinho na Cloudflare:

- **Cron diário** (06:00 em São Paulo) faz até 30 requisições por dia, percorrendo as buscas nicho × bairro que ainda não foram feitas (ou feitas há mais de 30 dias).
- **Teto mensal** de 800 requisições guardado no D1, com reserva atômica antes de cada chamada. Se o Google responder 429 (cota diária), a execução para.
- **Painel** em `/` (protegido por senha) com gráficos, funil e status de contato compartilhado. Exportação em `/leads.csv`.

### Deploy

O `wrangler.toml` fica na raiz do repositório, então o deploy automático da Cloudflare
(integração com o GitHub) funciona com o comando padrão `npx wrangler deploy`.
As tabelas do D1 são criadas pelo próprio Worker na primeira execução.

Configure no painel do Worker (Settings → Variables and Secrets) os secrets
`GOOGLE_API_KEY` e `PAINEL_SENHA` (senha da página de login do painel, `/login`; a sessão vale 30 dias,
e trocar a senha encerra todas as sessões. Scripts como o `curl` abaixo continuam usando `-u x:SENHA`).
O acesso de demonstração somente leitura (ver no topo) já vem ligado com a senha `senha-temporaria`,
definida no código. Para trocá-la, crie o secret opcional `DEMO_SENHA`; ele precisa ser diferente de `PAINEL_SENHA`.

Para levar os leads já coletados para o D1 (não duplica nem apaga status):

```bash
curl -u x:SUA_SENHA -H 'Content-Type: application/json' \
  --data-binary @cloudflare/leads_import.json https://SEU-WORKER.workers.dev/api/importar
```

Testar localmente: crie `cloudflare/.dev.vars` com `PAINEL_SENHA=...` e `GOOGLE_API_KEY=...`, depois `cd cloudflare && npm run dev`
e dispare o cron em `http://localhost:8787/__scheduled`.

Testes: `cd cloudflare && npm test` (Node 22.5+; usa o runner e o SQLite embutidos no Node, sem dependências).

### Mensagens e teste A/B

Os textos ficam em `cloudflare/src/mensagens.js`, com quatro versões (A, B, C e D) adaptadas por nicho
e por situação (sem site / só rede social). Cada lead recebe uma versão fixa, e ela é gravada quando
o status sai de "A contatar". O painel mostra a taxa de resposta de cada versão.
Para testar um texto novo, crie uma letra nova em vez de editar uma já usada e inclua-a em `SORTEIO`.
A versão **E** (cardápio em PDF) não entra no sorteio: vai só para leads marcados com `cardapioPdf` (ver Prévias de site).

### Acompanhamento

Quem foi marcado como "Contatado" e não respondeu em `DIAS_ACOMPANHAMENTO` dias (padrão 3)
aparece no painel com o aviso "sem resposta há X dias" e um botão para mandar a segunda mensagem
pelo WhatsApp. O envio fica registrado e o lead sai da lista de pendentes.

### Prévias de site

Cada lead tem uma prévia pública (sem senha) em `/exemplo/<id>`, com o nome, a nota, o endereço
e o WhatsApp da empresa; há também prévias genéricas por nicho em `/exemplo/nicho/<slug>`
(barbearia, salao, pet-shop, restaurante, lanchonete, confeitaria, sorveteria, padaria).
O link vai na mensagem D e no acompanhamento. Os serviços e preços são ilustrativos e a página
avisa isso no topo. Textos e cores ficam em `cloudflare/src/previa.js`.

Prévias feitas à mão para um cliente específico ficam em `previas/<pasta>/` (um `index.html` com
as imagens ao lado) e são publicadas pelo Worker em `/previa/<pasta>/`, também sem senha.
Exemplo: `previas/croma-burguers-itaquera/` → `/previa/croma-burguers-itaquera/`.
Use só letras minúsculas, números e hífen no nome da pasta.

Para ligar a prévia ao lead, adicione o id dele em `PREVIAS_PROPRIAS` (`cloudflare/src/previa.js`).
O link do lead nas mensagens passa a ser `/previa/<pasta>/`, e `/exemplo/<id>` redireciona para lá.
Se a prévia foi montada a partir do cardápio em PDF do lead, marque `cardapioPdf: true`: ele recebe a
mensagem **E**, que fala do cardápio em PDF (ela fica fora do sorteio A/B).

Para extrair itens e preços de um cardápio em PDF (com OCR se o PDF for só imagem):

    python3 scripts/cardapio_pdf.py cardapio.pdf --js

O resultado é um rascunho; confira contra o PDF. Precisa de `pdftotext`/`pdftoppm` (poppler) e, para OCR,
`tesseract` (com o idioma `por` para acertar acentos). O passo a passo completo está na skill
`.claude/skills/previa-restaurante/`.

