// Usado só na versão online: responde aos mesmos pedidos que o app.py, mas
// guarda tudo no navegador da pessoa. Nada é enviado para a internet.

const LIMITES = { texto: 3000, comentario: 1250 };
// A ordem em que as redes são guardadas e mostradas.
const REDES = ["linkedin", "instagram", "facebook", "shorts", "tiktok"];
const RESULTADOS = ["visualizacoes", "reacoes", "total_comentarios"];
const MIDIAS = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp", "video/mp4": ".mp4" };

class Falha extends Error {
  constructor(mensagem, codigo = 400) { super(mensagem); this.codigo = codigo; }
}

/* Banco */

const promessa = pedido => new Promise((certo, errado) => {
  pedido.onsuccess = () => certo(pedido.result);
  pedido.onerror = () => errado(pedido.error);
});

let banco;
function abrir() {
  banco ??= new Promise((certo, errado) => {
    const pedido = indexedDB.open("gaveta", 1);
    pedido.onupgradeneeded = () => {
      for (const nome of ["posts", "ideias"]) pedido.result.createObjectStore(nome, { keyPath: "id", autoIncrement: true });
      for (const nome of ["perfil", "midias"]) pedido.result.createObjectStore(nome);
    };
    pedido.onsuccess = () => {
      pedido.result.onclose = () => { banco = null; };
      certo(pedido.result);
    };
    pedido.onerror = () => { banco = null; errado(pedido.error); };
  });
  return banco;
}

// Tudo o que a ação grava vale junto: se algo falhar, nada muda.
async function gravar(acao) {
  const transacao = (await abrir()).transaction(["posts", "ideias", "perfil", "midias"], "readwrite");
  const fim = new Promise((certo, errado) => {
    transacao.oncomplete = certo;
    transacao.onabort = () => errado(transacao.error ?? new Falha("não foi possível salvar"));
  });
  try {
    const resultado = await acao(nome => transacao.objectStore(nome));
    await fim;
    return resultado;
  } catch (erro) {
    fim.catch(() => {});
    try { transacao.abort(); } catch { /* Já terminou. */ }
    throw erro;
  }
}

/* Posts */

function agora() {
  const data = new Date();
  return new Date(data - data.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

// Registros antigos não têm redes: o que já saiu foi no LinkedIn.
const completo = post => ({ ...post, redes: post.redes ?? (post.publicado_em ? ["linkedin"] : []), textos: post.textos ?? {} });
const mostrar = post => ({ ...completo(post), situacao: post.publicado_em ? "publicado" : post.agendado_para ? "agendado" : "rascunho" });

async function obter(lojas, id) {
  const post = await promessa(lojas("posts").get(id));
  if (!post) throw new Falha("o post não existe", 404);
  return post;
}

function texto(valor, limite) {
  if (typeof valor !== "string") throw new Falha("o texto é inválido");
  if ([...valor].length > limite) throw new Falha(`o texto passa de ${limite} caracteres`);
  return valor;
}

function redes(valor) {
  if (!Array.isArray(valor) || !valor.every(rede => REDES.includes(rede))) throw new Falha("lista de redes inválida");
  return REDES.filter(rede => valor.includes(rede));
}

// Só os textos ajustados; o do LinkedIn é o próprio texto do post.
function textos(valor) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)
    || !Object.keys(valor).every(rede => REDES.indexOf(rede) > 0)) throw new Falha("textos por rede inválidos");
  return Object.fromEntries(Object.entries(valor).map(([rede, t]) => [rede, texto(t, 5000)]).filter(([, t]) => t));
}

async function criar(lojas, valor = "", comentario = "", ajustados = {}) {
  const post = {
    texto: texto(valor, LIMITES.texto), comentario, agendado_para: null, publicado_em: null,
    midia_arquivo: null, midia_nome: null, midia_tipo: null, alterado_em: agora(),
    visualizacoes: null, reacoes: null, total_comentarios: null, redes: [], textos: ajustados,
  };
  return mostrar({ ...post, id: await promessa(lojas("posts").add(post)) });
}

async function alterar(lojas, id, dados) {
  const post = completo(await obter(lojas, id));
  for (const [campo, valor] of Object.entries(dados)) {
    if (campo in LIMITES) post[campo] = texto(valor, LIMITES[campo]);
    else if (campo === "agendado_para") {
      if (valor !== null && !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(valor)) throw new Falha("data ou hora inválida");
      post.agendado_para = valor && valor.slice(0, 16);
    } else if (campo === "publicado") {
      post.publicado_em = valor ? agora() : null;
      if (!valor) post.redes = [];
      else if (!post.redes.length) post.redes = ["linkedin"];
    } else if (campo === "redes" || campo === "textos") continue;
    else if (RESULTADOS.includes(campo)) {
      if (valor !== null && !(Number.isInteger(valor) && valor >= 0 && valor <= 1e9)) throw new Falha("o número é inválido");
      post[campo] = valor;
    } else throw new Falha("campo desconhecido");
  }
  // Por último: o que veio no pedido vale mais que o efeito de "publicado".
  if ("redes" in dados) post.redes = redes(dados.redes);
  if ("textos" in dados) post.textos = textos(dados.textos);
  post.alterado_em = agora();
  await promessa(lojas("posts").put(post));
  return mostrar(post);
}

async function trocarMidia(lojas, id, blob, nome) {
  const post = await obter(lojas, id);
  if (post.midia_arquivo) lojas("midias").delete(post.midia_arquivo);
  const arquivo = blob && crypto.randomUUID() + MIDIAS[blob.type];
  if (blob) await promessa(lojas("midias").put(blob, arquivo));
  Object.assign(post, { midia_arquivo: arquivo, midia_nome: nome, midia_tipo: blob && blob.type, alterado_em: agora() });
  await promessa(lojas("posts").put(post));
  return mostrar(post);
}

/* Pedidos */

const json = (dados, codigo = 200) => new Response(JSON.stringify(dados), { status: codigo, headers: { "Content-Type": "application/json" } });

export async function atender(pedido, caminho) {
  try {
    return await responder(pedido, caminho);
  } catch (erro) {
    if (erro instanceof Falha) return json({ erro: erro.message }, erro.codigo);
    if (erro?.name === "QuotaExceededError") return json({ erro: "o navegador está sem espaço para guardar" }, 507);
    return json({ erro: "o navegador não conseguiu guardar os dados" }, 500);
  }
}

async function responder(pedido, caminho) {
  const [, tipo, numero, acao] = caminho.split("/"), id = Number(numero), rota = `${pedido.method} ${tipo}${numero ? "/id" : ""}${acao ? `/${acao}` : ""}`;
  if (rota === "GET posts/id/midia") return enviarMidia(id);
  if (rota === "GET copia") return enviarCopia();
  if (rota === "POST copia") return json(await restaurarCopia(await pedido.blob()));
  // O corpo é lido antes, porque a gravação não pode esperar por outra coisa.
  const blob = rota === "PUT posts/id/midia" ? await pedido.blob() : null;
  if (blob && !(blob.type in MIDIAS)) throw new Falha("use PNG, JPG, GIF, WebP ou MP4", 415);
  const dados = ["POST", "PATCH"].includes(pedido.method) ? JSON.parse(await pedido.text() || "{}") : {};
  const acoes = {
    "GET posts": async l => (await promessa(l("posts").getAll())).reverse().map(mostrar),
    "POST posts": l => criar(l, dados.texto),
    "PATCH posts/id": l => alterar(l, id, dados),
    "DELETE posts/id": async l => {
      await trocarMidia(l, id, null, null);
      await promessa(l("posts").delete(id));
      return {};
    },
    "POST posts/id/duplicar": async l => { const post = await obter(l, id); return criar(l, post.texto, post.comentario, post.textos); },
    "PUT posts/id/midia": l => trocarMidia(l, id, blob, decodeURIComponent(pedido.headers.get("X-Nome") ?? "arquivo")),
    "DELETE posts/id/midia": l => trocarMidia(l, id, null, null),
    "GET ideias": async l => (await promessa(l("ideias").getAll())).reverse(),
    "POST ideias": async l => {
      const ideia = { texto: texto(dados.texto, 280).trim() };
      if (!ideia.texto) throw new Falha("a ideia está vazia");
      return { ...ideia, id: await promessa(l("ideias").add(ideia)) };
    },
    "DELETE ideias/id": async l => { await promessa(l("ideias").delete(id)); return {}; },
    "POST ideias/id/escrever": async l => {
      const ideia = await promessa(l("ideias").get(id));
      if (!ideia) throw new Falha("a ideia não existe", 404);
      await promessa(l("ideias").delete(id));
      return criar(l, ideia.texto);
    },
    "GET perfil": async l => await promessa(l("perfil").get("eu")) ?? { nome: "", descricao: "" },
    "PATCH perfil": async l => {
      const perfil = { nome: texto(dados.nome, 100), descricao: texto(dados.descricao, 220) };
      await promessa(l("perfil").put(perfil, "eu"));
      return perfil;
    },
  };
  if (!acoes[rota]) throw new Falha("endereço não encontrado", 404);
  return json(await gravar(acoes[rota]));
}

async function enviarMidia(id) {
  const blob = await gravar(async l => promessa(l("midias").get((await obter(l, id)).midia_arquivo ?? "")));
  if (!blob) throw new Falha("o post não tem mídia", 404);
  return new Response(blob, { headers: { "Content-Type": blob.type } });
}

/* Cópia em ZIP, sem compressão */

const TABELA = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = TABELA[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

function numeros(...pares) {
  const visao = new DataView(new ArrayBuffer(pares.reduce((soma, [tamanho]) => soma + tamanho, 0)));
  let lugar = 0;
  for (const [tamanho, valor] of pares) {
    if (tamanho === 2) visao.setUint16(lugar, valor, true); else visao.setUint32(lugar, valor, true);
    lugar += tamanho;
  }
  return visao.buffer;
}

async function enviarCopia() {
  const [posts, ideias, perfil, nomes, blobs] = await gravar(l => Promise.all([
    promessa(l("posts").getAll()), promessa(l("ideias").getAll()), promessa(l("perfil").get("eu")),
    promessa(l("midias").getAllKeys()), promessa(l("midias").getAll()),
  ]));
  const arquivos = [["gaveta.json", new Blob([JSON.stringify({ posts: posts.map(completo), ideias, perfil }, null, 2)])], ...nomes.map((nome, i) => [`midias/${nome}`, blobs[i]])];
  const partes = [], indice = [];
  let lugar = 0, tamanhoIndice = 0;
  for (const [nome, blob] of arquivos) {
    const titulo = new TextEncoder().encode(nome), crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const comum = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc], [4, blob.size], [4, blob.size], [2, titulo.length], [2, 0]];
    partes.push(numeros([4, 0x04034b50], ...comum), titulo, blob);
    indice.push(numeros([4, 0x02014b50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, lugar]), titulo);
    lugar += 30 + titulo.length + blob.size;
    tamanhoIndice += 46 + titulo.length;
  }
  const fim = numeros([4, 0x06054b50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tamanhoIndice], [4, lugar], [2, 0]);
  return new Response(new Blob([...partes, ...indice, fim]), { headers: { "Content-Type": "application/zip" } });
}

/* Restauração */

async function abrirZip(zip) {
  const trecho = async (inicio, tamanho) => new DataView(await zip.slice(inicio, inicio + tamanho).arrayBuffer());
  // O índice fica no fim, antes de um comentário de até 65 mil letras.
  const inicio = Math.max(0, zip.size - 65557), final = await trecho(inicio, 65557);
  let fim = final.byteLength - 22;
  while (fim >= 0 && final.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) throw new Falha("este arquivo não é uma cópia do Gaveta");
  const indice = await trecho(final.getUint32(fim + 16, true), final.getUint32(fim + 12, true)), arquivos = new Map();
  for (let i = 0, n = final.getUint16(fim + 10, true); n > 0; n--) {
    const [nome, extra, comentario] = [28, 30, 32].map(k => indice.getUint16(i + k, true));
    arquivos.set(new TextDecoder().decode(new Uint8Array(indice.buffer, i + 46, nome)), {
      metodo: indice.getUint16(i + 10, true), crc: indice.getUint32(i + 16, true), tamanho: indice.getUint32(i + 20, true), lugar: indice.getUint32(i + 42, true),
    });
    i += 46 + nome + extra + comentario;
  }
  const ler = async (nome, tipo) => {
    const arquivo = arquivos.get(nome);
    if (!arquivo) return null;
    const cabeca = await trecho(arquivo.lugar, 30), comeco = arquivo.lugar + 30 + cabeca.getUint16(26, true) + cabeca.getUint16(28, true);
    const conteudo = zip.slice(comeco, comeco + arquivo.tamanho, tipo);
    if (arquivo.metodo === 0) return conteudo;
    // Cópias abertas e compactadas de novo por outro programa.
    return new Response(conteudo.stream().pipeThrough(new DecompressionStream("deflate-raw")), { headers: { "Content-Type": tipo } }).blob();
  };
  return { ler, crc: nome => arquivos.get(nome)?.crc };
}

const horario = valor => {
  if (valor == null) return null;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(valor)) throw new Falha("a cópia tem uma data inválida");
  return valor;
};

async function restaurarCopia(zip) {
  let ler, crc, copia;
  try {
    ({ ler, crc } = await abrirZip(zip));
    copia = JSON.parse(await (await ler("gaveta.json", "application/json")).text());
  } catch {
    throw new Falha("este arquivo não é uma cópia do Gaveta");
  }
  if (!Array.isArray(copia?.posts) || !Array.isArray(copia.ideias)) throw new Falha("a cópia está incompleta");
  const chave = post => JSON.stringify([post.texto, post.comentario, post.agendado_para, post.publicado_em]);
  const daqui = await gravar(async lojas => promessa(lojas("posts").getAll()));
  // Quais arquivos daqui têm o mesmo conteúdo que a mídia da cópia.
  const mesmaMidia = async (post, midia, soma) => {
    const iguais = new Set();
    for (const { midia_arquivo } of daqui.filter(p => p.midia_arquivo && chave(p) === chave(post))) {
      const blob = await gravar(async lojas => promessa(lojas("midias").get(midia_arquivo)));
      if (blob?.size === midia.size && crc32(new Uint8Array(await blob.arrayBuffer())) === soma) iguais.add(midia_arquivo);
    }
    return iguais;
  };
  // Tudo é conferido e lido antes de gravar.
  const posts = await Promise.all(copia.posts.map(async post => {
    const midia = post.midia_tipo in MIDIAS ? await ler(`midias/${post.midia_arquivo}`, post.midia_tipo) : null;
    const novo = {
      texto: texto(post.texto, LIMITES.texto), comentario: texto(post.comentario, LIMITES.comentario),
      agendado_para: horario(post.agendado_para), publicado_em: horario(post.publicado_em), alterado_em: horario(post.alterado_em) ?? agora(),
      midia_arquivo: midia && crypto.randomUUID() + MIDIAS[post.midia_tipo], midia_nome: midia && String(post.midia_nome ?? "arquivo"), midia_tipo: midia && post.midia_tipo,
    };
    // Cópias antigas não têm estes campos. Eles não contam na comparação.
    if (post.redes != null) novo.redes = redes(post.redes);
    if (post.textos != null) novo.textos = textos(post.textos);
    for (const campo of RESULTADOS) novo[campo] = Number.isInteger(post[campo]) && post[campo] >= 0 ? post[campo] : null;
    return [novo, midia, midia && await mesmaMidia(novo, midia, crc(`midias/${post.midia_arquivo}`))];
  }));
  const ideias = copia.ideias.map(ideia => texto(ideia?.texto, 280));
  const perfil = { nome: texto(copia.perfil?.nome ?? "", 100), descricao: texto(copia.perfil?.descricao ?? "", 220) };
  return gravar(async lojas => {
    const novos = { posts: 0, ideias: 0, perfil: 0 };
    const antes = await promessa(lojas("posts").getAll());
    for (const [post, midia, iguais] of posts) {
      // Com o mesmo texto e outra mídia, é outro post. Sem mídia na cópia, não falta nada.
      if (antes.some(p => chave(p) === chave(post) && (!midia || iguais.has(p.midia_arquivo)))) continue;
      if (midia) lojas("midias").put(midia, post.midia_arquivo);
      await promessa(lojas("posts").add(post));
      novos.posts++;
    }
    const guardadas = new Set((await promessa(lojas("ideias").getAll())).map(ideia => ideia.texto));
    for (const ideia of ideias) {
      if (guardadas.has(ideia)) continue;
      await promessa(lojas("ideias").add({ texto: ideia }));
      novos.ideias++;
    }
    // Um perfil já preenchido aqui continua como está.
    const meu = await promessa(lojas("perfil").get("eu"));
    if ((perfil.nome || perfil.descricao) && !meu?.nome && !meu?.descricao) {
      await promessa(lojas("perfil").put(perfil, "eu"));
      novos.perfil = 1;
    }
    return novos;
  });
}
