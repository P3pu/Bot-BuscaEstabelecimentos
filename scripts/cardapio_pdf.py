#!/usr/bin/env python3
"""Extrai seções, itens, descrições e preços de um cardápio em PDF.

Serve para montar prévias feitas à mão (previas/<pasta>/) a partir do PDF
que o restaurante já usa. O resultado é um rascunho: sempre revise à mão
antes de colocar na prévia, porque cada cardápio tem um layout diferente.

Uso:
    python3 scripts/cardapio_pdf.py cardapio.pdf             # JSON na tela
    python3 scripts/cardapio_pdf.py cardapio.pdf -o menu.json
    python3 scripts/cardapio_pdf.py cardapio.pdf --js         # linhas prontas para tabela([...]) da prévia
    python3 scripts/cardapio_pdf.py cardapio.pdf --ocr        # força OCR (PDF que é só imagem)

Precisa de: pdftotext e pdftoppm (poppler) e, para PDFs que são só imagem,
tesseract. Para OCR com acentos, instale o idioma português (tesseract-data-por).
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

# Preço no fim da linha: "R$ 12,90", "12,90", "R$12", "+ R$ 29,90"
PRECO = re.compile(r"(?:\+\s*)?(?:R\$\s*)?(\d{1,4}(?:[.,]\d{2}))\s*$|R\$\s*(\d{1,4})\s*$")
# Pontilhado ou traços entre nome e preço: "X-Burguer ........ 25,90"
PONTILHADO = re.compile(r"\s*[.·…_\-–]{3,}\s*$")
DESC_MAX_NOME = 45  # linhas maiores que isso quase sempre são descrição


def rodar(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def colunas(blocos, largura):
    """Agrupa blocos em colunas pelo xMin: um salto maior que 15% da página abre coluna nova."""
    xs = sorted({round(b["x"]) for b in blocos})
    cortes, ant = [], None
    for x in xs:
        if ant is not None and x - ant > largura * 0.15:
            cortes.append(x)
        ant = x
    return lambda b: sum(b["x"] >= c for c in cortes)


def texto_pdf(pdf: Path) -> list[str]:
    """Texto por página, lendo coluna por coluna (cardápio costuma ter 2 ou 3 colunas)."""
    xml = rodar(["pdftotext", "-enc", "UTF-8", "-bbox-layout", str(pdf), "-"])
    xml = re.sub(r"<!DOCTYPE[^>]*>", "", xml)
    xml = re.sub(r'\sxmlns="[^"]*"', "", xml)
    paginas = []
    for page in ET.fromstring(xml).iter("page"):
        largura = float(page.get("width"))
        blocos = []
        for bl in page.iter("block"):
            linhas = [" ".join(w.text or "" for w in ln.iter("word")) for ln in bl.iter("line")]
            blocos.append({"x": float(bl.get("xMin")), "y": float(bl.get("yMin")), "linhas": linhas})
        if not blocos:
            paginas.append("")
            continue
        col = colunas(blocos, largura)
        blocos.sort(key=lambda b: (col(b), b["y"]))
        paginas.append("\n".join(l for b in blocos for l in b["linhas"]))
    return paginas


def texto_ocr(pdf: Path) -> list[str]:
    if not shutil.which("tesseract"):
        sys.exit("Este PDF parece ser só imagem e o tesseract não está instalado.")
    langs = rodar(["tesseract", "--list-langs"])
    lang = "por" if re.search(r"^por$", langs, re.M) else "eng"
    if lang == "eng":
        print("aviso: OCR sem o idioma português; acentos podem sair errados "
              "(instale tesseract-data-por).", file=sys.stderr)
    paginas = []
    with tempfile.TemporaryDirectory() as tmp:
        rodar(["pdftoppm", "-r", "300", "-png", str(pdf), f"{tmp}/p"])
        for img in sorted(Path(tmp).glob("p*.png")):
            # --psm 3: segmentação automática, que separa as colunas do cardápio
            paginas.append(rodar(["tesseract", str(img), "-", "-l", lang, "--psm", "3"]))
    return paginas


def limpar(linha: str) -> str:
    linha = linha.replace(" ", " ").strip()
    return re.sub(r"\s{2,}", " ", linha)


def formatar_preco(valor: str, mais: bool) -> str:
    v = valor.replace(".", ",")
    if "," not in v:
        v += ",00"
    return ("+ " if mais else "") + "R$ " + v


def eh_titulo(linha: str) -> bool:
    letras = [c for c in linha if c.isalpha()]
    if not letras or len(linha) > 40 or linha.endswith((".", ",", ";")):
        return False
    maiusculas = sum(c.isupper() for c in letras) / len(letras)
    return maiusculas > 0.8 and len(letras) >= 3


def separar_preco(linha: str):
    m = PRECO.search(linha)
    if not m:
        return linha, None
    valor = m.group(1) or m.group(2)
    antes = linha[: m.start()]
    mais = "+" in linha[m.start(): m.end()]
    antes = PONTILHADO.sub("", antes).rstrip(" :|-–")
    return antes.strip(), formatar_preco(valor, mais)


def interpretar(paginas: list[str]) -> dict:
    secoes = [{"titulo": "", "itens": []}]
    pendente = None  # item que ainda não recebeu preço
    for pagina in paginas:
        for bruta in pagina.splitlines():
            linha = limpar(bruta)
            if not linha or re.fullmatch(r"\d{1,3}", linha):  # vazia ou número de página
                continue
            nome, preco = separar_preco(linha)
            itens = secoes[-1]["itens"]
            ultimo = itens[-1] if itens else None

            if preco and not nome:
                # preço sozinho na linha: fecha o item pendente
                if pendente:
                    pendente["preco"] = preco
                    pendente = None
                elif ultimo and not ultimo["preco"]:
                    ultimo["preco"] = preco
                continue

            if preco:
                if pendente and len(nome) > DESC_MAX_NOME:
                    # descrição longa terminando no preço do item pendente
                    pendente["descricao"] = (pendente["descricao"] + " " + nome).strip()
                    pendente["preco"] = preco
                    pendente = None
                    continue
                pendente = None
                itens.append({"nome": nome, "descricao": "", "preco": preco})
                continue

            if eh_titulo(linha):
                pendente = None
                secoes.append({"titulo": linha.title() if linha.isupper() else linha, "itens": []})
                continue

            if pendente:
                pendente["descricao"] = (pendente["descricao"] + " " + linha).strip()
            elif ultimo and (len(linha) > DESC_MAX_NOME or "," in linha or linha[:1].islower()):
                ultimo["descricao"] = (ultimo["descricao"] + " " + linha).strip()
            else:
                pendente = {"nome": linha, "descricao": "", "preco": ""}
                itens.append(pendente)

    secoes = [s for s in secoes if s["itens"]]
    sem_preco = [i["nome"] for s in secoes for i in s["itens"] if not i["preco"]]
    return {"secoes": secoes, "sem_preco": sem_preco}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf", type=Path)
    ap.add_argument("-o", "--saida", type=Path, help="grava o JSON neste arquivo")
    ap.add_argument("--ocr", action="store_true", help="usa OCR mesmo se o PDF tiver texto")
    ap.add_argument("--js", action="store_true", help="imprime as linhas no formato da prévia: [nome, descrição, preço]")
    args = ap.parse_args()
    if not args.pdf.is_file():
        sys.exit(f"Arquivo não encontrado: {args.pdf}")

    paginas = [] if args.ocr else texto_pdf(args.pdf)
    usou_ocr = args.ocr or sum(len(p.strip()) for p in paginas) < 30 * max(1, len(paginas))
    if usou_ocr:
        paginas = texto_ocr(args.pdf)

    menu = interpretar(paginas)
    menu = {"fonte": args.pdf.name, "ocr": usou_ocr, **menu}
    total = sum(len(s["itens"]) for s in menu["secoes"])
    print(f"{total} itens em {len(menu['secoes'])} seções"
          + (f", {len(menu['sem_preco'])} sem preço" if menu["sem_preco"] else "")
          + (" (via OCR)" if usou_ocr else "") + ". Revise antes de usar.", file=sys.stderr)

    if args.js:
        for s in menu["secoes"]:
            print(f"// {s['titulo'] or 'Sem seção'}")
            linhas = [json.dumps([i["nome"], i["descricao"], i["preco"]], ensure_ascii=False) for i in s["itens"]]
            print("[\n  " + ",\n  ".join(linhas) + "\n],")
        return
    saida = json.dumps(menu, ensure_ascii=False, indent=2)
    if args.saida:
        args.saida.write_text(saida + "\n", encoding="utf-8")
        print(f"JSON gravado em {args.saida}", file=sys.stderr)
    else:
        print(saida)


if __name__ == "__main__":
    main()
