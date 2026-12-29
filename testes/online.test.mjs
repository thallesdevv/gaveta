// Testa a cópia e a restauração da versão online, sem instalar nada:
//     node --test testes/online.test.mjs
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { atender } from "../pagina/online.js";

// O mínimo do banco do navegador que o online.js usa, só na memória.
let lojas = {};
const pedido = acao => {
  const dele = {};
  queueMicrotask(() => { dele.result = acao(); dele.onsuccess?.(); });
  return dele;
};
function abrirLoja(nome) {
  const { itens, chave } = lojas[nome];
  const guardar = (valor, id) => {
    const lugar = chave ? valor.id ?? ++lojas[nome].ultimo : id;
    itens.set(lugar, chave ? { ...valor, id: lugar } : valor);
    return lugar;
  };
  return {
    get: id => pedido(() => itens.get(id)), getAll: () => pedido(() => [...itens.values()]), getAllKeys: () => pedido(() => [...itens.keys()]),
    add: valor => pedido(() => guardar(valor)), put: (valor, id) => pedido(() => guardar(valor, id)), delete: id => pedido(() => { itens.delete(id); }),
  };
}
globalThis.indexedDB = {
  open: () => pedido(() => ({
    transaction() {
      const transacao = { objectStore: abrirLoja, abort() {} };
      setTimeout(() => transacao.oncomplete?.(), 5);
      return transacao;
    },
  })),
};

beforeEach(() => {
  for (const nome of ["posts", "ideias", "perfil", "midias"]) lojas[nome] = { itens: new Map(), chave: ["posts", "ideias"].includes(nome), ultimo: 0 };
});

const enviar = (metodo, caminho, corpo, tipo) => atender(new Request(`http://gaveta.test/api${caminho}`, {
  method: metodo, body: corpo instanceof Blob || corpo === undefined ? corpo : JSON.stringify(corpo), headers: tipo ? { "Content-Type": tipo } : {},
}), caminho);
const pedir = async (...tudo) => (await enviar(...tudo)).json();
const baixar = async () => (await enviar("GET", "/copia")).blob();
const restaurar = zip => pedir("POST", "/copia", zip);
const porVideo = (id, conteudo) => pedir("PUT", `/posts/${id}/midia`, new Blob([conteudo], { type: "video/mp4" }), "video/mp4");
const nada = { posts: 0, ideias: 0, perfil: 0 };

test("restaurar com tudo no lugar não repete nada", async () => {
  const { id } = await pedir("POST", "/posts", { texto: "Oi" });
  await porVideo(id, "filme");
  await pedir("POST", "/ideias", { texto: "Tema" });
  assert.deepEqual(await restaurar(await baixar()), nada);
});

test("a mídia volta mesmo com um post igual sem ela", async () => {
  const { id } = await pedir("POST", "/posts", {});
  await porVideo(id, "filme");
  const zip = await baixar();
  await pedir("DELETE", `/posts/${id}/midia`);
  assert.deepEqual(await restaurar(zip), { ...nada, posts: 1 });
  const [novo] = await pedir("GET", "/posts");
  assert.equal(await (await enviar("GET", `/posts/${novo.id}/midia`)).text(), "filme");
  // Na segunda vez, já está tudo aqui.
  assert.deepEqual(await restaurar(zip), nada);
});

test("mídia do mesmo tamanho e com outro conteúdo não é a mesma", async () => {
  const { id } = await pedir("POST", "/posts", { texto: "Oi" });
  await porVideo(id, "um");
  const zip = await baixar();
  await porVideo(id, "ab");
  assert.deepEqual(await restaurar(zip), { ...nada, posts: 1 });
});

test("uma cópia sem a mídia não repete o post que tem", async () => {
  const { id } = await pedir("POST", "/posts", { texto: "Oi" });
  const zip = await baixar();
  await porVideo(id, "filme");
  assert.deepEqual(await restaurar(zip), nada);
});

test("o perfil volta só se o daqui estiver vazio", async () => {
  const ana = { nome: "Ana", descricao: "Dev" }, bia = { nome: "Bia", descricao: "" };
  await pedir("PATCH", "/perfil", ana);
  const zip = await baixar();
  await pedir("PATCH", "/perfil", bia);
  assert.deepEqual(await restaurar(zip), nada);
  assert.deepEqual(await pedir("GET", "/perfil"), bia);
  await pedir("PATCH", "/perfil", { nome: "", descricao: "" });
  assert.deepEqual(await restaurar(zip), { ...nada, perfil: 1 });
  assert.deepEqual(await pedir("GET", "/perfil"), ana);
});

const mudar = (id, dados) => pedir("PATCH", `/posts/${id}`, dados);
const listar = () => pedir("GET", "/posts");
// Um registro guardado antes de existirem as redes.
const antigo = (id, resto) => lojas.posts.itens.set(id, {
  id, texto: "Antigo", comentario: "", agendado_para: null, publicado_em: null,
  midia_arquivo: null, midia_nome: null, midia_tipo: null, alterado_em: "2026-01-02T09:00:00", ...resto,
});
// Um ZIP feito à mão, como o de antes: o app já exporta os campos novos.
const pacote = posts => {
  const nome = Buffer.from("gaveta.json"), dados = Buffer.from(JSON.stringify({ posts, ideias: [] }));
  const local = Buffer.alloc(30), indice = Buffer.alloc(46), fim = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(nome.length, 26);
  indice.writeUInt32LE(0x02014b50, 0); indice.writeUInt32LE(dados.length, 20); indice.writeUInt16LE(nome.length, 28);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(1, 10);
  fim.writeUInt32LE(46 + nome.length, 12); fim.writeUInt32LE(30 + nome.length + dados.length, 16);
  return new Blob([local, nome, dados, indice, nome, fim]);
};

test("post novo não tem rede nem texto próprio", async () => {
  const post = await pedir("POST", "/posts", { texto: "Oi" });
  assert.deepEqual([post.redes, post.textos], [[], {}]);
});

test("registro antigo publicado conta como LinkedIn", async () => {
  antigo(1, { publicado_em: "2026-01-02T09:00:00" });
  antigo(2);
  const [rascunho, saiu] = await listar();
  assert.deepEqual([saiu.redes, saiu.textos], [["linkedin"], {}]);
  assert.deepEqual([rascunho.redes, rascunho.textos], [[], {}]);
  const depois = await mudar(1, { texto: "Novo" });
  assert.deepEqual([depois.redes, depois.publicado_em], [["linkedin"], "2026-01-02T09:00:00"]);
});

test("redes ficam sem repetir, em ordem e não mexem na data", async () => {
  const { id } = await pedir("POST", "/posts", {});
  const post = await mudar(id, { redes: ["tiktok", "instagram", "tiktok", "linkedin"] });
  assert.deepEqual([post.redes, post.publicado_em], [["linkedin", "instagram", "tiktok"], null]);
});

test("textos trocam inteiros e o vazio sai", async () => {
  const { id } = await pedir("POST", "/posts", {});
  await mudar(id, { textos: { instagram: "a", tiktok: "b" } });
  const post = await mudar(id, { textos: { facebook: "🔹".repeat(5000), shorts: "" } });
  assert.deepEqual(post.textos, { facebook: "🔹".repeat(5000) });
});

test("recusa redes e textos inválidos", async () => {
  const { id } = await pedir("POST", "/posts", {});
  for (const dados of [
    { redes: "instagram" }, { redes: null }, { redes: ["orkut"] }, { redes: [1] },
    { textos: null }, { textos: [] }, { textos: { linkedin: "x" } }, { textos: { orkut: "x" } },
    { textos: { instagram: 1 } }, { textos: { instagram: "a".repeat(5001) } },
  ]) assert.equal((await enviar("PATCH", `/posts/${id}`, dados)).status, 400, JSON.stringify(dados).slice(0, 40));
});

test("publicar e despublicar acertam as redes", async () => {
  const { id } = await pedir("POST", "/posts", {});
  let post = await mudar(id, { publicado: true });
  assert.deepEqual(post.redes, ["linkedin"]);
  const data = post.publicado_em;
  post = await mudar(id, { redes: [] });
  assert.deepEqual([post.redes, post.publicado_em], [[], data]);
  await mudar(id, { publicado: false });
  assert.deepEqual((await mudar(id, { redes: ["instagram"], publicado: true })).redes, ["instagram"]);
  assert.deepEqual((await mudar(id, { publicado: true })).redes, ["instagram"]);
  assert.deepEqual((await mudar(id, { publicado: false })).redes, []);
  assert.deepEqual((await mudar(id, { publicado: false, redes: ["tiktok"] })).redes, ["tiktok"]);
});

test("duplicar leva os textos e não as redes", async () => {
  const { id } = await pedir("POST", "/posts", { texto: "Oi" });
  await mudar(id, { textos: { instagram: "Outro" }, publicado: true });
  const copia = await pedir("POST", `/posts/${id}/duplicar`);
  assert.deepEqual([copia.textos, copia.redes], [{ instagram: "Outro" }, []]);
});

test("a cópia leva redes e textos, sem contar para repetir", async () => {
  const { id } = await pedir("POST", "/posts", { texto: "Oi" });
  await mudar(id, { publicado: true, redes: ["linkedin", "shorts"], textos: { shorts: "Curto" } });
  const zip = await baixar();
  await mudar(id, { redes: [], textos: {} });
  assert.deepEqual(await restaurar(zip), nada);
  await pedir("DELETE", `/posts/${id}`);
  assert.deepEqual(await restaurar(zip), { ...nada, posts: 1 });
  const [post] = await listar();
  assert.deepEqual([post.redes, post.textos], [["linkedin", "shorts"], { shorts: "Curto" }]);
});

test("a cópia exporta os campos mesmo de um registro antigo", async () => {
  antigo(1, { publicado_em: "2026-01-02T09:00:00" });
  const texto = await (await baixar()).text();
  assert.match(texto, /"redes": \[\s*"linkedin"\s*\]/);
  assert.match(texto, /"textos": \{\}/);
});

test("restaura cópia antiga e recusa rede inválida", async () => {
  const bom = { texto: "Bom", comentario: "" };
  for (const ruim of [{ redes: ["orkut"] }, { textos: { linkedin: "x" } }, { textos: [] }]) {
    const zip = pacote([bom, { ...bom, texto: "Ruim", ...ruim }]);
    assert.equal((await enviar("POST", "/copia", zip)).status, 400, JSON.stringify(ruim));
    assert.deepEqual(await listar(), []);
  }
  const zip = pacote([bom, { ...bom, texto: "Saiu", publicado_em: "2026-01-02T09:00:00" }]);
  assert.deepEqual(await restaurar(zip), { ...nada, posts: 2 });
  assert.deepEqual((await listar()).map(p => [p.redes, p.textos]), [[["linkedin"], {}], [[], {}]]);
});

test("recusa um arquivo que não é uma cópia", async () => {
  assert.equal((await enviar("POST", "/copia", new Blob(["nada"]))).status, 400);
});
