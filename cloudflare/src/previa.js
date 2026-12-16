// Prévias de site por nicho, personalizadas com os dados públicos do lead.
// Rotas públicas (sem senha):
//   /exemplo/<id do lead>   prévia com nome, nota, endereço e WhatsApp da empresa
//   /exemplo/nicho/<slug>   prévia genérica do nicho (ex.: /exemplo/nicho/barbearia)
//   /previa/<pasta>/        prévia feita à mão (ver PREVIAS_PROPRIAS); /exemplo/<id> redireciona para ela
// Todo conteúdo de preço/serviço é ilustrativo e a página avisa isso no topo.

import { nomeLimpo } from "./mensagens.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// modo: "agenda" (escolhe serviço, dia e horário), "pedido" (pede itens), "encomenda" (item + data)
export const NICHOS_PREVIA = {
  "barbearia": {
    slug: "barbearia", nomeExemplo: "Barbearia do Bairro", modo: "agenda",
    chamada: "Corte e barba com hora marcada", sub: "Escolha o serviço e o horário. A confirmação chega no nosso WhatsApp.",
    cor: "#1f2a37", cor2: "#c8963e", fonte: "Oswald", titulo: "Serviços",
    itens: [["Corte", "R$ 45"], ["Barba", "R$ 35"], ["Corte + barba", "R$ 70"], ["Sobrancelha", "R$ 15"]],
  },
  "salão de beleza": {
    slug: "salao", nomeExemplo: "Salão Bela Vista", modo: "agenda",
    chamada: "Seu horário em poucos cliques", sub: "Escolha o serviço, o dia e o horário. Confirmamos pelo WhatsApp.",
    cor: "#5b2a4a", cor2: "#e8a5b8", fonte: "Playfair Display", titulo: "Serviços",
    itens: [["Corte feminino", "R$ 80"], ["Escova", "R$ 50"], ["Coloração", "a partir de R$ 150"], ["Manicure e pedicure", "R$ 55"]],
  },
  "pet shop": {
    slug: "pet-shop", nomeExemplo: "Pet Feliz", modo: "agenda",
    chamada: "Banho e tosa com hora marcada", sub: "Agende pelo site e receba a confirmação no WhatsApp.",
    cor: "#1d5f63", cor2: "#f2b84b", fonte: "Baloo 2", titulo: "Serviços",
    itens: [["Banho (porte pequeno)", "R$ 50"], ["Banho e tosa", "R$ 90"], ["Tosa higiênica", "R$ 40"], ["Hidratação", "R$ 30"]],
  },
  "restaurante": {
    slug: "restaurante", nomeExemplo: "Restaurante da Esquina", modo: "pedido",
    chamada: "Peça direto com a gente, sem taxa de aplicativo", sub: "Escolha no cardápio e o pedido chega no nosso WhatsApp.",
    cor: "#7a2e1f", cor2: "#f0c27b", fonte: "Fraunces", titulo: "Cardápio",
    itens: [["Prato executivo", "R$ 32"], ["Parmegiana com fritas", "R$ 48"], ["Feijoada (sábado)", "R$ 45"], ["Suco natural", "R$ 12"]],
  },
  "lanchonete": {
    slug: "lanchonete", nomeExemplo: "Lanches da Praça", modo: "pedido",
    chamada: "Seu lanche sem taxa de aplicativo", sub: "Monte o pedido aqui e mande direto pelo WhatsApp.",
    cor: "#b23a1e", cor2: "#ffd166", fonte: "Archivo Black", titulo: "Cardápio",
    itens: [["X-burguer", "R$ 25"], ["X-salada", "R$ 28"], ["Porção de fritas", "R$ 22"], ["Refrigerante lata", "R$ 7"]],
  },
  "confeitaria bolos": {
    slug: "confeitaria", nomeExemplo: "Doces da Vila", modo: "encomenda",
    chamada: "Bolos e doces por encomenda", sub: "Escolha o produto e a data. A encomenda chega no nosso WhatsApp.",
    cor: "#6b3e2e", cor2: "#f4b6c2", fonte: "Playfair Display", titulo: "Catálogo",
    itens: [["Bolo decorado (kg)", "R$ 95"], ["Bolo de pote", "R$ 14"], ["Brigadeiro gourmet (cento)", "R$ 180"], ["Torta de limão", "R$ 85"]],
  },
  "sorveteria": {
    slug: "sorveteria", nomeExemplo: "Gelato da Rua", modo: "pedido",
    chamada: "Sabores do dia e pedido pelo WhatsApp", sub: "Veja o que tem hoje e peça sem sair de casa.",
    cor: "#2a5d8f", cor2: "#ffc8dd", fonte: "Baloo 2", titulo: "Sabores e produtos",
    itens: [["Casquinha (1 bola)", "R$ 10"], ["Pote 500 ml", "R$ 32"], ["Açaí 300 ml", "R$ 22"], ["Milkshake", "R$ 20"]],
  },
  "padaria": {
    slug: "padaria", nomeExemplo: "Padaria Central", modo: "encomenda",
    chamada: "Pão quentinho e encomendas pelo WhatsApp", sub: "Encomende cestas, bolos e salgados para a data que quiser.",
    cor: "#6a4a1f", cor2: "#e9c46a", fonte: "Fraunces", titulo: "Produtos",
    itens: [["Pão francês (kg)", "R$ 18"], ["Pão de queijo (kg)", "R$ 45"], ["Bolo caseiro", "R$ 30"], ["Cesta de café da manhã", "R$ 120"]],
  },
};
const PADRAO = NICHOS_PREVIA["restaurante"];

export function nichoPorSlug(slug) {
  return Object.entries(NICHOS_PREVIA).find(([, v]) => v.slug === slug)?.[0] || null;
}

// Leads com prévia feita à mão em previas/<pasta>/ (servida em /previa/<pasta>/).
// Chave: id do lead (o mesmo que aparece em /exemplo/<id>).
//   pasta:       nome da pasta em previas/
//   cardapioPdf: true se a prévia foi montada a partir do cardápio em PDF do lead;
//                ele passa a receber a mensagem E (ver mensagens.js)
//   jaTemSite:   true se o lead já tem site e a prévia é uma versão nova; recebe a mensagem F
export const PREVIAS_PROPRIAS = {
  "13744464837021591671": { pasta: "croma-burguers-itaquera", cardapioPdf: true }, // Croma Burguers Itaquera
  "4673954353754659111": { pasta: "santo-mar-tatuape", cardapioPdf: true },     // Santo Mar Tatuapé
  "9773259598721470861": { pasta: "tantin-bar-pinheiros", cardapioPdf: true },  // Tantin Bar Pinheiros
  "4857617974623389399": { pasta: "cadillac-bbq-mooca", cardapioPdf: true },    // Cadillac BBQ
  "14538618271644018723": { pasta: "jacaranda-pinheiros", cardapioPdf: true },  // Jacarandá Restaurante
  "3977733140173633507": { pasta: "bar-mooca", cardapioPdf: true },             // Bar Mooca
  "2000969507710491519": { pasta: "morada-dos-paes" },                          // Morada dos Pães Butantã (feita do Instagram, sem PDF)
  "17526257169363603809": { pasta: "poncho-verde" },                            // Poncho Verde (Shopping Butantã e Max), feita do Instagram
  "18269423644066878546": { pasta: "la-crosta-forneria", cardapioPdf: true },   // La Crosta Forneria (Pompeia e Água Fria)
  "essencial-sp": { pasta: "grupo-essencial", jaTemSite: true },                // Grupo Essencial (Embu das Artes), lead manual, sem cid do Google
  "5183899672853442813": { pasta: "the-house-cafe-bistro" },                 // The House Café e Bistrô (Santana)
  "13441217287299080094": { pasta: "carolis-confeitaria" },                  // Carolis Confeitaria (Sumarezinho)
  "2294218446948535499": { pasta: "kenichi-sushi-mooca" },                   // Kenichi Sushi Mooca
  "10525285452006430930": { pasta: "manden-baoba" },                         // Manden Baobá (Vila Mariana)
  "17937253988009452052": { pasta: "la-dolce-vita-mooca" },                  // La Dolce Vita Mooca
  "14523920013893158595": { pasta: "fuego-celeste" },                        // Fuego Celeste Vila Mariana
  "13139081881647326766": { pasta: "fuego-celeste" },                        // Fuego Celeste Pinheiros
  "aroma-cafe-centro": { pasta: "aroma-cafe-mirante-do-vale" },             // Aroma Café / Aroma Burguer (Mirante do Vale), lead manual
  "16949269988877227290": { pasta: "dezato-gelato-santana" },               // Dezato Gelato Santana
  "13895206548739309548": { pasta: "nina-ruiz-doces-lapa" },                // Nina Ruiz Doces Lapa
  "7843116470907771157": { pasta: "barber-347-santana" },                   // Barber 347 Santana
  "17187617250121969451": { pasta: "barbearia-14-de-novembro" },            // Barbearia 14 De Novembro Butantã
  "16634191870599740799": { pasta: "perola-dos-paes" },                     // Pérola dos Pães Vila Mariana
};

export function linkPrevia(base, lead) {
  const propria = PREVIAS_PROPRIAS[lead.id];
  if (propria) return `${base}/previa/${propria.pasta}/`;
  return `${base}/exemplo/${encodeURIComponent(lead.id)}`;
}

// lead: linha da tabela leads, ou null para a prévia genérica do nicho
export function renderPrevia(env, nicho, lead) {
  const n = NICHOS_PREVIA[nicho] || PADRAO;
  const nome = lead ? nomeLimpo(lead.empresa) : n.nomeExemplo;
  const wa = lead?.whatsapp || "";
  const tel = lead?.telefone || "";
  const nota = lead?.nota != null ? Number(lead.nota).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) : "4,8";
  const aval = lead ? Number(lead.avaliacoes || 0).toLocaleString("pt-BR") : "250";
  const endereco = lead?.endereco || "Rua de Exemplo, 123 - São Paulo, SP";
  const maps = lead?.google_maps || "https://maps.google.com";
  const bairro = lead?.bairro || "São Paulo";
  const autor = env.SEU_NOME || "Pedro";
  const familia = n.fonte.replace(/ /g, "+") + (n.fonte === "Archivo Black" ? "" : ":wght@700");
  const fonteUrl = `https://fonts.googleapis.com/css2?family=${familia}&family=Inter:wght@400;500;600&display=swap`;

  const itensHTML = n.itens.map(([item, preco], i) => `
      <li class="item">
        <div><strong>${esc(item)}</strong><span>${esc(preco)}</span></div>
        ${n.modo === "pedido" ? `<button type="button" class="add" data-i="${i}" aria-label="Adicionar ${esc(item)}">+</button>` : ""}
      </li>`).join("");

  let acao;
  if (n.modo === "agenda") {
    acao = `
      <form id="form" class="card">
        <h2>Agendar horário</h2>
        <label>Serviço<select id="servico">${n.itens.map(([i]) => `<option>${esc(i)}</option>`).join("")}</select></label>
        <div class="row">
          <label>Dia<input type="date" id="dia" required></label>
          <label>Horário<select id="hora">${["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"].map((h) => `<option>${h}</option>`).join("")}</select></label>
        </div>
        <label>Seu nome<input id="nome" required placeholder="Como podemos te chamar?"></label>
        <button class="cta" type="submit">Agendar pelo WhatsApp</button>
      </form>`;
  } else if (n.modo === "encomenda") {
    acao = `
      <form id="form" class="card">
        <h2>Fazer encomenda</h2>
        <label>Produto<select id="servico">${n.itens.map(([i]) => `<option>${esc(i)}</option>`).join("")}</select></label>
        <div class="row">
          <label>Para o dia<input type="date" id="dia" required></label>
          <label>Quantidade<input type="number" id="qtd" min="1" value="1"></label>
        </div>
        <label>Observações<input id="obs" placeholder="Sabor, tema, horário de retirada…"></label>
        <button class="cta" type="submit">Encomendar pelo WhatsApp</button>
      </form>`;
  } else {
    acao = `
      <div class="card" id="carrinho">
        <h2>Seu pedido</h2>
        <ul id="itensPedido"><li class="vazio">Toque em + no cardápio para adicionar.</li></ul>
        <button class="cta" id="pedir" type="button" disabled>Pedir pelo WhatsApp</button>
      </div>`;
  }

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(nome)} · prévia de site</title>
<meta property="og:title" content="${esc(nome)}: prévia do site">
<meta property="og:description" content="${esc(n.chamada)}">
<link rel="stylesheet" href="${fonteUrl}">
<style>
:root{--cor:${n.cor};--cor2:${n.cor2};--bg:#faf8f5;--ink:#1d1d1f;--muted:#6b6b70;--line:#e6e2dc;--card:#ffffff;
  --display:"${n.fonte}",Georgia,serif;--body:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 var(--body)}
.aviso{background:#fff7d6;color:#5a4a00;font-size:.82rem;text-align:center;padding:8px 16px;border-bottom:1px solid #f0e2a0}
.wrap{max-width:980px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-left,0px))}
.hero{background:var(--cor);color:#fff}
.hero .wrap{padding-block:48px 56px;display:flex;flex-direction:column;gap:14px}
.marca{font-family:var(--display);font-size:clamp(2rem,6vw,3.4rem);line-height:1.05;margin:0;text-wrap:balance}
.chamada{font-size:1.15rem;max-width:40ch;margin:0;opacity:.92}
.selo{display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,.12);border-radius:99px;padding:6px 14px;font-size:.9rem;width:fit-content}
.selo b{color:var(--cor2)}
.botoes{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}
.cta{appearance:none;border:0;background:var(--cor2);color:#1d1d1f;font:600 1rem var(--body);padding:12px 20px;border-radius:10px;cursor:pointer;text-decoration:none;display:inline-block}
.cta:disabled{opacity:.45;cursor:not-allowed}
.cta.sec{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.6)}
main .wrap{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:28px;padding-block:40px}
h2{font-family:var(--display);font-size:1.5rem;margin:0 0 14px}
.lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.item{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--line)}
.item div{display:flex;flex-direction:column}
.item span{color:var(--muted);font-size:.92rem}
.add{width:36px;height:36px;border-radius:50%;border:0;background:var(--cor);color:#fff;font-size:1.3rem;cursor:pointer;flex:none}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:12px;align-self:start}
.card .cta{background:var(--cor);color:#fff}
label{display:flex;flex-direction:column;gap:4px;font-size:.88rem;color:var(--muted);flex:1;min-width:0}
input,select{font:inherit;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:10px;background:#fff;width:100%}
.row{display:flex;gap:10px}
#itensPedido{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
#itensPedido li{display:flex;justify-content:space-between;gap:8px}
.vazio{color:var(--muted);font-size:.92rem}
.local{border-top:1px solid var(--line)}
.local .wrap{padding-block:32px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;align-items:center}
.local p{margin:0;max-width:52ch}
.local a{color:var(--cor);font-weight:600}
footer{font-size:.82rem;color:var(--muted);text-align:center;padding:24px 16px 40px}
:focus-visible{outline:2px solid var(--cor2);outline-offset:2px}
@media (max-width:760px){main .wrap{grid-template-columns:minmax(0,1fr)}.hero .wrap{padding-block:36px 40px}}
</style>
</head>
<body>
<div class="aviso">Prévia criada por ${esc(autor)} para mostrar como o site de ${esc(nome)} poderia ficar. Preços e serviços são ilustrativos.</div>
<header class="hero"><div class="wrap">
  <span class="selo">★ <b>${esc(nota)}</b> · ${esc(aval)} avaliações no Google</span>
  <h1 class="marca">${esc(nome)}</h1>
  <p class="chamada">${esc(n.chamada)}</p>
  <div class="botoes">
    <a class="cta" href="#acao">${n.modo === "agenda" ? "Agendar agora" : n.modo === "encomenda" ? "Fazer encomenda" : "Ver cardápio"}</a>
    <a class="cta sec" href="${esc(maps)}" target="_blank" rel="noopener">Como chegar</a>
  </div>
</div></header>
<main><div class="wrap">
  <section>
    <h2>${esc(n.titulo)}</h2>
    <p style="margin:-6px 0 8px;color:var(--muted)">${esc(n.sub)}</p>
    <ul class="lista">${itensHTML}</ul>
  </section>
  <section id="acao">${acao}</section>
</div></main>
<section class="local"><div class="wrap">
  <p><strong>${esc(bairro)}</strong><br>${esc(endereco)}${tel ? `<br>Telefone: ${esc(tel)}` : ""}</p>
  <a href="${esc(maps)}" target="_blank" rel="noopener">Abrir no Google Maps →</a>
</div></section>
<footer>Prévia de site feita por ${esc(autor)} · site simples, rápido e com pedidos pelo WhatsApp</footer>
<script>
const WA=${JSON.stringify(wa)}, ITENS=${JSON.stringify(n.itens)}, MODO=${JSON.stringify(n.modo)};
function abrir(texto){
  if(!WA){alerta("Aqui entra o WhatsApp de vocês. Mensagem que chegaria: \\n\\n"+texto);return}
  window.open("https://wa.me/"+WA+"?text="+encodeURIComponent(texto),"_blank","noopener");
}
function alerta(t){let el=document.getElementById("msgDemo");if(!el){el=document.createElement("p");el.id="msgDemo";el.className="vazio";el.style.whiteSpace="pre-wrap";document.getElementById("acao").firstElementChild.appendChild(el)}el.textContent=t}
const dia=document.getElementById("dia");
if(dia){const h=new Date();h.setDate(h.getDate()+1);dia.min=new Date().toISOString().slice(0,10);dia.value=h.toISOString().slice(0,10)}
const fmtData=d=>d.split("-").reverse().join("/");
const form=document.getElementById("form");
if(form)form.addEventListener("submit",e=>{
  e.preventDefault();
  const s=document.getElementById("servico").value;
  if(MODO==="agenda"){
    abrir("Olá! Quero agendar "+s+" no dia "+fmtData(dia.value)+" às "+document.getElementById("hora").value+". Meu nome é "+document.getElementById("nome").value+".");
  }else{
    const obs=document.getElementById("obs").value;
    abrir("Olá! Quero encomendar "+document.getElementById("qtd").value+"x "+s+" para o dia "+fmtData(dia.value)+"."+(obs?" Obs.: "+obs:""));
  }
});
const pedido={};
function renderPedido(){
  const ul=document.getElementById("itensPedido");if(!ul)return;
  const ks=Object.keys(pedido);
  ul.innerHTML=ks.length?ks.map(i=>"<li><span>"+pedido[i]+"x "+ITENS[i][0]+"</span><span>"+ITENS[i][1]+"</span></li>").join(""):'<li class="vazio">Toque em + no cardápio para adicionar.</li>';
  document.getElementById("pedir").disabled=!ks.length;
}
document.querySelectorAll(".add").forEach(b=>b.addEventListener("click",()=>{const i=b.dataset.i;pedido[i]=(pedido[i]||0)+1;renderPedido()}));
const pedir=document.getElementById("pedir");
if(pedir)pedir.addEventListener("click",()=>abrir("Olá! Quero fazer um pedido: "+Object.keys(pedido).map(i=>pedido[i]+"x "+ITENS[i][0]).join(", ")+"."));
</script>
</body>
</html>`;
}
