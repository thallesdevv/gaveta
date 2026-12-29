// Testa o texto de cada rede e o que a tela avisa antes de publicar:
//     node --test testes/redes.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { REDES, adaptar, conferir, partes } from "../pagina/redes.js";

const video = { tipo: "video/mp4", largura: 1080, altura: 1920, duracao: 30, tamanho: 1000 };
const foto = { tipo: "image/png", largura: 1080, altura: 1350, duracao: null, tamanho: 1000 };
const avisos = (...dados) => conferir(...dados).map(p => p.texto);
const impede = (...dados) => conferir(...dados).filter(p => p.tipo === "impede");
const tem = (lista, trecho) => assert.ok(lista.some(t => t.includes(trecho)), `faltou "${trecho}" em ${JSON.stringify(lista)}`);

test("as cinco redes, na ordem combinada", () => {
  assert.deepEqual(REDES.map(r => [r.id, r.nome, r.limite, r.formato, r.comentario]), [
    ["linkedin", "LinkedIn", 3000, "4:5", true], ["instagram", "Instagram", 2200, "9:16", true], ["facebook", "Facebook", 5000, "9:16", true],
    ["shorts", "YouTube Shorts", 5000, "9:16", false], ["tiktok", "TikTok", 2200, "9:16", false]]);
  assert.ok(REDES.every(r => r.endereco.startsWith("https://")));
});

test("adaptar mantém o texto, só acertando as quebras de linha e os acentos", () => {
  for (const { id } of REDES) {
    assert.equal(adaptar(id, "  Olá\r\n\r\nAprendi C# e #python hoje\r\n"), "Olá\n\nAprendi C# e #python hoje");
    assert.equal(adaptar(id, "cafe\u0301"), "café");
    assert.equal(adaptar(id, ""), "");
  }
});

test("Instagram fica com as 5 primeiras hashtags", () => {
  assert.equal(adaptar("instagram", "Oi\r\n\r\n#a #b #c #d #e #f #g"), "Oi\n\n#a #b #c #d #e");
  assert.equal(adaptar("instagram", "#a #b #c #d\nFim #e #f"), "#a #b #c #d\nFim #e");
  assert.equal(adaptar("instagram", "Oi\n#a #b #c #d #e\n#f #g\nTchau"), "Oi\n#a #b #c #d #e\nTchau");
  // No meio da frase, a palavra fica e só o sinal sai.
  assert.equal(adaptar("instagram", "#a #b #c #d #e\nAmo #python demais, e #dev"), "#a #b #c #d #e\nAmo python demais, e dev");
  const semContar = "C# é #1 em exemplo.com/#topo #a #b #c #d #e";
  assert.equal(adaptar("instagram", semContar), semContar);
  assert.equal(adaptar("linkedin", "#a #b #c #d #e #f"), "#a #b #c #d #e #f");
});

test("o YouTube não aceita os sinais de menor e maior", () => {
  assert.equal(adaptar("shorts", "a < b > c"), "a ‹ b › c");
  tem(avisos("shorts", "a < b", video), "sinais < e >");
  assert.equal(impede("shorts", "Título\na -> b", video).length, 1);
  assert.deepEqual(conferir("tiktok", "a < b", video), []);
});

test("cada rede tem um texto só, menos o Shorts", () => {
  assert.deepEqual(partes("instagram", "Oi\r\ntudo"), [{ nome: "Texto", texto: "Oi\ntudo", limite: 2200 }]);
  assert.deepEqual(partes("shorts", "\r\nMeu título\r\n\r\nO resto\r\ndo texto"),
    [{ nome: "Título", texto: "Meu título", limite: 100 }, { nome: "Descrição", texto: "O resto\ndo texto", limite: 5000 }]);
  assert.deepEqual(partes("shorts", "").map(p => p.texto), ["", ""]);
  assert.deepEqual(partes("shorts", "a".repeat(100)).map(p => p.texto), ["a".repeat(100), ""]);
});

test("primeira linha comprida é cortada em uma palavra, e a descrição fica inteira", () => {
  const texto = `${"palavra ".repeat(20).trim()}\nresto`;
  const [titulo, descricao] = partes("shorts", texto);
  assert.equal(titulo.texto, "palavra ".repeat(12).trim());
  assert.equal(descricao.texto, texto);
  tem(avisos("shorts", texto, video), "primeira linha");
  // Sem espaço para cortar, não parte um emoji ao meio.
  assert.equal(partes("shorts", "🚀".repeat(101))[0].texto, "🚀".repeat(100));
  assert.equal(partes("shorts", `${"a".repeat(100)} fim`)[0].texto, "a".repeat(100));
  assert.deepEqual(conferir("shorts", "🚀".repeat(100), video), []);
});

test("no limite passa; um a mais é avisado, contando emoji e acento como um", () => {
  for (const [id, limite, tipo] of [["linkedin", 3000, "impede"], ["instagram", 2200, "impede"], ["facebook", 5000, "aviso"], ["tiktok", 2200, "aviso"]]) {
    for (const letra of ["a", "é", "e\u0301", "🚀"]) assert.deepEqual(conferir(id, letra.repeat(limite), video), [], `${id} ${letra}`);
    const [problema, ...outros] = conferir(id, "a".repeat(limite + 1), video);
    assert.equal(problema.tipo, tipo);
    assert.ok(problema.texto.includes("Corte 1 "));
    assert.equal(outros.length, 0);
  }
});

test("a descrição do Shorts é medida em bytes", () => {
  assert.deepEqual(conferir("shorts", `T\n${"a".repeat(5000)}`, video), []);
  assert.deepEqual(conferir("shorts", `T\n${"é".repeat(2500)}`, video), []);
  assert.equal(impede("shorts", `T\n${"é".repeat(2501)}`, video).length, 1);
  assert.equal(impede("shorts", `T\n${"🚀".repeat(1251)}`, video).length, 1);
  tem(avisos("shorts", `T\n${"a".repeat(5001)}`, video), "bytes");
});

test("trecho de modelo que ficou por preencher é avisado", () => {
  for (const { id } of REDES) tem(avisos(id, "Oi\n1. [Passo 1]\nUsei [tecnologias]", video), "[Passo 1]");
  assert.deepEqual(conferir("linkedin", "Veja a nota [1] e a lista []", null), []);
});

test("texto vazio", () => {
  assert.equal(impede("linkedin", " \r\n", null).length, 1);
  assert.equal(impede("facebook", "", null).length, 1);
  assert.deepEqual(conferir("linkedin", "", foto).map(p => p.tipo), ["aviso"]);
  assert.deepEqual(conferir("shorts", "", video).map(p => p.tipo), ["aviso"]);
});

test("links e hashtags no Instagram", () => {
  tem(avisos("instagram", "Veja https://exemplo.com", foto), "link");
  tem(avisos("instagram", "#a #b #c #d #e #f #g", foto), "Apague 2");
  assert.deepEqual(conferir("instagram", "C# #a #b #c #d #e", foto), []);
});

test("cada rede pede a mídia que precisa", () => {
  assert.deepEqual(conferir("linkedin", "Oi", null), []);
  assert.deepEqual(conferir("facebook", "Oi", { ...video, largura: 1920, altura: 1080, duracao: 9999 }), []);
  for (const id of ["instagram", "shorts", "tiktok"]) {
    const [problema] = impede(id, "Oi", null);
    assert.equal(problema.vertical, true, id);
  }
  for (const id of ["shorts", "tiktok"]) assert.equal(impede(id, "Oi", foto)[0].vertical, true, id);
  for (const tipo of ["image/gif", "image/webp"]) assert.deepEqual(conferir("instagram", "Oi", { ...foto, tipo }).map(p => p.tipo), ["aviso"]);
});

test("formato e duração do vídeo", () => {
  const deitado = { ...video, largura: 1920, altura: 1080 }, quadrado = { ...video, largura: 1080 };
  quadrado.altura = 1080;
  assert.equal(impede("shorts", "Oi", deitado)[0].vertical, true);
  assert.deepEqual(conferir("shorts", "Oi", quadrado), []);
  assert.deepEqual(conferir("tiktok", "Oi", quadrado).map(p => [p.tipo, p.vertical]), [["aviso", true]]);
  assert.deepEqual(conferir("shorts", "Oi", { ...video, duracao: 180 }), []);
  assert.deepEqual(conferir("shorts", "Oi", { ...video, duracao: 180.5 }).map(p => [p.tipo, p.vertical]), [["aviso", undefined]]);
});

test("medida desconhecida não vira reclamação", () => {
  const semMedidas = { tipo: "video/mp4", largura: null, altura: null, duracao: null, tamanho: null };
  for (const { id } of REDES) {
    assert.deepEqual(conferir(id, "Oi", semMedidas), [], id);
    assert.deepEqual(conferir(id, "Oi", { ...semMedidas, tipo: null }), [], id);
  }
});
