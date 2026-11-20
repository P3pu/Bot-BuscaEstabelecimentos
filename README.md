# Bot-BuscaEstabelecimentos

Bot de prospecção que encontra empresas **sem site** (ou só com rede social) em São Paulo usando a Google Places API (New) e gera uma planilha com mensagem pronta e link de WhatsApp.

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
