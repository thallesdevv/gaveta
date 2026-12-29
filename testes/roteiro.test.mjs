// Testa como o texto de um post vira cenas de vídeo:
//     node --test testes/roteiro.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { cenasDoTexto, convite, tempoDeLeitura } from "../pagina/roteiro.js";

test("cada ideia vira uma cena, e a abertura fica sozinha", () => {
  assert.deepEqual(cenasDoTexto("Eu travava. Não sabia começar.\n\nHoje anoto. Depois escrevo.\n\n- Uma ideia por dia\n• Sem pressa\n✅ Todo dia"),
    ["Eu travava.", "Não sabia começar.", "Hoje anoto. Depois escrevo.", "Uma ideia por dia", "Sem pressa", "Todo dia"]);
});

test("números, versões e abreviações não cortam a frase", () => {
  assert.deepEqual(cenasDoTexto("Oi\n1. Atualize para o Python 3.13 hoje\n2) Leia o Node.js com calma"), ["Oi", "1. Atualize para o Python 3.13 hoje", "2) Leia o Node.js com calma"]);
  assert.deepEqual(cenasDoTexto("Falei com o Dr. Silva sobre isso"), ["Falei com o Dr. Silva sobre isso"]);
  assert.deepEqual(cenasDoTexto("Custou R$ 1.500 no total"), ["Custou R$ 1.500 no total"]);
});

test("links e hashtags do fim saem, mas a hashtag no meio fica", () => {
  assert.deepEqual(cenasDoTexto("Aprendi #python este ano\nLink: https://exemplo.com\nO projeto completo está no ar: https://exemplo.com/a?b=1\n#python #dev"),
    ["Aprendi #python este ano", "O projeto completo está no ar"]);
});

test("frase comprida é dividida sem perder nenhuma palavra", () => {
  const frase = "Durante muito tempo eu achei que precisava saber tudo antes de publicar qualquer coisa, e por isso deixei boas ideias paradas em um caderno que ninguém nunca leu até o fim";
  const cenas = cenasDoTexto(frase);
  assert.ok(cenas.length > 1 && cenas.every(c => c.length <= 110));
  assert.equal(cenas.join(" "), frase);
  const semEspaco = "a".repeat(250);
  assert.equal(cenasDoTexto(semEspaco).join(""), semEspaco);
});

test("texto vazio não tem cenas, e o maior post possível termina", () => {
  assert.deepEqual(cenasDoTexto(" \n\n#so #hashtags\n"), []);
  assert.ok(cenasDoTexto("palavra ".repeat(375)).length < 40);
});

test("o tempo cresce com o texto, dentro dos limites", () => {
  assert.equal(tempoDeLeitura("Oi"), 2.2);
  assert.ok(tempoDeLeitura("uma frase com oito palavras para ler agora") > 3);
  assert.equal(tempoDeLeitura("palavra ".repeat(80).trim()), 8);
  assert.equal(convite(["Oi", "E você?"]), "Responda nos comentários");
  assert.equal(convite([]), "E você, o que acha?");
});
