---
name: previa-restaurante
description: Como montar uma prévia de site feita à mão para um lead (restaurante, padaria, lanchonete, pizzaria, bar etc.), em duas etapas - primeiro uma issue no GitHub com os dados levantados, depois o site a partir da issue -, a partir do cardápio em PDF ou só do Instagram/Google, publicar em /previa/<pasta>/ e ligar ao lead no painel. Use quando pedirem para "fazer uma prévia desse lugar", "abrir a issue da prévia de <empresa>", "montar o site da issue #N", "fazer a prévia de <empresa>", "montar o site de <restaurante>", mandarem um endereço + Instagram, "usar o cardápio em PDF", "ligar a prévia ao lead" ou trocar a mensagem de um lead.
---

# Prévia feita à mão

A prévia mostra ao dono como o site dele ficaria, com fotos, cardápio, horário e um jeito de pedir.
Fica em `previas/<pasta>/index.html` e é servida em `/previa/<pasta>/` no domínio do painel.

Há duas fontes, e o argumento de venda muda com elas:

| Fonte | Quando | Argumento | `cardapioPdf` |
|---|---|---|---|
| **A. Cardápio em PDF** | Linktree/bio tem um PDF | No celular o PDF não abre bem, o Google não mostra os pratos | `true` (mensagem E) |
| **B. Só Instagram/Google** | Sem PDF; às vezes o site da bio está fora do ar | Fotos e horário que hoje só existem no Instagram, num site que funciona | não usar |

Exemplos prontos para copiar a estrutura:
- A: `previas/croma-burguers-itaquera/` (abas, rodízio, reserva por unidade, mapa)
- B: `previas/morada-dos-paes/` (cardápio por hora do dia sem preços, encomendas pelo WhatsApp, "aberto agora")

## Fluxo: issue primeiro, site depois

Toda prévia passa por duas etapas, e **cada uma termina num ponto em que o usuário revisa**.

**Etapa 1: issue** (passos 1 e 2 abaixo). Ao receber "faz uma prévia desse lugar" + endereço/Instagram:
1. Junte os dados (passo 1) e prepare as fotos (passo 2).
2. Crie a branch `previa/<pasta>` a partir do `main` atualizado e faça um commit **só com `previas/<pasta>/img/`**,
   depois dê push. As URLs do Instagram expiram e o scratchpad some: a branch é onde as fotos ficam guardadas.
3. Abra a issue com `gh issue create --label prévia` no formato de `.github/ISSUE_TEMPLATE/previa.yml`.
   Se a label não existir, crie: `gh label create prévia --color FFCE1F --description "Prévia de site feita à mão"`.
   O corpo traz:
   - nome, endereço, Instagram, id do lead (ou "a pedir");
   - fonte A ou B;
   - **Dados levantados**, cada um com a fonte (bio do Instagram, Yelp, guia…);
   - **Fotos**: a branch e a lista de arquivos em `img/` com o que cada um mostra;
   - **Proposta da página**: seções, cores, chamada principal e o botão de ação (encomenda, reserva, pedido);
   - **A confirmar antes de enviar**: checklist com o que veio de fonte fraca (WhatsApp de guia, horários que não batem).
4. **Pare aqui.** Mande o link da issue e peça revisão. Não monte o site na mesma rodada, a não ser que o usuário peça.

**Etapa 2: site** ("monta o site da issue #N"):
1. `gh issue view N`: a issue é a fonte de verdade. Releia os comentários, porque correções do usuário valem mais que o corpo.
2. `git checkout previa/<pasta>` e `git pull`. Monte a página (passo 3), usando a skill `frontend-design:frontend-design`
   para a direção visual. Ligue ao lead (passo 4) se o id já estiver na issue; senão, peça.
3. Abra o PR (passo 5) com `Closes #N` no corpo e comente na issue o link do PR e as capturas conferidas.

Se o Chrome for usado na coleta, carregue antes a skill `anthropic-skills:chrome-browser`.

## 1. Juntar os dados

**Comece pelo Chrome** (extensão claude-in-chrome, carregue a skill dela). Logado, o Instagram mostra
as legendas, os destaques e o link da bio. Se a extensão não estiver conectada, avise e siga com o plano B:

- Agente `web-fetch` em `https://www.instagram.com/<perfil>/`: a versão sem login traz a bio, o número de seguidores,
  os títulos dos destaques e as URLs das ~12 últimas fotos (640px). Peça as URLs completas.
  **As URLs do CDN expiram em poucas horas: baixe as fotos logo.** A foto de perfil costuma falhar.
- `WebSearch` com `"<nome>" <rua> <bairro>`: Yelp, guias de bairro, cardapio.menu e páginas de delivery dão telefone, horário e avaliações.
  Rappi e iFood vêm vazios no fetch (são renderizados por JavaScript).

Fonte A: o PDF costuma estar no Linktree ou na bio. Confirme com o usuário antes de baixar e guarde-o fora do repositório. Para extrair:
```
python3 scripts/cardapio_pdf.py cardapio.pdf --js     # linhas [nome, descrição, preço] por seção
python3 scripts/cardapio_pdf.py cardapio.pdf -o menu.json
```
O resultado é rascunho: confira contra o PDF. O OCR sem `tesseract-data-por` erra acentos e troca "g" por "9" (150g vira 1509).

**Quando as fontes discordam:** o horário da bio do Instagram vale mais que os guias. Um telefone que aparece
em vários guias é confiável; um número que só aparece num guia não é. Ponha esse número numa constante (`WHATS`)
e avise o usuário para confirmar antes de mandar a prévia.

## 2. Fotos

Guarde tudo no scratchpad; só os `.webp` finais entram no repositório.
```
scripts/fotos_previa.sh baixar  <scratch>/fotos urls.txt   # "nome url" por linha
scripts/fotos_previa.sh folha   <scratch>/fotos            # olhe <scratch>/fotos-folha.jpg com Read
scripts/fotos_previa.sh recorte <scratch>/fotos/p05.jpg 480x360+0+200 previas/<pasta>/img/pao-na-chapa.webp
scripts/fotos_previa.sh conferir previas/<pasta>/img       # olhe previas/<pasta>/conferir.jpg e apague depois
```
Os posts de comércio quase sempre têm faixas de texto e um selo da marca nos cantos. Recorte em 4:3 sem eles
(geometria `LxA+X+Y` sobre a foto de 640px) e confira na folha: pode precisar de duas ou três tentativas.
Descarte fotos com texto no meio da imagem e fotos de propaganda de terceiros.

## 3. Montar a página

`previas/<pasta>/index.html` (pasta só com minúsculas, números e hífen). Copie o exemplo mais parecido e troque dados, cores e textos.
- **Cores e fontes da marca** saem dos posts. Sem logo utilizável, faça um selo em CSS (como o "M" da Morada).
- Mantenha a faixa `.aviso` no topo ("Prévia criada por Pedro…") e o rodapé "Prévia de site feita por Pedro".
- **Não invente.** Sem preço confirmado, não ponha preço: diga que entra na versão final. Descreva só o que aparece
  na foto, na legenda ou nas avaliações. Não ofereça reserva ou encomenda que a casa não faça.
  WhatsApp sem número confirmado fica na constante e entra no aviso ao usuário.
- Fonte A: não linke o PDF; o ponto é o cardápio estar no site.
- `img{max-width:100%;height:auto}`: sem `height:auto` o atributo `height` ignora o `aspect-ratio`.
- Imagens com `width`/`height`, `loading="lazy"` abaixo da dobra, `alt` descritivo.

**Conferir o visual** (o Chromium headless não aceita janela com menos de 500px de largura):
```
chromium --headless=new --hide-scrollbars --window-size=1280,3600 --virtual-time-budget=4000 --screenshot=<scratch>/desk.png "file://$PWD/previas/<pasta>/index.html"
chromium --headless=new --hide-scrollbars --window-size=500,3000  --virtual-time-budget=4000 --screenshot=<scratch>/mob.png  "file://$PWD/previas/<pasta>/index.html"
```
O mapa (iframe) fica em branco no headless; no navegador ele aparece.

## 4. Ligar ao lead

O id é o número no fim de `/exemplo/<id>` (botão "Copiar link da prévia" no painel). Peça ao usuário:
o banco remoto só abre com `CLOUDFLARE_API_TOKEN`, que ele roda com `!`.
Em `cloudflare/src/previa.js`, no `PREVIAS_PROPRIAS`:
```js
"<id>": { pasta: "<pasta>", cardapioPdf: true },   // fonte A
"<id>": { pasta: "<pasta>" },                      // fonte B: mensagem normal, com o link da prévia
```
- `cardapioPdf: true` troca a mensagem para a E ("vi que o cardápio de vocês está em PDF…"). Só use se a prévia saiu do PDF dele.
- Se o lead já foi contatado, a variante está gravada no banco e não muda.
- Os links usam `url.origin`, então saem no domínio por onde o painel foi aberto. Não escreva o domínio no código.

## 5. Publicar

Na branch `previa/<pasta>` da etapa 1 (que já tem as fotos): um commit com a página e outro com a ligação ao lead, e PR para o `main`
com `Closes #N`. No PR, repita o que ainda está sem confirmar na issue (WhatsApp, horário). Depois do merge: `cd cloudflare && npm run deploy`
(precisa do token; o usuário roda com `!`). Teste local opcional: `cd cloudflare && npx wrangler dev --config ../wrangler.toml`
e abra `/previa/<pasta>/` e `/exemplo/<id>`, que deve redirecionar.
