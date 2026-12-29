"use strict";

const $ = id => document.getElementById(id);
// Os nomes ficam aqui para a lista não depender do redes.js, que só carrega ao publicar.
const NOME_REDE = { linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", shorts: "YouTube Shorts", tiktok: "TikTok" };
// O app.py só atende nestes endereços. Fora deles, a página está na internet.
const ONLINE = !["127.0.0.1", "localhost"].includes(location.hostname);
const LIMITE_MIDIA = 200 * 1024 * 1024;
const RESULTADOS = ["visualizacoes", "reacoes", "total_comentarios"];
const MODELOS = [
  ["Página em branco", "Você já sabe o que dizer.", ""],
  ["O que aprendi", "Uma descoberta e três lições.",
    "[A descoberta, em uma frase curta]\n\n[O que aconteceu, com um número ou exemplo]\n\nO que aprendi:\n\n🔹 [Lição 1]\n🔹 [Lição 2]\n🔹 [Lição 3]\n\n[Uma pergunta para quem está lendo]"],
  ["Projeto novo", "O problema, a solução e o resultado.",
    "[O problema que você quis resolver]\n\nPor isso criei [nome do projeto]: [o que ele faz, sem termos técnicos].\n\nComo funciona:\n\n1. [Passo 1]\n2. [Passo 2]\n3. [Passo 3]\n\nUsei [tecnologias]. O mais difícil foi [desafio].\n\nO link está nos comentários. O que você melhoraria?"],
  ["Dica rápida", "Um erro comum e como evitar.",
    "[O erro que muita gente comete]\n\nEu também fazia isso, até [o que mudou].\n\nAgora faço assim:\n\n[A dica, com um exemplo]\n\nVocê faz de outro jeito?"],
];

const ICONES = [
  '<path d="M7 3h7l4 4v14H7zM14 3v4h4"/>',
  '<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',
  '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.500 10.900c-.6.500-.9 1-.9 1.600H9.400c0-.6-.3-1.100-.9-1.600A6 6 0 0 1 12 3z"/>',
];
const ETAPAS = { ideia: ["Ideias", "Ideia"], rascunho: ["Rascunhos", "Rascunho"], agendado: ["Agendados", "Agendado"], publicado: ["Publicados", "Publicado"] };
const TELAS = ["vazio", "editor", "videos", "calendario", "resultados"];

let posts = [], ideias = [], mes = new Date(), perfil = {}, atual = null, aba = "rascunho", aberta = false;
let enderecoMidia = "", pendente = {}, espera = 0, fila = Promise.resolve();
const avisados = new Set();

/* Conversa com o servidor */

let enviar = (caminho, opcoes) => fetch(caminho, opcoes);

async function pedir(metodo, caminho, corpo, cabecalhos = {}) {
  const json = corpo !== undefined && !(corpo instanceof File);
  let resposta;
  try {
    resposta = await enviar(`/api${caminho}`, {
      method: metodo,
      headers: { "X-Gaveta": "1", ...(json && { "Content-Type": "application/json" }), ...cabecalhos },
      body: json ? JSON.stringify(corpo) : corpo,
    });
  } catch {
    throw new Error(ONLINE ? "Não deu para salvar. Recarregue a página." : "O Gaveta não respondeu. Se ele foi fechado, abra de novo pelo Gaveta.bat");
  }
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`Não deu certo: ${dados.erro}.`);
  return dados;
}

function avisar(mensagem, bom = false, desfazer = null) {
  // A janela de publicar fica por cima do aviso, então o erro também aparece nela.
  if (mensagem && !bom && $("passos").open) $("passos-aviso").textContent = mensagem;
  $("aviso").classList.toggle("bom", bom);
  $("aviso").textContent = mensagem;
  if (desfazer) $("aviso").append(botao("Desfazer", desfazer));
  $("aviso").hidden = !mensagem;
  // Uma boa notícia some sozinha. Um erro fica até a próxima ação.
  clearTimeout(esperaAviso);
  if (bom) esperaAviso = setTimeout(() => { $("aviso").hidden = true; }, desfazer ? 12000 : 6000);
}

let esperaAviso = 0;
// Executa uma ação e mostra o erro na tela, se houver.
const tentar = acao => async evento => {
  try { avisar(""); await acao(evento); } catch (erro) { avisar(erro.message); }
};

function trocar(post) {
  posts = posts.map(p => p.id === post.id ? post : p);
}

/* Salvamento automático */

function anotar(campo, valor) {
  Object.assign(posts.find(p => p.id === atual), { [campo]: valor, alterado_em: local(new Date()) });
  pendente[campo] = valor;
  $("salvo").textContent = "Salvando…";
  clearTimeout(espera);
  espera = setTimeout(() => salvar().catch(erro => avisar(erro.message)), 500);
}

// Os envios vão em fila, para um texto antigo nunca passar por cima do novo.
function salvar() {
  clearTimeout(espera);
  const id = atual, dados = pendente;
  if (!Object.keys(dados).length) return fila;
  pendente = {};
  const envio = fila.then(async () => {
    try {
      await pedir("PATCH", `/posts/${id}`, dados);
      if (ONLINE) localStorage.removeItem("pendente");
      if (id === atual && !Object.keys(pendente).length) $("salvo").textContent = "Salvo";
    } catch (erro) {
      if (id === atual) {
        pendente = { ...dados, ...pendente };
        $("salvo").textContent = "Não salvo";
      }
      throw erro;
    }
  });
  fila = envio.catch(() => {});
  return envio;
}

async function alterar(dados) {
  await salvar();
  trocar(await pedir("PATCH", `/posts/${atual}`, dados));
}

/* Lista */

// Sem texto, o nome do arquivo ajuda a saber qual é.
const titulo = post => post.texto.trim().split("\n")[0] || (post.midia_nome ? `${post.midia_tipo === "video/mp4" ? "Vídeo" : "Imagem"}: ${post.midia_nome}` : "Post sem texto");
const local = data => new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const atrasado = post => post.situacao === "agendado" && post.agendado_para <= local(new Date());
const ondeFoi = post => (post.redes ?? []).map(id => NOME_REDE[id]).join(", ");

function quando(texto) {
  const data = new Date(texto), hoje = new Date(), amanha = new Date();
  amanha.setDate(hoje.getDate() + 1);
  const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (data.toDateString() === hoje.toDateString()) return `hoje, ${hora}`;
  if (data.toDateString() === amanha.toDateString()) return `amanhã, ${hora}`;
  return `${data.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" })}, ${hora}`;
}

const ORDEM = {
  rascunho: (a, b) => b.id - a.id,
  agendado: (a, b) => a.agendado_para.localeCompare(b.agendado_para),
  publicado: (a, b) => b.publicado_em.localeCompare(a.publicado_em),
};
const daEtapa = etapa => etapa === "ideia" ? ideias : posts.filter(p => p.situacao === etapa).sort(ORDEM[etapa]);
const parte = (nome, classe, texto = "") => Object.assign(document.createElement(nome), { className: classe, textContent: texto });

// A tela inicial: quantos posts há em cada etapa e os posts da etapa escolhida.
let gavetaInteira = null;

function mostrarInicio() {
  $("vazio").classList.remove("abrindo");
  const hora = new Date().getHours(), nome = perfil.nome?.trim().split(" ")[0];
  $("saudacao").textContent = `${hora < 5 || hora >= 18 ? "Boa noite" : hora < 12 ? "Bom dia" : "Boa tarde"}${nome ? `, ${nome}` : ""}`;
  $("armario").replaceChildren(...Object.entries(ETAPAS).map(([etapa, [plural]]) => {
    const itens = daEtapa(etapa), gaveta = parte("button", "gaveta"), nome = parte("span", "nome", plural);
    gaveta.dataset.situacao = etapa;
    gaveta.ariaPressed = etapa === aba;
    nome.prepend(parte("i", ""));
    gaveta.append(nome, parte("b", "", itens.length));
    gaveta.onclick = () => { const outra = etapa !== aba; aba = etapa; mostrarLista(); $("vazio").classList.toggle("abrindo", outra); $("armario").querySelector(`[data-situacao=${etapa}]`).focus({ preventScroll: true }); };
    return gaveta;
  }));
  mostrarProximo();
  const busca = simples($("busca").value.trim()), itens = busca ? procurar(busca) : daEtapa(aba);
  // Com poucos posts, dá para achar tudo só olhando.
  $("procura").hidden = !busca && posts.length + ideias.length <= 6;
  $("armario").hidden = !!busca;
  $("posts-da-etapa").classList.toggle("busca", !!busca);
  const achados = !busca ? "" : itens.length ? `${itens.length} ${itens.length === 1 ? "encontrado" : "encontrados"}` : "Nada encontrado. Tente outra palavra.";
  if ($("achados").textContent !== achados) $("achados").textContent = achados;
  $("posts-da-etapa").hidden = !!busca && !itens.length;
  $("posts-da-etapa").dataset.situacao = aba;
  $("nome-gaveta").textContent = busca ? "Encontrados" : ETAPAS[aba][0];
  $("fichas").replaceChildren(...itens.slice(0, busca || gavetaInteira === aba ? itens.length : 6).map(item => {
    const etapa = item.situacao ?? "ideia", linha = parte("li", ""), ideia = etapa === "ideia", ficha = botao("", ideia ? () => escreverIdeia(item) : () => abrir(item.id), "ficha");
    ficha.dataset.situacao = etapa;
    ficha.append(parte("strong", "", ideia ? item.texto : titulo(item)));
    const resto = ideia ? "" : item.texto.trim().split("\n").slice(1).join(" ").trim();
    if (resto) ficha.append(parte("span", "", resto));
    const tarde = !ideia && atrasado(item), pe = parte("small", tarde ? "atrasado" : "", ideia ? "Escrever sobre isso" : etapa === "rascunho" ? `Alterado ${quando(item.alterado_em)}` : tarde ? "Hora de publicar" : quando(item.publicado_em ?? item.agendado_para));
    if (busca) pe.prepend(`${ETAPAS[etapa][1]}. `);
    if (etapa === "publicado") pe.append(parte("i", "onde", ondeFoi(item)));
    ficha.append(pe);
    linha.append(ficha);
    if (ideia) {
      linha.className = "com-apagar";
      linha.append(botaoApagar(item, "apagar"));
    }
    return linha;
  }));
  if (!busca && itens.length > 6 && gavetaInteira !== aba) {
    const resto = parte("li", "");
    resto.append(botao(`Ver todos os ${itens.length}`, () => {
      gavetaInteira = aba;
      mostrarInicio();
      $("fichas").children[6].querySelector("button").focus();
    }, "ver-todos"));
    $("fichas").append(resto);
  }
  if (!itens.length) {
    const nada = parte("li", "nada");
    nada.innerHTML = icone('<path d="M3 11V5h18v6M3 11l-1 9h20l-1-9zM9.500 15.500h5"/>');
    nada.append(NADA[aba]);
    $("fichas").append(nada);
  }
  mostrarLembreteDaCopia();
}

// Na busca, "reuniao" acha "Reunião" e "Reuniões", e "livros" acha "livro".
const simples = texto => texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const singular = texto => texto.replace(/[oa]es\b/g, "ao").replace(/s\b/g, "");
function procurar(busca) {
  const palavras = busca.split(/\s+/);
  return Object.keys(ETAPAS).flatMap(daEtapa).filter(item => {
    const texto = simples(`${item.texto} ${item.comentario ?? ""} ${item.midia_nome ?? ""}`);
    return palavras.every(palavra => texto.includes(palavra) || singular(texto).includes(singular(palavra)));
  });
}
$("busca").oninput = () => mostrarInicio();

function mostrarProximo() {
  const proximo = daEtapa("agendado").find(p => !atrasado(p)), [, nome, data] = $("proximo").children;
  $("proximo").hidden = !proximo;
  if (!proximo) return;
  nome.textContent = titulo(proximo);
  data.textContent = quando(proximo.agendado_para);
  $("proximo").onclick = tentar(() => abrir(proximo.id));
}

const NADA = {
  ideia: "Anote no menu um assunto que renda um post.",
  rascunho: "Nenhum rascunho. Escolha um modelo para começar.",
  agendado: "Dê uma data a um rascunho para ele aparecer aqui.",
  publicado: "Nenhum post publicado.",
};

async function escreverIdeia(ideia) {
  await salvar();
  const post = await pedir("POST", `/ideias/${ideia.id}/escrever`);
  ideias = ideias.filter(i => i.id !== ideia.id);
  await entrar(post);
}

function mostrarLista() {
  if (!$("vazio").hidden) mostrarInicio();
  for (const botao of $("abas").children) {
    const { situacao } = botao.dataset;
    botao.setAttribute("aria-pressed", situacao === aba);
    botao.querySelector("b").textContent = situacao === "ideia" ? ideias.length : posts.filter(p => p.situacao === situacao).length;
  }
  if (aba === "ideia") return mostrarIdeias();
  const visiveis = daEtapa(aba);
  $("lista").replaceChildren(...visiveis.map(post => {
    const item = document.createElement("li"), botao = document.createElement("button"), nome = document.createElement("span");
    nome.textContent = titulo(post);
    botao.append(nome);
    if (aba !== "rascunho") {
      const data = document.createElement("small");
      data.textContent = atrasado(post) ? "Hora de publicar" : quando(post.publicado_em ?? post.agendado_para);
      data.classList.toggle("atrasado", atrasado(post));
      botao.append(data);
    }
    if (aba === "publicado") botao.append(parte("small", "", ondeFoi(post)));
    if (post.id === atual) botao.setAttribute("aria-current", "true");
    botao.onclick = tentar(() => abrir(post.id));
    item.append(botao);
    return item;
  }));
  if (!visiveis.length) dizerQueNaoHa();
}

function dizerQueNaoHa() {
  $("lista").replaceChildren(parte("p", "", NADA[aba]));
}

function botao(texto, acao, classe = "") {
  const novo = document.createElement("button");
  novo.textContent = texto;
  novo.className = classe;
  novo.onclick = tentar(acao);
  return novo;
}

function botaoApagar(ideia, classe) {
  const apagar = botao("×", async () => {
    const lista = apagar.closest("ul"), lugar = [...lista.children].indexOf(apagar.closest("li"));
    await pedir("DELETE", `/ideias/${ideia.id}`);
    ideias = ideias.filter(i => i.id !== ideia.id);
    mostrarLista();
    // O teclado continua de onde estava.
    (lista.children[Math.min(lugar, lista.children.length - 1)]?.querySelector("button") ?? $("ideia")).focus();
    avisar("Ideia apagada.", true, async () => {
      ideias.unshift(await pedir("POST", "/ideias", { texto: ideia.texto }));
      mostrarLista();
    });
  }, classe);
  apagar.ariaLabel = apagar.title = "Apagar ideia";
  return apagar;
}

function mostrarIdeias() {
  $("lista").replaceChildren(...ideias.map(ideia => {
    const item = document.createElement("li"), texto = document.createElement("span");
    item.className = "ideia";
    texto.textContent = ideia.texto;
    item.append(texto, botao("Escrever", () => escreverIdeia(ideia)), botaoApagar(ideia));
    return item;
  }));
  if (!ideias.length) dizerQueNaoHa();
}

/* Telas */

function mostrarTela(nome) {
  for (const tela of TELAS) $(tela).hidden = tela !== nome;
  fecharMenu();
  $("abrir-inicio").ariaCurrent = nome === "vazio" ? "page" : null;
  document.querySelector("main").scrollTop = 0;
  for (const tela of ["videos", "calendario", "resultados"]) $(`abrir-${tela}`).ariaCurrent = tela === nome ? "page" : null;
}

// Quando o botão usado some da tela, quem usa o teclado continua no título da tela nova.
let carregou = false;
function manterFoco() {
  const foco = document.activeElement;
  if (!carregou || (foco && foco !== document.body && foco.checkVisibility())) return;
  const tela = $(TELAS.find(id => !$(id).hidden)), alvo = tela.id === "editor" ? $("etapa") : tela.querySelector("h2");
  alvo.tabIndex = -1;
  alvo.focus({ preventScroll: true });
}

async function irPara(nome) {
  await salvar();
  atual = null;
  sessionStorage.removeItem("aberto");
  mostrarTela(nome);
  if (nome === "calendario") mostrarCalendario();
  if (nome === "resultados") mostrarResultados();
  if (nome === "videos") await (await estudio()).mostrarVideos();
  mostrarLista();
  manterFoco();
  lembrar();
}

const diaDe = post => (post.publicado_em ?? post.agendado_para ?? "").slice(0, 10);

function mostrarCalendario() {
  const ano = mes.getFullYear(), m = mes.getMonth(), hoje = local(new Date()).slice(0, 10);
  $("mes").textContent = mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const chave = local(new Date(ano, m, 1, 12)).slice(0, 7);
  const doMes = posts.filter(p => diaDe(p).startsWith(chave));
  const feitos = doMes.filter(p => p.situacao === "publicado").length, marcados = doMes.length - feitos;
  $("ritmo").textContent = doMes.length
    ? `${feitos} ${feitos === 1 ? "publicado" : "publicados"} e ${marcados} ${marcados === 1 ? "agendado" : "agendados"} neste mês.`
    : "Nada neste mês. Clique em um dia para marcar um post.";
  const quantos = new Date(ano, m + 1, 0).getDate();
  const dias = Array.from({ length: quantos }, (_, i) => {
    const dia = document.createElement("div"), data = `${chave}-${String(i + 1).padStart(2, "0")}`;
    dia.className = "dia";
    dia.classList.toggle("hoje", data === hoje);
    dia.classList.toggle("passado", data < hoje);
    if (data < hoje) {
      const numero = document.createElement("span");
      numero.textContent = i + 1;
      dia.append(numero);
    } else {
      const criarNoDia = botao(i + 1, () => criarEm(data), "criar");
      criarNoDia.ariaLabel = criarNoDia.title = `Novo post no dia ${i + 1}`;
      dia.append(criarNoDia);
    }
    const doDia = doMes.filter(p => diaDe(p) === data);
    doDia.sort((a, b) => (a.publicado_em ?? a.agendado_para).localeCompare(b.publicado_em ?? b.agendado_para));
    for (const post of doDia) {
      const feito = post.situacao === "publicado";
      const marcado = botao(titulo(post), () => abrir(post.id), feito ? "marcado feito" : "marcado");
      marcado.title = `${feito ? `Publicado (${ondeFoi(post)})` : "Agendado"}: ${titulo(post)}`;
      dia.append(marcado);
    }
    return dia;
  });
  dias[0].style.gridColumnStart = new Date(ano, m, 1).getDay() + 1;
  $("dias").replaceChildren(...dias);
  // No celular o título não cabe no dia, então os posts do mês vão em uma lista.
  $("do-mes").hidden = !doMes.length;
  $("do-mes").replaceChildren(...doMes.sort((a, b) => diaDe(a).localeCompare(diaDe(b))).map(post => {
    const item = document.createElement("li"), linha = botao("", () => abrir(post.id));
    linha.dataset.situacao = post.situacao;
    linha.append(parte("b", "", Number(diaDe(post).slice(8))), parte("span", "", titulo(post)), parte("small", "", ETAPAS[post.situacao][1]));
    item.append(linha);
    return item;
  }));
}

async function criarEm(data) {
  let hora = `${data}T09:00`;
  // Hoje, às 9h já pode ter passado: marca para daqui a uma hora.
  if (hora <= local(new Date())) hora = local(new Date(Date.now() + 3600000));
  const post = await pedir("POST", "/posts", {});
  await entrar(await pedir("PATCH", `/posts/${post.id}`, { agendado_para: hora }));
}

function mostrarSemResultados(vazia) {
  const caixa = $("sem-resultados"), rascunho = daEtapa("rascunho")[0], [nome, texto] = caixa.querySelectorAll("strong, p"), acao = caixa.querySelector("button");
  caixa.hidden = !vazia;
  nome.textContent = "Descubra o que funciona melhor";
  texto.textContent = "Depois de publicar, anote as visualizações, reações e comentários. O Gaveta compara os seus posts.";
  acao.textContent = rascunho ? "Continuar um rascunho" : "Escrever um post";
  acao.onclick = rascunho ? tentar(() => abrir(rascunho.id)) : novoPost;
}

const numero = n => (n ?? 0).toLocaleString("pt-BR");

function mostrarResultados() {
  const publicados = posts.filter(p => p.situacao === "publicado");
  const medidos = publicados.filter(p => p.visualizacoes !== null).sort((a, b) => b.visualizacoes - a.visualizacoes);
  const faltam = publicados.filter(p => p.visualizacoes === null);
  const maior = medidos[0]?.visualizacoes ?? 0;
  const media = medidos.reduce((soma, p) => soma + p.visualizacoes, 0) / medidos.length;
  $("resumo").textContent = medidos.length > 1
    ? `Seu post mais visto teve ${numero(maior)} visualizações. A média é ${numero(Math.round(media))}.`
    : medidos.length ? "Anote os números de mais um post para comparar."
      : publicados.length ? "Abra um post publicado e anote os números que a rede mostra."
        : "Quando você publicar um post, anote aqui como ele foi.";
  mostrarSemResultados(!medidos.length && !faltam.length);
  $("caixa-tabela").hidden = $("placar").hidden = !medidos.length;
  const vistas = medidos.reduce((soma, p) => soma + p.visualizacoes, 0), reagiram = medidos.reduce((soma, p) => soma + p.reacoes + p.total_comentarios, 0);
  $("placar").replaceChildren(...[
    ["Visualizações", numero(vistas)], ["Reações e comentários", numero(reagiram)],
    ["Interação média", `${(vistas ? 100 * reagiram / vistas : 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`], ["Posts medidos", numero(medidos.length)],
  ].map(([nome, valor]) => {
    const caixa = parte("div", "cartao");
    caixa.append(parte("dt", "", nome), parte("dd", "", valor));
    return caixa;
  }));
  $("linhas").replaceChildren(...medidos.map(post => {
    const linha = document.createElement("tr");
    const celulas = Array.from({ length: 5 }, () => linha.insertCell());
    celulas[0].append(botao(titulo(post), () => abrir(post.id)));
    const medida = document.createElement("div"), barra = document.createElement("i");
    medida.className = "medida";
    // Sobra espaço para o número ao lado da maior barra.
    barra.style.width = `${maior ? 72 * post.visualizacoes / maior : 0}%`;
    medida.append(barra, numero(post.visualizacoes));
    celulas[1].append(medida);
    const interacao = post.visualizacoes ? 100 * (post.reacoes + post.total_comentarios) / post.visualizacoes : 0;
    [[numero(post.reacoes), "reações"], [numero(post.total_comentarios), "comentários"],
      [`${interacao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`, "interação"]].forEach(([valor, nome], i) => {
      celulas[i + 2].textContent = valor;
      celulas[i + 2].dataset.nome = nome;
    });
    return linha;
  }));
  $("faltam").hidden = !faltam.length;
  $("lista-faltam").replaceChildren(...faltam.map(post => {
    const item = document.createElement("li");
    item.append(botao(titulo(post), async () => { await abrir(post.id); $("visualizacoes").focus(); }));
    return item;
  }));
}

/* Editor */

async function abrir(id) {
  await salvar();
  // Um clique na notificação pode trocar de post com a janela de publicar aberta.
  if (id !== atual) $("passos").close();
  atual = id;
  aberta = false;
  const post = posts.find(p => p.id === id);
  // Recarregar a página volta para o mesmo post. Uma visita nova começa no início.
  if (post) sessionStorage.setItem("aberto", id); else sessionStorage.removeItem("aberto");
  mostrarTela(post ? "editor" : "vazio");
  if (post) {
    aba = post.situacao;
    $("texto").value = post.texto;
    $("comentario").value = post.comentario;
    $("salvo").textContent = "";
    mostrarSituacao(post);
    mostrarMidia(post);
    mostrarPrevia();
  }
  mostrarLista();
  manterFoco();
}

function mostrarSituacao(post) {
  const publicado = post.situacao === "publicado";
  const data = post.agendado_para ?? "";
  $("etapa").textContent = ETAPAS[post.situacao][1];
  $("etapa").dataset.situacao = post.situacao;
  if ($("agendado").value !== data) $("agendado").value = data;
  $("agendado").parentElement.hidden = publicado;
  $("numeros").hidden = !publicado;
  for (const campo of RESULTADOS) $(campo).value = post[campo] ?? "";
  $("tirar-data").hidden = publicado || !post.agendado_para;
  $("voltar-rascunho").hidden = !publicado;
  const faltam = (post.redes?.length ?? 0) < Object.keys(NOME_REDE).length;
  $("publicar").textContent = !publicado ? "Publicar" : faltam ? "Publicar em outra rede" : "Publicar de novo";
  $("foi-para").hidden = !publicado;
  $("foi-para").textContent = `Publicado em: ${ondeFoi(post)}`;
  $("excluir").textContent = "Excluir";
  $("excluir").classList.remove("confirmar");
}

function mostrarMidia(post) {
  $("midia-nome").textContent = post.midia_nome ?? "";
  $("tirar-midia").hidden = !post.midia_nome;
  $("por-midia").textContent = post.midia_nome ? "Trocar" : "Escolher arquivo";
  $("editar-video").textContent = post.midia_tipo?.startsWith("video/") ? "Editar vídeo" : "Criar vídeo";
  $("previa-midia").replaceChildren();
  if (!post.midia_nome) return;
  const video = post.midia_tipo.startsWith("video/"), midia = document.createElement(video ? "video" : "img");
  const endereco = `/api/posts/${post.id}/midia`;
  if (ONLINE) {
    enviar(endereco).then(resposta => resposta.ok ? resposta.blob() : Promise.reject()).then(blob => {
      // A pessoa pode ter aberto outro post enquanto isso.
      if (!midia.isConnected) return;
      URL.revokeObjectURL(enderecoMidia);
      midia.src = enderecoMidia = URL.createObjectURL(blob);
    }).catch(() => avisar("Não deu para abrir o arquivo deste post. Escolha o arquivo de novo."));
  } else midia.src = `${endereco}?${post.midia_arquivo}`;
  if (video) midia.controls = true; else midia.alt = "Imagem do post";
  $("previa-midia").append(midia);
}

function dicas(texto) {
  const lista = [], primeira = texto.trim().split("\n")[0];
  if (/\[[^\]\n]+\]/.test(texto)) lista.push("Faltam trechos entre colchetes.");
  if (primeira.length > 140) lista.push("Primeira linha longa. Diga o principal em até 140 caracteres.");
  if (/https?:\/\/|www\./i.test(texto)) lista.push("Há um link no texto. Ele também pode ir no primeiro comentário.");
  const hashtags = texto.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
  if (hashtags > 5) lista.push(`São ${hashtags} hashtags. De três a cinco costumam bastar.`);
  if (texto.split(/\n\s*\n/).some(p => p.length > 400)) lista.push("Há um parágrafo longo. Divida para facilitar no celular.");
  return lista;
}

function mostrarPrevia() {
  const texto = $("texto").value.trim(), previa = $("previa-texto");
  $("contagem").textContent = `${$("texto").value.length.toLocaleString("pt-BR")} de 3.000 caracteres`;
  $("quanto").value = $("texto").value.length;
  $("dicas").replaceChildren(...dicas(texto).map(dica => {
    const item = document.createElement("li");
    item.textContent = dica;
    return item;
  }));
  previa.textContent = texto || "Seu texto aparece aqui enquanto você escreve.";
  previa.classList.toggle("sem-texto", !texto);
  previa.classList.add("cortado");
  const cortou = previa.scrollHeight > previa.clientHeight + 4;
  previa.classList.toggle("cortado", !aberta);
  $("mais").hidden = !cortou;
  $("mais").textContent = aberta ? "menos" : "…mais";
  $("publicar").disabled = $("post-video").hidden = !texto;
}

function mostrarPerfil() {
  $("autor").textContent = perfil.nome || "Seu nome";
  $("descricao").textContent = perfil.descricao || "Seu título profissional";
  $("perfil-autor").textContent = perfil.nome || "Seu nome";
  $("perfil-titulo-curto").textContent = perfil.descricao || "Preencha para a prévia";
  $("perfil-inicial").textContent = $("inicial").textContent = [...(perfil.nome || "?")][0].toUpperCase();
}

/* Lembretes */

function lembrar() {
  const vencidos = posts.filter(atrasado);
  $("na-hora").hidden = !vencidos.length || (vencidos.length === 1 && vencidos[0].id === atual);
  $("na-hora").textContent = vencidos.length === 1
    ? `Hora de publicar: ${titulo(vencidos[0])}` : `${vencidos.length} posts esperando para publicar`;
  $("na-hora").onclick = tentar(async () => { await abrir(vencidos[0].id); lembrar(); });
  document.title = vencidos.length ? `(${vencidos.length}) Gaveta` : "Gaveta";
  for (const post of vencidos) {
    if (avisados.has(post.id + post.agendado_para)) continue;
    avisados.add(post.id + post.agendado_para);
    if (window.Notification?.permission !== "granted") continue;
    try {
      const aviso = new Notification("Hora de publicar", { body: titulo(post) });
      aviso.onclick = () => { focus(); abrir(post.id); };
    } catch { /* O Chrome do Android não aceita: fica só o aviso na página. */ }
  }
}

/* Botões */

async function criar(texto) {
  await salvar();
  await entrar(await pedir("POST", "/posts", { texto }));
}

// Um clique duplo criaria dois vídeos.
let abrindoVideo = false;
async function umVideo(acao) {
  if (abrindoVideo) return;
  abrindoVideo = true;
  try { await acao(await estudio()); } finally { abrindoVideo = false; }
}

// Mostra um post que acabou de ser criado.
async function entrar(post) {
  posts.unshift(post);
  await abrir(post.id);
  lembrar();
  $("texto").setSelectionRange(0, 0);
  $("texto").scrollTop = 0;
  $("texto").focus();
}

const icone = formas => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${formas}</svg>`;
for (const [i, [nome, descricao, texto]] of MODELOS.entries()) {
  const botao = document.createElement("button"), forte = document.createElement("strong"), linha = document.createElement("span");
  forte.textContent = nome;
  linha.textContent = descricao;
  botao.innerHTML = icone(ICONES[i]);
  botao.append(forte, linha);
  botao.onclick = tentar(() => criar(texto));
  $("modelos").append(botao);
}

const comVideo = botao("", () => umVideo(editor => editor.criarProjeto()), "com-video"), nomeVideo = document.createElement("strong"), linhaVideo = document.createElement("span");
nomeVideo.textContent = "Vídeo";
linhaVideo.textContent = "Corte, legende e poste.";
comVideo.innerHTML = icone('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.500v5l4.500-2.500z"/>');
comVideo.append(nomeVideo, linhaVideo);
$("modelos").append(comVideo);

// Um rascunho vazio que sobrou é reaproveitado.
const novoPost = tentar(async () => {
  const vazio = posts.find(p => p.situacao === "rascunho" && !p.texto.trim() && !p.comentario.trim() && !p.midia_nome);
  if (!vazio) return criar("");
  await abrir(vazio.id);
  $("texto").focus();
});
$("novo").onclick = novoPost;
$("primeiro-video").onclick = tentar(() => umVideo(editor => editor.criarProjeto()));
$("abrir-inicio").onclick = tentar(async () => { await abrir(null); lembrar(); });
for (const botao of $("abas").children) botao.onclick = () => { aba = botao.dataset.situacao; mostrarLista(); };
$("texto").oninput = () => { anotar("texto", $("texto").value); mostrarPrevia(); mostrarLista(); };
$("form-ideia").onsubmit = evento => {
  evento.preventDefault();
  tentar(async () => {
    const texto = $("ideia").value.trim();
    if (!texto) return;
    ideias.unshift(await pedir("POST", "/ideias", { texto }));
    $("ideia").value = "";
    aba = "ideia";
    mostrarLista();
  })();
};
const NUMERO_INVALIDO = "Esse número não foi salvo. Use um número inteiro, de 0 a 1 bilhão.";
for (const campo of RESULTADOS) {
  $(campo).oninput = () => {
    if ($(campo).checkValidity()) {
      if ($("aviso").textContent === NUMERO_INVALIDO) avisar("");
      anotar(campo, $(campo).value === "" ? null : Number($(campo).value));
    } else {
      $("salvo").textContent = "Não salvo";
      avisar(NUMERO_INVALIDO);
    }
  };
}
$("abrir-videos").onclick = tentar(() => irPara("videos"));
$("abrir-calendario").onclick = tentar(() => { mes = new Date(); return irPara("calendario"); });
$("abrir-resultados").onclick = tentar(() => irPara("resultados"));
for (const [id, passo] of [["mes-anterior", -1], ["mes-seguinte", 1]]) {
  $(id).onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() + passo, 1); mostrarCalendario(); };
}
$("mes-hoje").onclick = () => { mes = new Date(); mostrarCalendario(); };
$("duplicar").onclick = tentar(async () => {
  await salvar();
  await entrar(await pedir("POST", `/posts/${atual}/duplicar`));
});
$("comentario").oninput = () => anotar("comentario", $("comentario").value);
$("mais").onclick = () => { aberta = !aberta; mostrarPrevia(); };

$("agendado").onchange = tentar(async () => {
  const valor = $("agendado").value;
  // Enquanto o ano é digitado, passa por valores como 0002 e 0202.
  if (valor < "2000") return;
  // O navegador só deixa pedir permissão logo depois de uma ação da pessoa.
  if (window.Notification?.permission === "default") Notification.requestPermission();
  await alterar({ agendado_para: valor });
  await abrir(atual);
  lembrar();
});
$("tirar-data").onclick = tentar(async () => { await alterar({ agendado_para: null }); await abrir(atual); lembrar(); });
$("voltar-rascunho").onclick = tentar(async () => { await alterar({ publicado: false }); await abrir(atual); lembrar(); });

$("excluir").onclick = tentar(async () => {
  if (!$("excluir").classList.contains("confirmar")) {
    $("excluir").classList.add("confirmar");
    $("excluir").textContent = "Excluir mesmo?";
    return;
  }
  clearTimeout(espera);
  pendente = {};
  await fila;
  await pedir("DELETE", `/posts/${atual}`);
  posts = posts.filter(p => p.id !== atual);
  await abrir(null);
  lembrar();
});
$("excluir").onblur = () => mostrarSituacao(posts.find(p => p.id === atual) ?? {});

// O tipo vem só do nome do arquivo, então o conteúdo também é conferido. No vídeo,
// basta o formato: o LinkedIn aceita alguns que este navegador não toca.
async function conferirMidia(arquivo) {
  if (arquivo.type === "video/mp4") {
    if (await arquivo.slice(4, 8).text() === "ftyp") return;
    throw new Error("Este arquivo não é um vídeo MP4 ou está estragado.");
  }
  const imagem = new Image();
  imagem.src = URL.createObjectURL(arquivo);
  try {
    await imagem.decode();
  } catch {
    throw new Error("Não deu para abrir esta imagem. Ela pode estar estragada.");
  } finally {
    URL.revokeObjectURL(imagem.src);
  }
}

$("por-midia").onclick = () => $("arquivo").click();
$("arquivo").onchange = tentar(async () => {
  const arquivo = $("arquivo").files[0], id = atual;
  $("arquivo").value = "";
  if (!arquivo) return;
  if (!$("arquivo").accept.split(",").includes(arquivo.type)) throw new Error("Use uma imagem (PNG, JPG, GIF, WebP) ou um vídeo MP4.");
  if (arquivo.size > LIMITE_MIDIA) throw new Error("O arquivo passa de 200 MB.");
  await conferirMidia(arquivo);
  if (id !== atual) return; // A pessoa abriu outro post enquanto isso.
  await salvar();
  $("midia-nome").textContent = "Enviando…";
  try {
    trocar(await pedir("PUT", `/posts/${id}/midia`, arquivo, { "Content-Type": arquivo.type, "X-Nome": encodeURIComponent(arquivo.name) }));
  } finally {
    if (id === atual) mostrarMidia(posts.find(p => p.id === id));
  }
});
$("tirar-midia").onclick = tentar(async () => {
  await salvar();
  const post = await pedir("DELETE", `/posts/${atual}/midia`);
  trocar(post);
  mostrarMidia(post);
  $("por-midia").focus();
});

$("restaurar").onclick = () => $("arquivo-copia").click();
$("arquivo-copia").onchange = tentar(async () => {
  const arquivo = $("arquivo-copia").files[0];
  $("arquivo-copia").value = "";
  if (!arquivo) return;
  await salvar();
  avisar("Restaurando…", true);
  const novos = await pedir("POST", "/copia", arquivo, { "Content-Type": "application/zip" });
  [posts, ideias, perfil] = await Promise.all([pedir("GET", "/posts"), pedir("GET", "/ideias"), pedir("GET", "/perfil")]);
  mostrarPerfil();
  await abrir(null);
  lembrar();
  const partes = [[novos.posts, "post", "posts"], [novos.ideias, "ideia", "ideias"]]
    .filter(([n]) => n).map(([n, um, varios]) => `${n} ${n === 1 ? um : varios}`);
  if (novos.perfil) partes.push("seu perfil");
  avisar(partes.length ? `Cópia restaurada: ${partes.join(", ").replace(/, ([^,]*)$/, " e $1")}.` : "Tudo o que está nesta cópia já estava aqui.", true);
});

/* Vídeo */

// O editor é grande, então só carrega quando alguém usa.
let carregado;
function estudio() {
  protegerDados(); // Os vídeos em edição ficam no navegador nas duas versões.
  carregado ??= import("/estudio.js").then(modulo => {
    modulo.preparar({
      avisar,
      usar: porVideo,
      abrirPost: () => abrir(atual),
      // Volta para a tela de onde a pessoa saiu.
      fechar: () => $("videos").hidden ? manterFoco() : irPara("videos"),
    });
    return modulo;
  }).catch(() => { carregado = null; throw new Error("O editor de vídeo não abriu. Recarregue a página."); });
  return carregado;
}

// Coloca o vídeo pronto no post dele, ou em um rascunho novo.
async function porVideo(arquivo, id) {
  if (arquivo.size > LIMITE_MIDIA) throw new Error("O vídeo passa de 200 MB. Baixe o MP4 e publique direto.");
  if (!posts.some(p => p.id === id)) {
    const novo = await pedir("POST", "/posts", {});
    posts.unshift(novo);
    id = novo.id;
  }
  const post = await pedir("PUT", `/posts/${id}/midia`, arquivo, { "Content-Type": arquivo.type, "X-Nome": encodeURIComponent(arquivo.name) });
  trocar(post);
  atual = id;
  return post;
}

$("novo-video").onclick = tentar(() => umVideo(editor => editor.criarProjeto()));
$("abrir-copia-video").onclick = () => $("arquivo-video").click();
$("arquivo-video").onchange = tentar(async () => {
  const [arquivo] = $("arquivo-video").files;
  $("arquivo-video").value = "";
  if (arquivo) await (await estudio()).abrirCopia(arquivo);
});
async function arquivoDoPost(post) {
  if (!post.midia_nome) return null;
  const resposta = await enviar(`/api/posts/${post.id}/midia`);
  if (!resposta.ok) throw new Error("Não deu para abrir o arquivo deste post. Escolha o arquivo de novo.");
  return new File([await resposta.blob()], post.midia_nome, { type: post.midia_tipo });
}

const nomeDoVideo = post => post.texto.trim() ? titulo(post).slice(0, 60) : "Meu vídeo";
$("editar-video").onclick = tentar(() => umVideo(async editor => {
  await salvar();
  const post = posts.find(p => p.id === atual);
  await editor.editarDoPost(post.id, nomeDoVideo(post), post.midia_tipo?.startsWith("video/") ? post.midia_arquivo : null, () => arquivoDoPost(post), post.midia_arquivo);
}));
$("post-video").onclick = tentar(() => umVideo(async editor => {
  await salvar();
  const post = posts.find(p => p.id === atual), imagem = post.midia_tipo?.startsWith("image/") ? await arquivoDoPost(post) : null;
  await editor.transformarPost({ post: post.id, midia: post.midia_arquivo, nome: nomeDoVideo(post), texto: post.texto, autor: perfil.nome?.trim() ?? "", imagem });
}));

/* Menu do celular */

function fecharMenu() {
  document.querySelector("aside").classList.remove("aberto");
  $("menu").ariaExpanded = "false";
}
$("menu").onclick = () => { $("menu").ariaExpanded = String(document.querySelector("aside").classList.toggle("aberto")); };

/* Publicação */

// O que a janela aberta está publicando. Cada abertura cria outro objeto, então uma
// leitura demorada de um post nunca aparece na janela de outro.
let vez = null, moduloRedes;

function carregarRedes() {
  moduloRedes ??= import("/redes.js").catch(() => { moduloRedes = null; throw new Error("Não deu para abrir a publicação. Recarregue a página."); });
  return moduloRedes;
}

const postDaVez = () => posts.find(p => p.id === vez.id);
const redeDaVez = () => vez.modulo.REDES.find(rede => rede.id === vez.rede);
// No LinkedIn vale o texto do post. Nas outras, o que a pessoa editou ou uma adaptação dele.
const textoDaRede = post => vez.rede === "linkedin" ? post.texto.trim() : post.textos?.[vez.rede] || vez.modulo.adaptar(vez.rede, post.texto);
const comoColar = () => matchMedia("(pointer: coarse)").matches ? "toque e segure para colar" : "cole com Ctrl+V";

$("publicar").onclick = tentar(async () => {
  await salvar();
  const id = atual, modulo = await carregarRedes();
  if (id !== atual) return;
  const post = posts.find(p => p.id === id), feitas = post.redes ?? [];
  vez = { id, modulo, rede: modulo.REDES.find(r => !feitas.includes(r.id))?.id ?? "linkedin", arquivo: null, midia: post.midia_nome ? { tipo: post.midia_tipo, largura: null, altura: null, duracao: null, tamanho: null } : null };
  $("rede-escolha").replaceChildren($("rede-escolha").firstElementChild, ...modulo.REDES.map(rede => {
    const rotulo = parte("label", ""), opcao = Object.assign(document.createElement("input"), { type: "radio", name: "rede", value: rede.id });
    opcao.onchange = () => { vez.rede = rede.id; $("passos-aviso").textContent = ""; mostrarRede(); };
    rotulo.append(opcao, rede.nome, parte("small", "", "publicado"));
    return rotulo;
  }));
  $("baixar").href = `/api/posts/${id}/midia`;
  $("baixar").download = post.midia_nome ?? "";
  $("passos-aviso").textContent = "";
  mostrarRede();
  $("passos").showModal();
  $("rede-escolha").querySelector(":checked").focus();
  // O arquivo fica pronto antes do clique: compartilhar não pode esperar por ele.
  if (post.midia_nome) lerArquivo(vez, post).catch(erro => { if (vez?.id === id) $("passos-aviso").textContent = erro.message; });
});

async function lerArquivo(desta, post) {
  const arquivo = await arquivoDoPost(post);
  const medidas = await medir(arquivo);
  if (vez !== desta) return;
  vez.arquivo = arquivo;
  vez.midia = { tipo: arquivo.type, tamanho: arquivo.size, ...medidas };
  mostrarRede(false);
}

// Largura, altura e duração, quando o navegador consegue ler. Nunca falha nem trava.
function medir(arquivo) {
  const video = arquivo.type.startsWith("video/");
  const peca = document.createElement(video ? "video" : "img"), endereco = URL.createObjectURL(arquivo);
  return new Promise(pronto => {
    const acabar = () => {
      clearTimeout(limite);
      pronto({
        largura: (video ? peca.videoWidth : peca.naturalWidth) || null,
        altura: (video ? peca.videoHeight : peca.naturalHeight) || null,
        duracao: video && Number.isFinite(peca.duration) ? peca.duration : null,
      });
      peca.onload = peca.onloadedmetadata = peca.onerror = null;
      peca.removeAttribute("src");
      URL.revokeObjectURL(endereco);
    };
    const limite = setTimeout(acabar, 8000);
    if (video) { peca.preload = "metadata"; peca.onloadedmetadata = acabar; } else peca.onload = acabar;
    peca.onerror = acabar;
    peca.src = endereco;
  });
}

// Mostra a rede escolhida. O texto só é refeito quando a rede ou o post mudam,
// para não tirar o cursor de quem está escrevendo.
function mostrarRede(comTexto = true) {
  const post = postDaVez(), rede = redeDaVez(), linkedin = rede.id === "linkedin", feitas = post.redes ?? [];
  for (const opcao of $("rede-escolha").querySelectorAll("input")) {
    opcao.checked = opcao.value === rede.id;
    opcao.parentElement.querySelector("small").hidden = !feitas.includes(opcao.value);
  }
  if (comTexto) $("rede-texto").value = textoDaRede(post);
  $("rede-texto").readOnly = linkedin;
  $("rede-rotulo").textContent = linkedin ? "Texto do post" : `Texto para ${rede.nome}`;
  $("rede-refazer").hidden = linkedin;
  $("copiar-abrir").href = rede.endereco;
  $("passo-midia").hidden = !post.midia_nome;
  $("passo-comentario").hidden = !rede.comentario || !post.comentario.trim();
  // Só no celular: no computador, a janela de compartilhar não leva às redes.
  $("compartilhar").hidden = !(vez.arquivo && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [vez.arquivo] }));
  $("publiquei").disabled = false;
  $("publiquei").textContent = feitas.includes(rede.id) ? `Não publiquei no ${rede.nome}` : `Já publiquei no ${rede.nome}`;
  conferirRede();
}

// O que muda a cada letra: contagem, partes para copiar e problemas.
function conferirRede() {
  const post = postDaVez(), rede = redeDaVez(), texto = $("rede-texto").value;
  $("rede-contagem").textContent = `${numero([...texto].length)} de ${numero(rede.limite)} caracteres`;
  vez.partes = vez.modulo.partes(rede.id, texto);
  const [primeira, ...outras] = vez.partes, varias = outras.length > 0;
  $("passo-texto").textContent = `Copie ${varias ? "cada parte" : "o texto"} e abra o ${rede.nome}.`;
  $("copiar-abrir").textContent = varias ? `Copiar ${primeira.nome.toLowerCase()} e abrir` : "Copiar e abrir";
  $("rede-partes").replaceChildren(...outras.map(outra => botao(`Copiar ${outra.nome.toLowerCase()}`, () => copiarParte(outra))));
  const problemas = vez.modulo.conferir(rede.id, texto, vez.midia);
  const linhas = problemas.map(({ tipo, texto }) => parte("li", tipo, `${tipo === "impede" ? "Precisa arrumar" : "Atenção"}: ${texto}`));
  // Trocar a lista sem mudança faria o leitor de tela repetir tudo.
  if (linhas.map(l => l.textContent).join() !== [...$("rede-problemas").children].map(l => l.textContent).join()) $("rede-problemas").replaceChildren(...linhas);
  const semVideo = !post.midia_tipo?.startsWith("video/") && ["shorts", "tiktok"].includes(rede.id);
  $("vertical").hidden = !semVideo && !problemas.some(p => p.vertical);
}

async function copiar(texto, mensagem, falha = "O navegador não deixou copiar. Selecione o texto e copie.") {
  try {
    await navigator.clipboard.writeText(texto);
    $("passos-aviso").textContent = mensagem;
  } catch {
    $("passos-aviso").textContent = falha;
  }
}

function copiarParte({ nome, texto }) {
  if (!texto) { $("passos-aviso").textContent = "Não há texto para copiar."; return; }
  return copiar(texto, `${nome} ${nome === "Descrição" ? "copiada" : "copiado"}. No ${redeDaVez().nome}, ${comoColar()}.`);
}

$("rede-texto").oninput = () => {
  if (vez.rede === "linkedin" || vez.id !== atual) return;
  anotar("textos", { ...postDaVez().textos, [vez.rede]: $("rede-texto").value });
  conferirRede();
};
$("rede-refazer").onclick = () => {
  if (vez.id !== atual) return;
  const textos = { ...postDaVez().textos };
  delete textos[vez.rede];
  anotar("textos", textos);
  mostrarRede();
  $("passos-aviso").textContent = "Texto refeito a partir do post.";
};
// É um link de verdade, que o navegador não bloqueia. A cópia começa no mesmo clique.
$("copiar-abrir").onclick = () => { copiarParte(vez.partes[0]); };
$("compartilhar").onclick = () => {
  const texto = $("rede-texto").value.trim();
  // Alguns aplicativos descartam o texto, então ele vai copiado também.
  if (texto) copiar(texto, "Texto copiado. Se o aplicativo abrir sem ele, toque e segure para colar.", "Não deu para copiar o texto. Se o aplicativo abrir sem ele, volte e copie.");
  navigator.share({ files: [vez.arquivo], text: texto }).catch(erro => {
    if (erro.name !== "AbortError") $("passos-aviso").textContent = "Não deu para compartilhar. Baixe o arquivo e envie pelo aplicativo.";
  });
};
$("copiar-comentario").onclick = () => copiar($("comentario").value.trim(), "Comentário copiado.", "O navegador não deixou copiar. Copie o comentário direto do editor.");
$("fechar-passos").onclick = () => $("passos").close();
// Solta o arquivo da memória. Se a janela já foi reaberta, fica como está.
$("passos").onclose = () => { if (!$("passos").open) vez = null; };

$("fazer-vertical").onclick = tentar(async () => {
  const id = vez.id;
  // O editor abre por baixo de qualquer janela, então esta sai antes.
  $("passos").close();
  await umVideo(async editor => {
    await salvar();
    if (id !== atual) return;
    const post = posts.find(p => p.id === id);
    if (post.midia_nome) {
      await editor.versaoVertical({ post: id, nome: nomeDoVideo(post), midia: post.midia_arquivo, buscar: () => arquivoDoPost(post) });
    } else {
      await editor.transformarPost({ post: id, midia: post.midia_arquivo, nome: nomeDoVideo(post), texto: post.texto, autor: perfil.nome?.trim() ?? "", imagem: null, formato: "9:16" });
    }
  });
});

// Marca só a rede escolhida e passa para a próxima que falta. Se já estava marcada, desmarca.
$("publiquei").onclick = async () => {
  const desta = vez, id = desta.id, rede = redeDaVez();
  $("publiquei").disabled = true;
  try {
    await salvar();
    const post = posts.find(p => p.id === id), feitas = post.redes ?? [], tirar = feitas.includes(rede.id);
    const redes = tirar ? feitas.filter(r => r !== rede.id) : [...feitas, rede.id], publicado = redes.length > 0;
    // Sem repetir "publicado", a data da primeira publicação não muda.
    const novo = await pedir("PATCH", `/posts/${id}`, { redes, ...(publicado !== (post.situacao === "publicado") && { publicado }) });
    trocar({ ...novo, ...(id === atual && pendente) });
    if (id === atual) await abrir(id);
    lembrar();
    if (vez !== desta) return;
    if (tirar) {
      mostrarRede();
      $("passos-aviso").textContent = `${rede.nome} desmarcado.`;
      return;
    }
    const todas = vez.modulo.REDES, lugar = todas.findIndex(r => r.id === rede.id);
    const proxima = [...todas.slice(lugar + 1), ...todas.slice(0, lugar)].find(r => !novo.redes.includes(r.id));
    if (proxima) vez.rede = proxima.id;
    mostrarRede();
    $("passos-aviso").textContent = `Marcado como publicado no ${rede.nome}. ${proxima ? `Agora: ${proxima.nome}.` : "Não falta nenhuma rede."}`;
    $("rede-escolha").querySelector(":checked").focus();
  } catch (erro) {
    if (vez !== desta) return avisar(erro.message);
    $("publiquei").disabled = false;
    $("passos-aviso").textContent = erro.message;
  }
};

$("abrir-perfil").onclick = () => {
  $("perfil-nome").value = perfil.nome;
  $("perfil-descricao").value = perfil.descricao;
  $("perfil").showModal();
};
$("fechar-perfil").onclick = () => $("perfil").close();
$("form-perfil").onsubmit = tentar(async () => {
  perfil = await pedir("PATCH", "/perfil", { nome: $("perfil-nome").value.trim(), descricao: $("perfil-descricao").value.trim() });
  mostrarPerfil();
  mostrarLista();
});

/* Dados no navegador */

// Sem este pedido, o navegador pode apagar tudo quando falta espaço no aparelho.
let protegido;
function protegerDados() {
  protegido ??= navigator.storage?.persist?.().catch(() => false);
}

// Na versão online, a cópia é a única garantia, então vale lembrar dela.
const DIAS_DA_COPIA = 14;
function mostrarLembreteDaCopia() {
  const ultima = Number(localStorage.getItem("ultima-copia")), dias = Math.floor((Date.now() - ultima) / 86400000);
  $("lembrete-copia").hidden = !ONLINE || posts.length < 3 || (ultima > 0 && dias < DIAS_DA_COPIA);
  $("lembrete-copia").firstChild.textContent = ultima ? `Sua última cópia tem ${dias} dias. ` : "Você ainda não baixou uma cópia dos seus posts. ";
}

/* Versão online */

// O banco do navegador não termina de gravar se a página fecha. O que falta
// salvar fica anotado aqui, que é imediato, e entra no banco na próxima visita.
function anotarPressa() {
  if (ONLINE && Object.keys(pendente).length) localStorage.setItem("pendente", JSON.stringify({ id: atual, dados: pendente }));
}

async function recuperarPressa() {
  const { id, dados } = JSON.parse(localStorage.getItem("pendente") ?? "{}");
  if (id) await pedir("PATCH", `/posts/${id}`, dados).catch(() => { /* O post foi excluído. */ });
  localStorage.removeItem("pendente");
}

// Sem o servidor em Python, o online.js responde no lugar dele.
async function prepararOnline() {
  const { atender } = await import("/online.js");
  enviar = async (caminho, opcoes) => {
    const resposta = await atender(new Request(caminho, opcoes), caminho.slice(4));
    if (resposta.ok && (opcoes?.method ?? "GET") !== "GET") protegerDados();
    return resposta;
  };
  await recuperarPressa();
  $("onde").textContent = "Os posts ficam só neste navegador. Limpar os dados dele apaga tudo, então baixe uma cópia de vez em quando.";
  // Os links de download também são atendidos aqui.
  addEventListener("click", evento => {
    const link = evento.target.closest?.('a[href^="/api/"]');
    if (!link) return;
    evento.preventDefault();
    tentar(async () => {
      const resposta = await enviar(link.getAttribute("href"));
      if (!resposta.ok) throw new Error("Não deu para baixar o arquivo.");
      const baixar = document.createElement("a");
      baixar.href = URL.createObjectURL(await resposta.blob());
      baixar.download = link.download || `gaveta-${local(new Date()).slice(0, 10)}.zip`;
      baixar.click();
      if (link.getAttribute("href") === "/api/copia") {
        localStorage.setItem("ultima-copia", Date.now());
        mostrarLembreteDaCopia();
      }
      setTimeout(() => URL.revokeObjectURL(baixar.href), 60000);
    })();
  });
}

/* Começo */

// No celular, trocar de aplicativo pode fechar a página sem outro aviso.
addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  anotarPressa();
  salvar().catch(erro => avisar(erro.message));
});
addEventListener("pagehide", () => {
  if (!Object.keys(pendente).length) return;
  if (ONLINE) return anotarPressa();
  fetch(`/api/posts/${atual}`, { method: "PATCH", keepalive: true, headers: { "X-Gaveta": "1" }, body: JSON.stringify(pendente) });
});

tentar(async () => {
  if (ONLINE) await prepararOnline();
  [posts, ideias, perfil] = await Promise.all([pedir("GET", "/posts"), pedir("GET", "/ideias"), pedir("GET", "/perfil")]);
  mostrarPerfil();
  aba = ["rascunho", "agendado", "ideia", "publicado"].find(etapa => daEtapa(etapa).length) ?? "rascunho";
  const aberto = Number(sessionStorage.getItem("aberto"));
  await abrir(posts.some(p => p.id === aberto) ? aberto : null);
  lembrar();
  if (!localStorage.getItem("conheceu")) receber();
  carregou = true;
  // Refazer a lista tiraria o teclado de cima dela.
  setInterval(() => { lembrar(); if (!document.activeElement?.closest("#lista, #armario, #fichas")) mostrarLista(); }, 30000);
})();
