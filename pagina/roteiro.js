// Transforma o texto de um post nas cenas de um vídeo. Só lida com texto, sem tela.

const LONGA = 110, CURTA = 60;
const MARCADOR = /^(?:[-*•–—▪◦]|[\u2705\u2714\u27A1\u{1F449}\u{1F539}\u{1F538}]\uFE0F?)\s*(?=\S)/u;
const ABREVIADO = /(?:^|\s)(?:Dr|Dra|Sr|Sra|Prof|Profa|ex)\.$/i;

// Tira o que não serve para ler em um vídeo: links e hashtags do fim.
function limpar(linha) {
  const semLink = linha.replace(/(?:https?:\/\/|www\.)\S+/gi, "");
  let limpa = semLink.trim();
  if (/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(limpa)) return "";
  limpa = limpa.replace(/(?:\s+#[\p{L}\p{N}_]+){2,}$/u, "");
  if (semLink !== linha) {
    limpa = limpa.replace(/[\s:–—-]+$/, "");
    // Sobrou só um "Veja em" ou "Link", que sem o endereço não diz nada.
    if (limpa.split(/\s+/).length < 4) return "";
  }
  return limpa.replace(MARCADOR, "").replace(/\s+/g, " ").trim();
}

function frases(linha) {
  const numero = linha.match(/^\d{1,2}[.)]\s+/)?.[0] ?? "", lista = [];
  for (const parte of linha.slice(numero.length).split(/(?<=[.!?…]["”')]?)\s+(?=["“'(]?[\p{Lu}\p{N}\p{Extended_Pictographic}])/u)) {
    if (ABREVIADO.test(lista.at(-1) ?? "")) lista[lista.length - 1] += ` ${parte}`;
    else lista.push(parte);
  }
  lista[0] = numero + lista[0];
  return lista;
}

// Frase comprida vira mais de uma cena, de preferência em uma vírgula.
function quebrar(frase) {
  const partes = [];
  while (frase.length > LONGA) {
    const alvo = Math.ceil(frase.length / Math.ceil(frase.length / LONGA)), trecho = frase.slice(0, LONGA);
    const virgula = Math.max(...[", ", "; ", ": ", " – ", " — "].map(sinal => trecho.lastIndexOf(sinal) + sinal.length - 1));
    const espaco = frase.lastIndexOf(" ", alvo), corte = virgula > 40 ? virgula : espaco > 0 ? espaco : LONGA;
    partes.push(frase.slice(0, corte).trim());
    frase = frase.slice(corte).trim();
  }
  return [...partes, frase].filter(Boolean);
}

export function cenasDoTexto(texto) {
  const cenas = [];
  for (const linha of texto.split("\n").map(limpar).filter(Boolean)) {
    let junta = false;
    for (const frase of frases(linha)) {
      // Frases curtas do mesmo parágrafo dividem a cena. A abertura fica sozinha.
      if (junta && cenas.length > 1 && cenas.at(-1).length + frase.length < CURTA) cenas[cenas.length - 1] += ` ${frase}`;
      else cenas.push(...quebrar(frase));
      junta = true;
    }
  }
  return cenas;
}

// Quantos segundos a cena fica na tela, para dar tempo de ler.
export const tempoDeLeitura = texto => Math.round(Math.min(Math.max(1 + texto.split(/\s+/).length * .32, 2.2), 8) * 10) / 10;

export const convite = cenas => cenas.at(-1)?.endsWith("?") ? "Responda nos comentários" : "E você, o que acha?";
