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

test("recusa um arquivo que não é uma cópia", async () => {
  assert.equal((await enviar("POST", "/copia", new Blob(["nada"]))).status, 400);
});
