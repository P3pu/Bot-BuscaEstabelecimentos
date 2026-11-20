"""
Gera cloudflare/importacao.sql com os leads do CSV local e o uso da API já
registrado em uso_api.json, para carregar no D1:

    python3 cloudflare/scripts/gerar_importacao.py
    cd cloudflare && npx wrangler d1 execute prospeccao --remote --file importacao.sql

O arquivo gerado contém telefones e está no .gitignore.
"""
import csv, json, re, sys
from datetime import datetime, timezone
from pathlib import Path

raiz = Path(__file__).resolve().parents[2]
csv_path = raiz / "leads_sem_site.csv"
uso_path = raiz / "uso_api.json"
saida = raiz / "cloudflare" / "importacao.sql"

def q(v):
    if v is None or v == "":
        return "NULL" if v is None else "''"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"

linhas = []
agora = datetime.now(timezone.utc).isoformat()
with open(csv_path, encoding="utf-8-sig") as f:
    for x in csv.DictReader(f, delimiter=";"):
        cid = re.search(r"cid=(\d+)", x["google_maps"]).group(1)
        wa = re.match(r"https://wa\.me/(\d+)", x["whatsapp"] or "")
        vals = [cid, x["nicho"], x["bairro"], x["empresa"],
                0 if x["situacao"] == "sem site" else 1, x["link_atual"], x["telefone"],
                wa.group(1) if wa else "", float(x["nota"]) if x["nota"] else None,
                int(x["avaliacoes"]), x["endereco"], x["google_maps"].split("&")[0],
                x["mensagem"], agora]
        linhas.append(
            "INSERT OR IGNORE INTO leads (id,nicho,bairro,empresa,situacao,link_atual,telefone,"
            "whatsapp,nota,avaliacoes,endereco,google_maps,mensagem,criado_em) VALUES ("
            + ",".join(q(v) for v in vals) + ");")

# Leva o uso do mês para o D1, para o teto mensal contar o que já foi gasto localmente.
if uso_path.exists():
    for mes, n in json.loads(uso_path.read_text()).items():
        linhas.append(f"INSERT INTO uso (mes, requisicoes) VALUES ({q(mes)}, {int(n)}) "
                      f"ON CONFLICT(mes) DO UPDATE SET requisicoes = MAX(requisicoes, {int(n)});")

saida.write_text("\n".join(linhas) + "\n", encoding="utf-8")
print(f"{len(linhas)} comandos gravados em {saida}")
