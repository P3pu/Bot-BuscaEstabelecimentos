"""
Bot de prospecção: encontra empresas SEM SITE em São Paulo
e gera uma planilha com mensagem pronta + link de WhatsApp.

Como usar:
  1. Crie uma chave da "Places API (New)" no Google Cloud
     (console.cloud.google.com -> APIs e serviços -> ativar "Places API (New)" -> Credenciais).
  2. Cole a chave em API_KEY abaixo (ou defina a variável de ambiente GOOGLE_API_KEY).
  3. Rode:  python bot_prospeccao.py
  4. Abra o arquivo leads_sem_site.csv no Excel / Google Sheets.

Não precisa instalar nada além do Python 3.
"""

import csv
import json
import os
import re
import time
import urllib.parse
import urllib.request

# ===================== CONFIGURAÇÃO =====================
API_KEY = os.environ.get("GOOGLE_API_KEY", "COLE_SUA_CHAVE_AQUI")

CIDADE = "São Paulo, SP"

# Nichos a buscar. Dica: use bairros para achar mais empresas
# (ex.: "barbearia em Moema"), porque cada busca retorna no máximo 60.
NICHOS = [
    "barbearia",
    "confeitaria bolos",
    "restaurante",
    "sorveteria",
    "salão de beleza",
    "pet shop",
    "lanchonete",
    "padaria",
]

BAIRROS = [
    "Tatuapé", "Mooca", "Santana", "Pinheiros", "Vila Mariana",
    "Itaquera", "Penha", "Butantã", "Lapa", "Santo Amaro",
]

MIN_AVALIACOES = 10        # ignora negócios com poucas avaliações (talvez inativos)
ARQUIVO_SAIDA = "leads_sem_site.csv"

SEU_NOME = "Pedro"      # usado na mensagem

# LIMITE DE SEGURANÇA (evita cobrança): a Text Search com telefone/site é do
# SKU "Enterprise", que tem 1.000 chamadas grátis por mês. Ficamos bem abaixo.
LIMITE_REQUISICOES_MES = 800
ARQUIVO_USO = "uso_api.json"
# ========================================================

URL = "https://places.googleapis.com/v1/places:searchText"
CAMPOS = ",".join([
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.websiteUri",
    "places.rating",
    "places.userRatingCount",
    "places.googleMapsUri",
    "places.businessStatus",
    "nextPageToken",
])

# Links que NÃO contam como site de verdade
NAO_E_SITE = ("instagram.com", "facebook.com", "linktr.ee", "wa.me",
              "whatsapp.com", "ifood.com.br", "tiktok.com", "linkr.bio")


class LimiteAtingido(Exception):
    pass


def _carregar_uso():
    mes = time.strftime("%Y-%m")
    try:
        with open(ARQUIVO_USO, encoding="utf-8") as f:
            uso = json.load(f)
    except (FileNotFoundError, ValueError):
        uso = {}
    return uso, mes


def registrar_requisicao():
    """Conta a requisição ANTES de enviar; bloqueia se passar do limite."""
    uso, mes = _carregar_uso()
    if uso.get(mes, 0) >= LIMITE_REQUISICOES_MES:
        raise LimiteAtingido(
            f"Limite de {LIMITE_REQUISICOES_MES} requisições em {mes} atingido.")
    uso[mes] = uso.get(mes, 0) + 1
    with open(ARQUIVO_USO, "w", encoding="utf-8") as f:
        json.dump(uso, f)


def buscar(texto):
    """Busca até 60 lugares para um texto (3 páginas de 20)."""
    resultados, token = [], None
    for _ in range(3):
        corpo = {"textQuery": texto, "languageCode": "pt-BR", "regionCode": "BR"}
        if token:
            corpo["pageToken"] = token
        req = urllib.request.Request(
            URL,
            data=json.dumps(corpo).encode(),
            headers={
                "Content-Type": "application/json",
                "X-Goog-Api-Key": API_KEY,
                "X-Goog-FieldMask": CAMPOS,
            },
        )
        registrar_requisicao()
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                dados = json.load(r)
        except urllib.error.HTTPError as e:
            print(f"  Erro na API: {e.code} {e.read().decode()[:300]}")
            break
        resultados += dados.get("places", [])
        token = dados.get("nextPageToken")
        if not token:
            break
        time.sleep(2)  # o token demora um pouco para ficar válido
    return resultados


def situacao_site(url):
    if not url:
        return "sem site"
    if any(d in url.lower() for d in NAO_E_SITE):
        return "só rede social/link"
    return None  # tem site de verdade -> descarta


def link_whatsapp(telefone_int, mensagem):
    numero = re.sub(r"\D", "", telefone_int or "")
    # só celulares (9 dígitos depois do DDD) recebem WhatsApp normalmente
    if not (numero.startswith("55") and len(numero) == 13):
        return ""
    return f"https://wa.me/{numero}?text={urllib.parse.quote(mensagem)}"


def montar_mensagem(nome, nota, n_aval, situacao, nicho):
    elogio = ""
    if nota and n_aval:
        elogio = f" Vi que vocês têm nota {nota} com {n_aval} avaliações no Google, parabéns!"
    falta = ("ainda não têm um site" if situacao == "sem site"
             else "usam só a rede social como página")
    return (
        f"Olá, tudo bem? Meu nome é {SEU_NOME}.{elogio} "
        f"Percebi que a {nome} {falta}. Eu crio sites simples e rápidos para "
        f"{nicho}, com botão de WhatsApp, cardápio/serviços e localização no Google, "
        f"pra quem te encontra virar cliente. Posso te mostrar um exemplo sem compromisso?"
    )


def main():
    if API_KEY == "COLE_SUA_CHAVE_AQUI":
        print("Configure sua chave da API em API_KEY ou GOOGLE_API_KEY.")
        return

    uso, mes = _carregar_uso()
    print(f"Requisições usadas em {mes}: {uso.get(mes, 0)}/{LIMITE_REQUISICOES_MES}")
    vistos, leads = set(), []
    try:
        coletar(vistos, leads)
    except LimiteAtingido as e:
        print(f"\n*** {e} Parando e salvando o que já foi coletado. ***")
    salvar(leads)


def coletar(vistos, leads):
    for nicho in NICHOS:
        for bairro in BAIRROS:
            consulta = f"{nicho} em {bairro}, {CIDADE}"
            print(f"Buscando: {consulta}")
            for p in buscar(consulta):
                if p["id"] in vistos:
                    continue
                vistos.add(p["id"])
                if p.get("businessStatus", "OPERATIONAL") != "OPERATIONAL":
                    continue
                situacao = situacao_site(p.get("websiteUri"))
                if not situacao:
                    continue
                n_aval = p.get("userRatingCount", 0)
                if n_aval < MIN_AVALIACOES:
                    continue
                nome = p["displayName"]["text"]
                nota = p.get("rating")
                msg = montar_mensagem(nome, nota, n_aval, situacao, nicho)
                leads.append({
                    "nicho": nicho,
                    "bairro": bairro,
                    "empresa": nome,
                    "situacao": situacao,
                    "link_atual": p.get("websiteUri", ""),
                    "telefone": p.get("nationalPhoneNumber", ""),
                    "nota": nota,
                    "avaliacoes": n_aval,
                    "endereco": p.get("formattedAddress", ""),
                    "google_maps": p.get("googleMapsUri", ""),
                    "mensagem": msg,
                    "whatsapp": link_whatsapp(p.get("internationalPhoneNumber"), msg),
                    "status": "a contatar",
                })



def salvar(leads):
    # Prioriza quem tem mais avaliações (mais clientes = mais dinheiro pra investir)
    leads.sort(key=lambda x: x["avaliacoes"], reverse=True)

    with open(ARQUIVO_SAIDA, "w", newline="", encoding="utf-8-sig") as f:
        if leads:
            w = csv.DictWriter(f, fieldnames=leads[0].keys(), delimiter=";")
            w.writeheader()
            w.writerows(leads)

    print(f"\nPronto! {len(leads)} leads salvos em {ARQUIVO_SAIDA}")


if __name__ == "__main__":
    main()
