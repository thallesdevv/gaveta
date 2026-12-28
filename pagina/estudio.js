// Editor de vídeo: guarda os projetos neste navegador e monta a tela de edição.
// O desenho e a geração do arquivo ficam em filme.js.

import {
  FALANDO, FORMATOS, MUSICA_BAIXA, QPS, Cancelado, abrirImagem, acharFalas, decodificarSom, desenhar, duracaoDe, duracaoTotal, gerar, localizar, medirTexto, passagem,
  podeGerar, textoVisivel,
} from "/filme.js";

const $ = id => document.getElementById(id);
const MINIMO = .2, ALTURA_TIRA = 56, MAXIMO = 15 * 60;
const CORES = ["#ffffff", "#10193a", "#3450e6", "#ffd166", "#0f7a5a", "#d8432f"];
const ESTILOS = {
  titulo: { nome: "Título", texto: "Seu título aqui", y: .14, tamanho: 84, estilo: "caixa", cor: "#ffffff", fundo: "#10193a", tudo: true, animacao: "nenhuma" },
  frase: { nome: "Frase", texto: "Escreva uma frase", y: .5, tamanho: 72, estilo: "sombra", cor: "#ffffff", fundo: "#10193a", animacao: "subir" },
  destaque: { nome: "Destaque", texto: "Preste atenção", y: .5, tamanho: 92, estilo: "caixa", cor: "#ffffff", fundo: "#3450e6", animacao: "surgir", forte: true },
};
const LEGENDA = { y: .82, tamanho: 54, estilo: "caixa", cor: "#ffffff", fundo: "#10193a", animacao: "nenhuma", legenda: true };
const DO_ESTILO = ["x", "y", "tamanho", "fonte", "estilo", "cor", "fundo", "animacao", "destaque"];
// Cada visual muda de uma vez as cores e a letra do vídeo todo.
const VISUAIS = {
  escuro: { nome: "Escuro", cor: "#10193a", letra: "#ffffff", fundo: "#10193a", forte: ["#ffffff", "#3450e6"], destaque: "#ffd166", fonte: "moderna" },
  claro: { nome: "Claro", cor: "#eef0f4", letra: "#10193a", fundo: "#ffffff", forte: ["#ffffff", "#10193a"], destaque: "#3450e6", fonte: "moderna" },
  azul: { nome: "Azul", cor: "#12307f", letra: "#ffffff", fundo: "#3450e6", forte: ["#10193a", "#ffd166"], destaque: "#ffd166", fonte: "moderna" },
  verde: { nome: "Verde", cor: "#0b3b2e", letra: "#ffffff", fundo: "#0f5c45", forte: ["#0b3b2e", "#c8f0dc"], destaque: "#ffd166", fonte: "moderna" },
  classico: { nome: "Clássico", cor: "#3a1420", letra: "#ffffff", fundo: "#5c1f33", forte: ["#3a1420", "#f3d9c9"], destaque: "#f3c9a5", fonte: "classica" },
};

let ligacoes, registro = null, projeto = null, escolhido = null;
let tempo = 0, tocando = false, ativo = null, ultimo = 0, escala = 60;
let pesoMusica = 1, falouAte = 0;
let passado = [], ponto = 0, esperaSalvar = 0, geracao = null, pronto = null;
const arquivos = new Map(), videos = new Map();
const musica = Object.assign(new Audio(), { loop: true });

/* Banco de projetos */

const promessa = pedido => new Promise((certo, errado) => {
  pedido.onsuccess = () => certo(pedido.result);
  pedido.onerror = () => errado(pedido.error);
});

let banco;
const abrirBanco = () => banco ??= new Promise((certo, errado) => {
  const pedido = indexedDB.open("gaveta-videos", 1);
  pedido.onupgradeneeded = () => {
    pedido.result.createObjectStore("projetos", { keyPath: "id", autoIncrement: true });
    pedido.result.createObjectStore("arquivos", { keyPath: "id" });
  };
  pedido.onsuccess = () => { pedido.result.onclose = () => { banco = null; }; certo(pedido.result); };
  pedido.onerror = () => { banco = null; errado(new Error("O navegador não deixou guardar os vídeos.")); };
});
async function loja(nome, acao) {
  const transacao = (await abrirBanco()).transaction(nome, "readwrite");
  const fim = new Promise((certo, errado) => {
    transacao.oncomplete = certo;
    transacao.onabort = () => errado(new Error(transacao.error?.name === "QuotaExceededError"
      ? "O navegador está sem espaço. Exclua um vídeo antigo e tente de novo." : "Não deu para guardar o vídeo neste navegador."));
  });
  fim.catch(() => {});
  const resultado = await promessa(acao(transacao.objectStore(nome))).catch(() => null);
  await fim;
  return resultado;
}

const usados = p => new Set([...p.trechos.map(t => t.arquivo), ...p.textos.map(t => t.arquivo), p.musica?.arquivo].filter(Boolean));

async function limparArquivos(projetos) {
  const emUso = new Set(projetos.flatMap(r => [...usados(r.projeto)])), ontem = Date.now() - 86400000;
  for (const id of await loja("arquivos", l => l.getAllKeys())) {
    if (emUso.has(id)) continue;
    const arquivo = await loja("arquivos", l => l.get(id));
    // Os recentes podem ser de outra aba que ainda não salvou.
    if (arquivo && arquivo.criado < ontem) await loja("arquivos", l => l.delete(id));
  }
}

/* Lista de vídeos */

const relogio = (s, fino) => {
  const inteiro = Math.floor(s + 1e-6), texto = `${Math.floor(inteiro / 60)}:${String(inteiro % 60).padStart(2, "0")}`;
  return fino ? `${texto},${Math.floor((s - inteiro + 1e-6) * 10)}` : texto;
};
const seguro = acao => async (...dados) => {
  try { ligacoes.avisar(""); avisar(""); await acao(...dados); } catch (erro) { ($("estudio").hidden ? ligacoes.avisar : avisar)(erro.message); }
};

function elemento(nome, classe = "", texto = "") {
  const novo = document.createElement(nome);
  novo.className = classe;
  novo.textContent = texto;
  return novo;
}
function botao(texto, acao, classe = "") {
  const novo = elemento("button", classe, texto);
  novo.type = "button";
  novo.onclick = seguro(acao);
  return novo;
}

export async function mostrarVideos() {
  const projetos = (await loja("projetos", l => l.getAll())).sort((a, b) => b.alterado - a.alterado);
  $("lista-videos").querySelectorAll("img").forEach(imagem => URL.revokeObjectURL(imagem.src));
  $("lista-videos").replaceChildren(...projetos.map(r => {
    const item = elemento("li"), capa = botao("", () => abrirProjeto(r.id), "capa"), dados = elemento("div");
    capa.ariaLabel = `Editar ${r.projeto.nome}`;
    if (r.capa) {
      const imagem = new Image();
      imagem.src = URL.createObjectURL(r.capa);
      imagem.alt = "";
      capa.append(imagem);
    }
    capa.append(elemento("span", "", relogio(duracaoTotal(r.projeto))));
    const excluir = botao("Excluir", async () => {
      if (!excluir.classList.contains("confirmar")) {
        excluir.classList.add("confirmar");
        excluir.textContent = "Excluir mesmo?";
        return;
      }
      await loja("projetos", l => l.delete(r.id));
      await mostrarVideos();
    }, "discreto perigo");
    excluir.onblur = () => { excluir.classList.remove("confirmar"); excluir.textContent = "Excluir"; };
    const copia = botao("Baixar", () => baixarCopia(r), "discreto"), outro = botao("Duplicar", async () => {
      const { id: _, ...resto } = r;
      await loja("projetos", l => l.add({ ...resto, post: null, alterado: Date.now(), projeto: { ...r.projeto, nome: `${r.projeto.nome.slice(0, 72)} (cópia)` } }));
      await mostrarVideos();
    }, "discreto");
    copia.title = "Baixar uma cópia para abrir em outro computador";
    dados.append(elemento("strong", "", r.projeto.nome), outro, copia, excluir);
    item.append(capa, dados);
    return item;
  }));
  $("sem-videos").hidden = projetos.length > 0;
  limparArquivos(projetos).catch(() => {});
}

/* Cópia de um vídeo: marca, tamanho do índice, índice em JSON e os arquivos em sequência */

const MARCA = "GAVETA1\n";

async function baixarCopia({ projeto: dele }) {
  const lista = [];
  for (const id of usados(dele)) {
    const arquivo = await loja("arquivos", l => l.get(id));
    if (arquivo) lista.push(arquivo);
  }
  const indice = new TextEncoder().encode(JSON.stringify({ projeto: dele, arquivos: lista.map(({ id, nome, tipo, duracao, blob }) => ({ id, nome, tipo, duracao, mime: blob.type, tamanho: blob.size })) }));
  const tamanho = new DataView(new ArrayBuffer(4));
  tamanho.setUint32(0, indice.length);
  baixar(new Blob([MARCA, tamanho, indice, ...lista.map(a => a.blob)]), nomeLimpo(dele.nome, "gaveta-video"));
}

export async function abrirCopia(arquivo) {
  const errada = () => new Error("Este arquivo não é uma cópia de vídeo do Gaveta, ou está incompleto.");
  if (await arquivo.slice(0, 8).text() !== MARCA) throw errada();
  let lugar = 12 + new DataView(await arquivo.slice(8, 12).arrayBuffer()).getUint32(0), lido;
  try { lido = JSON.parse(await arquivo.slice(12, lugar).text()); } catch { throw errada(); }
  if (!Array.isArray(lido.projeto?.trechos) || !Array.isArray(lido.projeto.textos) || !Array.isArray(lido.arquivos)) throw errada();
  if (lugar + lido.arquivos.reduce((soma, a) => soma + a.tamanho, 0) !== arquivo.size) throw errada();
  for (const { id, nome, tipo, duracao, mime, tamanho } of lido.arquivos) {
    await loja("arquivos", l => l.put({ id, nome, tipo, duracao, blob: arquivo.slice(lugar, lugar + tamanho, mime), criado: Date.now() }));
    lugar += tamanho;
  }
  await abrirProjeto(await loja("projetos", l => l.add({ post: null, alterado: Date.now(), projeto: { ...novoProjeto("Meu vídeo"), ...lido.projeto }, capa: null })));
}

/* Abrir e fechar */

export function preparar(funcoes) {
  ligacoes = funcoes;
  montarTela();
}

const novoProjeto = nome => ({ nome, formato: "4:5", fundo: "desfoque", cor: "#10193a", barra: false, corBarra: "#3450e6", musica: null, trechos: [], textos: [] });

export async function criarProjeto({ nome = "Meu vídeo", post = null, lista = [] } = {}) {
  const id = await loja("projetos", l => l.add({ post, alterado: Date.now(), projeto: novoProjeto(nome), capa: null }));
  await abrirProjeto(id);
  if (lista.length) await adicionar(lista);
}

// Abre o vídeo que já nasceu deste post, ou começa outro com o arquivo dele.
export async function editarDoPost(post, nome, buscar) {
  const projetos = await loja("projetos", l => l.getAll()), dele = projetos.filter(r => r.post === post).at(-1);
  if (dele) return abrirProjeto(dele.id);
  const arquivo = await buscar();
  await criarProjeto({ nome, post, lista: arquivo ? [arquivo] : [] });
}

async function abrirProjeto(id) {
  registro = await loja("projetos", l => l.get(id));
  if (!registro) throw new Error("Este vídeo não existe mais.");
  projeto = registro.projeto;
  for (const chave of usados(projeto)) {
    const guardado = await loja("arquivos", l => l.get(chave));
    if (guardado) arquivos.set(chave, guardado);
  }
  const antes = projeto.trechos.length;
  projeto.trechos = projeto.trechos.filter(t => t.tipo === "cor" || arquivos.has(t.arquivo));
  projeto.textos = projeto.textos.filter(t => !t.arquivo || arquivos.has(t.arquivo));
  for (const trecho of projeto.trechos) trecho.transicao ??= trecho.suave ? "escurecer" : "nenhuma";
  if (projeto.musica && !arquivos.has(projeto.musica.arquivo)) projeto.musica = null;
  passado = [JSON.stringify(projeto)];
  ponto = tempo = 0;
  escolhido = null;
  $("projeto-nome").value = projeto.nome;
  $("estudio").hidden = false;
  document.body.classList.add("editando");
  avisar(antes > projeto.trechos.length ? "Uma parte do vídeo não foi encontrada neste navegador." : podeGerar() ? "" : "Este navegador deixa editar, mas não gera o vídeo final. Use o Chrome ou o Edge no computador.");
  ajustarZoom();
  mostrarTudo();
  for (const arquivo of arquivos.values()) analisar(arquivo);
}

async function fechar() {
  pausar();
  await salvar(true);
  $("estudio").hidden = true;
  document.body.classList.remove("editando");
  for (const el of videos.values()) soltarVideo(el);
  videos.clear();
  musica.removeAttribute("src");
  for (const arquivo of arquivos.values()) if (arquivo.url) URL.revokeObjectURL(arquivo.url);
  arquivos.clear();
  registro = projeto = null;
}

function avisar(mensagem, bom = false) {
  $("estudio-aviso").textContent = mensagem;
  $("estudio-aviso").classList.toggle("bom", bom);
  $("estudio-aviso").hidden = !mensagem;
}

/* Salvar e desfazer */

function salvar(comCapa) {
  clearTimeout(esperaSalvar);
  if (!registro) return Promise.resolve();
  const alvo = registro;
  Object.assign(alvo, { projeto: JSON.parse(JSON.stringify(projeto)), alterado: Date.now() });
  const gravar = () => loja("projetos", l => l.put(alvo)).then(() => { $("estudio-salvo").textContent = "Salvo"; });
  if (!comCapa || !projeto.trechos.length) return gravar();
  const palco = $("palco"), menor = document.createElement("canvas");
  menor.height = 320;
  menor.width = Math.round(320 * palco.width / palco.height);
  menor.getContext("2d").drawImage(palco, 0, 0, menor.width, menor.height);
  return new Promise(certo => menor.toBlob(certo, "image/jpeg", .8)).then(capa => { alvo.capa = capa; return gravar(); });
}

// Quando os trechos mudam, cada texto continua em cima do mesmo momento do vídeo.
// "origem" diz de qual trecho antigo veio cada pedaço novo.
export function acertarTextos(antes, agora, origem = new Map()) {
  if (!antes.trechos.length || JSON.stringify(antes.trechos) === JSON.stringify(agora.trechos)) return;
  const marcar = lista => { let soma = 0; return lista.map(t => ({ ...t, comeco: soma, final: soma += duracaoDe(t) })); };
  const velhos = marcar(antes.trechos), novos = marcar(agora.trechos), fim = velhos.at(-1).final, diferenca = (novos.at(-1)?.final ?? 0) - fim;
  // Pedaços que existem nos dois, com o tempo antigo e o novo.
  const pedacos = velhos.flatMap(v => novos.filter(n => (origem.get(n.id) ?? n.id) === v.id).map(n => {
    const a = Math.max(v.inicio, n.inicio), b = Math.min(v.fim, n.fim), no = (t, s) => t.comeco + (s - t.inicio) / t.velocidade;
    return { de: no(v, a), ate: no(v, b), novoDe: no(n, a), novoAte: no(n, b) };
  })).filter(p => p.ate - p.de > 1e-3).sort((a, b) => a.de - b.de);
  const levar = (p, t) => p.novoDe + (t - p.de) / (p.ate - p.de) * (p.novoAte - p.novoDe);
  agora.textos = agora.textos.filter(texto => {
    const antigo = antes.textos.find(t => t.id === texto.id);
    if (texto.tudo || !antigo || antigo.de !== texto.de || antigo.ate !== texto.ate) return true;
    const { de, ate } = texto;
    if (de >= fim - 1e-3) { Object.assign(texto, { de: Math.max(0, de + diferenca), ate: Math.max(0, de + diferenca) + ate - de }); return true; }
    let i = pedacos.findIndex(p => p.ate > de + 1e-3 && p.de < ate - 1e-3);
    if (i < 0) return false;
    const inicio = levar(pedacos[i], Math.max(de, pedacos[i].de));
    // Segue enquanto os pedaços continuarem grudados no vídeo novo.
    while (pedacos[i + 1]?.de < ate - 1e-3 && Math.abs(pedacos[i + 1].novoDe - pedacos[i].novoAte) < 1e-3) i++;
    const final = levar(pedacos[i], Math.min(ate, pedacos[i].ate)) + Math.max(0, ate - fim);
    Object.assign(texto, { de: inicio, ate: final });
    return final - inicio >= .1;
  });
}

function registrar(refazerPainel = true, origem) {
  // Dividir não muda nada de lugar, por isso passa "false".
  if (origem !== false) acertarTextos(JSON.parse(passado[ponto]), projeto, origem);
  if (!pegar()) escolhido = null;
  const agora = JSON.stringify(projeto);
  if (agora !== passado[ponto]) {
    passado = [...passado.slice(Math.max(0, ponto - 99), ponto + 1), agora];
    ponto = passado.length - 1;
    $("estudio-salvo").textContent = "Salvando…";
    clearTimeout(esperaSalvar);
    esperaSalvar = setTimeout(() => salvar().catch(erro => { $("estudio-salvo").textContent = "Não salvo"; avisar(erro.message); }), 400);
  }
  mostrarTudo(refazerPainel);
}

function voltarPara(novo) {
  if (novo < 0 || novo >= passado.length) return;
  pausar();
  ponto = novo;
  projeto = JSON.parse(passado[ponto]);
  $("projeto-nome").value = projeto.nome;
  if (!pegar()) escolhido = null;
  salvar().catch(erro => avisar(erro.message));
  mostrarTudo();
}

/* Arquivos */

const enderecoDe = arquivo => arquivo.url ??= URL.createObjectURL(arquivo.blob);

function abrirMidia(nome, endereco) {
  return new Promise((certo, errado) => {
    const midia = document.createElement(nome);
    midia.preload = "auto";
    midia.muted = true;
    midia.onerror = () => errado(new Error("arquivo inválido"));
    midia.onloadeddata = async () => {
      // Gravações feitas no navegador só informam a duração depois de ir até o fim.
      if (midia.duration === Infinity) {
        await new Promise(fim => {
          midia.ondurationchange = () => { if (midia.duration !== Infinity) fim(); };
          midia.currentTime = 1e7;
        });
        midia.ondurationchange = null;
        const voltou = new Promise(fim => { midia.onseeked = fim; });
        midia.currentTime = 0;
        await voltou;
      }
      certo(midia);
    };
    midia.src = endereco;
  });
}

async function guardar(blob, tipo) {
  const arquivo = { id: crypto.randomUUID(), blob, nome: blob.name ?? "Gravação", tipo, criado: Date.now(), duracao: 0 };
  const url = URL.createObjectURL(blob);
  try {
    if (tipo === "imagem") {
      const { imagem, largura, altura } = await abrirImagem(blob);
      arquivo.proporcao = altura / largura;
      imagem.close();
    }
    else {
      const midia = await abrirMidia(tipo === "som" ? "audio" : "video", url);
      if (tipo === "video" && !midia.videoWidth) throw new Error("sem imagem");
      arquivo.duracao = midia.duration;
      soltarVideo(midia);
    }
  } catch {
    throw new Error(`O navegador não conseguiu abrir "${arquivo.nome}". ${tipo === "video" ? "Tente um vídeo em MP4." : "Tente outro formato."}`);
  } finally {
    URL.revokeObjectURL(url);
  }
  await loja("arquivos", l => l.put(arquivo));
  arquivos.set(arquivo.id, arquivo);
  analisar(arquivo);
  return arquivo;
}

const novoTrecho = (tipo, dados) => ({ id: crypto.randomUUID(), tipo, arquivo: null, inicio: 0, fim: 4, velocidade: 1, volume: 1, encaixe: "caber", zoom: 1, x: 0, y: 0, movimento: false, transicao: "nenhuma", ...dados });

async function adicionar(lista) {
  pausar();
  const erros = [];
  let ultimoTrecho = null;
  // Entra depois do trecho escolhido, ou no fim.
  let lugar = escolhido?.tipo === "trecho" ? projeto.trechos.findIndex(t => t.id === escolhido.id) + 1 : projeto.trechos.length;
  const vazio = !projeto.trechos.length, dono = registro;
  for (const blob of lista) {
    const tipo = ["video", "image", "audio"].find(t => blob.type.startsWith(`${t}/`));
    try {
      if (!tipo) throw new Error(`"${blob.name}" não é um vídeo, uma imagem ou um som.`);
      avisar("Abrindo o arquivo…", true);
      const arquivo = await guardar(blob, { video: "video", image: "imagem", audio: "som" }[tipo]);
      if (registro !== dono) return;
      if (tipo === "audio") {
        projeto.musica = { arquivo: arquivo.id, volume: .3, inicio: 0, abaixar: true };
        escolhido = { tipo: "musica" };
      } else {
        ultimoTrecho = novoTrecho(arquivo.tipo, { arquivo: arquivo.id, fim: arquivo.duracao || 4 });
        projeto.trechos.splice(lugar++, 0, ultimoTrecho);
        escolhido = { tipo: "trecho", id: ultimoTrecho.id };
      }
    } catch (erro) { erros.push(erro.message); }
  }
  avisar(erros.join(" "));
  if (vazio) { tempo = 0; ajustarZoom(); } else if (ultimoTrecho) tempo = comecoDe(ultimoTrecho);
  registrar();
}

// Miniaturas e onda do som, um arquivo por vez para não pesar.
let filaAnalise = Promise.resolve();
function analisar(arquivo) {
  if (arquivo.analisado) return;
  arquivo.analisado = true;
  filaAnalise = filaAnalise.then(async () => {
    if (!arquivos.has(arquivo.id)) return;
    if (arquivo.tipo === "imagem") {
      arquivo.quadro = await abrirImagem(arquivo.blob);
      arquivo.tiras = [{ tempo: 0, imagem: arquivo.quadro.imagem, l: arquivo.quadro.largura, a: arquivo.quadro.altura }];
      pintar();
      return desenharTiras(arquivo.id);
    }
    if (arquivo.tipo === "video") {
      const video = await abrirMidia("video", enderecoDe(arquivo)), quantas = Math.min(60, Math.max(2, Math.ceil(arquivo.duracao)));
      const a = ALTURA_TIRA, l = Math.max(1, Math.round(a * video.videoWidth / video.videoHeight));
      arquivo.tiras = [];
      for (let i = 0; i < quantas && arquivos.has(arquivo.id); i++) {
        const momento = (i + .5) * arquivo.duracao / quantas, foi = new Promise(certo => { video.onseeked = certo; });
        video.currentTime = momento;
        await foi;
        const imagem = Object.assign(document.createElement("canvas"), { width: l, height: a });
        imagem.getContext("2d").drawImage(video, 0, 0, l, a);
        arquivo.tiras.push({ tempo: momento, imagem, l, a });
        if (i % 6 === 5 || i === quantas - 1) desenharTiras(arquivo.id);
      }
      soltarVideo(video);
    }
    if (arquivo.duracao > MAXIMO || arquivo.blob.size > 300 * 1024 * 1024) return;
    const som = await decodificarSom(arquivo.blob);
    if (som) {
      const dados = som.getChannelData(0), passo = Math.floor(som.sampleRate / 50);
      arquivo.onda = Float32Array.from({ length: Math.ceil(dados.length / passo) }, (_, i) => {
        let pico = 0;
        for (let k = i * passo; k < Math.min((i + 1) * passo, dados.length); k += 4) pico = Math.max(pico, Math.abs(dados[k]));
        return pico;
      });
    }
    arquivo.semSom = !som;
    desenharTiras(arquivo.id);
    if (pegar()?.arquivo === arquivo.id) mostrarPainel();
  }).catch(() => {}).then(() => { arquivo.lido = true; });
}

/* Palco e reprodução */

function soltarVideo(el) {
  el.pause();
  el.onseeked = el.onloadeddata = el.onerror = null;
  el.removeAttribute("src");
  el.load();
}

function videoDe(trecho) {
  let el = videos.get(trecho.id);
  if (!el) {
    el = Object.assign(document.createElement("video"), { preload: "auto", playsInline: true, src: enderecoDe(arquivos.get(trecho.arquivo)) });
    el.onloadeddata = pintar;
    el.onseeked = () => {
      const { proximo } = el;
      el.proximo = null;
      if (proximo != null && !tocando && Math.abs(proximo - el.currentTime) > .01) el.currentTime = proximo; else pintar();
    };
  }
  // O mais usado vai para o fim. Os esquecidos liberam memória.
  videos.delete(trecho.id);
  videos.set(trecho.id, el);
  for (const [id, velho] of videos) {
    if (videos.size <= 5) break;
    videos.delete(id);
    soltarVideo(velho);
  }
  return el;
}

const pontoNoArquivo = (trecho, dentro) => Math.min(trecho.inicio + dentro * trecho.velocidade, trecho.fim - .02);

// Último quadro do trecho anterior, para a passagem entre os dois.
function quadroQueSai(lugar) {
  const trecho = passagem(projeto, lugar)?.anterior;
  if (trecho?.tipo === "imagem") return arquivos.get(trecho.arquivo)?.quadro ?? null;
  if (trecho?.tipo !== "video") return null;
  const el = videoDe(trecho), alvo = Math.max(trecho.inicio, trecho.fim - .04);
  if (!el.seeking && Math.abs(el.currentTime - alvo) > .15) el.currentTime = alvo;
  return el.readyState >= 2 && !el.seeking ? { imagem: el, largura: el.videoWidth, altura: el.videoHeight } : null;
}

function pintar() {
  if (!projeto) return;
  const palco = $("palco"), ctx = palco.getContext("2d"), [L, A] = FORMATOS[projeto.formato], lugar = localizar(projeto, tempo);
  const l = Math.round(L * .6), a = Math.round(A * .6);
  const mudou = palco.width !== l || palco.height !== a;
  if (mudou) Object.assign(palco, { width: l, height: a });
  let quadro = null;
  if (lugar?.trecho.tipo === "video") {
    const el = videoDe(lugar.trecho);
    // Sem o quadro ainda, mantém o que está na tela para não piscar.
    if (el.readyState < 2 && !mudou) return;
    if (el.readyState >= 2) quadro = { imagem: el, largura: el.videoWidth, altura: el.videoHeight };
  } else if (lugar?.trecho.tipo === "imagem") quadro = arquivos.get(lugar.trecho.arquivo)?.quadro ?? null;
  desenhar(ctx, projeto, tempo, quadro, { anterior: lugar && quadroQueSai(lugar), figura: id => arquivos.get(id)?.quadro });
  mostrarAlca();
}

function buscar(novo) {
  tempo = Math.min(Math.max(novo, 0), duracaoTotal(projeto));
  const lugar = localizar(projeto, tempo);
  if (lugar?.trecho.tipo === "video") {
    const el = videoDe(lugar.trecho), alvo = pontoNoArquivo(lugar.trecho, lugar.dentro);
    if (el.seeking) el.proximo = alvo;
    else if (Math.abs(el.currentTime - alvo) > .01) el.currentTime = alvo;
  }
  mostrarTempo();
  pintar();
}

function mostrarTempo() {
  $("agora").textContent = relogio(tempo, true);
  $("total").textContent = relogio(duracaoTotal(projeto), true);
  $("agulha").style.transform = `translateX(${tempo * escala}px)`;
}

function tocar() {
  if (!projeto.trechos.length) return;
  if (tempo >= duracaoTotal(projeto) - .05) tempo = 0;
  tocando = true;
  ativo = null;
  ultimo = performance.now();
  if (projeto.musica) {
    const arquivo = arquivos.get(projeto.musica.arquivo);
    if (musica.src !== enderecoDe(arquivo)) musica.src = arquivo.url;
    musica.currentTime = ((projeto.musica.inicio ?? 0) + tempo) % arquivo.duracao;
    pesoMusica = 1;
    falouAte = 0;
    musica.volume = projeto.musica.volume;
    musica.play().catch(() => {});
  }
  mostrarTocando();
  requestAnimationFrame(passo);
}

function pausar() {
  if (!tocando) return;
  tocando = false;
  for (const el of videos.values()) el.pause();
  musica.pause();
  mostrarTocando();
  buscar(tempo);
}

function mostrarTocando() {
  $("tocar").classList.toggle("tocando", tocando);
  $("tocar").ariaLabel = $("tocar").title = tocando ? "Pausar (espaço)" : "Tocar (espaço)";
}

function passo(agora) {
  if (!tocando) return;
  const andou = Math.min((agora - ultimo) / 1000, .1), total = duracaoTotal(projeto);
  ultimo = agora;
  const { trecho, indice, comeco, dentro } = localizar(projeto, tempo), duracao = duracaoDe(trecho);
  if (trecho.tipo === "video") {
    const el = videoDe(trecho);
    if (ativo !== trecho.id) {
      for (const outro of videos.values()) if (outro !== el) outro.pause();
      const alvo = pontoNoArquivo(trecho, dentro);
      if (Math.abs(el.currentTime - alvo) > .05) el.currentTime = alvo;
      Object.assign(el, { playbackRate: trecho.velocidade, volume: trecho.volume, muted: !trecho.volume });
      el.play().catch(() => {});
    }
    // O vídeo manda no relógio, então imagem e som ficam juntos.
    if (!el.seeking && el.readyState >= 2) tempo = Math.max(tempo, comeco + (el.currentTime - trecho.inicio) / trecho.velocidade);
    if (el.ended || el.currentTime >= trecho.fim - .01) tempo = comeco + duracao + 1e-4;
  } else {
    if (ativo !== trecho.id) for (const outro of videos.values()) outro.pause();
    tempo += andou;
  }
  if (ativo !== trecho.id) {
    ativo = trecho.id;
    // Deixa o próximo pronto no ponto certo.
    const seguinte = projeto.trechos[indice + 1];
    if (seguinte?.tipo === "video") { const el = videoDe(seguinte); if (Math.abs(el.currentTime - seguinte.inicio) > .05) el.currentTime = seguinte.inicio; }
  }
  if (projeto.musica?.abaixar) {
    const nivel = trecho.tipo === "video" ? (arquivos.get(trecho.arquivo).onda?.[Math.floor((trecho.inicio + dentro * trecho.velocidade) * 50)] ?? 0) * trecho.volume : 0;
    if (nivel > FALANDO) falouAte = agora + 400;
    const alvo = agora < falouAte ? MUSICA_BAIXA : 1;
    pesoMusica += (alvo - pesoMusica) * Math.min(1, andou * (alvo < pesoMusica ? 10 : 2.5));
  } else pesoMusica = 1;
  if (projeto.musica) musica.volume = pesoMusica * projeto.musica.volume * Math.min(1, Math.max(0, (total - tempo) / Math.min(1.5, total / 3)));
  if (tempo >= total) { tempo = total; pausar(); return; }
  mostrarTempo();
  acompanhar();
  pintar();
  requestAnimationFrame(passo);
}

function acompanhar() {
  const caixa = $("trilhas"), x = tempo * escala;
  if (x < caixa.scrollLeft || x > caixa.scrollLeft + caixa.clientWidth - 60) caixa.scrollLeft = x - 40;
}

/* Seleção */

const comecoDe = trecho => projeto.trechos.slice(0, projeto.trechos.indexOf(trecho)).reduce((soma, t) => soma + duracaoDe(t), 0);

function pegar() {
  if (!escolhido) return null;
  if (escolhido.tipo === "musica") return projeto.musica;
  return projeto[escolhido.tipo === "texto" ? "textos" : "trechos"].find(i => i.id === escolhido.id) ?? null;
}

function escolher(tipo, id) {
  escolhido = tipo && { tipo, id };
  mostrarTudo();
}

// Nas legendas, o estilo de uma vale para todas.
function aplicar(texto, dados) {
  Object.assign(texto, dados);
  if (!texto.legenda) return;
  const estilo = Object.fromEntries(Object.entries(dados).filter(([campo]) => DO_ESTILO.includes(campo)));
  for (const outro of projeto.textos) if (outro.legenda) Object.assign(outro, estilo);
}

function areaDoTexto(texto) {
  const ctx = $("palco").getContext("2d");
  ctx.save();
  const m = medirTexto(ctx, texto, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  return m;
}

function mostrarAlca() {
  const texto = escolhido?.tipo === "texto" ? pegar() : null, alca = $("alca");
  alca.hidden = !texto || tocando || !textoVisivel(texto, tempo);
  if (alca.hidden) return;
  const palco = $("palco"), m = areaDoTexto(texto), k = palco.clientWidth / palco.width, folga = m.tamanho * .3;
  Object.assign(alca.style, {
    left: `${palco.offsetLeft + (m.x - folga) * k}px`, top: `${palco.offsetTop + (m.y - folga * .4) * k}px`, width: `${(m.l + folga * 2) * k}px`, height: `${(m.a + folga * .8) * k}px`,
  });
}

// Acompanha o ponteiro até soltar. "fim" recebe se houve movimento.
function arrastar(evento, mover, fim, minimo = 4) {
  if (evento.button) return;
  const { clientX: x0, clientY: y0, pointerId } = evento, alvo = evento.currentTarget;
  let moveu = false;
  alvo.setPointerCapture(pointerId);
  const aoMover = e => {
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!moveu && Math.hypot(dx, dy) < minimo) return;
    moveu = true;
    mover(dx, dy, e);
  };
  const aoFim = () => {
    alvo.removeEventListener("pointermove", aoMover);
    for (const nome of ["pointerup", "pointercancel"]) alvo.removeEventListener(nome, aoFim);
    fim(moveu);
  };
  alvo.addEventListener("pointermove", aoMover);
  for (const nome of ["pointerup", "pointercancel"]) alvo.addEventListener(nome, aoFim);
}

function pegarNoPalco(evento) {
  if (!projeto.trechos.length && !projeto.textos.length) return;
  pausar();
  const palco = $("palco"), caixa = palco.getBoundingClientRect(), k = palco.width / caixa.width;
  const x = (evento.clientX - caixa.left) * k, y = (evento.clientY - caixa.top) * k;
  const texto = projeto.textos.filter(t => t.texto.trim() && textoVisivel(t, tempo)).reverse().find(t => {
    const m = areaDoTexto(t), folga = m.tamanho * .4;
    return x > m.x - folga && x < m.x + m.l + folga && y > m.y - folga && y < m.y + m.a + folga;
  });
  const alvo = texto ?? localizar(projeto, tempo)?.trecho;
  if (!alvo) return;
  escolher(texto ? "texto" : "trecho", alvo.id);
  if (alvo.tipo === "cor") return;
  const { x: ax, y: ay } = alvo, meio = texto ? .5 : 0;
  arrastar(evento, (dx, dy) => {
    let nx = ax + dx / caixa.width, ny = ay + dy / caixa.height;
    const noX = Math.abs(nx - meio) < .015, noY = Math.abs(ny - meio) < .012;
    if (noX) nx = meio;
    if (noY) ny = meio;
    const limite = texto ? n => Math.min(Math.max(n, .02), .98) : n => Math.min(Math.max(n, -1), 1);
    const dados = { x: limite(nx), y: limite(ny) };
    if (texto) aplicar(alvo, dados); else Object.assign(alvo, dados);
    $("guia-x").hidden = !noX;
    $("guia-y").hidden = !noY;
    Object.assign($("guia-x").style, { left: `${palco.offsetLeft + palco.clientWidth / 2}px`, top: `${palco.offsetTop}px`, height: `${palco.clientHeight}px` });
    Object.assign($("guia-y").style, { top: `${palco.offsetTop + palco.clientHeight / 2}px`, left: `${palco.offsetLeft}px`, width: `${palco.clientWidth}px` });
    pintar();
  }, moveu => {
    $("guia-x").hidden = $("guia-y").hidden = true;
    if (moveu) registrar();
  });
}

function aumentarTexto(evento) {
  evento.stopPropagation();
  const texto = pegar(), inicial = texto.tamanho, largura = Math.max($("alca").offsetWidth, 40);
  arrastar(evento, dx => {
    aplicar(texto, { tamanho: Math.round(Math.min(Math.max(inicial * (1 + 2 * dx / largura), 24), texto.arquivo ? 1080 : 220)) });
    pintar();
  }, moveu => { if (moveu) registrar(); });
}

/* Linha do tempo */

const larguraTotal = () => Math.max(duracaoTotal(projeto), ...projeto.textos.map(t => t.tudo ? 0 : t.ate), 1);

function ajustarZoom() {
  // A linha do tempo fica escondida enquanto não há nada, e sem largura.
  $("estudio").classList.toggle("sem-nada", !projeto.trechos.length);
  escala = Math.min(Math.max(($("trilhas").clientWidth - 60) / larguraTotal(), 4), 120);
}

function mudarZoom(fator) {
  const caixa = $("trilhas"), antes = tempo * escala - caixa.scrollLeft;
  escala = Math.min(Math.max(escala * fator, 2), 400);
  mostrarLinha();
  caixa.scrollLeft = tempo * escala - antes;
}

// Gruda na agulha e nas emendas, para os cortes ficarem exatos.
function grudar(valor, extras = []) {
  let melhor = valor, perto = 8 / escala;
  let soma = 0;
  const pontos = [tempo, 0, ...extras, ...projeto.trechos.map(t => soma += duracaoDe(t))];
  for (const p of pontos) if (Math.abs(p - valor) < perto) { perto = Math.abs(p - valor); melhor = p; }
  return melhor;
}

function bloco(tipo, item, inicio, fim, nome) {
  const el = elemento("div", `bloco ${tipo}`), certo = escolhido?.tipo === tipo && (tipo === "musica" || escolhido.id === item.id);
  el.tabIndex = 0;
  el.role = "button";
  el.ariaLabel = `${nome}, de ${relogio(inicio, true)} a ${relogio(fim, true)}`;
  el.classList.toggle("escolhido", certo);
  el.style.left = `${inicio * escala}px`;
  el.style.width = `${Math.max((fim - inicio) * escala - 2, 6)}px`;
  el.dataset.id = item.id ?? "musica";
  el.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); escolher(tipo, item.id); $("trilhas").querySelector(`[data-id="${el.dataset.id}"]`)?.focus(); } };
  return el;
}

function pontas(el, acao) {
  for (const lado of ["esquerda", "direita"]) {
    const ponta = elemento("i", `ponta ${lado}`);
    ponta.onpointerdown = e => { e.stopPropagation(); pausar(); acao(e, lado); };
    el.append(ponta);
  }
}

function mostrarLinha() {
  const total = duracaoTotal(projeto), largura = larguraTotal();
  $("conteudo").style.width = `${largura * escala + 60}px`;
  const intervalo = [.5, 1, 2, 5, 10, 15, 30, 60, 120].find(n => n * escala >= 56) ?? 300;
  $("regua").replaceChildren(...Array.from({ length: Math.floor(largura / intervalo) + 1 }, (_, i) => {
    const marca = elemento("span", "", relogio(i * intervalo, intervalo < 1));
    marca.style.left = `${i * intervalo * escala}px`;
    return marca;
  }));

  // Textos que se cruzam vão para linhas diferentes.
  const linhas = [];
  const blocos = [...projeto.textos].sort((a, b) => !!a.legenda - !!b.legenda || (a.tudo ? 0 : a.de) - (b.tudo ? 0 : b.de)).map(texto => {
    const de = texto.tudo ? 0 : texto.de, ate = texto.tudo ? Math.max(total, MINIMO) : texto.ate, el = bloco("texto", texto, de, ate, texto.texto || "Texto vazio");
    let linha = linhas.findIndex(l => l.fim <= de + 1e-6 && l.legenda === !!texto.legenda);
    if (linha < 0) linha = linhas.push({ legenda: !!texto.legenda }) - 1;
    linhas[linha].fim = ate;
    el.style.top = `${linha * 30}px`;
    el.classList.toggle("fora", de >= total);
    el.classList.toggle("legenda", !!texto.legenda);
    el.append(elemento("span", "", texto.texto.replaceAll("\n", " ") || "Texto vazio"));
    el.onpointerdown = e => moverTexto(e, texto);
    pontas(el, (e, lado) => esticarTexto(e, texto, lado));
    return el;
  });
  $("trilha-textos").style.height = `${Math.max(linhas.length, 1) * 30}px`;
  $("trilha-textos").replaceChildren(...blocos);
  if (!blocos.length) $("trilha-textos").append(elemento("p", "", "Os textos aparecem aqui"));

  let comeco = 0;
  $("trilha-trechos").replaceChildren(...projeto.trechos.map(trecho => {
    const duracao = duracaoDe(trecho), nome = trecho.tipo === "cor" ? "Cartela" : arquivos.get(trecho.arquivo).nome;
    const el = bloco("trecho", trecho, comeco, comeco + duracao, nome);
    if (trecho.tipo === "cor") el.style.background = trecho.cor; else el.append(document.createElement("canvas"));
    const marcas = [relogio(duracao, true), trecho.velocidade !== 1 && `${String(trecho.velocidade).replace(".", ",")}x`, trecho.tipo === "video" && !trecho.volume && "sem som"].filter(Boolean);
    el.append(elemento("span", "", marcas.join("  ")));
    el.onpointerdown = e => moverTrecho(e, trecho, el);
    pontas(el, (e, lado) => cortarPonta(e, trecho, lado));
    comeco += duracao;
    return el;
  }));

  $("trilha-musica").hidden = !projeto.musica;
  if (projeto.musica) {
    const el = bloco("musica", {}, 0, Math.max(total, 1), "Música");
    el.append(document.createElement("canvas"), elemento("span", "", arquivos.get(projeto.musica.arquivo).nome));
    el.onpointerdown = () => escolher("musica");
    $("trilha-musica").replaceChildren(el);
  }
  desenharTiras();
  mostrarTempo();
}

function desenharTiras(so) {
  if (!projeto) return;
  for (const trecho of projeto.trechos) if (trecho.arquivo && (!so || trecho.arquivo === so)) desenharTira($("trilha-trechos").querySelector(`[data-id="${trecho.id}"] canvas`), arquivos.get(trecho.arquivo), trecho);
  if (projeto.musica && (!so || projeto.musica.arquivo === so)) desenharTira($("trilha-musica").querySelector("canvas"), arquivos.get(projeto.musica.arquivo));
}

function desenharTira(tela, arquivo, trecho) {
  if (!tela) return;
  const l = tela.parentElement.clientWidth, a = tela.parentElement.clientHeight, reduz = Math.min(1, 6000 / l);
  Object.assign(tela, { width: Math.max(1, Math.round(l * reduz)), height: a });
  const ctx = tela.getContext("2d");
  ctx.scale(reduz, 1);
  const momento = x => trecho ? trecho.inicio + x / escala * trecho.velocidade : ((projeto.musica.inicio ?? 0) + x / escala) % arquivo.duracao;
  if (arquivo.tiras?.length) {
    const { l: tl, a: ta } = arquivo.tiras[0], largura = Math.max(a * tl / ta, 24);
    for (let x = 0; x < l; x += largura) {
      const t = momento(x + largura / 2), tira = arquivo.tiras.reduce((melhor, outra) => Math.abs(outra.tempo - t) < Math.abs(melhor.tempo - t) ? outra : melhor);
      ctx.drawImage(tira.imagem, x, 0, largura, a);
    }
  }
  if (arquivo.onda && (trecho?.volume ?? 1)) {
    const alto = trecho ? a * .34 : a * .8;
    if (trecho) { ctx.fillStyle = "rgb(8 41 31 / .62)"; ctx.fillRect(0, a - alto, l, alto); }
    ctx.fillStyle = trecho ? "#c3cad8" : "#8b95a8";
    for (let x = 0; x < l; x += 3) {
      const h = Math.max(1, (arquivo.onda[Math.floor(momento(x) * 50)] ?? 0) * alto);
      ctx.fillRect(x, trecho ? a - h : (a - h) / 2, 2, h);
    }
  }
}

function moverTexto(evento, texto) {
  pausar();
  const { de, ate, tudo } = texto;
  escolhido = { tipo: "texto", id: texto.id };
  arrastar(evento, dx => {
    if (tudo) return;
    let inicio = Math.max(0, de + dx / escala);
    const grudou = grudar(inicio), fim = grudar(inicio + ate - de);
    inicio = grudou !== inicio ? grudou : Math.max(0, fim - (ate - de));
    Object.assign(texto, { de: inicio, ate: inicio + ate - de });
    moverBloco(texto.id, inicio, texto.ate);
    pintar();
  }, moveu => {
    if (moveu && !tudo) return registrar();
    // Mostra o texto escolhido, se ele não estiver na tela.
    if (!textoVisivel(texto, tempo)) buscar(texto.de + Math.min(.35, (texto.ate - texto.de) / 2));
    mostrarTudo();
  });
}

function moverBloco(id, de, ate) {
  const el = $("trilhas").querySelector(`[data-id="${id}"]`);
  el.style.left = `${de * escala}px`;
  el.style.width = `${Math.max((ate - de) * escala - 2, 6)}px`;
}

function esticarTexto(evento, texto, lado) {
  escolhido = { tipo: "texto", id: texto.id };
  const total = duracaoTotal(projeto), de = texto.tudo ? 0 : texto.de, ate = texto.tudo ? total : texto.ate;
  arrastar(evento, dx => {
    const novo = grudar((lado === "esquerda" ? de : ate) + dx / escala);
    Object.assign(texto, lado === "esquerda" ? { tudo: false, de: Math.min(Math.max(novo, 0), ate - MINIMO), ate } : { tudo: false, de, ate: Math.max(novo, de + MINIMO) });
    moverBloco(texto.id, texto.de, texto.ate);
    pintar();
  }, () => registrar(), 2);
}

function cortarPonta(evento, trecho, lado) {
  escolhido = { tipo: "trecho", id: trecho.id };
  const { inicio, fim, velocidade } = trecho, comeco = comecoDe(trecho), agulha = tempo;
  const ultimoPonto = trecho.tipo === "video" ? arquivos.get(trecho.arquivo).duracao : 600, menor = MINIMO * velocidade;
  arrastar(evento, dx => {
    const anda = dx / escala * velocidade;
    if (trecho.tipo !== "video") {
      const sinal = lado === "esquerda" ? -1 : 1;
      trecho.fim = Math.min(Math.max(fim + sinal * anda, menor), ultimoPonto);
    } else if (lado === "esquerda") {
      let novo = inicio + anda;
      const naAgulha = inicio + (agulha - comeco) * velocidade;
      if (Math.abs(novo - naAgulha) / velocidade * escala < 8) novo = naAgulha;
      trecho.inicio = Math.min(Math.max(novo, 0), fim - menor);
    } else {
      let novo = fim + anda;
      const naAgulha = inicio + (agulha - comeco) * velocidade;
      if (Math.abs(novo - naAgulha) / velocidade * escala < 8) novo = naAgulha;
      trecho.fim = Math.min(Math.max(novo, inicio + menor), ultimoPonto);
    }
    moverBloco(trecho.id, comeco, comeco + duracaoDe(trecho));
    // Mostra o ponto exato do corte.
    if (trecho.tipo === "video") {
      const el = videoDe(trecho), alvo = lado === "esquerda" ? trecho.inicio : trecho.fim - .02;
      tempo = lado === "esquerda" ? comeco : comeco + duracaoDe(trecho) - .001;
      if (el.seeking) el.proximo = alvo; else el.currentTime = alvo;
      mostrarTempo();
    }
  }, () => { tempo = Math.min(tempo, duracaoTotal(projeto)); registrar(); buscar(tempo); }, 2);
}

function moverTrecho(evento, trecho, el) {
  pausar();
  const antes = escolhido?.id;
  escolhido = { tipo: "trecho", id: trecho.id };
  $("trilhas").querySelectorAll(".escolhido").forEach(outro => outro.classList.remove("escolhido"));
  el.classList.add("escolhido");
  const x0 = evento.clientX, comeco = comecoDe(trecho), outros = projeto.trechos.filter(t => t !== trecho);
  let destino = projeto.trechos.indexOf(trecho);
  arrastar(evento, dx => {
    if (!outros.length) return;
    el.classList.add("levando");
    el.style.transform = `translateX(${dx}px)`;
    const meio = comeco + dx / escala + duracaoDe(trecho) / 2;
    let soma = 0;
    destino = outros.filter(t => { const centro = soma + duracaoDe(t) / 2; soma += duracaoDe(t); return centro + (soma > comeco ? duracaoDe(trecho) : 0) < meio; }).length;
    const marca = outros.slice(0, destino).reduce((s, t) => s + duracaoDe(t), 0) + (destino > projeto.trechos.indexOf(trecho) ? duracaoDe(trecho) : 0);
    $("encaixe").hidden = false;
    $("encaixe").style.left = `${marca * escala}px`;
  }, moveu => {
    $("encaixe").hidden = true;
    if (moveu && outros.length) {
      outros.splice(destino, 0, trecho);
      projeto.trechos = outros;
      registrar();
      return buscar(comecoDe(trecho));
    }
    mostrarTudo();
    // O primeiro clique leva a agulha até o ponto clicado.
    const clicado = (x0 - $("conteudo").getBoundingClientRect().left) / escala;
    if (antes !== trecho.id || Math.abs(clicado - tempo) > 0) buscar(clicado);
  });
}

function passear(evento) {
  pausar();
  const esquerda = $("conteudo").getBoundingClientRect().left;
  buscar((evento.clientX - esquerda) / escala);
  arrastar(evento, (_, __, e) => buscar((e.clientX - $("conteudo").getBoundingClientRect().left) / escala), () => {}, 0);
}

/* Ações */

function dividir() {
  pausar();
  const lugar = localizar(projeto, tempo);
  if (!lugar) return;
  const { trecho, indice, dentro } = lugar;
  if (dentro < MINIMO || duracaoDe(trecho) - dentro < MINIMO) return avisar("Leve a agulha para o meio de um trecho antes de dividir.");
  avisar("");
  const corte = trecho.inicio + dentro * trecho.velocidade, segundo = { ...trecho, id: crypto.randomUUID(), inicio: corte, transicao: "nenhuma" };
  if (trecho.tipo !== "video") Object.assign(segundo, { inicio: 0, fim: trecho.fim - corte });
  trecho.fim = corte;
  projeto.trechos.splice(indice + 1, 0, segundo);
  escolhido = { tipo: "trecho", id: segundo.id };
  registrar(true, false);
  buscar(tempo);
}

function excluir() {
  const item = pegar();
  if (!item) return;
  pausar();
  if (escolhido.tipo === "musica") projeto.musica = null;
  else if (escolhido.tipo === "texto") projeto.textos = projeto.textos.filter(t => t !== item);
  else projeto.trechos = projeto.trechos.filter(t => t !== item);
  escolhido = null;
  registrar();
  buscar(tempo);
}

function duplicar() {
  const item = pegar();
  if (!item || escolhido.tipo === "musica") return;
  pausar();
  const copia = { ...item, id: crypto.randomUUID() };
  if (escolhido.tipo === "texto") {
    if (!copia.tudo) Object.assign(copia, { de: item.ate, ate: item.ate * 2 - item.de });
    else copia.y = Math.min(.95, copia.y + .12);
    projeto.textos.push(copia);
  } else projeto.trechos.splice(projeto.trechos.indexOf(item) + 1, 0, copia);
  escolhido.id = copia.id;
  registrar();
}

function novoTexto(estilo, dados = {}) {
  const total = Math.max(duracaoTotal(projeto), 3), de = Math.min(tempo, Math.max(0, total - 1));
  const { nome: _, ...resto } = estilo, texto = { id: crypto.randomUUID(), tudo: false, de, ate: Math.min(de + 3, total), x: .5, fonte: "moderna", ...resto };
  if (projeto.visual) vestir(texto, VISUAIS[projeto.visual]);
  return Object.assign(texto, dados);
}

function vestir(texto, visual) {
  if (texto.arquivo) return;
  const [cor, fundo] = texto.forte ? visual.forte : [visual.letra, visual.fundo];
  Object.assign(texto, { cor, fundo, fonte: visual.fonte, destaque: visual.destaque });
  // Letra escura só com sombra some em cima do vídeo.
  if (texto.estilo === "sombra" && cor !== "#ffffff") texto.estilo = "caixa";
}

function mudarVisual(nome) {
  const visual = VISUAIS[nome];
  Object.assign(projeto, { visual: nome, cor: visual.cor, corBarra: visual.destaque });
  for (const trecho of projeto.trechos) if (trecho.tipo === "cor") trecho.cor = visual.cor;
  for (const texto of projeto.textos) vestir(texto, visual);
}

// O logo e as fotos por cima se comportam como um texto na linha do tempo.
async function adicionarFigura(blob) {
  pausar();
  const dono = registro, arquivo = await guardar(blob, "imagem");
  if (registro !== dono) return;
  const figura = { ...novoTexto({}), arquivo: arquivo.id, proporcao: arquivo.proporcao, texto: arquivo.nome || "Imagem", tudo: true, x: .86, y: .1, tamanho: 170, forma: "normal", opacidade: 1, animacao: "nenhuma" };
  projeto.textos.push(figura);
  escolhido = { tipo: "texto", id: figura.id };
  registrar();
}

function adicionarTexto(estilo) {
  pausar();
  const texto = novoTexto(estilo);
  projeto.textos.push(texto);
  escolhido = { tipo: "texto", id: texto.id };
  registrar();
  // Passa da animação de entrada, para o texto já aparecer inteiro.
  if (!texto.tudo && tempo < texto.de + .3) buscar(Math.min(texto.de + .35, texto.ate - .05));
  $("painel").querySelector("textarea")?.select();
}

function adicionarCartela() {
  pausar();
  const cartela = novoTrecho("cor", { fim: 3, cor: projeto.cor }), fim = duracaoTotal(projeto), vazio = !projeto.trechos.length;
  projeto.trechos.push(cartela);
  const texto = novoTexto(ESTILOS.frase, { texto: "Obrigado por assistir", de: fim, ate: fim + 3 });
  projeto.textos.push(texto);
  escolhido = { tipo: "texto", id: texto.id };
  if (vazio) ajustarZoom();
  registrar();
  buscar(fim + .5);
  $("painel").querySelector("textarea")?.select();
}

/* Legendas */

function juntarPalavras(palavras, limite) {
  const frases = [];
  for (const palavra of palavras) {
    if (frases.length && frases.at(-1).length + palavra.length + 1 <= limite) frases.push(`${frases.pop()} ${palavra}`); else frases.push(palavra);
  }
  return frases;
}

// Divide em frases de tamanho parecido, para não sobrar uma palavra sozinha.
export function quebrar(texto, limite = 34) {
  return texto.split(/\n+|(?<=[.!?…])\s+/).map(parte => parte.trim()).filter(Boolean).flatMap(parte => {
    const palavras = parte.split(/\s+/), quantas = juntarPalavras(palavras, limite).length;
    let menor = Math.ceil(parte.length / quantas);
    while (menor < limite && juntarPalavras(palavras, menor).length > quantas) menor++;
    return juntarPalavras(palavras, menor);
  });
}

export function lerSrt(texto) {
  const segundos = t => { const [h, m, s] = t.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
  const hora = String.raw`(?:\d+:)?\d\d:\d\d[,.]\d{1,3}`, linhaDeTempo = new RegExp(`(${hora})\\s*-->\\s*(${hora})`);
  return texto.replaceAll("\r", "").split(/\n{2,}/).flatMap(parte => {
    const achado = parte.match(linhaDeTempo);
    if (!achado) return [];
    const [de, ate] = [achado[1], achado[2]].map(t => segundos(t.split(":").length === 3 ? t : `0:${t}`));
    const frase = parte.slice(achado.index + achado[0].length).split("\n").slice(1).join("\n").replace(/<[^>]+>/g, "").trim();
    return frase && ate > de ? [{ de, ate, texto: frase }] : [];
  });
}

function porLegendas(lista) {
  if (!lista.length) throw new Error("Não achei nenhuma legenda nesse texto.");
  const antiga = projeto.textos.find(t => t.legenda), estilo = antiga ? Object.fromEntries(DO_ESTILO.map(c => [c, antiga[c]])) : {};
  projeto.textos = projeto.textos.filter(t => !t.legenda);
  projeto.textos.push(...lista.map(dados => novoTexto(LEGENDA, { ...estilo, ...dados })));
  escolhido = { tipo: "texto", id: projeto.textos.find(t => t.legenda).id };
  registrar();
  buscar(lista[0].de + .05);
}

// Onde há fala na linha do tempo, somando todos os trechos com som.
function falasDaLinha() {
  let comeco = 0;
  return projeto.trechos.flatMap(trecho => {
    const inicio = comeco, onda = arquivos.get(trecho.arquivo)?.onda;
    comeco += duracaoDe(trecho);
    if (trecho.tipo !== "video" || !trecho.volume || !onda) return [];
    return acharFalas(onda, trecho.inicio, trecho.fim, .35).map(f => ({ de: inicio + (f.de - trecho.inicio) / trecho.velocidade, ate: inicio + (f.ate - trecho.inicio) / trecho.velocidade }));
  });
}

// Reparte as frases só pelo tempo falado, e prende as trocas nas pausas mais próximas.
export function encaixarFrases(frases, falas) {
  const pesos = frases.map(f => f.length + 6), soma = pesos.reduce((a, b) => a + b, 0);
  let tempoFalado = 0;
  const partes = falas.map(f => ({ ...f, antes: tempoFalado, depois: tempoFalado += f.ate - f.de })), folga = tempoFalado / frases.length * .35;
  let anda = 0;
  const cortes = [0, ...pesos.map(peso => {
    anda += peso / soma * tempoFalado;
    const perto = partes.reduce((melhor, p) => Math.abs(p.depois - anda) < Math.abs(melhor - anda) ? p.depois : melhor, Infinity);
    return Math.abs(perto - anda) < folga ? perto : anda;
  })];
  cortes[frases.length] = tempoFalado;
  return frases.map((texto, i) => {
    const a = partes.find(p => p.depois > cortes[i] + 1e-4), b = partes.find(p => p.depois >= cortes[i + 1] - 1e-4);
    return { de: a.de + cortes[i] - a.antes, ate: b.de + cortes[i + 1] - b.antes, texto };
  });
}

function legendasDoTexto() {
  const frases = quebrar($("legendas-texto").value), falas = falasDaLinha(), falado = falas.reduce((soma, f) => soma + f.ate - f.de, 0);
  if (!frases.length) return porLegendas([]);
  porLegendas(encaixarFrases(frases, falado > 1 ? falas : [{ de: 0, ate: duracaoTotal(projeto) }]));
}

/* Pausas */

const tamanhoDaPausa = () => Number($("janela-pausas").querySelector(":checked").value);

function acharPausas() {
  const fica = new Map();
  let quantas = 0, ganho = 0;
  for (const trecho of projeto.trechos) {
    const onda = arquivos.get(trecho.arquivo)?.onda;
    if (trecho.tipo !== "video" || !trecho.volume || !onda) continue;
    const falas = acharFalas(onda, trecho.inicio, trecho.fim, tamanhoDaPausa());
    // Sem nenhuma fala, o trecho deve ser só imagem: fica inteiro.
    if (!falas.length) continue;
    if (falas[0].de - trecho.inicio < .2) falas[0].de = trecho.inicio;
    if (trecho.fim - falas.at(-1).ate < .2) falas.at(-1).ate = trecho.fim;
    const sobra = trecho.fim - trecho.inicio - falas.reduce((soma, f) => soma + f.ate - f.de, 0);
    if (sobra < .01) continue;
    quantas += falas.length - 1 + (falas[0].de > trecho.inicio) + (falas.at(-1).ate < trecho.fim);
    ganho += sobra / trecho.velocidade;
    fica.set(trecho.id, falas);
  }
  return { fica, quantas, ganho };
}

function contarPausas() {
  const lendo = projeto.trechos.some(t => t.tipo === "video" && !arquivos.get(t.arquivo).lido), { quantas, ganho } = acharPausas();
  $("pausas-tirar").disabled = lendo || !quantas;
  $("pausas-conta").textContent = lendo ? "O som ainda está sendo lido. Espere um pouco."
    : !quantas ? "Nenhuma pausa deste tamanho." : `${quantas === 1 ? "1 pausa encontrada" : `${quantas} pausas encontradas`}. O vídeo fica ${segundos(ganho)} mais curto.`;
  if (lendo && $("janela-pausas").open) setTimeout(() => projeto && $("janela-pausas").open && contarPausas(), 500);
}

function tirarPausas() {
  const { fica, quantas } = acharPausas(), origem = new Map(), lugar = localizar(projeto, tempo);
  projeto.trechos = projeto.trechos.flatMap(trecho => (fica.get(trecho.id) ?? [null]).map((fala, i, todas) => {
    if (!fala) return trecho;
    const pedaco = { ...trecho, inicio: fala.de, fim: fala.ate, movimento: trecho.movimento && todas.length === 1 };
    if (i) { Object.assign(pedaco, { id: crypto.randomUUID(), transicao: "nenhuma" }); origem.set(pedaco.id, trecho.id); }
    return pedaco;
  }));
  escolhido = null;
  registrar(true, origem);
  buscar(lugar ? Math.min(lugar.comeco, duracaoTotal(projeto)) : 0);
  $("janela-pausas").close();
  avisar(`${quantas === 1 ? "Uma pausa saiu" : `${quantas} pausas saíram`}. Para voltar, use Desfazer.`, true);
}

/* Painel */

let numeroCampo = 0;
function campo(rotulo, controle) {
  const linha = elemento("div", "campo"), nome = elemento("label", "", rotulo);
  controle.id ||= `campo-${++numeroCampo}`;
  controle.dataset.chave = rotulo;
  nome.htmlFor = controle.id;
  linha.append(nome, controle);
  return linha;
}

function deslizante(rotulo, valor, [min, max, step], mostrar, mudar) {
  const controle = Object.assign(document.createElement("input"), { type: "range", min, max, step, value: valor }), linha = campo(rotulo, controle), medida = elemento("output", "", mostrar(valor));
  controle.oninput = () => { medida.textContent = mostrar(Number(controle.value)); mudar(Number(controle.value)); pintar(); };
  controle.onchange = () => registrar(false);
  linha.append(medida);
  linha.classList.add("deslizante");
  return linha;
}

function opcoes(rotulo, lista, valor, mudar) {
  const grupo = elemento("div", "campo"), linha = elemento("div", "opcoes");
  linha.role = "group";
  linha.ariaLabel = rotulo;
  linha.append(...lista.map(([chave, nome]) => {
    const opcao = botao(nome, () => { mudar(chave); registrar(); });
    opcao.ariaPressed = chave === valor;
    opcao.dataset.chave = `${rotulo} ${chave}`;
    // As setas precisam de um nome para quem usa leitor de tela.
    if (nome.length === 1) opcao.title = opcao.ariaLabel = chave;
    return opcao;
  }));
  grupo.append(elemento("span", "rotulo", rotulo), linha);
  return grupo;
}

function cores(rotulo, valor, mudar) {
  const grupo = elemento("div", "campo"), linha = elemento("div", "cores");
  linha.role = "group";
  linha.ariaLabel = rotulo;
  linha.append(...CORES.map(cor => {
    const opcao = botao("", () => { mudar(cor); registrar(); });
    opcao.style.background = cor;
    opcao.ariaLabel = `Cor ${cor}`;
    opcao.ariaPressed = cor === valor;
    opcao.dataset.chave = `${rotulo} ${cor}`;
    return opcao;
  }));
  const livre = Object.assign(document.createElement("input"), { type: "color", value: valor, title: "Outra cor", ariaLabel: `${rotulo}: outra cor` });
  livre.oninput = () => { mudar(livre.value); pintar(); };
  livre.onchange = () => registrar();
  linha.append(livre);
  grupo.append(elemento("span", "rotulo", rotulo), linha);
  return grupo;
}

function chave(rotulo, valor, mudar) {
  const linha = elemento("label", "chave"), controle = Object.assign(document.createElement("input"), { type: "checkbox", checked: valor });
  controle.dataset.chave = rotulo;
  controle.onchange = () => { mudar(controle.checked); registrar(); };
  linha.append(controle, rotulo);
  return linha;
}

const porcento = n => `${Math.round(n * 100)}%`;
const segundos = n => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;

const MOMENTO = texto => {
  const linha = elemento("div", "opcoes");
  linha.append(
    botao("Começa aqui", () => { texto.de = Math.min(tempo, texto.ate - MINIMO); registrar(); }),
    botao("Termina aqui", () => { texto.ate = Math.max(tempo, texto.de + MINIMO); registrar(); }),
  );
  const grupo = elemento("div", "campo");
  grupo.append(elemento("span", "rotulo", `De ${relogio(texto.de, true)} a ${relogio(texto.ate, true)}`), linha);
  return grupo;
};

// Todas as legendas em uma lista, para corrigir sem caçar uma por uma.
function listaDeLegendas(atual, escrita) {
  const lista = elemento("ol", "legendas");
  lista.append(...projeto.textos.filter(t => t.legenda).sort((a, b) => a.de - b.de).map((legenda, i) => {
    const linha = elemento("li"), entrada = Object.assign(document.createElement("input"), { value: legenda.texto, maxLength: 300, ariaLabel: `Legenda ${i + 1}` });
    const ir = botao(relogio(legenda.de, true), () => { pausar(); escolhido = { tipo: "texto", id: legenda.id }; buscar(legenda.de + .02); mostrarTudo(); });
    if (legenda === atual) ir.ariaCurrent = "true";
    entrada.onfocus = () => { pausar(); buscar(legenda.de + .02); };
    entrada.oninput = () => { legenda.texto = entrada.value; if (legenda === atual) escrita.value = entrada.value; pintar(); };
    entrada.onchange = () => registrar(false);
    linha.append(ir, entrada);
    return linha;
  }));
  return lista;
}

function painelFigura(figura) {
  const mudar = nome => valor => { figura[nome] = valor; };
  return ["Imagem por cima", [
    deslizante("Tamanho", figura.tamanho, [40, 1080, 10], n => porcento(n / 1080), mudar("tamanho")),
    opcoes("Forma", [["normal", "Normal"], ["cantos", "Cantos curvos"], ["redonda", "Redonda"]], figura.forma, mudar("forma")),
    opcoes("Canto", [["em cima à esquerda", "↖"], ["em cima à direita", "↗"], ["embaixo à esquerda", "↙"], ["embaixo à direita", "↘"]], null, canto => {
      const [L, A] = FORMATOS[projeto.formato], m = medirTexto(null, figura, L, A), folga = Math.min(L, A) * .045;
      figura.x = canto.includes("esquerda") ? (m.l / 2 + folga) / L : 1 - (m.l / 2 + folga) / L;
      figura.y = canto.includes("cima") ? (m.a / 2 + folga) / A : 1 - (m.a / 2 + folga) / A;
    }),
    deslizante("Opacidade", figura.opacidade, [.1, 1, .05], porcento, mudar("opacidade")),
    opcoes("Entrada", [["nenhuma", "Direta"], ["surgir", "Surgir"], ["subir", "Subir"]], figura.animacao, mudar("animacao")),
    !figura.tudo && MOMENTO(figura),
    noVideoInteiro(figura),
  ]];
}

const noVideoInteiro = texto => chave("Mostrar no vídeo inteiro", texto.tudo, tudo => {
  if (!tudo && !(texto.ate > texto.de)) Object.assign(texto, { de: 0, ate: 3 });
  texto.tudo = tudo;
});

function painelTexto(texto) {
  const mudar = campo_ => valor => aplicar(texto, { [campo_]: valor });
  const escrita = Object.assign(document.createElement("textarea"), { value: texto.texto, maxLength: 300, rows: 3 });
  escrita.oninput = () => { texto.texto = escrita.value; pintar(); };
  escrita.onchange = () => registrar(false);
  const partes = [
    campo("Texto", escrita),
    opcoes("Estilo", [["caixa", "Com fundo"], ["contorno", "Contorno"], ["sombra", "Sombra"]], texto.estilo, mudar("estilo")),
    deslizante("Tamanho", texto.tamanho, [24, 220, 2], n => n, mudar("tamanho")),
    cores("Cor da letra", texto.cor, mudar("cor")),
    texto.estilo !== "sombra" && cores(texto.estilo === "caixa" ? "Cor do fundo" : "Cor do contorno", texto.fundo, mudar("fundo")),
    opcoes("Letra", [["moderna", "Moderna"], ["classica", "Clássica"], ["forte", "Forte"], ["codigo", "Código"]], texto.fonte, mudar("fonte")),
    opcoes("Entrada", [["nenhuma", "Direta"], ["surgir", "Surgir"], ["subir", "Subir"], ["digitar", "Digitar"], ["palavra", "Palavra por palavra"]], texto.animacao, mudar("animacao")),
    texto.animacao === "palavra" && cores("Cor da palavra falada", texto.destaque ?? "#ffd166", mudar("destaque")),
    opcoes("Posição", [[.14, "Em cima"], [.5, "No meio"], [.82, "Embaixo"]], texto.x === .5 ? texto.y : null, y => aplicar(texto, { x: .5, y })),
  ];
  if (!texto.tudo) partes.splice(1, 0, MOMENTO(texto));
  if (!texto.legenda) partes.push(noVideoInteiro(texto));
  else partes.push(elemento("p", "nota", "O estilo vale para todas as legendas."), elemento("h3", "", "Todas as legendas"), listaDeLegendas(texto, escrita), botao("Excluir todas as legendas", () => {
    projeto.textos = projeto.textos.filter(t => !t.legenda);
    escolhido = null;
    registrar();
  }, "discreto perigo"));
  return [texto.legenda ? "Legenda" : "Texto", partes];
}

function painelTrecho(trecho) {
  const arquivo = arquivos.get(trecho.arquivo), mudar = nome => valor => { trecho[nome] = valor; }, indice = projeto.trechos.indexOf(trecho), partes = [];
  if (trecho.tipo !== "video") partes.push(deslizante("Duração", trecho.fim, [.5, Math.max(15, Math.ceil(trecho.fim)), .5], segundos, valor => { trecho.fim = valor; }));
  if (trecho.tipo === "cor") partes.push(cores("Cor", trecho.cor, mudar("cor")));
  else {
    if (trecho.tipo === "video") {
      partes.push(arquivo.semSom ? elemento("p", "nota", "Este vídeo não tem som.") : deslizante("Volume", trecho.volume, [0, 1, .05], porcento, mudar("volume")));
      partes.push(opcoes("Velocidade", [[.5, "0,5x"], [1, "1x"], [1.25, "1,25x"], [1.5, "1,5x"], [2, "2x"], [4, "4x"]], trecho.velocidade, mudar("velocidade")));
    }
    partes.push(
      opcoes("Encaixe", [["caber", "Mostrar tudo"], ["preencher", "Preencher a tela"]], trecho.encaixe, valor => Object.assign(trecho, { encaixe: valor, x: 0, y: 0 })),
      deslizante("Zoom", trecho.zoom, [1, 3, .05], porcento, mudar("zoom")),
      chave("Aproximar devagar", trecho.movimento, mudar("movimento")),
    );
    if (trecho.x || trecho.y || trecho.zoom !== 1) partes.push(botao("Centralizar de novo", () => { Object.assign(trecho, { x: 0, y: 0, zoom: 1 }); registrar(); }, "discreto"));
  }
  const passagens = indice ? [["nenhuma", "Direta"], ["fundir", "Fundir"], ["deslizar", "Deslizar"], ["escurecer", "Escurecer"]] : [["nenhuma", "Direta"], ["escurecer", "Suave"]];
  partes.push(opcoes(indice ? "Passagem do trecho anterior" : "Começo", passagens, !indice && trecho.transicao !== "nenhuma" ? "escurecer" : trecho.transicao, mudar("transicao")));
  if (indice && projeto.trechos.slice(1).some(t => t.transicao !== trecho.transicao)) partes.push(botao("Usar em todos os cortes", () => {
    for (const outro of projeto.trechos.slice(1)) outro.transicao = trecho.transicao;
    registrar();
  }, "discreto"));
  if (projeto.trechos.length > 1) {
    const ordem = elemento("div", "opcoes"), levar = passo_ => () => {
      projeto.trechos.splice(indice, 1);
      projeto.trechos.splice(indice + passo_, 0, trecho);
      registrar();
      buscar(comecoDe(trecho));
    };
    const antes = botao("Mover para antes", levar(-1)), depois = botao("Mover para depois", levar(1));
    antes.disabled = !indice;
    depois.disabled = indice === projeto.trechos.length - 1;
    ordem.append(antes, depois);
    partes.push(ordem);
  }
  return [{ video: "Vídeo", imagem: "Imagem", cor: "Cartela" }[trecho.tipo], partes];
}

function mostrarPainel() {
  const item = pegar(), foco = document.activeElement?.closest?.("#painel") && document.activeElement.dataset.chave;
  let nome, partes;
  if (escolhido?.tipo === "texto") [nome, partes] = item.arquivo ? painelFigura(item) : painelTexto(item);
  else if (escolhido?.tipo === "trecho") [nome, partes] = painelTrecho(item);
  else if (escolhido?.tipo === "musica") {
    nome = "Música";
    partes = [deslizante("Volume", item.volume, [0, 1, .05], porcento, valor => { item.volume = valor; }),
      deslizante("Começar a música em", item.inicio ?? 0, [0, Math.max(1, Math.floor(arquivos.get(item.arquivo).duracao) - 1), 1], n => relogio(n), valor => { item.inicio = valor; }),
      chave("Abaixar quando alguém fala", !!item.abaixar, valor => { item.abaixar = valor; }),
      elemento("p", "nota", "Repete até o fim. Use só músicas que você pode usar.")];
  } else {
    nome = "Vídeo inteiro";
    partes = [
      opcoes("Formato", [["4:5", "Vertical 4:5"], ["1:1", "Quadrado"], ["9:16", "Celular 9:16"], ["16:9", "Deitado 16:9"]], projeto.formato, valor => { projeto.formato = valor; }),
      elemento("p", "nota", { "4:5": "Ocupa bastante espaço no feed do celular.", "1:1": "Fica bem no celular e no computador.", "9:16": "Tela cheia, como nos vídeos curtos.", "16:9": "Bom para gravações de tela e apresentações." }[projeto.formato]),
      opcoes("Visual", Object.entries(VISUAIS).map(([chave_, v]) => [chave_, v.nome]), projeto.visual, mudarVisual),
      opcoes("Espaço em volta", [["desfoque", "Desfocado"], ["cor", "Cor lisa"]], projeto.fundo, valor => { projeto.fundo = valor; }),
      cores("Cor de fundo", projeto.cor, valor => { projeto.cor = valor; }),
      chave("Barra de progresso", projeto.barra, valor => { projeto.barra = valor; }),
      projeto.barra && cores("Cor da barra", projeto.corBarra, valor => { projeto.corBarra = valor; }),
    ];
  }
  const cabeca = elemento("header");
  cabeca.append(elemento("h2", "", nome));
  if (item) cabeca.append(botao("Fechar", () => escolher(null), "discreto"));
  const rolagem = $("painel").scrollTop;
  $("painel").replaceChildren(cabeca, ...partes.filter(Boolean));
  $("painel").scrollTop = rolagem;
  if (foco) $("painel").querySelector(`[data-chave="${CSS.escape(foco)}"]`)?.focus();
}

function mostrarTudo(refazerPainel = true) {
  const tem = projeto.trechos.length > 0, item = pegar();
  $("estudio").classList.toggle("sem-nada", !tem);
  $("convite").hidden = tem;
  $("desfazer").disabled = !ponto;
  $("refazer").disabled = ponto === passado.length - 1;
  $("gerar").disabled = $("tocar").disabled = $("dividir").disabled = $("mais-legendas").disabled = $("mais-pausas").disabled = !tem;
  $("duplicar-item").disabled = !item || escolhido.tipo === "musica";
  $("excluir-item").disabled = !item;
  mostrarLinha();
  if (refazerPainel) mostrarPainel();
  pintar();
}

/* Gravação */

let gravacao = null;
async function gravar(fonte) {
  pausar();
  let imagem;
  const partes = [], tela = fonte === "tela";
  try {
    imagem = tela ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: QPS }, audio: true }) : await navigator.mediaDevices.getUserMedia({ video: { width: 1920, height: 1080 }, audio: true });
  } catch (erro) {
    if (erro.name === "NotAllowedError") throw new Error("A gravação não começou, porque o navegador não recebeu permissão.");
    throw new Error(tela ? "Este navegador não grava a tela." : "Não achei uma câmera com microfone.");
  }
  // Na tela, a voz vem do microfone. Sem ele, fica o som da própria tela.
  let voz = null;
  if (tela) voz = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
  const faixas = [imagem.getVideoTracks()[0], ...(voz ?? imagem).getAudioTracks().slice(0, 1)];
  const tipo = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)), dono = registro;
  gravacao = new MediaRecorder(new MediaStream(faixas), { mimeType: tipo, videoBitsPerSecond: 8e6 });
  const inicio = Date.now(), contar = setInterval(() => { $("gravando-tempo").textContent = relogio((Date.now() - inicio) / 1000); }, 500);
  gravacao.ondataavailable = e => partes.push(e.data);
  gravacao.onstop = seguro(async () => {
    clearInterval(contar);
    for (const fluxo of [imagem, voz]) fluxo?.getTracks().forEach(f => f.stop());
    gravacao = null;
    $("gravando").hidden = true;
    $("gravando-video").srcObject = null;
    if (registro !== dono) return;
    await adicionar([new File(partes, tela ? "Gravação da tela" : "Gravação da câmera", { type: tipo.split(";")[0] })]);
  });
  faixas[0].onended = () => gravacao?.state === "recording" && gravacao.stop();
  $("gravando-tempo").textContent = "0:00";
  $("gravando-video").srcObject = tela ? null : imagem;
  $("gravando-video").hidden = tela;
  $("gravando").hidden = false;
  gravacao.start(1000);
}

/* Geração */

const nomeLimpo = (nome, tipo) => `${nome.trim().replace(/[\\/:*?"<>|]/g, "") || "video"}.${tipo}`;
const megas = n => n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

async function comecarGeracao() {
  pausar();
  const total = duracaoTotal(projeto);
  if (total > MAXIMO) throw new Error("O vídeo passa de 15 minutos. Corte um pouco antes de gerar.");
  if (!podeGerar()) throw new Error("Este navegador não gera vídeos. Abra no Chrome ou no Edge do computador.");
  await salvar(true);
  geracao = new AbortController();
  pronto = null;
  $("gerando").hidden = false;
  $("gerado").hidden = true;
  $("gerar-titulo").textContent = "Gerando o vídeo";
  $("gerar-progresso").value = 0;
  $("gerar-falta").textContent = "Preparando o som…";
  $("janela-gerar").showModal();
  const inicio = performance.now();
  try {
    const blob = await gerar(projeto, arquivos, {
      sinal: geracao.signal,
      progresso(parte) {
        $("gerar-progresso").value = parte;
        const falta = (performance.now() - inicio) / 1000 * (1 - parte) / parte;
        $("gerar-falta").textContent = parte < .04 ? "Calculando o tempo…" : falta < 60 ? `Faltam cerca de ${Math.ceil(falta / 5) * 5} segundos` : `Faltam cerca de ${Math.ceil(falta / 60)} minutos`;
      },
    });
    pronto = new File([blob], nomeLimpo(projeto.nome, "mp4"), { type: "video/mp4" });
    $("gerar-titulo").textContent = "Seu vídeo está pronto";
    $("gerado-video").src = URL.createObjectURL(pronto);
    $("gerado-dados").textContent = `${relogio(total)} de duração, ${megas(pronto.size)}.${total < 3 ? " O LinkedIn costuma pedir pelo menos 3 segundos." : ""}`;
    $("gerando").hidden = true;
    $("gerado").hidden = false;
    $("usar-video").focus();
  } catch (erro) {
    $("janela-gerar").close();
    if (!(erro instanceof Cancelado)) throw new Error(`Não deu para gerar o vídeo: ${erro.message}.`);
  } finally {
    geracao = null;
  }
}

function baixar(blob, nome) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nome });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function usarNoPost() {
  $("usar-video").disabled = true;
  try {
    const arquivo = pronto;
    registro.post = await ligacoes.usar(arquivo, registro.post);
    $("janela-gerar").close();
    await fechar();
    await ligacoes.abrirPost();
  } finally {
    $("usar-video").disabled = false;
  }
}

/* Ligação da tela */

function montarTela() {
  const ligar = (id, acao) => { $(id).onclick = seguro(acao); };
  ligar("estudio-voltar", async () => { await fechar(); await ligacoes.fechar(); });
  ligar("desfazer", () => voltarPara(ponto - 1));
  ligar("refazer", () => voltarPara(ponto + 1));
  ligar("gerar", comecarGeracao);
  ligar("tocar", () => tocando ? pausar() : tocar());
  ligar("dividir", dividir);
  ligar("duplicar-item", duplicar);
  ligar("excluir-item", excluir);
  ligar("zoom-menos", () => mudarZoom(1 / 1.5));
  ligar("zoom-mais", () => mudarZoom(1.5));
  ligar("zoom-tudo", () => { ajustarZoom(); mostrarLinha(); });
  for (const id of ["mais-midia", "convite-midia"]) ligar(id, () => $("escolher-midia").click());
  ligar("mais-musica", () => $("escolher-musica").click());
  ligar("mais-cartela", adicionarCartela);
  ligar("mais-figura", () => $("escolher-figura").click());
  $("escolher-figura").onchange = seguro(async () => {
    const [imagem] = $("escolher-figura").files;
    $("escolher-figura").value = "";
    if (imagem) await adicionarFigura(imagem);
  });
  ligar("mais-pausas", () => { pausar(); $("janela-pausas").showModal(); contarPausas(); });
  $("janela-pausas").onchange = contarPausas;
  $("pausas-tirar").onclick = seguro(tirarPausas);
  ligar("pausas-fechar", () => $("janela-pausas").close());
  for (const id of ["mais-tela", "convite-tela"]) ligar(id, () => gravar("tela"));
  for (const id of ["mais-camera", "convite-camera"]) ligar(id, () => gravar("camera"));
  // Celulares não deixam uma página gravar a tela.
  if (!navigator.mediaDevices?.getDisplayMedia) $("mais-tela").hidden = $("convite-tela").hidden = true;
  ligar("parar-gravacao", () => gravacao?.stop());
  for (const nome of Object.keys(ESTILOS)) ligar(`mais-${nome}`, () => adicionarTexto(ESTILOS[nome]));
  ligar("mais-legendas", () => { pausar(); $("legendas-aviso").textContent = ""; $("janela-legendas").showModal(); });
  ligar("legendas-fechar", () => $("janela-legendas").close());
  const comLegendas = acao => async () => {
    try { await acao(); $("janela-legendas").close(); } catch (erro) { $("legendas-aviso").textContent = erro.message; }
  };
  $("legendas-por").onclick = comLegendas(legendasDoTexto);
  $("legendas-arquivo").onclick = () => $("escolher-srt").click();
  $("escolher-srt").onchange = comLegendas(async () => {
    const [arquivo] = $("escolher-srt").files;
    $("escolher-srt").value = "";
    if (arquivo) porLegendas(lerSrt(await arquivo.text()));
  });
  for (const id of ["escolher-midia", "escolher-musica"]) {
    $(id).onchange = seguro(async () => {
      const lista = [...$(id).files];
      $(id).value = "";
      if (lista.length) await adicionar(lista);
    });
  }
  ligar("ajuda", () => $("janela-ajuda").showModal());
  ligar("ajuda-fechar", () => $("janela-ajuda").close());

  $("projeto-nome").oninput = () => { projeto.nome = $("projeto-nome").value; };
  $("projeto-nome").onchange = () => { projeto.nome = $("projeto-nome").value.trim() || "Meu vídeo"; $("projeto-nome").value = projeto.nome; registrar(false); };
  $("palco").onpointerdown = pegarNoPalco;
  $("alca").onpointerdown = pegarNoPalco;
  $("alca").ondblclick = $("palco").ondblclick = () => $("painel").querySelector("textarea")?.focus();
  $("puxador").onpointerdown = aumentarTexto;
  $("regua").onpointerdown = passear;
  $("trilhas").onpointerdown = evento => { if (["trilhas", "conteudo", "trilha-textos", "trilha-trechos"].includes(evento.target.id)) escolher(null); };
  $("trilhas").addEventListener("wheel", evento => {
    if (!evento.ctrlKey) return;
    evento.preventDefault();
    mudarZoom(evento.deltaY < 0 ? 1.2 : 1 / 1.2);
  }, { passive: false });

  $("cancelar-geracao").onclick = () => geracao?.abort();
  $("janela-gerar").oncancel = evento => { if (geracao) { evento.preventDefault(); geracao.abort(); } };
  $("janela-gerar").onclose = () => { URL.revokeObjectURL($("gerado-video").src); $("gerado-video").removeAttribute("src"); $("gerado-video").load(); };
  $("usar-video").onclick = () => usarNoPost().catch(erro => { $("gerado-dados").textContent = erro.message; });
  $("baixar-video").onclick = () => baixar(pronto, pronto.name);
  $("baixar-capa").onclick = () => {
    const [L, A] = FORMATOS[projeto.formato], tela = Object.assign(document.createElement("canvas"), { width: L, height: A });
    const video = $("gerado-video");
    tela.getContext("2d").drawImage(video, 0, 0, L, A);
    tela.toBlob(blob => baixar(blob, pronto.name.replace(".mp4", ".png")));
  };
  $("fechar-gerado").onclick = () => $("janela-gerar").close();

  const estudio = $("estudio");
  estudio.addEventListener("dragover", evento => { if (evento.dataTransfer.types.includes("Files")) { evento.preventDefault(); estudio.classList.add("soltando"); } });
  estudio.addEventListener("dragleave", evento => { if (!estudio.contains(evento.relatedTarget)) estudio.classList.remove("soltando"); });
  estudio.addEventListener("drop", evento => {
    evento.preventDefault();
    estudio.classList.remove("soltando");
    if (evento.dataTransfer.files.length) seguro(adicionar)([...evento.dataTransfer.files]);
  });

  new ResizeObserver(() => projeto && mostrarAlca()).observe($("cena"));
  addEventListener("visibilitychange", () => { if (document.hidden && projeto) { pausar(); salvar().catch(() => {}); } });
  addEventListener("beforeunload", evento => { if (geracao || gravacao) evento.preventDefault(); });
  addEventListener("keydown", tecla);
}

function tecla(evento) {
  if (!projeto || document.querySelector("dialog[open]")) return;
  const { target: alvo, key } = evento, comando = evento.ctrlKey || evento.metaKey, letra = key.toLowerCase();
  const escrevendo = alvo.matches("textarea, input:not([type=range], [type=checkbox], [type=color])");
  if (escrevendo) { if (key === "Escape") alvo.blur(); return; }
  const usarTecla = acao => { evento.preventDefault(); seguro(acao)(); };
  if (comando && letra === "z") return usarTecla(() => voltarPara(ponto + (evento.shiftKey ? 1 : -1)));
  if (comando && letra === "y") return usarTecla(() => voltarPara(ponto + 1));
  if (comando && letra === "d") return usarTecla(duplicar);
  if (comando || evento.altKey) return;
  if (key === " " && !alvo.matches("button, input")) return usarTecla(() => tocando ? pausar() : tocar());
  if (letra === "s") return usarTecla(dividir);
  if (key === "Delete" || key === "Backspace") return usarTecla(excluir);
  if (key === "Escape") return usarTecla(() => escolher(null));
  if (alvo.matches("input")) return;
  const salto = evento.shiftKey ? 1 : 1 / QPS;
  if (key === "ArrowLeft") return usarTecla(() => { pausar(); buscar(tempo - salto); });
  if (key === "ArrowRight") return usarTecla(() => { pausar(); buscar(tempo + salto); });
  if (key === "Home") return usarTecla(() => { pausar(); buscar(0); });
  if (key === "End") return usarTecla(() => { pausar(); buscar(duracaoTotal(projeto)); });
}
