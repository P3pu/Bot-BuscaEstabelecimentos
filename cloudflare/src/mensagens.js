// Mensagens de primeiro contato, com teste A/B.
//
// Cada lead recebe uma variante (A, B ou C) sorteada de forma fixa pelo id,
// então o mesmo lead sempre vê a mesma versão. Quando o status sai de
// "a contatar", a variante fica gravada no banco, e o painel compara
// a taxa de resposta de cada uma.
//
// Para trocar o texto de uma variante sem bagunçar o teste, crie uma letra
// nova (ex.: "D") em vez de editar uma já usada.
//
// A variante E não entra no sorteio: vai só para leads com prévia feita à mão
// montada a partir do cardápio em PDF deles (cardapioPdf em PREVIAS_PROPRIAS).
// A variante F também fica fora do sorteio: vai para quem já tem site
// (jaTemSite em PREVIAS_PROPRIAS) e recebe a prévia de uma versão nova.

export const VARIANTES = {
  A: "Elogio + benefício do nicho + pergunta",
  B: "Curta e direta, termina com pergunta",
  C: "Reputação + o que falta + saída educada",
  D: "Já manda o link da prévia com o nome da empresa",
  E: "Cardápio em PDF virou site (só leads com prévia feita à mão)",
  F: "Já tem site: prévia de uma versão nova (só leads com jaTemSite)",
};
// Letras sorteadas entre os leads comuns. Adicione aqui só variantes de teste A/B.
const SORTEIO = ["A", "B", "C", "D"];

// Como cada nicho aparece no texto e qual dor o site resolve.
const NICHOS = {
  "barbearia": {
    plural: "barbearias",
    dor: "agendamento online, onde o cliente escolhe o horário e a confirmação chega no WhatsApp de vocês",
    curta: "uma página com agendamento online",
  },
  "confeitaria bolos": {
    plural: "confeitarias",
    dor: "um catálogo de bolos e doces com encomenda direto pelo WhatsApp",
    curta: "um catálogo online de bolos com encomenda pelo WhatsApp",
  },
  "restaurante": {
    plural: "restaurantes",
    dor: "cardápio online e pedido direto pelo WhatsApp, sem pagar taxa de aplicativo",
    curta: "um cardápio online com pedido pelo WhatsApp, sem taxa de app",
  },
  "sorveteria": {
    plural: "sorveterias",
    dor: "sabores, horários e pedido pelo WhatsApp numa página só",
    curta: "uma página com os sabores e pedido pelo WhatsApp",
  },
  "salão de beleza": {
    plural: "salões de beleza",
    dor: "agendamento online dos serviços, com a confirmação chegando no WhatsApp de vocês",
    curta: "uma página com agendamento online dos serviços",
  },
  "pet shop": {
    plural: "pet shops",
    dor: "agendamento de banho e tosa pelo site, direto no WhatsApp de vocês",
    curta: "uma página para agendar banho e tosa",
  },
  "lanchonete": {
    plural: "lanchonetes",
    dor: "cardápio online e pedido direto pelo WhatsApp, sem pagar taxa de aplicativo",
    curta: "um cardápio online com pedido pelo WhatsApp, sem taxa de app",
  },
  "desentupidora": {
    plural: "empresas de serviço",
    dor: "pedido de orçamento que já chega pronto no WhatsApp, com o problema e o endereço",
    curta: "uma página com pedido de orçamento pelo WhatsApp",
  },
  "padaria": {
    plural: "padarias",
    dor: "produtos, encomendas e horários numa página, com pedido pelo WhatsApp",
    curta: "uma página com produtos e encomendas pelo WhatsApp",
  },
};
const NICHO_PADRAO = {
  plural: "negócios locais",
  dor: "informações, fotos e contato pelo WhatsApp numa página própria",
  curta: "uma página própria com contato pelo WhatsApp",
};

// Tira sufixos que o Google costuma juntar ao nome: "Croma Burguers | Itaquera", "Big Bread - Tatuapé".
export function nomeLimpo(nome) {
  let n = String(nome || "").trim();
  n = n.split(/\s+\|\s+/)[0];
  const m = /^(.{3,}?)\s+[-–]\s+([^-–]{1,25})$/.exec(n);
  if (m) n = m[1];
  return n.trim();
}

export function variantePara(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SORTEIO[h % SORTEIO.length];
}

function redeSocial(link) {
  const l = (link || "").toLowerCase();
  if (l.includes("instagram.com")) return "o Instagram";
  if (l.includes("facebook.com")) return "o Facebook";
  if (l.includes("ifood.com.br")) return "o iFood";
  if (l.includes("tiktok.com")) return "o TikTok";
  if (l.includes("wa.me") || l.includes("whatsapp.com")) return "o WhatsApp";
  return "um link de rede social";
}

const nota = (r) => (r == null ? null : Number(r).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const milhar = (n) => Number(n || 0).toLocaleString("pt-BR");

// lead: { empresa, nicho, situacao (0 sem site, 1 só rede), link_atual, nota, avaliacoes }
// link: endereço da prévia do site deste lead (ver previa.js)
export function mensagemPara(env, lead, variante, link) {
  const eu = env.SEU_NOME || "Pedro";
  const n = NICHOS[lead.nicho] || NICHO_PADRAO;
  const nome = nomeLimpo(lead.empresa);
  const semSite = lead.situacao === 0;
  const rede = redeSocial(lead.link_atual);
  const temNota = lead.nota != null && lead.avaliacoes;

  if (variante === "E") {
    return `Olá, ${nome}! Meu nome é ${eu} e faço sites para ${n.plural} em São Paulo. ` +
      `Vi que o cardápio de vocês está em PDF, e no celular o cliente precisa baixar o arquivo e dar zoom para ler. ` +
      `Montei uma prévia do site de vocês com o cardápio de verdade, com os itens e preços direto na página: ${link} ` +
      `O que acharam? Se não for o momento, é só me avisar.`;
  }

  if (variante === "F") {
    return `Olá, ${nome}! Meu nome é ${eu} e faço sites para ${n.plural} em São Paulo. ` +
      `Vi que vocês já têm site e montei uma prévia de uma versão nova, mais direta no celular, ` +
      `com ${n.dor}: ${link} ` +
      `O que acharam? Se não for o momento, é só me avisar.`;
  }

  if (variante === "D") {
    const achado = semSite
      ? "quem procura vocês no Google não encontra um site"
      : `a página de vocês hoje é só ${rede}`;
    return `Olá, ${nome}! Meu nome é ${eu} e faço sites para ${n.plural} em São Paulo. ` +
      `Vi que ${achado}, então montei uma prévia de como o site de vocês poderia ficar: ${link} ` +
      `O que acharam? Se não for o momento, é só me avisar.`;
  }

  if (variante === "B") {
    const achado = semSite
      ? "não encontrei um site de vocês"
      : `vi que a página de vocês é só ${rede}`;
    return `Oi, tudo bem? Meu nome é ${eu}. Pesquisei ${nome} no Google e ${achado}. ` +
      `Vocês já pensaram em ter ${n.curta}? Se fizer sentido, te mando um exemplo rapidinho.`;
  }

  if (variante === "C") {
    const reputacao = temNota
      ? `Com nota ${nota(lead.nota)} e ${milhar(lead.avaliacoes)} avaliações, vocês já têm a reputação`
      : "Vocês já têm clientes que recomendam";
    const falta = semSite ? "um site para receber quem pesquisa" : `uma página própria além d${rede.slice(0, 1) === "o" ? rede : "e " + rede}`;
    return `Olá, ${nome}! Meu nome é ${eu} e faço sites para ${n.plural} em São Paulo. ` +
      `${reputacao}, só falta ${falta}. ` +
      `Muita gente pesquisa no Google antes de escolher, e o site pode ter ${n.dor}. ` +
      `Posso te mostrar como ficaria com a marca de vocês? Se não for o momento, é só me avisar.`;
  }

  // A
  const elogio = temNota
    ? ` Vi a nota ${nota(lead.nota)} com ${milhar(lead.avaliacoes)} avaliações no Google, parabéns!`
    : "";
  const problema = semSite
    ? "Mas quem procura vocês por lá não encontra um site."
    : `Mas quem procura vocês por lá cai só n${rede.slice(0, 1) === "o" ? rede : "um link de rede social"}.`;
  return `Olá, ${nome}! Meu nome é ${eu} e faço sites para ${n.plural} aqui em São Paulo.${elogio} ` +
    `${problema} Dá para ter ${n.dor}, tudo num site simples. ` +
    `Posso te mostrar um exemplo?`;
}

// Segunda mensagem, para quem não respondeu ao primeiro contato.
export function acompanhamentoPara(env, lead, link, variante) {
  if (variante === "E") {
    return `Oi, ${nomeLimpo(lead.empresa)}! Só passando para saber se viram a prévia do site. ` +
      `O cardápio que hoje está em PDF já aparece inteiro na página, fácil de ler no celular: ${link} ` +
      `Se não for o momento, sem problema, é só me avisar 🙂`;
  }
  if (variante === "F") {
    return `Oi, ${nomeLimpo(lead.empresa)}! Só passando para saber se viram a prévia da nova versão do site: ${link} ` +
      `Se não for o momento, sem problema, é só me avisar 🙂`;
  }
  return `Oi, ${nomeLimpo(lead.empresa)}! Só passando para saber se viram minha mensagem sobre o site. ` +
    `Montei uma prévia de como poderia ficar o de vocês, dá uma olhada: ${link} ` +
    `Se não for o momento, sem problema, é só me avisar 🙂`;
}
