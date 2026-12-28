// Editor de vídeo: guarda os projetos neste navegador e monta a tela de edição.
// O desenho e a geração do arquivo ficam em filme.js.

import {
  CAMERA, FALANDO, FORMATOS, MUSICA_BAIXA, QPS, Cancelado, abrirImagem, acharFalas, centroDoZoom, decodificarSom, desenhar, duracaoDe, duracaoTotal, fotografar, gerar,
  localizar, medirCamera, medirTexto, passagem, podeGerar, somDaFala, somDoArquivo, textoVisivel, zoomEm, temEscondido,
} from "/filme.js";
import { cenasDoTexto, convite, tempoDeLeitura } from "/roteiro.js";
import { buscarSaldo, buscarVozes, esquecerChave, ligarConta, narrar, temChave } from "/narracao.js";

const $ = id => document.getElementById(id);
const MINIMO = .2, ALTURA_TIRA = 56, MAXIMO = 15 * 60;
const CORES = ["#ffffff", "#10193a", "#3450e6", "#ffd166", "#0f7a5a", "#d8432f"];
const ESTILOS = {
  titulo: { nome: "Título", texto: "Seu título aqui", y: .14, tamanho: 84, estilo: "caixa", cor: "#ffffff", fundo: "#10193a", tudo: true, animacao: "nenhuma" },
  frase: { nome: "Frase", texto: "Escreva uma frase", y: .5, tamanho: 72, estilo: "sombra", cor: "#ffffff", fundo: "#10193a", animacao: "subir" },
  destaque: { nome: "Destaque", texto: "Preste atenção", y: .5, tamanho: 92, estilo: "caixa", cor: "#ffffff", fundo: "#3450e6", animacao: "surgir", forte: true },
};
const LEGENDA = { y: .82, tamanho: 54, estilo: "caixa", cor: "#ffffff", fundo: "#10193a", animacao: "nenhuma", legenda: true };
// Ficam presos à imagem do vídeo, e por isso acompanham o zoom.
const MARCAS = {
  zoom: { texto: "Zoom", forca: 2, x: .5, y: .5 },
  seta: { texto: "Seta", tamanho: 260, angulo: 45, grossura: 14, cor: "#ffd166" },
  circulo: { texto: "Contorno", largura: 420, altura: 260, grossura: 10, cor: "#ffd166" },
  desfoque: { texto: "Escondido", largura: 420, altura: 90, grossura: 10, cor: "#10193a" },
};
// Começos prontos. Cada "pedido" é um espaço que espera o vídeo da pessoa.
const MODELOS = {
  projeto: { nome: "Mostrar projeto", partes: [
    { dura: 3, frase: "O que o seu projeto resolve" },
    { dura: 8, pedido: "Grave a tela com o projeto funcionando", titulo: "Como funciona" },
    { dura: 5, pedido: "Mostre o resultado", titulo: "O resultado" },
    { dura: 3, frase: "O link está no primeiro comentário" },
  ] },
  dica: { nome: "Dica rápida", partes: [
    { dura: 2.5, frase: "Uma dica para ganhar tempo" },
    { dura: 10, pedido: "Grave você ou a sua tela explicando a dica", titulo: "A dica em uma frase" },
    { dura: 3, frase: "Salve para usar depois" },
  ] },
  antes: { nome: "Antes e depois", partes: [
    { dura: 2.5, frase: "O que mudou no meu projeto" },
    { dura: 5, pedido: "Mostre como era antes", titulo: "Antes" },
    { dura: 5, pedido: "Mostre como ficou", titulo: "Depois" },
    { dura: 3, frase: "O que você mudaria?" },
  ] },
};
const DO_ESTILO = ["x", "y", "tamanho", "fonte", "estilo", "cor", "fundo", "animacao", "destaque"];
// Cada visual muda de uma vez as cores e a letra do vídeo todo.
const VISUAIS = {
  escuro: { nome: "Escuro", cor: "#10193a", outra: "#1d2b63", letra: "#ffffff", fundo: "#10193a", forte: ["#ffffff", "#3450e6"], destaque: "#ffd166", fonte: "moderna" },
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
const musica = Object.assign(new Audio(), { loop: true }), vozLimpa = new Audio(), narradores = new Map();
// Projetos antigos não têm narração.
const falas = () => projeto.falas ?? [];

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

const usados = p => new Set([...p.trechos.flatMap(t => [t.arquivo, t.camera?.arquivo]), ...p.textos.map(t => t.arquivo), ...(p.falas ?? []).map(f => f.arquivo), p.musica?.arquivo].filter(Boolean));

// Um vídeo só abre em uma aba por vez: em duas, a última a salvar apagaria o trabalho da outra.
let soltarTrava = null;
const travaDe = id => `video-${id}`;
const travas = async () => (await navigator.locks?.query())?.held.map(t => t.name) ?? [];
function travar(id) {
  if (!navigator.locks) return;
  return new Promise((certo, errado) => {
    navigator.locks.request(travaDe(id), { ifAvailable: true }, trava => {
      if (!trava) return errado(new Error("Este vídeo já está aberto em outra aba. Feche lá para editar aqui."));
      certo();
      return new Promise(soltar => { soltarTrava = soltar; });
    }).catch(errado);
  });
}

async function limparArquivos(projetos) {
  // Outra aba ainda pode desfazer e precisar de um arquivo que tirou.
  if ((await travas()).some(nome => nome.startsWith("video-"))) return;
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
  novo.dataset.chave = texto;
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
      if ((await travas()).includes(travaDe(r.id))) throw new Error("Este vídeo está aberto em outra aba. Feche lá antes de excluir.");
      await loja("projetos", l => l.delete(r.id));
      await mostrarVideos();
    }, "discreto perigo");
    excluir.onblur = () => { excluir.classList.remove("confirmar"); excluir.textContent = "Excluir"; };
    const copia = botao("Baixar", () => baixarCopia(r), "discreto"), outro = botao("Duplicar", async () => {
      const { id: _, ...resto } = r;
      await loja("projetos", l => l.add({ ...resto, post: null, verticalDe: undefined, alterado: Date.now(), projeto: { ...r.projeto, nome: `${r.projeto.nome.slice(0, 72)} (cópia)` } }));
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

/* Versão vertical */

// Leva um projeto para 9:16 sem tirar nada do quadro. "proporcoes" é altura/largura de cada imagem ou vídeo.
function emPe(dele, proporcoes = new Map()) {
  const [L, A] = FORMATOS[dele.formato], [l9, a9] = FORMATOS["9:16"];
  if (dele.formato === "9:16") return dele;
  const novo = structuredClone(dele), ctx = document.createElement("canvas").getContext("2d");
  novo.formato = "9:16";
  // O que era o quadro antigo fica no meio do novo, longe dos botões de Shorts, TikTok e Reels.
  const alturaNova = y => .5 + (y - .5) * Math.min(A / a9, 1);
  // Onde cada imagem ficava e onde passa a ficar, para as marcas continuarem em cima dela.
  let soma = 0;
  const lugares = novo.trechos.map(trecho => {
    const comeco = soma, r = proporcoes.get(trecho.arquivo), antes = { x: 0, y: 0, l: L, a: A }, depois = { x: 0, y: (a9 - A * l9 / L) / 2, l: l9, a: A * l9 / L };
    soma += duracaoDe(trecho);
    if (trecho.tipo !== "cor" && r) {
      const escala = (L_, A_, encaixe) => (encaixe === "preencher" ? Math.max : Math.min)(L_, A_ / r);
      const velha = escala(L, A, trecho.encaixe) * trecho.zoom;
      // Preencher a tela em pé cortaria os lados de um vídeo deitado. Ele mantém o tamanho que tinha.
      if (trecho.encaixe === "preencher" && r < 1.5) Object.assign(trecho, { encaixe: "caber", zoom: entre(velha * Math.min(1, l9 / L) / escala(l9, a9, "caber"), 1, 3) });
      const nova = escala(l9, a9, trecho.encaixe) * trecho.zoom, k = nova / velha;
      Object.assign(antes, { l: velha, a: velha * r, x: (L - velha) / 2 + trecho.x * L, y: (A - velha * r) / 2 + trecho.y * A });
      trecho.x *= L * k / l9;
      trecho.y *= A * k / a9;
      Object.assign(depois, { l: nova, a: nova * r, x: (l9 - nova) / 2 + trecho.x * l9, y: (a9 - nova * r) / 2 + trecho.y * a9 });
    }
    return { comeco, fim: soma, antes, depois };
  });
  for (const item of novo.textos) {
    if (item.tipo) {
      const durante = lugares.filter(p => item.tudo || item.de < p.fim - 1e-3 && item.ate > p.comeco + 1e-3);
      if (!durante.length) continue;
      const m = medirTexto(ctx, item, L, A);
      const areas = durante.map(({ antes, depois }) => {
        const k = depois.l / antes.l, x = depois.x + (m.x + m.l / 2 - antes.x) * k, y = depois.y + (m.y + m.a / 2 - antes.y) * k;
        return { k, e: x - m.l * k / 2, d: x + m.l * k / 2, c: y - m.a * k / 2, b: y + m.a * k / 2 };
      });
      // O que esconde precisa cobrir o lugar em todos os trechos por onde passa.
      const esconde = ["desfoque", "tapar"].includes(item.tipo), usadas = esconde ? areas : areas.slice(0, 1);
      const e = Math.min(...usadas.map(v => v.e)), d = Math.max(...usadas.map(v => v.d)), c = Math.min(...usadas.map(v => v.c)), b = Math.max(...usadas.map(v => v.b));
      Object.assign(item, { x: (e + d) / 2 / l9, y: (c + b) / 2 / a9 });
      if (item.largura) Object.assign(item, { largura: Math.ceil(d - e), altura: Math.ceil(b - c) });
      else if (item.tamanho) item.tamanho = Math.round(item.tamanho * areas[0].k);
      continue;
    }
    item.y = alturaNova(item.y);
    let m = medirTexto(ctx, item, l9, a9);
    if (m.l > l9 * .88) {
      item.tamanho = Math.floor(item.tamanho * l9 * .88 / m.l);
      m = medirTexto(ctx, item, l9, a9);
    }
    item.x = entre(item.x, m.l / 2 / l9, 1 - m.l / 2 / l9);
    item.y = entre(item.y, .12 + m.a / 2 / a9, .75 - m.a / 2 / a9);
  }
  if (novo.camera || novo.trechos.some(t => t.camera)) {
    const camera = { ...CAMERA, ...novo.camera }, { l } = medirCamera(camera, l9, a9);
    // À direita ficam os botões de curtir e comentar.
    novo.camera = { ...camera, x: Math.min(camera.x, (l9 - 120 - l / 2) / l9), y: alturaNova(camera.y) };
  }
  return novo;
}

// Alguma imagem passava da borda de cima ou de baixo do quadro?
const cortadoNaAltura = (dele, proporcoes) => dele.trechos.some(t => {
  const [L, A] = FORMATOS[dele.formato], r = proporcoes.get(t.arquivo);
  if (t.tipo === "cor" || !r) return false;
  const a = (t.encaixe === "preencher" ? Math.max : Math.min)(L, A / r) * t.zoom * r, y = (A - a) / 2 + t.y * A;
  return y < -1 || y + a > A + 1;
});

async function proporcoesDe(dele) {
  const proporcoes = new Map();
  for (const { arquivo: id } of dele.trechos) {
    if (!id || proporcoes.has(id)) continue;
    const arquivo = await loja("arquivos", l => l.get(id));
    if (arquivo?.tipo === "imagem") proporcoes.set(id, arquivo.proporcao);
    if (arquivo?.tipo !== "video") continue;
    const url = URL.createObjectURL(arquivo.blob);
    try {
      const video = await abrirMidia("video", url);
      proporcoes.set(id, video.videoHeight / video.videoWidth);
      soltarVideo(video);
    } catch {
      throw new Error("Não deu para ler um dos vídeos para fazer a versão vertical.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return proporcoes;
}

// Cria e abre uma versão 9:16 do vídeo do post. O projeto original e o arquivo do post não mudam.
// Os arquivos guardados são os mesmos nos dois, e só são apagados quando nenhum projeto usa.
export async function versaoVertical({ post, nome, midia, buscar }) {
  if (abrindo || !$("estudio").hidden) return false;
  const projetos = await loja("projetos", l => l.getAll());
  let dele = projetoDoPost(projetos, post, midia), arquivo;
  if (!dele?.projeto.trechos.length) dele = null;
  if (dele?.projeto.formato === "9:16") return abrirProjeto(dele.id);
  if (!dele) {
    arquivo = await buscar();
    if (!arquivo) throw new Error("Este post não tem vídeo nem imagem. Escolha um arquivo para fazer a versão vertical.");
  }
  // Reaproveita a versão feita antes, desde que o original não tenha mudado.
  const base = dele ? JSON.stringify(dele.projeto) : `${midia} ${arquivo.name} ${arquivo.size}`;
  const pronta = projetos.filter(r => r.verticalDe === post && r.verticalBase === base && r.projeto.formato === "9:16").at(-1);
  if (pronta) return abrirProjeto(pronta.id);
  const titulo = `${(dele?.projeto.nome ?? nome).slice(0, 69)} (vertical)`, marca = { verticalDe: post, verticalBase: base };
  if (!dele) {
    if (!await criarProjeto({ nome: titulo, lista: [arquivo], formato: "9:16" })) return false;
    Object.assign(registro, marca);
    return salvar(true);
  }
  const proporcoes = await proporcoesDe(dele.projeto), novo = { ...emPe(dele.projeto, proporcoes), nome: titulo };
  const abriu = await abrirProjeto(await loja("projetos", l => l.add({ post: null, ...marca, alterado: Date.now(), projeto: novo, capa: dele.capa })));
  if (abriu !== false && cortadoNaAltura(dele.projeto, proporcoes)) avisar("Confira em cima e embaixo: a tela mais alta pode mostrar partes que antes ficavam cortadas.");
  return abriu;
}

/* Abrir e fechar */

export function preparar(funcoes) {
  ligacoes = funcoes;
  montarTela();
}

const novoProjeto = nome => ({ nome, formato: "4:5", fundo: "desfoque", cor: "#10193a", barra: false, corBarra: "#3450e6", musica: null, trechos: [], textos: [] });

// Devolve false quando o editor não abriu ou o arquivo não entrou.
export async function criarProjeto({ nome = "Meu vídeo", post = null, midia = null, lista = [], formato = "4:5" } = {}) {
  const id = await loja("projetos", l => l.add({ post, midia, alterado: Date.now(), projeto: { ...novoProjeto(nome), formato }, capa: null }));
  if (await abrirProjeto(id) === false) return false;
  return !lista.length || adicionar(lista);
}

// O vídeo que já nasceu deste post. "video" é o arquivo que está no post agora:
// se ele foi trocado, o projeto antigo não serve mais.
const projetoDoPost = (projetos, post, video) => projetos.filter(r => r.post === post && (!video || r.midia === undefined || r.midia === video)).at(-1);

// Abre o vídeo que já nasceu deste post, ou começa outro com o arquivo dele.
export async function editarDoPost(post, nome, video, buscar, midia = video) {
  const dele = projetoDoPost(await loja("projetos", l => l.getAll()), post, video);
  if (dele) return abrirProjeto(dele.id);
  const arquivo = await buscar();
  await criarProjeto({ nome, post, midia, lista: arquivo ? [arquivo] : [] });
}

let abrindo = false;
async function abrirProjeto(id) {
  if (abrindo || !$("estudio").hidden) return false;
  abrindo = true;
  try {
    await travar(id);
    await carregarProjeto(id);
  } catch (erro) {
    if ($("estudio").hidden) { registro = projeto = null; soltarTrava?.(); }
    throw erro;
  } finally {
    abrindo = false;
  }
}

async function carregarProjeto(id) {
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
  projeto.falas = falas().filter(f => arquivos.has(f.arquivo));
  for (const trecho of projeto.trechos) {
    trecho.transicao ??= trecho.suave ? "escurecer" : "nenhuma";
    if (trecho.camera && !arquivos.has(trecho.camera.arquivo)) delete trecho.camera;
  }
  if (projeto.musica && !arquivos.has(projeto.musica.arquivo)) projeto.musica = null;
  passado = [JSON.stringify(projeto)];
  ponto = tempo = 0;
  escolhido = null;
  $("projeto-nome").value = projeto.nome;
  $("estudio").hidden = false;
  document.body.classList.add("editando");
  // A página fica por baixo do editor, então o teclado não passa por ela.
  for (const parte of document.querySelectorAll("aside, main")) parte.inert = true;
  $("estudio").focus();
  avisar(antes > projeto.trechos.length ? "Uma parte do vídeo não foi encontrada neste navegador." : podeGerar() ? "" : "Este navegador deixa editar, mas não gera o vídeo final. Use o Chrome ou o Edge no computador.");
  ajustarZoom();
  mostrarTudo();
  for (const arquivo of arquivos.values()) analisar(arquivo);
  prepararVoz().catch(() => {});
}

async function fechar() {
  pausar();
  await salvar(true);
  $("estudio").hidden = true;
  document.body.classList.remove("editando");
  for (const parte of document.querySelectorAll("aside, main")) parte.inert = false;
  for (const el of videos.values()) soltarVideo(el);
  videos.clear();
  for (const som of [musica, vozLimpa, ...narradores.values()]) som.removeAttribute("src");
  narradores.clear();
  for (const arquivo of arquivos.values()) for (const url of [arquivo.url, arquivo.voz?.url]) if (url) URL.revokeObjectURL(url);
  arquivos.clear();
  registro = projeto = null;
  soltarTrava?.();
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
  const gravar = () => loja("projetos", l => l.put(alvo)).then(() => { $("estudio-salvo").textContent = "Salvo"; }, erro => { $("estudio-salvo").textContent = "Não salvo"; throw erro; });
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
    // As legendas da narração acompanham a narração, que não muda com os cortes.
    if (texto.tudo || texto.fala || !antigo || antigo.de !== texto.de || antigo.ate !== texto.ate) return true;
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
    esperaSalvar = setTimeout(() => salvar().catch(erro => avisar(erro.message)), 400);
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
  prepararVoz().catch(() => {});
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

// "filmagem" é a câmera gravada junto com a tela. Devolve se tudo entrou.
async function adicionar(lista, filmagem) {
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
        const pedido = (escolhido?.tipo === "trecho" && pegar()?.pedido ? pegar() : null) ?? projeto.trechos.find(t => t.pedido);
        ultimoTrecho = novoTrecho(arquivo.tipo, { arquivo: arquivo.id, fim: arquivo.duracao || pedido?.fim || 4 });
        if (pedido) ocuparPedido(pedido, ultimoTrecho); else projeto.trechos.splice(lugar++, 0, ultimoTrecho);
        if (filmagem) {
          ultimoTrecho.camera = { arquivo: (await guardar(filmagem.blob, "video")).id, atraso: filmagem.atraso, modo: "canto" };
          projeto.camera ??= { ...CAMERA };
          if (registro !== dono) return;
        }
        escolhido = { tipo: "trecho", id: ultimoTrecho.id };
      }
    } catch (erro) { erros.push(erro.message); }
  }
  avisar(erros.join(" "));
  if (vazio) { tempo = 0; ajustarZoom(); } else if (ultimoTrecho) tempo = comecoDe(ultimoTrecho);
  registrar();
  prepararVoz().catch(() => {});
  return !erros.length;
}

/* Post que vira vídeo */

let roteiro = null;

// Letra maior para frase curta, sem deixar a palavra mais comprida sair da tela.
function letraPara(texto, maior) {
  const palavra = Math.max(...texto.split(/\s+/).map(p => p.length));
  return Math.round(Math.min(maior, texto.length > 80 ? 82 : texto.length > 45 ? 98 : maior, 1500 / palavra));
}

function montarRoteiro({ cenas, visual, final, autor, imagem, formato }) {
  const cores = VISUAIS[visual], [letra, fundo] = cores.forte;
  const novo = { ...novoProjeto(""), visual, cor: cores.cor, barra: true, corBarra: cores.destaque, falas: [] };
  let comeco = 0;
  const cena = (dura, trecho, ...textos) => {
    novo.trechos.push(novoTrecho("cor", { fim: dura, cor: cores.cor, transicao: comeco ? "fundir" : "nenhuma", ...trecho }));
    for (const { estilo = ESTILOS.frase, ...dados } of textos) {
      const { nome: _, ...resto } = estilo, texto = { id: crypto.randomUUID(), x: .5, ...resto, tudo: false, de: comeco, ate: comeco + dura };
      vestir(texto, cores);
      // A caixa da cor do fundo não aparece, mas deixa o texto legível durante a passagem.
      novo.textos.push(Object.assign(texto, { estilo: "caixa", fundo: trecho.cor ?? cores.cor }, dados));
    }
    comeco += dura;
  };
  // A abertura e o fim usam a cor forte do visual, para marcar o começo e o convite.
  const marcante = { estilo: ESTILOS.destaque, cor: letra, fundo, animacao: "subir" };
  cenas.forEach((texto, i) => {
    if (!i) cena(tempoDeLeitura(texto), { cor: fundo }, { ...marcante, texto, tamanho: letraPara(texto, 132) });
    else {
      const [, numero, resto] = texto.match(/^(\d{1,2})[.)]\s+(.+)$/) ?? [], frase = resto ?? texto;
      cena(tempoDeLeitura(frase), { cor: i % 2 ? cores.cor : cores.outra ?? cores.fundo, transicao: numero || (i === 1 && !imagem) ? "deslizar" : "fundir" },
        // Cada palavra acende na hora de ler. Item de lista ganha o número bem grande.
        { texto: frase, tamanho: letraPara(frase, 116), animacao: "palavra", y: numero ? .6 : .5 },
        ...numero ? [{ texto: numero, tamanho: 300, y: .27, cor: cores.destaque, animacao: "surgir" }] : []);
    }
    if (!i && imagem) cena(3.5, { tipo: "imagem", arquivo: imagem, movimento: true, transicao: "deslizar" });
  });
  if (final) cena(3.5, { cor: fundo, transicao: "deslizar" },
    { ...marcante, texto: final, tamanho: letraPara(final, 116), y: autor ? .44 : .5 },
    ...autor ? [{ ...marcante, texto: autor, tamanho: Math.min(56, letraPara(autor, 56)), y: .66 }] : []);
  return formato === "9:16" ? emPe(novo) : novo;
}

function lerRoteiro(imagem) {
  const { cenas, autor, formato } = roteiro;
  return montarRoteiro({
    formato,
    cenas: cenas.filter((_, i) => $("roteiro-cenas").querySelectorAll("input")[i].checked),
    visual: $("roteiro-visual").querySelector(":checked").value, final: $("roteiro-final").value.trim(), autor,
    imagem: $("roteiro-imagem").checked && imagem,
  });
}

function mudarRoteiro() {
  const previa = roteiro.previa = lerRoteiro(roteiro.quadro && "previa"), total = Math.round(duracaoTotal(previa));
  const escolhidas = $("roteiro-cenas").querySelectorAll(":checked").length;
  $("roteiro-criar").disabled = !escolhidas;
  $("roteiro-resumo").textContent = !escolhidas ? "Escolha pelo menos uma cena."
    : `${escolhidas} de ${roteiro.cenas.length} cenas, ${total} segundos.${total > 90 ? " Vídeo longo. Tire algumas cenas para prender a atenção." : ""}${roteiro.falta ? " Faltam trechos entre colchetes no post." : ""} Depois, dá para mudar tudo no editor.`;
}

// A prévia toca em repetição. Quem prefere menos movimento vê as cenas paradas, uma por vez.
function tocarRoteiro() {
  const ctx = $("roteiro-tela").getContext("2d"), parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = 0, antes = performance.now(), pausada = false;
  const mostrarPausa = () => { $("roteiro-pausar").textContent = pausada ? "Tocar prévia" : "Pausar prévia"; };
  $("roteiro-pausar").onclick = () => { pausada = !pausada; mostrarPausa(); };
  mostrarPausa();
  const passo = agora => {
    if (!$("janela-roteiro").open || !roteiro) return;
    const total = duracaoTotal(roteiro.previa);
    if (total) {
      t = (t + (pausada ? 0 : (agora - antes) / 1000)) % total;
      let ponto_ = t;
      if (parado) { const lugar = localizar(roteiro.previa, t); ponto_ = lugar.comeco + duracaoDe(lugar.trecho) / 2; }
      const { trecho, indice } = localizar(roteiro.previa, ponto_), quadroDe = quem => quem?.tipo === "imagem" ? roteiro.quadro : null;
      desenhar(ctx, roteiro.previa, ponto_, quadroDe(trecho), { anterior: quadroDe(roteiro.previa.trechos[indice - 1]) });
    }
    antes = agora;
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

export async function transformarPost({ post, midia, nome, texto, autor, imagem, formato = "4:5" }) {
  const cenas = cenasDoTexto(texto);
  if (!cenas.length) throw new Error("O post só tem links ou hashtags. Escreva uma frase para virar vídeo.");
  roteiro = { post, midia, nome, autor, imagem, formato, cenas, falta: /\[[^\]\n]+\]/.test(texto), quadro: imagem && await abrirImagem(imagem).catch(() => null) };
  let soma = 0;
  $("roteiro-cenas").replaceChildren(...cenas.map((cena, i) => {
    const linha = elemento("li"), rotulo = elemento("label"), marca = elemento("input");
    marca.type = "checkbox";
    // Um post comprido já começa com o tamanho de um vídeo de um minuto.
    marca.checked = (soma += tempoDeLeitura(cena)) <= 60 || !i;
    rotulo.append(marca, elemento("span", "", cena));
    linha.append(rotulo);
    return linha;
  }));
  $("roteiro-final").value = convite(cenas);
  const [L, A] = FORMATOS[formato];
  Object.assign($("roteiro-tela"), { width: 540, height: 540 * A / L });
  $("roteiro-com-imagem").hidden = !roteiro.quadro;
  $("roteiro-imagem").checked = !!roteiro.quadro;
  mudarRoteiro();
  $("janela-roteiro").showModal();
  $("roteiro-cenas").scrollTop = 0;
  tocarRoteiro();
}

async function criarDoRoteiro() {
  $("roteiro-criar").disabled = true;
  try {
    const { post, midia, nome, imagem, quadro } = roteiro;
    const novo = lerRoteiro(quadro && $("roteiro-imagem").checked && (await guardar(imagem, "imagem")).id);
    const id = await loja("projetos", l => l.add({ post, midia, alterado: Date.now(), projeto: { ...novo, nome }, capa: null }));
    $("janela-roteiro").close();
    await abrirProjeto(id);
    buscar(Math.min(.6, duracaoTotal(projeto) / 2));
  } catch (erro) {
    $("roteiro-resumo").textContent = erro.message;
  } finally {
    $("roteiro-criar").disabled = false;
  }
}

// O vídeo entra no espaço do modelo, e os textos de cima passam a durar o mesmo que ele.
function ocuparPedido(pedido, trecho) {
  const comeco = comecoDe(pedido), fim = comeco + duracaoDe(pedido);
  for (const texto of projeto.textos) if (!texto.tudo && Math.abs(texto.de - comeco) < .01 && Math.abs(texto.ate - fim) < .01) texto.ate = comeco + duracaoDe(trecho);
  Object.assign(trecho, { id: pedido.id, transicao: pedido.transicao });
  projeto.trechos[projeto.trechos.indexOf(pedido)] = trecho;
}

function usarModelo(nome) {
  Object.assign(projeto, { visual: "escuro", cor: VISUAIS.escuro.cor, corBarra: VISUAIS.escuro.destaque });
  let comeco = 0;
  for (const { dura, pedido, frase, titulo } of MODELOS[nome].partes) {
    projeto.trechos.push(novoTrecho("cor", { fim: dura, cor: projeto.cor, transicao: comeco ? "fundir" : "nenhuma", ...pedido && { pedido } }));
    projeto.textos.push(novoTexto(frase ? ESTILOS.frase : ESTILOS.titulo, { tudo: false, animacao: "subir", texto: frase ?? titulo, tamanho: frase ? 96 : 84, de: comeco, ate: comeco + dura }));
    comeco += dura;
  }
  escolhido = { tipo: "trecho", id: projeto.trechos.find(t => t.pedido).id };
  ajustarZoom();
  registrar();
  buscar(comecoDe(pegar()) + .6);
}

async function porCamera(blob) {
  const trecho = pegar(), dono = registro, arquivo = await guardar(blob, "video");
  if (registro !== dono || !projeto.trechos.includes(trecho)) return;
  trecho.camera = { arquivo: arquivo.id, atraso: 0, modo: "canto" };
  projeto.camera ??= { ...CAMERA };
  escolhido = { tipo: "camera" };
  registrar();
  buscar(tempo);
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

function videoDe(trecho, camera = false) {
  const chave_ = camera ? `${trecho.id} camera` : trecho.id, arquivo = camera ? trecho.camera.arquivo : trecho.arquivo;
  let el = videos.get(chave_);
  // Desfazer pode ter trocado o arquivo deste trecho.
  if (el && el.dataset.arquivo !== arquivo) { soltarVideo(el); el = null; }
  if (!el) {
    el = Object.assign(document.createElement("video"), { preload: "auto", playsInline: true, muted: camera, src: enderecoDe(arquivos.get(arquivo)) });
    el.dataset.arquivo = arquivo;
    el.onloadeddata = pintar;
    el.onseeked = () => {
      const { proximo } = el;
      el.proximo = null;
      if (proximo != null && !tocando && Math.abs(proximo - el.currentTime) > .01) el.currentTime = proximo; else pintar();
    };
  }
  // O mais usado vai para o fim. Os esquecidos liberam memória.
  videos.delete(chave_);
  videos.set(chave_, el);
  for (const [id, velho] of videos) {
    if (videos.size <= 7) break;
    videos.delete(id);
    soltarVideo(velho);
  }
  return el;
}

const pontoNoArquivo = (trecho, dentro) => Math.min(trecho.inicio + dentro * trecho.velocidade, trecho.fim - .02);

const temCamera = trecho => trecho?.tipo === "video" && trecho.camera && trecho.camera.modo !== "escondida";
const pontoDaCamera = (trecho, ponto_) => Math.min(Math.max(0, ponto_ + trecho.camera.atraso), arquivos.get(trecho.camera.arquivo).duracao - .02);
const quadroDe = el => el.readyState >= 2 ? { imagem: el, largura: el.videoWidth, altura: el.videoHeight } : null;

function levarVideo(el, alvo) {
  if (el.seeking) el.proximo = alvo;
  else if (Math.abs(el.currentTime - alvo) > .01) el.currentTime = alvo;
}

// Último quadro do trecho anterior, para a passagem entre os dois.
function quadroQueSai(lugar) {
  const trecho = passagem(projeto, lugar)?.anterior;
  if (trecho?.tipo === "imagem") return arquivos.get(trecho.arquivo)?.quadro ?? null;
  if (trecho?.tipo !== "video") return null;
  const el = videoDe(trecho), alvo = Math.max(trecho.inicio, trecho.fim - .04);
  if (!el.seeking && Math.abs(el.currentTime - alvo) > .15) el.currentTime = alvo;
  return el.seeking ? null : quadroDe(el);
}

// Como a imagem aparece agora. Ao editar um zoom ou uma marcação, ela fica inteira.
let vista = null;
const editandoMarca = () => !tocando && escolhido?.tipo === "texto" && !!pegar()?.tipo;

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
    if (el.readyState < 2 && !mudou) return mostrarAlca();
    quadro = quadroDe(el);
  } else if (lugar?.trecho.tipo === "imagem") quadro = arquivos.get(lugar.trecho.arquivo)?.quadro ?? null;
  const plano = editandoMarca(), camera = temCamera(lugar?.trecho) ? quadroDe(videoDe(lugar.trecho, true)) : null;
  vista = plano ? null : zoomEm(projeto, tempo);
  desenhar(ctx, projeto, tempo, quadro, { anterior: lugar && quadroQueSai(lugar), camera, plano, figura: id => arquivos.get(id)?.quadro });
  mostrarAlca();
}

function buscar(novo) {
  tempo = Math.min(Math.max(novo, 0), duracaoTotal(projeto));
  const lugar = localizar(projeto, tempo);
  if (lugar?.trecho.tipo === "video") {
    const alvo = pontoNoArquivo(lugar.trecho, lugar.dentro);
    levarVideo(videoDe(lugar.trecho), alvo);
    if (temCamera(lugar.trecho)) levarVideo(videoDe(lugar.trecho, true), pontoDaCamera(lugar.trecho, alvo));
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
  vozLimpa.pause();
  for (const som of narradores.values()) som.pause();
  mostrarTocando();
  buscar(tempo);
}

function mostrarTocando() {
  $("tocar").classList.toggle("tocando", tocando);
  $("tocar").ariaLabel = $("tocar").title = tocando ? "Pausar (espaço)" : "Tocar (espaço)";
}

const duraFala = fala => arquivos.get(fala.arquivo).duracao;

// Toca cada narração na hora dela e devolve a altura da voz neste momento.
function tocarFalas() {
  let nivel = 0;
  for (const fala of falas()) {
    const arquivo = arquivos.get(fala.arquivo), dentro = tempo - fala.de;
    let som = narradores.get(fala.id);
    if (dentro < 0 || dentro >= arquivo.duracao - .02 || !fala.volume) { som?.pause(); continue; }
    if (!som) narradores.set(fala.id, som = new Audio(enderecoDe(arquivo)));
    som.volume = fala.volume;
    if (!som.seeking && Math.abs(som.currentTime - dentro) > .15) som.currentTime = dentro;
    if (som.paused) som.play().catch(() => {});
    nivel = Math.max(nivel, (arquivo.onda?.[Math.floor(dentro * 50)] ?? 0) * fala.volume);
  }
  return nivel;
}

function passo(agora) {
  if (!tocando) return;
  const andou = Math.min((agora - ultimo) / 1000, .1), total = duracaoTotal(projeto);
  ultimo = agora;
  const { trecho, indice, comeco, dentro } = localizar(projeto, tempo), duracao = duracaoDe(trecho);
  if (trecho.tipo === "video") {
    const el = videoDe(trecho), camera = temCamera(trecho) ? videoDe(trecho, true) : null;
    // Com a voz melhorada, o som vem dela, e o do vídeo fica mudo.
    const { voz } = arquivos.get(trecho.arquivo), limpa = projeto.voz && trecho.volume && voz?.forca === projeto.voz ? voz.url : null;
    if (ativo !== trecho.id) {
      for (const outro of videos.values()) if (outro !== el && outro !== camera) outro.pause();
      const alvo = pontoNoArquivo(trecho, dentro);
      if (Math.abs(el.currentTime - alvo) > .05) el.currentTime = alvo;
      Object.assign(el, { playbackRate: trecho.velocidade, volume: trecho.volume, muted: !trecho.volume || !!limpa });
      el.play().catch(() => {});
      if (camera) {
        Object.assign(camera, { currentTime: pontoDaCamera(trecho, alvo), playbackRate: trecho.velocidade });
        camera.play().catch(() => {});
      }
      if (limpa) {
        if (vozLimpa.src !== limpa) vozLimpa.src = limpa;
        Object.assign(vozLimpa, { currentTime: alvo, playbackRate: trecho.velocidade, volume: trecho.volume });
        vozLimpa.play().catch(() => {});
      } else vozLimpa.pause();
    }
    for (const [outro, certo] of [camera && [camera, pontoDaCamera(trecho, el.currentTime)], limpa && [vozLimpa, el.currentTime]].filter(Boolean)) {
      if (!el.seeking && !outro.seeking && Math.abs(outro.currentTime - certo) > .12) outro.currentTime = certo;
    }
    // O vídeo manda no relógio, então imagem e som ficam juntos.
    if (!el.seeking && el.readyState >= 2) tempo = Math.max(tempo, comeco + (el.currentTime - trecho.inicio) / trecho.velocidade);
    if (el.ended || el.currentTime >= trecho.fim - .01) tempo = comeco + duracao + 1e-4;
  } else {
    if (ativo !== trecho.id) for (const outro of [...videos.values(), vozLimpa]) outro.pause();
    tempo += andou;
  }
  if (ativo !== trecho.id) {
    ativo = trecho.id;
    // Deixa o próximo pronto no ponto certo.
    const seguinte = projeto.trechos[indice + 1];
    if (seguinte?.tipo === "video") { const el = videoDe(seguinte); if (Math.abs(el.currentTime - seguinte.inicio) > .05) el.currentTime = seguinte.inicio; }
  }
  const narrando = tocarFalas();
  if (projeto.musica?.abaixar) {
    const nivel = Math.max(narrando, trecho.tipo === "video" ? (arquivos.get(trecho.arquivo).onda?.[Math.floor((trecho.inicio + dentro * trecho.velocidade) * 50)] ?? 0) * trecho.volume : 0);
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
  if (escolhido.tipo === "fala") return falas().find(f => f.id === escolhido.id) ?? null;
  if (escolhido.tipo === "camera") return projeto.trechos.some(t => t.camera) ? projeto.camera : null;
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

function areaDoItem(item) {
  const ctx = $("palco").getContext("2d"), { width: L, height: A } = ctx.canvas;
  if (item === projeto.camera) return medirCamera(item, L, A);
  ctx.save();
  const m = medirTexto(ctx, item, L, A);
  ctx.restore();
  return m;
}

// A câmera só pode ser movida quando está no canto.
const cameraNoCanto = () => { const trecho = localizar(projeto, tempo)?.trecho; return temCamera(trecho) && trecho.camera.modo === "canto"; };

function mostrarAlca() {
  const item = ["texto", "camera"].includes(escolhido?.tipo) ? pegar() : null, alca = $("alca");
  alca.hidden = !item || tocando || localizar(projeto, tempo)?.trecho.limpo || !(item === projeto.camera ? cameraNoCanto() : textoVisivel(item, tempo));
  if (alca.hidden) return;
  const palco = $("palco"), m = areaDoItem(item), k = palco.clientWidth / palco.width, folga = m.tamanho * .3;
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
  const palco = $("palco"), caixa = palco.getBoundingClientRect(), k = palco.width / caixa.width, { width: L, height: A } = palco;
  const x = (evento.clientX - caixa.left) * k, y = (evento.clientY - caixa.top) * k, atual = pegar();
  const dentroDe = (item, px, py) => {
    const m = areaDoItem(item), folga = m.tamanho * .4;
    return px > m.x - folga && px < m.x + m.l + folga && py > m.y - folga && py < m.y + m.a + folga;
  };
  // As marcações estão na imagem aproximada, então o clique é levado para lá.
  const [mx, my] = vista ? [(x - L / 2) / vista.forca + vista.x * L, (y - A / 2) / vista.forca + vista.y * A] : [x, y];
  const visiveis = projeto.textos.filter(t => t.texto.trim() && textoVisivel(t, tempo)).reverse(), trecho = localizar(projeto, tempo)?.trecho;
  // O zoom cobre muita coisa, então só responde ao clique depois de escolhido na linha do tempo.
  const marca = () => visiveis.find(t => t.tipo && (t.tipo !== "zoom" || t === atual) && dentroDe(t, mx, my));
  const texto = trecho?.limpo ? null : atual?.tipo && visiveis.includes(atual) && dentroDe(atual, x, y) ? atual
    : visiveis.find(t => !t.tipo && dentroDe(t, x, y)) ?? (cameraNoCanto() && dentroDe(projeto.camera, x, y) ? projeto.camera : null) ?? marca();
  const alvo = texto ?? trecho;
  if (!alvo) return;
  escolher(alvo === projeto.camera ? "camera" : texto ? "texto" : "trecho", alvo.id);
  if (alvo.tipo === "cor" || alvo.limpo) return;
  const { x: ax, y: ay } = alvo, meio = texto ? .5 : 0, zoom = alvo.tipo === "zoom";
  arrastar(evento, (dx, dy) => {
    let nx = (zoom ? centroDoZoom(ax, alvo.forca) : ax) + dx / caixa.width, ny = (zoom ? centroDoZoom(ay, alvo.forca) : ay) + dy / caixa.height;
    const noX = Math.abs(nx - meio) < .015, noY = Math.abs(ny - meio) < .012;
    if (noX) nx = meio;
    if (noY) ny = meio;
    const limite = zoom ? n => centroDoZoom(n, alvo.forca) : texto ? n => Math.min(Math.max(n, .02), .98) : n => Math.min(Math.max(n, -1), 1);
    aplicar(alvo, { x: limite(nx), y: limite(ny) });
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

const entre = (n, menor, maior) => Math.min(Math.max(n, menor), maior);

function aumentarItem(evento) {
  evento.stopPropagation();
  const item = pegar(), { tamanho, forca, largura, altura } = item, lado = Math.max($("alca").offsetWidth, 40), escala_ = FORMATOS[projeto.formato][0] / $("palco").clientWidth;
  arrastar(evento, (dx, dy) => {
    const vezes = 1 + 2 * dx / lado;
    if (item.tipo === "zoom") item.forca = entre(forca / Math.max(vezes, .1), 1.2, 4);
    else if (largura) Object.assign(item, { largura: Math.round(entre(largura + 2 * dx * escala_, 40, 1900)), altura: Math.round(entre(altura + 2 * dy * escala_, 30, 1900)) });
    else {
      const [menor, maior] = item === projeto.camera ? [120, 900] : item.tipo ? [80, 1000] : [24, item.arquivo ? 1080 : 220];
      aplicar(item, { tamanho: Math.round(entre(tamanho * vezes, menor, maior)) });
    }
    pintar();
  }, moveu => { if (moveu) registrar(); });
}

/* Linha do tempo */

const larguraTotal = () => Math.max(duracaoTotal(projeto), ...projeto.textos.map(t => t.tudo ? 0 : t.ate), ...falas().map(f => f.de + duraFala(f)), 1);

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
  el.ariaPressed = String(certo);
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
  const focado = document.activeElement?.closest?.("#trilhas .bloco")?.dataset.id;
  desenharLinha();
  if (focado) ($("trilhas").querySelector(`[data-id="${CSS.escape(focado)}"]`) ?? $("trilhas").querySelector(".escolhido, .bloco"))?.focus({ preventScroll: true });
}

function desenharLinha() {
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
  const blocos = [...projeto.textos].sort((a, b) => !!a.legenda - !!b.legenda || !!b.tipo - !!a.tipo || (a.tudo ? 0 : a.de) - (b.tudo ? 0 : b.de)).map(texto => {
    const de = texto.tudo ? 0 : texto.de, ate = texto.tudo ? Math.max(total, MINIMO) : texto.ate, el = bloco("texto", texto, de, ate, texto.texto || "Texto vazio");
    let linha = linhas.findIndex(l => l.fim <= de + 1e-6 && l.legenda === !!texto.legenda);
    if (linha < 0) linha = linhas.push({ legenda: !!texto.legenda }) - 1;
    linhas[linha].fim = ate;
    el.style.top = `${linha * 30}px`;
    el.classList.toggle("fora", de >= total);
    el.classList.toggle("legenda", !!texto.legenda);
    el.classList.toggle("marca", !!texto.tipo);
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
    const duracao = duracaoDe(trecho), nome = trecho.pedido ? "Falta o vídeo" : trecho.limpo ? "Capa" : trecho.tipo === "cor" ? "Cartela" : arquivos.get(trecho.arquivo).nome;
    const el = bloco("trecho", trecho, comeco, comeco + duracao, nome);
    el.classList.toggle("pedido", !!trecho.pedido);
    if (trecho.pedido) el.append(elemento("em", "", nome)); else if (trecho.tipo === "cor") el.style.background = trecho.cor; else el.append(document.createElement("canvas"));
    const marcas = [relogio(duracao, true), trecho.velocidade !== 1 && `${String(trecho.velocidade).replace(".", ",")}x`, trecho.tipo === "video" && !trecho.volume && "sem som", trecho.camera && "com câmera", trecho.limpo && "capa"].filter(Boolean);
    el.append(elemento("span", "", marcas.join("  ")));
    el.onpointerdown = e => moverTrecho(e, trecho, el);
    pontas(el, (e, lado) => cortarPonta(e, trecho, lado));
    comeco += duracao;
    return el;
  }));

  $("trilha-falas").hidden = !falas().length;
  $("trilha-falas").replaceChildren(...falas().map(fala => {
    const el = bloco("fala", fala, fala.de, fala.de + duraFala(fala), "Narração");
    el.classList.toggle("fora", fala.de >= total);
    el.append(document.createElement("canvas"), elemento("span", "", fala.texto || arquivos.get(fala.arquivo).nome));
    el.onpointerdown = e => moverFala(e, fala);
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
  for (const fala of falas()) if (!so || fala.arquivo === so) desenharTira($("trilha-falas").querySelector(`[data-id="${fala.id}"] canvas`), arquivos.get(fala.arquivo), null, 0);
  if (projeto.musica && (!so || projeto.musica.arquivo === so)) desenharTira($("trilha-musica").querySelector("canvas"), arquivos.get(projeto.musica.arquivo));
}

function desenharTira(tela, arquivo, trecho, inicio = projeto.musica?.inicio ?? 0) {
  if (!tela) return;
  const l = tela.parentElement.clientWidth, a = tela.parentElement.clientHeight, reduz = Math.min(1, 6000 / l);
  Object.assign(tela, { width: Math.max(1, Math.round(l * reduz)), height: a });
  const ctx = tela.getContext("2d");
  ctx.scale(reduz, 1);
  const momento = x => trecho ? trecho.inicio + x / escala * trecho.velocidade : (inicio + x / escala) % arquivo.duracao;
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

// As legendas criadas com a narração andam junto com ela.
function levarFala(fala, de) {
  const anda = de - fala.de;
  fala.de = de;
  for (const texto of projeto.textos) if (texto.fala === fala.id && !texto.tudo) Object.assign(texto, { de: texto.de + anda, ate: texto.ate + anda });
}

function moverFala(evento, fala) {
  pausar();
  const { de } = fala, dura = duraFala(fala);
  escolhido = { tipo: "fala", id: fala.id };
  arrastar(evento, dx => {
    const inicio = Math.max(0, de + dx / escala), grudou = grudar(inicio);
    levarFala(fala, grudou !== inicio ? grudou : Math.max(0, grudar(inicio + dura) - dura));
    moverBloco(fala.id, fala.de, fala.de + dura);
  }, moveu => {
    if (moveu) return registrar();
    if (tempo < fala.de || tempo > fala.de + dura) buscar(fala.de);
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
  const corte = trecho.inicio + dentro * trecho.velocidade, segundo = { ...structuredClone(trecho), id: crypto.randomUUID(), inicio: corte, transicao: "nenhuma" };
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
  else if (escolhido.tipo === "fala") {
    projeto.falas = falas().filter(f => f !== item);
    projeto.textos = projeto.textos.filter(t => t.fala !== item.id);
  }
  else if (escolhido.tipo === "camera") for (const trecho of projeto.trechos) delete trecho.camera;
  else if (escolhido.tipo === "texto") projeto.textos = projeto.textos.filter(t => t !== item);
  else projeto.trechos = projeto.trechos.filter(t => t !== item);
  escolhido = null;
  registrar();
  buscar(tempo);
}

function duplicar() {
  const item = pegar();
  if (!item || ["musica", "camera", "fala"].includes(escolhido.tipo)) return;
  pausar();
  const copia = { ...structuredClone(item), id: crypto.randomUUID() };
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
  if (texto.arquivo || texto.tipo) return;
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

function adicionarMarca(tipo) {
  pausar();
  const lugar = localizar(projeto, tempo), marca = { ...novoTexto({}), y: .5, tipo, ...MARCAS[tipo] };
  // O que precisa ficar escondido fica assim no trecho inteiro, para não aparecer sem querer.
  if (tipo === "desfoque") Object.assign(marca, { de: lugar.comeco, ate: lugar.comeco + duracaoDe(lugar.trecho) });
  projeto.textos.push(marca);
  escolhido = { tipo: "texto", id: marca.id };
  registrar();
  if (tipo !== "desfoque") buscar(Math.min(marca.de + .6, marca.ate - .05));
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
    return dividirFrase(parte.split(/\s+/), limite);
  });
}

function dividirFrase(palavras, limite) {
  const quantas = juntarPalavras(palavras, limite).length;
  let menor = Math.ceil(palavras.join(" ").length / quantas);
  while (menor < limite && juntarPalavras(palavras, menor).length > quantas) menor++;
  return juntarPalavras(palavras, menor);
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
  const narradas = falas().flatMap(fala => {
    const { onda, duracao } = arquivos.get(fala.arquivo);
    return onda && fala.volume ? acharFalas(onda, 0, duracao, .35).map(f => ({ de: fala.de + f.de, ate: fala.de + f.ate })) : [];
  });
  if (narradas.length) return narradas.sort((a, b) => a.de - b.de);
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

/* Legendas automáticas */

// Separa a fala em pedaços de até 28 segundos, sempre cortando em um silêncio.
export function pedacosDeFala(som) {
  const onda = Float32Array.from({ length: Math.ceil(som.length / 320) }, (_, i) => som.subarray(i * 320, (i + 1) * 320).reduce((pico, n) => Math.max(pico, Math.abs(n)), 0));
  const pedacos = [];
  for (let { de, ate } of acharFalas(onda, 0, som.length / 16000)) {
    while (ate - de > 28) {
      let corte = Math.round((de + 27) * 50);
      for (let i = corte; i > (de + 18) * 50; i--) if (onda[i] < onda[corte]) corte = i;
      pedacos.push({ de, ate: corte / 50 });
      de = corte / 50;
    }
    if (pedacos.length && ate - pedacos.at(-1).de <= 28) pedacos.at(-1).ate = ate; else pedacos.push({ de, ate });
  }
  return pedacos.map(({ de, ate }) => ({ de, som: som.slice(Math.round(de * 16000), Math.round(ate * 16000)) }));
}

// Junta as palavras ouvidas em legendas curtas, que mudam nas pausas e no fim das frases.
export function legendasDasPalavras(palavras, limite = 34) {
  const frases = [];
  palavras.forEach((palavra, i) => {
    const antes = palavras[i - 1];
    if (!antes || /[.!?…]$/.test(antes.texto) || palavra.de - antes.ate > .6) frases.push([]);
    frases.at(-1).push(palavra);
  });
  const grupos = frases.flatMap(frase => {
    let i = 0;
    return dividirFrase(frase.map(p => p.texto), limite).map(linha => frase.slice(i, i += linha.split(" ").length));
  });
  return grupos.map((grupo, i) => {
    const de = grupo[0].de, fim = Math.max(grupo.at(-1).ate, de + .3), seguinte = grupos[i + 1]?.[0].de ?? Infinity;
    const ate = seguinte - fim < .5 ? Math.max(seguinte, de + .1) : fim + .25;
    return { de, ate, texto: grupo.map(p => p.texto).join(" "), tempos: grupo.map(p => (p.de - de) / (ate - de)) };
  });
}

let ouvinte = null;
function pararDeOuvir() {
  ouvinte?.terminate();
  ouvinte = null;
  $("legendas-ouvindo").hidden = true;
  $("legendas-ouvir").disabled = $("legendas-por").disabled = $("legendas-arquivo").disabled = false;
}

const mostrarAndamento = nome => (texto, parte) => {
  $(`${nome}-estado`).textContent = texto;
  if (parte == null) $(`${nome}-progresso`).removeAttribute("value"); else $(`${nome}-progresso`).value = parte;
};

async function ouvirLegendas() {
  $("legendas-ouvindo").hidden = false;
  $("legendas-ouvir").disabled = $("legendas-por").disabled = $("legendas-arquivo").disabled = true;
  const legendas = await ouvirFala(mostrarAndamento("legendas"));
  if (!legendas) return;
  porLegendas(legendas);
  avisar("Legendas prontas. Confira a lista ao lado, porque nomes e palavras parecidas podem sair errados.", true);
}

// Devolve as legendas do que é falado no vídeo, ou nada se a pessoa parar antes.
async function ouvirFala(dizer) {
  dizer("Preparando o som…");
  const meu = ouvinte = new Worker("/voz/legendar.js", { type: "module" });
  try {
    const som = await somDaFala(projeto, arquivos), pedacos = som ? pedacosDeFala(som) : [];
    if (ouvinte !== meu) return;
    if (!pedacos.length) throw new Error("Não achei nenhuma fala neste vídeo.");
    const palavras = await new Promise((certo, errado) => {
      const falhou = texto => errado(new Error(/fetch|network|load|HTTP|Could not locate/i.test(texto) ? "Não deu para baixar o modelo de voz. Confira a internet e tente de novo." : "As legendas automáticas não funcionaram neste aparelho. Feche outras abas e tente de novo, ou cole o texto."));
      meu.onerror = erro => falhou(String(erro.message));
      meu.onmessage = ({ data }) => {
        if (data.erro) falhou(data.erro);
        else if (data.palavras) certo(data.palavras);
        else if (data.baixou) dizer(`Preparando o modelo de voz: ${Math.min(80, Math.round(data.baixou / 1e6))} de 80 MB`, Math.min(1, data.baixou / 80e6));
        else dizer("Ouvindo a fala…", data.feito || null);
      };
      dizer("Abrindo o modelo de voz…");
      meu.postMessage(pedacos);
    });
    if (!palavras.length) throw new Error("Não consegui entender a fala. Cole o texto no lugar.");
    return legendasDasPalavras(palavras);
  } finally {
    if (ouvinte === meu) pararDeOuvir(); else meu.terminate();
  }
}

/* Editar para mim */

let editor = null;

function abrirEditar() {
  pausar();
  $("editar-pausas").checked = $("editar-voz").checked = true;
  $("editar-legendas").checked = !projeto.textos.some(t => t.legenda);
  $("editar-alternar").checked = false;
  $("editar-titulo-texto").value = "";
  $("janela-editar").showModal();
  conferirFala();
}

// Sem fala, só o título faz sentido.
function conferirFala() {
  if (!projeto || !$("janela-editar").open || editor) return;
  const lendo = projeto.trechos.some(t => t.tipo === "video" && !arquivos.get(t.arquivo).lido), fala = !lendo && falasDaLinha().length > 0;
  const noVideo = fala && acharPausas(PAUSA_MEDIA).falando;
  for (const [id, pode] of [["pausas", noVideo], ["alternar", noVideo && $("editar-pausas").checked], ["voz", noVideo], ["legendas", fala]]) $(`editar-${id}`).disabled = !pode;
  $("editar-fala").textContent = lendo ? "O som ainda está sendo lido. Espere um pouco." : fala ? "" : "Não ouvi nenhuma fala neste vídeo, então só o título pode entrar.";
  const pede = id => $(`editar-${id}`).checked && !$(`editar-${id}`).disabled;
  $("editar-comecar").disabled = lendo || !(pede("pausas") || pede("voz") || pede("legendas") || $("editar-titulo-texto").value.trim());
  if (lendo) setTimeout(conferirFala, 500);
}

// Faz tudo em sequência e deixa como um passo só, para Desfazer voltar de uma vez.
async function editarParaMim() {
  const quer = Object.fromEntries(["pausas", "alternar", "voz", "legendas"].map(id => [id, $(`editar-${id}`).checked && !$(`editar-${id}`).disabled]));
  const titulo = $("editar-titulo-texto").value.trim(), dizer = mostrarAndamento("editar"), antes = passado[ponto], feito = [], problemas = [];
  const meu = editor = new AbortController(), parou = new Promise((_, errado) => { meu.signal.onabort = () => errado(new Cancelado()); });
  parou.catch(() => {});
  $("editar-escolhas").hidden = true;
  $("editar-andamento").hidden = false;
  try {
    if (quer.pausas) {
      dizer("Cortando as pausas…");
      const achadas = acharPausas(PAUSA_MEDIA);
      if (achadas.quantas) { cortarPausas(achadas, quer.alternar); feito.push(`${contaDePausas(achadas.quantas)} (menos ${segundos(achadas.ganho)})`); } else feito.push("não havia pausas para cortar");
    }
    if (quer.voz) {
      dizer("Melhorando a voz…");
      projeto.voz ??= "media";
      registrar(false);
      await Promise.race([prepararVoz(), parou]);
      feito.push("a voz foi melhorada");
    }
    if (quer.legendas) {
      try {
        const legendas = await Promise.race([ouvirFala(dizer), parou]);
        porLegendas(legendas);
        feito.push("as legendas entraram");
      } catch (erro) { if (erro instanceof Cancelado) throw erro; problemas.push(erro.message); }
    }
    if (titulo) {
      const texto = novoTexto(ESTILOS.titulo, { texto: titulo, tudo: false, animacao: "subir", de: 0, ate: Math.min(4, duracaoTotal(projeto)) });
      projeto.textos.push(texto);
      escolhido = { tipo: "texto", id: texto.id };
      registrar();
      feito.push("o título entrou");
    }
    const lugar = passado.lastIndexOf(antes);
    if (lugar >= 0 && lugar < passado.length - 1) passado.splice(lugar + 1, passado.length - lugar - 2);
    ponto = passado.length - 1;
    mostrarTudo();
    buscar(titulo ? .6 : 0);
    const resumo = feito.length ? `Pronto: ${feito.join(", ")}. ` : "";
    avisar(problemas.length ? `${resumo}Faltaram as legendas. ${problemas.join(" ")}` : `${resumo}${quer.legendas ? "Confira as legendas, porque nomes podem sair errados. " : ""}Para voltar tudo, use Desfazer.`, !problemas.length);
  } catch (erro) {
    // Parou no meio: volta ao que era.
    const lugar = passado.lastIndexOf(antes);
    if (projeto && lugar >= 0) { voltarPara(lugar); passado.length = lugar + 1; mostrarTudo(); }
    if (!(erro instanceof Cancelado)) throw erro;
    avisar("Parei, e o vídeo ficou como estava.", true);
  } finally {
    editor = null;
    pararDeOuvir();
    $("editar-escolhas").hidden = false;
    $("editar-andamento").hidden = true;
    $("janela-editar").close();
  }
}

/* Narração */

let vozes = [], narrado = null, trocando = null;

const dizerNarracao = (texto, erro = false) => { $("narracao-aviso").textContent = texto; $("narracao-aviso").classList.toggle("falhou", erro); };

function mostrarSaldo() {
  $("narracao-saldo").textContent = "";
  return buscarSaldo().then(saldo => {
    if (saldo) $("narracao-saldo").textContent = `Restam ${saldo.resta.toLocaleString("pt-BR")} de ${saldo.total.toLocaleString("pt-BR")} créditos neste mês.`;
  });
}

function mostrarVozes(lista) {
  const antes = $("narracao-voz").value || localStorage.getItem("voz-elevenlabs"), grupo = (rotulo, dela) => {
    const el = Object.assign(document.createElement("optgroup"), { label: rotulo });
    el.append(...dela.map(v => new Option(v.genero ? `${v.nome} (${v.genero})` : v.nome, v.id)));
    return el;
  };
  vozes = lista;
  $("narracao-voz").replaceChildren(...[["Em português", vozes.filter(v => v.portugues)], ["Outras, podem ter sotaque", vozes.filter(v => !v.portugues)]].filter(([, dela]) => dela.length).map(([rotulo, dela]) => grupo(rotulo, dela)));
  if (vozes.some(v => v.id === antes)) $("narracao-voz").value = antes;
  $("narracao-ligar").hidden = true;
  $("narracao-criar").hidden = false;
  $("narracao-gerar").disabled = !vozes.length;
  dizerNarracao(vozes.length ? "" : "Sua conta ainda não tem vozes. No ElevenLabs, crie as suas em Voice Design (o plano grátis deixa ter 3) e abra esta janela de novo.");
  mostrarSaldo();
}

function esquecerNarrado() {
  narrado = null;
  URL.revokeObjectURL($("narracao-ouvir").src);
  $("narracao-ouvir").removeAttribute("src");
  $("narracao-pronta").hidden = true;
  $("narracao-gerar").textContent = "Gerar narração";
  $("narracao-gerar").classList.add("forte");
}

async function abrirNarracao(fala = null) {
  pausar();
  trocando = fala?.id ?? null;
  if (fala) $("narracao-texto").value = fala.texto;
  esquecerNarrado();
  dizerNarracao("");
  $("narracao-ligar").hidden = temChave();
  $("narracao-criar").hidden = !temChave();
  $("janela-narracao").showModal();
  if (!temChave()) return;
  $("narracao-gerar").disabled = true;
  dizerNarracao("Buscando as suas vozes…");
  mostrarVozes(await buscarVozes());
}

async function gerarNarracao() {
  const texto = $("narracao-texto").value.trim(), voz = vozes.find(v => v.id === $("narracao-voz").value);
  if (!texto) throw new Error("Escreva o que a voz vai falar.");
  esquecerNarrado();
  $("narracao-gerar").disabled = true;
  dizerNarracao("Gerando a narração…");
  try {
    narrado = { ...await narrar(texto, voz), texto, voz: voz.nome };
    localStorage.setItem("voz-elevenlabs", voz.id);
    $("narracao-ouvir").src = URL.createObjectURL(narrado.arquivo);
    $("narracao-pronta").hidden = false;
    $("narracao-gerar").textContent = "Gerar outra vez";
    $("narracao-gerar").classList.remove("forte");
    dizerNarracao("Ouça. Se gostar, coloque no vídeo.");
    mostrarSaldo();
  } finally { $("narracao-gerar").disabled = false; }
}

// Entra na agulha, ou logo depois da narração que já estiver ali.
async function porNarracao(blob, { texto = "", palavras = [] } = {}) {
  const dono = registro, arquivo = await guardar(blob, "som");
  if (registro !== dono) return;
  const velha = falas().find(f => f.id === trocando);
  let de = velha?.de ?? (tempo >= duracaoTotal(projeto) - .1 ? 0 : tempo);
  if (velha) {
    projeto.falas = falas().filter(f => f !== velha);
    projeto.textos = projeto.textos.filter(t => t.fala !== velha.id);
  }
  for (const f of [...falas()].sort((a, b) => a.de - b.de)) if (de < f.de + duraFala(f) && de + arquivo.duracao > f.de) de = f.de + duraFala(f) + .2;
  const fala = { id: crypto.randomUUID(), arquivo: arquivo.id, de, volume: velha?.volume ?? 1, texto };
  projeto.falas = [...falas(), fala];
  if (palavras.length) {
    const antiga = projeto.textos.find(t => t.legenda), estilo = antiga ? Object.fromEntries(DO_ESTILO.map(c => [c, antiga[c]])) : {};
    projeto.textos.push(...legendasDasPalavras(palavras).map(l => novoTexto(LEGENDA, { ...estilo, ...l, de: de + l.de, ate: de + Math.min(l.ate, arquivo.duracao), fala: fala.id })));
  }
  escolhido = { tipo: "fala", id: fala.id };
  $("janela-narracao").close();
  registrar();
  buscar(de);
  const sobra = de + arquivo.duracao - duracaoTotal(projeto);
  avisar(sobra > .1 ? `A narração passa ${segundos(sobra)} do fim do vídeo. Encurte o texto ou deixe uma cena mais longa.` : "Narração colocada. Arraste na linha do tempo para mudar o momento.", sobra <= .1);
}

function painelFala(fala) {
  const sobra = fala.de + duraFala(fala) - duracaoTotal(projeto);
  const acoes = elemento("div", "opcoes");
  acoes.append(botao("Começar na agulha", () => { levarFala(fala, tempo); registrar(); }));
  if (fala.texto) acoes.append(botao("Mudar o texto", () => abrirNarracao(fala).catch(erro => dizerNarracao(erro.message, true))));
  return ["Narração", [
    fala.texto && elemento("p", "nota", fala.texto),
    sobra > .1 && elemento("p", "nota", `Passa ${segundos(sobra)} do fim do vídeo, e essa parte não entra.`),
    deslizante("Volume", fala.volume, [0, 1, .05], porcento, valor => { fala.volume = valor; }),
    acoes,
  ]];
}

/* Voz melhor */

function comoWav(som) {
  const dados = som.getChannelData(0), v = new DataView(new ArrayBuffer(44)), amostras = new Int16Array(dados.length);
  for (let i = 0; i < dados.length; i++) amostras[i] = dados[i] * 32767;
  [..."RIFF"].forEach((c, i) => v.setUint8(i, c.charCodeAt()));
  v.setUint32(4, 36 + amostras.byteLength, true);
  [..."WAVEfmt "].forEach((c, i) => v.setUint8(8 + i, c.charCodeAt()));
  v.setUint32(16, 16, true);
  for (const [i, n] of [[20, 1], [22, 1], [32, 2], [34, 16]]) v.setUint16(i, n, true);
  v.setUint32(24, som.sampleRate, true);
  v.setUint32(28, som.sampleRate * 2, true);
  [..."data"].forEach((c, i) => v.setUint8(36 + i, c.charCodeAt()));
  v.setUint32(40, amostras.byteLength, true);
  return new Blob([v, amostras], { type: "audio/wav" });
}

// Deixa a voz melhorada pronta para tocar na prévia.
async function prepararVoz() {
  const dono = registro, forca = projeto?.voz, estado = texto => { $("voz-estado").textContent = texto; };
  if (!forca) return estado("");
  const lista = [...new Set(projeto.trechos.filter(t => t.tipo === "video").map(t => t.arquivo))].map(id => arquivos.get(id)).filter(a => a.voz?.forca !== forca || !a.voz.url);
  if (lista.length) estado("Melhorando a voz…");
  for (const arquivo of lista) {
    if (arquivo.voz?.url) URL.revokeObjectURL(arquivo.voz.url);
    const som = await somDoArquivo(arquivo, forca);
    if (registro !== dono || projeto.voz !== forca) return;
    if (som) arquivo.voz.url ??= URL.createObjectURL(comoWav(som));
  }
  ativo = null;
  estado("Pronto. Toque o vídeo para comparar.");
}

/* Capa */

let capaPronta = null, fotografando = false, capaMudou = false;

// O vídeo sem a capa antiga e sem os textos. O que foi escondido continua escondido.
function semCapa() {
  const copia = JSON.parse(JSON.stringify(projeto));
  copia.trechos = copia.trechos.filter(t => !t.limpo);
  acertarTextos(projeto, copia);
  copia.textos = copia.textos.filter(t => t.arquivo || t.tipo && t.tipo !== "zoom");
  return copia;
}

async function verCapa() {
  capaMudou = true;
  if (fotografando) return;
  fotografando = true;
  try {
    while (capaMudou && projeto) {
      capaMudou = false;
      const copia = semCapa(), titulo = $("capa-titulo").value.trim(), y = Number($("janela-capa").querySelector("[name=capa-lugar]:checked").value);
      if (titulo) copia.textos.push({ ...novoTexto(ESTILOS.destaque), texto: titulo, y, tamanho: 104, tudo: true, animacao: "nenhuma" });
      const foto = await fotografar(copia, arquivos, Math.min(Number($("capa-tempo").value), duracaoTotal(copia) - .02)), tela = $("capa-tela");
      Object.assign(tela, { width: foto.width / 2, height: foto.height / 2 });
      tela.getContext("2d").drawImage(foto, 0, 0, tela.width, tela.height);
      capaPronta = foto;
    }
  } finally {
    fotografando = false;
  }
}

function abrirCapa() {
  pausar();
  const total = duracaoTotal(semCapa()), antes = projeto.trechos.find(t => t.limpo);
  Object.assign($("capa-tempo"), { max: total, value: Math.max(0, tempo - (antes ? duracaoDe(antes) : 0)) });
  $("janela-capa").showModal();
  return verCapa();
}

const fotoDaCapa = async tipo => { await verCapa(); while (fotografando) await new Promise(certo => setTimeout(certo, 50)); return new Promise(certo => capaPronta.toBlob(certo, tipo, .92)); };

async function porCapa() {
  const blob = await fotoDaCapa("image/jpeg"), dono = registro, arquivo = await guardar(new File([blob], "Capa", { type: "image/jpeg" }), "imagem");
  if (registro !== dono) return;
  projeto.trechos = projeto.trechos.filter(t => !t.limpo);
  projeto.trechos.unshift(novoTrecho("imagem", { arquivo: arquivo.id, fim: .5, encaixe: "preencher", limpo: true }));
  escolhido = null;
  registrar();
  buscar(0);
  $("janela-capa").close();
  avisar("A capa abre o vídeo por meio segundo.", true);
}

/* Pausas */

const PAUSA_MEDIA = .7, tamanhoDaPausa = () => Number($("janela-pausas").querySelector(":checked").value);

function acharPausas(pausa = tamanhoDaPausa()) {
  const fica = new Map();
  let quantas = 0, ganho = 0, falando = false;
  for (const trecho of projeto.trechos) {
    const onda = arquivos.get(trecho.arquivo)?.onda;
    if (trecho.tipo !== "video" || !trecho.volume || !onda) continue;
    const falas = acharFalas(onda, trecho.inicio, trecho.fim, pausa);
    // Sem nenhuma fala, o trecho deve ser só imagem: fica inteiro.
    if (!falas.length) continue;
    falando = true;
    if (falas[0].de - trecho.inicio < .2) falas[0].de = trecho.inicio;
    if (trecho.fim - falas.at(-1).ate < .2) falas.at(-1).ate = trecho.fim;
    const sobra = trecho.fim - trecho.inicio - falas.reduce((soma, f) => soma + f.ate - f.de, 0);
    if (sobra < .01) continue;
    quantas += falas.length - 1 + (falas[0].de > trecho.inicio) + (falas.at(-1).ate < trecho.fim);
    ganho += sobra / trecho.velocidade;
    fica.set(trecho.id, falas);
  }
  return { fica, quantas, ganho, falando };
}

function contarPausas() {
  const lendo = projeto.trechos.some(t => t.tipo === "video" && !arquivos.get(t.arquivo).lido), { quantas, ganho } = acharPausas();
  $("pausas-tirar").disabled = lendo || !quantas;
  $("pausas-conta").textContent = lendo ? "O som ainda está sendo lido. Espere um pouco."
    : !quantas ? "Nenhuma pausa deste tamanho." : `${quantas === 1 ? "1 pausa encontrada" : `${quantas} pausas encontradas`}. O vídeo fica ${segundos(ganho)} mais curto.`;
  if (lendo && $("janela-pausas").open) setTimeout(() => projeto && $("janela-pausas").open && contarPausas(), 500);
}

// Com "alternar", a imagem fica um pouco mais perto a cada corte, para o pulo não incomodar.
function cortarPausas({ fica }, alternar = false) {
  const origem = new Map(), lugar = localizar(projeto, tempo);
  projeto.trechos = projeto.trechos.flatMap(trecho => (fica.get(trecho.id) ?? [null]).map((fala, i, todas) => {
    if (!fala) return trecho;
    const pedaco = { ...structuredClone(trecho), inicio: fala.de, fim: fala.ate, movimento: trecho.movimento && todas.length === 1 };
    if (i) { Object.assign(pedaco, { id: crypto.randomUUID(), transicao: "nenhuma" }); origem.set(pedaco.id, trecho.id); }
    if (alternar && i % 2) pedaco.zoom = trecho.zoom * 1.12;
    return pedaco;
  }));
  escolhido = null;
  registrar(true, origem);
  buscar(lugar ? Math.min(lugar.comeco, duracaoTotal(projeto)) : 0);
}

const contaDePausas = n => n === 1 ? "uma pausa saiu" : `${n} pausas saíram`;

function tirarPausas() {
  const achadas = acharPausas(), { quantas } = achadas;
  cortarPausas(achadas);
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
    opcoes("Canto", CANTOS, null, canto => levarAoCanto(figura, medirTexto(null, figura, ...FORMATOS[projeto.formato]), canto)),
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

const CANTOS = [["em cima à esquerda", "↖"], ["em cima à direita", "↗"], ["embaixo à esquerda", "↙"], ["embaixo à direita", "↘"]];

function levarAoCanto(item, m, canto, embaixo = 1) {
  const [L, A] = FORMATOS[projeto.formato], folga = Math.min(L, A) * .045;
  item.x = canto.includes("esquerda") ? (m.l / 2 + folga) / L : 1 - (m.l / 2 + folga) / L;
  item.y = canto.includes("cima") ? (m.a / 2 + folga) / A : embaixo - (m.a / 2 + folga) / A;
}

function painelMarca(marca) {
  const mudar = nome => valor => { marca[nome] = valor; }, { tipo } = marca, contorno = ["circulo", "retangulo"].includes(tipo), esconde = ["desfoque", "tapar"].includes(tipo);
  const tamanho = nome => deslizante(nome === "largura" ? "Largura" : "Altura", marca[nome], [40, FORMATOS[projeto.formato][nome === "largura" ? 0 : 1], 10], n => n, mudar(nome));
  return [tipo === "zoom" ? "Zoom em um ponto" : tipo === "seta" ? "Seta" : contorno ? "Contorno" : "Esconder", [
    tipo === "zoom" && elemento("p", "nota", "Arraste o quadro até o ponto que você quer mostrar. Toque o vídeo para ver o efeito."),
    MOMENTO(marca),
    tipo === "zoom" && deslizante("Aproximação", marca.forca, [1.2, 4, .1], porcento, mudar("forca")),
    contorno && opcoes("Forma", [["circulo", "Círculo"], ["retangulo", "Retângulo"]], tipo, mudar("tipo")),
    esconde && opcoes("Jeito", [["desfoque", "Quadriculado"], ["tapar", "Cor lisa"]], tipo, mudar("tipo")),
    esconde && elemento("p", "nota", "Para senhas e documentos, use a cor lisa. Se a tela rola, confira o vídeo todo."),
    tipo === "seta" && deslizante("Direção", marca.angulo, [0, 355, 5], n => `${n}°`, mudar("angulo")),
    tipo === "seta" && deslizante("Tamanho", marca.tamanho, [80, 1000, 10], n => n, mudar("tamanho")),
    ...contorno || esconde ? [tamanho("largura"), tamanho("altura")] : [],
    deslizante("Posição para o lado", marca.x, [0, 1, .01], porcento, mudar("x")),
    deslizante("Posição na altura", marca.y, [0, 1, .01], porcento, mudar("y")),
    (contorno || tipo === "seta") && deslizante("Espessura", marca.grossura, [4, 40, 1], n => n, mudar("grossura")),
    tipo !== "zoom" && tipo !== "desfoque" && cores("Cor", marca.cor, mudar("cor")),
    noVideoInteiro(marca),
  ]];
}

function painelCamera(camera) {
  const mudar = nome => valor => { camera[nome] = valor; }, trecho = localizar(projeto, tempo)?.trecho, dele = trecho?.camera;
  return ["Câmera", [
    dele && opcoes("Neste trecho", [["canto", "No canto"], ["cheia", "Tela cheia"], ["escondida", "Escondida"]], dele.modo, modo => { dele.modo = modo; }),
    elemento("p", "nota", "Para trocar no meio do vídeo, divida o trecho."),
    opcoes("Forma", [["redonda", "Redonda"], ["quadrada", "Quadrada"], ["deitada", "Deitada"]], camera.forma, mudar("forma")),
    deslizante("Tamanho", camera.tamanho, [120, 900, 10], n => porcento(n / 1080), mudar("tamanho")),
    opcoes("Canto", CANTOS, null, canto => levarAoCanto(camera, medirCamera(camera, ...FORMATOS[projeto.formato]), canto, projeto.textos.some(t => t.legenda) ? .77 : 1)),
    chave("Espelhar", camera.espelhar, mudar("espelhar")),
    dele && deslizante("Acertar com a voz", dele.atraso, [Math.floor(dele.atraso * 20 - 20) / 20, Math.ceil(dele.atraso * 20 + 20) / 20, .05], segundos, valor => { dele.atraso = valor; buscar(tempo); }),
  ]];
}

function painelPedido(trecho) {
  const linha = elemento("div", "opcoes empilhadas");
  linha.append(botao("Escolher arquivo", () => $("escolher-midia").click()), botao("Gravar a câmera", () => gravar("camera")));
  if (navigator.mediaDevices?.getDisplayMedia) linha.append(botao("Gravar a tela", () => gravar("tela")), botao("Gravar tela e câmera", () => gravar("dupla")));
  return ["Falta o vídeo", [elemento("p", "nota", `${trecho.pedido}. O que você colocar entra neste lugar.`), linha]];
}

function painelTrecho(trecho) {
  if (trecho.pedido) return painelPedido(trecho);
  if (trecho.limpo) return ["Capa", [deslizante("Duração", trecho.fim, [.3, 3, .1], segundos, valor => { trecho.fim = valor; }), botao("Trocar a capa", abrirCapa)]];
  const arquivo = arquivos.get(trecho.arquivo), mudar = nome => valor => { trecho[nome] = valor; }, indice = projeto.trechos.indexOf(trecho), partes = [];
  if (trecho.tipo !== "video") partes.push(deslizante("Duração", trecho.fim, [.5, Math.max(15, Math.ceil(trecho.fim)), .5], segundos, valor => { trecho.fim = valor; }));
  if (trecho.tipo === "cor") partes.push(cores("Cor", trecho.cor, mudar("cor")));
  else {
    if (trecho.tipo === "video") {
      partes.push(arquivo.semSom ? elemento("p", "nota", "Este vídeo não tem som.") : deslizante("Volume", trecho.volume, [0, 1, .05], porcento, mudar("volume")));
      partes.push(opcoes("Velocidade", [[.5, "0,5x"], [1, "1x"], [1.25, "1,25x"], [1.5, "1,5x"], [2, "2x"], [4, "4x"]], trecho.velocidade, mudar("velocidade")));
      const camera = elemento("div", "campo");
      camera.append(trecho.camera ? botao("Ajustar a câmera", () => escolher("camera")) : botao("Pôr outro vídeo no canto", () => $("escolher-camera").click()));
      partes.push(camera);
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
  const item = pegar(), dentro = document.activeElement?.closest?.("#painel"), foco = dentro && document.activeElement.dataset.chave;
  let nome, partes;
  if (escolhido?.tipo === "texto") [nome, partes] = item.tipo ? painelMarca(item) : item.arquivo ? painelFigura(item) : painelTexto(item);
  else if (escolhido?.tipo === "trecho") [nome, partes] = painelTrecho(item);
  else if (escolhido?.tipo === "camera") [nome, partes] = painelCamera(item);
  else if (escolhido?.tipo === "fala") [nome, partes] = painelFala(item);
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
      projeto.fundo === "desfoque" && temEscondido(projeto) && elemento("p", "nota", "Com algo escondido, o espaço em volta fica com cor lisa, para não mostrar o que foi coberto."),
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
  const mesmo = foco && $("painel").querySelector(`[data-chave="${CSS.escape(foco)}"]:not(:disabled)`);
  // No painel, e não em um botão, para o espaço continuar tocando o vídeo.
  if (dentro) (mesmo || $("painel")).focus({ preventScroll: !mesmo });
}

function mostrarTudo(refazerPainel = true) {
  const tem = projeto.trechos.length > 0, item = pegar();
  $("estudio").classList.toggle("sem-nada", !tem);
  $("convite").hidden = tem;
  $("desfazer").disabled = !ponto;
  $("refazer").disabled = ponto === passado.length - 1;
  $("gerar").disabled = $("tocar").disabled = $("dividir").disabled = !tem;
  for (const id of ["editar", "legendas", "narracao", "pausas", "voz", "capa", ...Object.keys(MARCAS)]) $(`mais-${id}`).disabled = !tem;
  $("duplicar-item").disabled = !item || ["musica", "camera", "fala"].includes(escolhido.tipo);
  $("excluir-item").disabled = !item;
  mostrarLinha();
  if (refazerPainel) mostrarPainel();
  pintar();
}

/* Gravação */

let gravacao = null;

function gravarFaixas(faixas, qualidade) {
  const som = faixas.some(f => f.kind === "audio"), tipos = som ? ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"] : ["video/mp4;codecs=avc1.640028", "video/webm;codecs=vp9", "video/webm"];
  const tipo = tipos.find(t => MediaRecorder.isTypeSupported(t)), partes = [], gravador = new MediaRecorder(new MediaStream(faixas), { mimeType: tipo, videoBitsPerSecond: qualidade });
  const dele = { gravador, comeco: performance.now(), arquivo: nome => new File(partes, nome, { type: tipo.split(";")[0] }) };
  gravador.onstart = () => { dele.comeco = performance.now(); };
  gravador.ondataavailable = e => partes.push(e.data);
  dele.fim = new Promise(certo => { gravador.onstop = certo; });
  return dele;
}

// "dupla" grava a tela e a câmera em arquivos separados, para mover a câmera depois.
let pedindo = false;
async function gravar(fonte) {
  // Um segundo clique abriria outra câmera, e a primeira ficaria ligada.
  if (gravacao || pedindo) return;
  pedindo = true;
  try { await comecarGravacao(fonte); } finally { pedindo = false; }
}

// Sem lugar para guardar, a gravação vai para a pasta de downloads em vez de se perder.
function baixarGravacao(lista) {
  for (const arquivo of lista) baixar(arquivo, `${arquivo.name}.${arquivo.type.split("/")[1]}`);
  const mensagem = "Não deu para guardar a gravação no Gaveta, então ela foi baixada. Procure na sua pasta de downloads.";
  if ($("estudio").hidden) ligacoes.avisar(mensagem); else avisar(`${$("estudio-aviso").textContent} ${mensagem}`.trim());
}

async function comecarGravacao(fonte) {
  pausar();
  const dono = registro;
  const midias = navigator.mediaDevices, tela = fonte !== "camera", fluxos = [];
  const parar = () => fluxos.forEach(fluxo => fluxo.getTracks().forEach(f => f.stop()));
  const abrir = async (pedido, falta) => {
    try { const fluxo = await pedido(); fluxos.push(fluxo); return fluxo; } catch (erro) {
      parar();
      throw new Error(erro.name === "NotAllowedError" ? "A gravação não começou, porque o navegador não recebeu permissão." : falta);
    }
  };
  const semCamera = "Não achei uma câmera com microfone.";
  const imagem = await abrir(tela ? () => midias.getDisplayMedia({ video: { frameRate: QPS }, audio: true }) : () => midias.getUserMedia({ video: { width: 1920, height: 1080 }, audio: true }), tela ? "Este navegador não grava a tela." : semCamera);
  const rosto = fonte === "dupla" ? await abrir(() => midias.getUserMedia({ video: { width: 1280, height: 720 }, audio: true }), semCamera) : null;
  // Na tela, a voz vem do microfone. Sem ele, fica o som da própria tela.
  let voz = rosto;
  if (fonte === "tela") { voz = await midias.getUserMedia({ audio: true }).catch(() => null); if (voz) fluxos.push(voz); }
  // A pessoa saiu do vídeo enquanto o navegador pedia permissão.
  if (registro !== dono) return parar();
  const principal = gravarFaixas([imagem.getVideoTracks()[0], ...(voz ?? imagem).getAudioTracks().slice(0, 1)], 8e6);
  const camera = rosto && gravarFaixas(rosto.getVideoTracks(), 4e6), inicio = Date.now();
  const contar = setInterval(() => { $("gravando-tempo").textContent = relogio((Date.now() - inicio) / 1000); }, 500);
  gravacao = { parar() { for (const { gravador } of [principal, camera].filter(Boolean)) if (gravador.state !== "inactive") gravador.stop(); } };
  Promise.all([principal.fim, camera?.fim]).then(seguro(async () => {
    clearInterval(contar);
    parar();
    gravacao = null;
    $("gravando").hidden = true;
    $("gravando-video").srcObject = null;
    const filme = principal.arquivo(tela ? "Gravação da tela" : "Gravação da câmera"), rostoFilmado = camera?.arquivo("Câmera");
    const entrou = registro === dono && await adicionar([filme], camera && { blob: rostoFilmado, atraso: (principal.comeco - camera.comeco) / 1000 });
    if (!entrou) baixarGravacao([filme, rostoFilmado].filter(Boolean));
  }));
  for (const fluxo of [imagem, rosto].filter(Boolean)) fluxo.getVideoTracks()[0].onended = () => gravacao?.parar();
  $("gravando-tempo").textContent = "0:00";
  $("gravando-video").srcObject = tela ? rosto : imagem;
  $("gravando-video").hidden = fonte === "tela";
  $("gravando").hidden = false;
  camera?.gravador.start(1000);
  principal.gravador.start(1000);
}

/* Geração */

const nomeLimpo = (nome, tipo) => `${nome.replace(/[\\/:*?"<>|]/g, "").replace(/[\s.]+$/, "").trim() || "video"}.${tipo}`;
const megas = n => n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

async function comecarGeracao() {
  pausar();
  const total = duracaoTotal(projeto);
  if (total > MAXIMO) throw new Error("O vídeo passa de 15 minutos. Corte um pouco antes de gerar.");
  const faltam = projeto.trechos.filter(t => t.pedido);
  if (faltam.length) {
    escolher("trecho", faltam[0].id);
    buscar(comecoDe(pegar()) + .1);
    throw new Error(`Falta colocar o seu vídeo em ${faltam.length === 1 ? "um lugar" : `${faltam.length} lugares`} do modelo. Se não for usar, exclua.`);
  }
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
    const notas = [
      total < 3 && "As redes costumam recusar vídeos com menos de 3 segundos.",
      total > 180 && projeto.formato === "9:16" && "Passa de 3 minutos, então o YouTube não trata como Short.",
      // Na versão vertical, "Usar no post" criaria um rascunho sem texto.
      registro.verticalDe && "Para publicar em outra rede, use Baixar MP4.",
    ].filter(Boolean);
    $("gerado-dados").textContent = [`${relogio(total)} de duração, ${megas(pronto.size)}.`, ...notas].join(" ");
    $("gerando").hidden = true;
    $("gerado").hidden = false;
    $(registro.verticalDe ? "baixar-video" : "usar-video").focus();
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
    const usado = await ligacoes.usar(arquivo, registro.post);
    Object.assign(registro, { post: usado.id, midia: usado.midia_arquivo });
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
  ligar("mais-editar", abrirEditar);
  $("janela-editar").oninput = conferirFala;
  $("janela-editar").onclose = () => editor?.abort();
  $("editar-comecar").onclick = seguro(editarParaMim);
  $("editar-parar").onclick = () => editor?.abort();
  ligar("editar-fechar", () => $("janela-editar").close());
  ligar("mais-pausas", () => { pausar(); $("janela-pausas").showModal(); contarPausas(); });
  $("janela-pausas").onchange = contarPausas;
  $("pausas-tirar").onclick = seguro(tirarPausas);
  ligar("pausas-fechar", () => $("janela-pausas").close());
  $("escolher-camera").onchange = seguro(async () => {
    const [video] = $("escolher-camera").files;
    $("escolher-camera").value = "";
    if (video) await porCamera(video);
  });
  for (const tipo of Object.keys(MARCAS)) ligar(`mais-${tipo}`, () => adicionarMarca(tipo));
  $("modelos-video").append(...Object.entries(MODELOS).map(([nome, modelo]) => botao(modelo.nome, () => usarModelo(nome))));
  ligar("mais-voz", () => {
    pausar();
    $("janela-voz").querySelector(`[value="${projeto.voz ?? ""}"]`).checked = true;
    $("janela-voz").showModal();
    return prepararVoz();
  });
  $("janela-voz").onchange = evento => { projeto.voz = evento.target.value || null; registrar(false); prepararVoz().catch(erro => avisar(erro.message)); };
  $("roteiro-visual").append(...Object.entries(VISUAIS).map(([chave, { nome, cor, forte, destaque }], i) => {
    const rotulo = elemento("label"), marca = elemento("input"), amostra = elemento("i");
    Object.assign(marca, { type: "radio", name: "roteiro-visual", value: chave, checked: !i });
    amostra.style.background = `linear-gradient(135deg, ${forte[1]} 50%, ${cor} 50%)`;
    amostra.style.borderColor = destaque;
    rotulo.append(marca, amostra, nome);
    return rotulo;
  }));
  $("janela-roteiro").oninput = mudarRoteiro;
  $("janela-roteiro").onclose = () => { roteiro?.quadro?.imagem.close(); roteiro = null; };
  ligar("roteiro-criar", criarDoRoteiro);
  ligar("roteiro-fechar", () => $("janela-roteiro").close());
  ligar("voz-ouvir", () => { $("janela-voz").close(); tocar(); });
  ligar("voz-fechar", () => $("janela-voz").close());
  ligar("mais-capa", abrirCapa);
  $("janela-capa").oninput = seguro(verCapa);
  ligar("capa-por", porCapa);
  ligar("capa-baixar", async () => baixar(await fotoDaCapa("image/png"), nomeLimpo(`${projeto.nome} capa`, "png")));
  ligar("capa-fechar", () => $("janela-capa").close());
  for (const id of ["mais-dupla", "convite-dupla"]) ligar(id, () => gravar("dupla"));
  for (const id of ["mais-tela", "convite-tela"]) ligar(id, () => gravar("tela"));
  for (const id of ["mais-camera", "convite-camera"]) ligar(id, () => gravar("camera"));
  // Celulares não deixam uma página gravar a tela.
  if (!navigator.mediaDevices?.getDisplayMedia) for (const id of ["mais-tela", "convite-tela", "mais-dupla", "convite-dupla"]) $(id).hidden = true;
  ligar("parar-gravacao", () => gravacao?.parar());
  for (const nome of Object.keys(ESTILOS)) ligar(`mais-${nome}`, () => adicionarTexto(ESTILOS[nome]));
  const naNarracao = acao => async evento => {
    evento?.preventDefault();
    try { await acao(); } catch (erro) { dizerNarracao(erro.message, true); }
  };
  $("mais-narracao").onclick = naNarracao(() => abrirNarracao());
  $("narracao-ligar").onsubmit = naNarracao(async () => {
    const chave = $("narracao-chave").value.trim();
    if (!chave) throw new Error("Cole a chave primeiro.");
    $("narracao-conectar").disabled = true;
    dizerNarracao("Conferindo a chave…");
    try { mostrarVozes(await ligarConta(chave)); $("narracao-chave").value = ""; } finally { $("narracao-conectar").disabled = false; }
  });
  $("narracao-gerar").onclick = naNarracao(gerarNarracao);
  $("narracao-por").onclick = naNarracao(() => porNarracao(narrado.arquivo, { texto: narrado.texto, palavras: $("narracao-legendas").checked ? narrado.palavras : [] }));
  $("narracao-desligar").onclick = () => { esquecerChave(); esquecerNarrado(); $("narracao-criar").hidden = true; $("narracao-ligar").hidden = false; dizerNarracao("Conta desligada. A chave foi apagada deste navegador."); };
  $("narracao-arquivo").onclick = () => $("escolher-narracao").click();
  $("escolher-narracao").onchange = naNarracao(async () => {
    const [som] = $("escolher-narracao").files;
    $("escolher-narracao").value = "";
    if (som) await porNarracao(som);
  });
  $("narracao-fechar").onclick = () => $("janela-narracao").close();
  $("janela-narracao").onclose = () => $("narracao-ouvir").pause();
  ligar("mais-legendas", () => { pausar(); $("legendas-aviso").textContent = ""; $("janela-legendas").showModal(); });
  ligar("legendas-fechar", () => $("janela-legendas").close());
  const comLegendas = acao => async () => {
    try { await acao(); $("janela-legendas").close(); } catch (erro) { $("legendas-aviso").textContent = erro.message; }
  };
  $("legendas-ouvir").onclick = comLegendas(ouvirLegendas);
  $("janela-legendas").onclose = pararDeOuvir;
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
  $("puxador").onpointerdown = aumentarItem;
  $("regua").onpointerdown = passear;
  $("trilhas").onpointerdown = evento => { if (["trilhas", "conteudo", "trilha-textos", "trilha-trechos", "trilha-falas"].includes(evento.target.id)) escolher(null); };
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
  addEventListener("visibilitychange", () => { if (document.hidden && projeto) { pausar(); salvar().catch(erro => avisar(erro.message)); } });
  addEventListener("beforeunload", evento => { if (geracao || gravacao || ouvinte || editor) evento.preventDefault(); });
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
