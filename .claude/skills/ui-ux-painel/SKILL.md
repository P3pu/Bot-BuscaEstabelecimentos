---
name: ui-ux-painel
description: Guia de UI/UX do painel de prospecção (cloudflare/src/painel.html) — busca e filtros de leads, fila de contato, funil, gráficos e teste A/B. Use sempre que for mudar a aparência, o layout, a busca, os filtros, os textos ou a interação do painel, ou quando pedirem para "melhorar o painel", "melhorar a busca de clientes/leads", revisar usabilidade, acessibilidade ou a versão mobile.
---

# UI/UX do painel de prospecção

O painel é um único arquivo, `cloudflare/src/painel.html` (HTML + CSS + JS puro, sem framework nem build),
servido pelo Worker em `/` atrás de senha. Os dados vêm de `api/leads`, `api/config`, `api/uso`; gravações
vão para `api/status` e `api/acompanhamento` (ver `cloudflare/src/index.js`).

Quem usa: uma pessoa (ou equipe pequena) que abre o painel, encontra o próximo lead bom, manda WhatsApp
e registra o status. **Toda mudança deve deixar esse ciclo — achar → contatar → registrar — mais rápido.**

## Antes de mudar qualquer coisa

1. Leia `painel.html` inteiro (≈460 linhas). Os nomes dos campos dos leads são curtos:
   `id, e`(empresa)`, end, n`(nicho)`, b`(bairro)`, s`(0 sem site / 1 só rede)`, w`(WhatsApp)`, t`(telefone)`,
   r`(nota)`, a`(avaliações)`, m`(Maps)`, l`(link atual)`, msg, fmsg, v`(versão A/B)`, pv`(prévia)`, c`(criado em).
2. O estado dos filtros fica no objeto `F` (`q, n, b, s, st, sort, wa, fu`). Qualquer filtro novo entra em `F`,
   em `filtered()`, nos chips de `renderList()`, no "Limpar filtros" e em `syncControls()` — os cinco lugares.
3. `refresh()` redesenha tudo; `renderList()` só a lista. Digitação na busca chama só `renderList()` — mantenha assim.
4. O painel recarrega os dados **só uma vez por dia**, depois das 06:15 de SP (após o cron), ao voltar para a aba
   (`talvezRecarregar` → `carregar(false)`). Foi pedido pelo usuário: não volte a pôr recarga frequente. Nessa recarga,
   não perca foco, texto digitado nem o lead aberto (`openId`).

## Sistema visual (não inventar outro)

- **Cores só por tokens** em `:root`: `--bg --surface --ink --muted --line --accent --accent-soft`, status
  `--st-novo --st-cont --st-resp --st-int --st-fech --st-nao`, WhatsApp `--wa`. Toda cor nova precisa de valor
  claro **e** escuro, repetido nos dois blocos de tema escuro (`@media (prefers-color-scheme:dark)` e
  `:root[data-theme="dark"]`).
- **Tema escuro é o padrão** (pedido do usuário), em **preto com roxo** (fundo `#0e0c14` com brilho roxo no topo via `--bg-grad`, cartões `#1a1726`, destaque `#b3a6ff`) — o usuário achou feios o azul-marinho, o cinza `#333` e o degradê `#111→#222`: `<html data-theme="dark">` fixa os tokens escuros. Confira
  toda mudança visual no escuro primeiro; mantenha os valores claros atualizados caso o tema claro volte.
- **Fontes**: uma família só, **Archivo variável** (eixo `wdth`). Títulos e placas estreitos (`font-stretch` 72–85%,
  peso 800+), texto normal, números do placar largos (`font-stretch:115%`), sempre com `tabular-nums`.
  `--mono` também aponta para Archivo; não volte com fonte monoespaçada.
- **Identidade**: o cabeçalho é uma placa de rua azul de SP (`.sign`, com `#signFoot` mostrando "x leads em y bairros"
  no lugar do CEP), e o bairro de cada lead também aparece como placa (`.placa`). É a única caixa alta da página:
  rótulos (`.eyebrow`) ficam em caixa baixa, sem tracking.
- **Números**: os quatro indicadores formam um placar único dividido em células (`.kpis`), não cartões separados.
- **Linha do lead**: WhatsApp (ou Acompanhar) é o único botão forte; Maps e Detalhes são botões de ícone discretos.
- **Estilo de jogo (pedido do usuário)**: cartões e botões "2D" — borda de 2px, cantos 12–16px e sombra sólida
  embaixo (`box-shadow:0 4px 0 var(--btn-edge)`) que some com `translateY(4px)` no `:active`. Cores de borda/sombra:
  `--btn-edge`, `--edge-card`, `--wa-edge`, `--gold`/`--gold-edge` (conquistas, acompanhamento), `--xp`/`--xp-edge`
  (nível e XP). Campos de texto ficam "afundados" (`--sunk` + sombra interna). Elemento novo segue esse padrão.
- **Gamificação**: cartão de progresso no topo (nível, barra de XP, missão do dia com meta ajustável em
  `localStorage`, sequência de dias, conquistas). O XP é **calculado do status atual dos leads** (`estatisticas()`),
  nunca guardado à parte. Ao ganhar XP, use `foto()` antes de salvar e `comemorar(antes, texto)` depois.
- **Ordem da página**: cabeçalho → progresso (jogo) → números (clicáveis, filtram a lista) → aviso de acompanhamento → **Fila de contato**
  → "Resultados" recolhível (funil, teste A/B, gráficos). A fila fica no alto porque é o que se usa todo dia.
- **Cartão do lead**: faixa à esquerda com a cor do status (`--stc`); nome + nota/avaliações na 1ª linha; placa,
  nicho e situação na 2ª; ações numa linha só (no celular: status, WhatsApp, detalhes — Maps vai para os detalhes).
  Telefone e versão da mensagem ficam nos detalhes.
- **Teste A/B**: com menos de 20 contatos por versão, mostrar "x de y" em cinza, sem barra nem destaque.
- Raio `--r:10px` em cartões, 8px em controles, `99px` em pílulas/chips. Espaçamento em múltiplos de 2/4px.
- Botão principal de ação = WhatsApp verde (`.btn.wa`). Só um botão "forte" por linha de lead.
- Textos em português do Brasil, frases curtas, verbo no imperativo nos botões ("Copiar mensagem", não "Cópia").

## Checklist da busca e dos filtros

Ao mexer na "Fila de contato", confira cada item:

- **Busca tolerante**: ignorar acentos e maiúsculas (normalizar com `normalize("NFD").replace(/\p{Diacritic}/gu,"")`),
  procurar também em nicho, bairro e telefone (só dígitos), e aceitar vários termos (todos precisam bater).
- **Resposta imediata**: com ~2–3 mil leads, filtrar a cada tecla é ok; se ficar lento, debounce de ~120 ms.
- **Atalhos**: `/` foca a busca, `Esc` limpa a busca ou fecha o detalhe aberto.
- **Destaque**: marcar o trecho encontrado no nome com `<mark>` (escapando o resto com `esc()`).
- **Estado na URL**: refletir `F` em `location.hash`/query para que recarregar ou compartilhar o link mantenha os
  filtros; preferências pessoais (ordenação, "só WhatsApp") podem ir em `localStorage` dentro de `try/catch`.
- **Contagem acessível**: `#count` com `aria-live="polite"` para leitores de tela.
- **Estado vazio útil**: em vez de só "Nenhum lead com esses filtros", dizer qual filtro restringe e oferecer
  botão para removê-lo / limpar tudo.
- **Chips**: cada filtro ativo vira chip removível; a busca de texto também deve virar chip.
- **Ordem padrão** pensa no próximo contato: com WhatsApp e mais avaliações primeiro, já contatados depois.
- **Mobile (≤560px)**: filtros não podem ocupar a tela inteira — agrupar em "Filtros (n)" recolhível e deixar a
  busca sempre visível; barra de busca pode ficar `position:sticky` no topo da lista.
- **Alvos de toque** ≥ 40px de altura no mobile; nada de rolagem horizontal.

## Checklist geral de UX

- Feedback em toda ação: toast curto ("Status salvo"), e em erro dizer o que fazer ("Verifique a conexão…").
  Atualização otimista com rollback, como `save()` já faz.
- Carregamento: esqueleto ou "Carregando…" no lugar do conteúdo, nunca área em branco.
- Foco visível (`:focus-visible` com `--accent`) em todo elemento clicável novo; usar `<button>`/`<a>` reais.
- Contraste AA (4.5:1 texto, 3:1 bordas de controles) nos dois temas.
- Animações só dentro de `@media (prefers-reduced-motion:no-preference)`.
- Gráficos e funil clicáveis filtram a lista — manter esse padrão em qualquer gráfico novo, com estado `.sel`.
- Não esconder informação essencial para decidir o contato (nota, avaliações, WhatsApp sim/não, status) atrás de "Detalhes".

## Como verificar

1. `cd cloudflare && npm run dev` (precisa de `cloudflare/.dev.vars` com `PAINEL_SENHA`), abrir `http://localhost:8787/`.
2. Testar: busca com e sem acento, combinação de filtros + chips, "Limpar filtros", estado vazio, mudar status,
   recarga diária sem perder o que estava digitando, tema claro e escuro, largura de 375px.
3. Olhar o console do navegador sem erros. Se a extensão do Chrome estiver disponível, tirar screenshot desktop e mobile.

## Saída esperada

Ao propor melhorias, liste primeiro os problemas encontrados por prioridade (o que mais atrasa o ciclo
achar → contatar → registrar), depois implemente em `painel.html` mantendo o arquivo único e sem dependências novas.
