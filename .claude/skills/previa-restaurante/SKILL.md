---
name: previa-restaurante
description: Como montar uma prévia de site feita à mão para um lead (restaurante, lanchonete, pizzaria etc.), principalmente a partir do cardápio em PDF dele, publicar em /previa/<pasta>/ e ligar ao lead no painel. Use quando pedirem para "fazer a prévia de <empresa>", "montar o site de <restaurante>", "usar o cardápio em PDF", "ligar a prévia ao lead" ou trocar a mensagem de um lead para a de cardápio em PDF.
---

# Prévia feita à mão a partir do cardápio em PDF

Muitos restaurantes divulgam o cardápio em PDF (Google Drive, Linktree, Instagram). Isso vira o
argumento de venda: no celular o cliente precisa baixar e dar zoom, o Google não mostra os pratos,
e não dá para pedir ou reservar direto do arquivo. A prévia mostra esse mesmo cardápio dentro do site.

Exemplo pronto: `previas/croma-burguers-itaquera/index.html` (abas de cardápio, preços do rodízio,
reserva pelo WhatsApp por unidade, mapa). Use como base.

## Passo a passo

1. **Pegar o PDF.** Normalmente está no Linktree ou na bio do Instagram. Peça para o usuário baixar
   ou confirme antes de baixar (download precisa de permissão). Guarde fora do repositório.
2. **Extrair o cardápio:**
   ```
   python3 scripts/cardapio_pdf.py cardapio.pdf --js     # linhas [nome, descrição, preço] por seção
   python3 scripts/cardapio_pdf.py cardapio.pdf -o menu.json
   ```
   - Lê colunas na ordem certa e usa OCR (tesseract) sozinho se o PDF for só imagem.
   - É rascunho: confira nomes, preços e seções contra o PDF. O stderr avisa quantos itens ficaram sem preço.
   - OCR sem `tesseract-data-por` erra acentos e às vezes "g" (150g → 1509).
3. **Montar a página** em `previas/<pasta>/index.html` (pasta só com minúsculas, números e hífen),
   com as imagens em `previas/<pasta>/img/`. Copie a estrutura da Croma e troque dados, cores e textos.
   Não ponha links para os PDFs: o ponto é o cardápio estar no site.
4. **Conferir dados que não vêm do PDF** (reservas, unidades, horários, telefones) em fonte oficial
   (Instagram, Linktree, Google Maps). Não invente funcionalidade que a casa não tem.
5. **Ligar ao lead** em `cloudflare/src/previa.js`, no `PREVIAS_PROPRIAS`:
   ```js
   "<id do lead>": { pasta: "<pasta>", cardapioPdf: true },
   ```
   - O id é o que aparece em `/exemplo/<id>` (botão "Copiar link da prévia" no painel).
   - `cardapioPdf: true` faz o lead receber a mensagem **E** ("vi que o cardápio de vocês está em PDF…")
     e o acompanhamento correspondente. Só use se a prévia foi mesmo montada do PDF dele.
   - Se o lead já foi contatado, a variante dele já está gravada no banco e não muda.
6. **Testar local:** `cd cloudflare && npx wrangler dev --config ../wrangler.toml` e abrir
   `/previa/<pasta>/` e `/exemplo/<id>` (deve redirecionar). Depois PR e `npm run deploy`.
