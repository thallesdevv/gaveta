// O que cada rede aceita, e o texto do post do jeito de cada uma. Só lida com texto, sem tela.

export const REDES = [
  { id: "linkedin", nome: "LinkedIn", endereco: "https://www.linkedin.com/feed/?shareActive=true", limite: 3000, formato: "4:5", comentario: true },
  { id: "instagram", nome: "Instagram", endereco: "https://www.instagram.com/", limite: 2200, formato: "9:16", comentario: true },
  { id: "facebook", nome: "Facebook", endereco: "https://www.facebook.com/", limite: 5000, formato: "9:16", comentario: true },
  { id: "shorts", nome: "YouTube Shorts", endereco: "https://www.youtube.com/upload", limite: 5000, formato: "9:16", comentario: false },
  { id: "tiktok", nome: "TikTok", endereco: "https://www.tiktok.com/tiktokstudio/upload", limite: 2200, formato: "9:16", comentario: false },
];

const TITULO = 100, BYTES = 5000, HASHTAGS = 5, SEGUNDOS = 180;
// "C#", "#1" e o "#" de um endereço não contam como hashtag.
const HASHTAG = /(?<![\p{L}\p{N}_#&/])#(?=[\p{N}_]*\p{L})[\p{L}\p{M}\p{N}_]+/gu;
const MODELO = /\[(?=[^\]\n]*\p{L}{2})[^[\]\n]{2,80}\]/u;
const LINK = /(?:https?:\/\/|www\.)\S/i;

const arrumar = texto => texto.replace(/\r\n?/g, "\n").normalize("NFC").trim();
// Emoji e letra acentuada contam como um só, como no resto do Gaveta.
const contar = texto => [...texto].length;
const numero = n => n.toLocaleString("pt-BR");

// Tira as hashtags que passam do limite. No meio da frase sai só o "#", para a frase continuar inteira.
function poucasHashtags(texto) {
  let usadas = 0;
  return texto.split("\n").flatMap(linha => {
    const bloco = linha.match(/^\s*(?:#[\p{L}\p{M}\p{N}_]+\s*)+$|(?:\s+#[\p{L}\p{M}\p{N}_]+){2,}\s*$/u)?.index ?? linha.length;
    const nova = linha.replace(HASHTAG, (tag, lugar) => ++usadas <= HASHTAGS ? tag : lugar < bloco ? tag.slice(1) : "");
    if (nova === linha) return linha;
    const limpa = nova.replace(/[ \t]+/g, " ").trim();
    return limpa ? limpa : [];
  }).join("\n").trim();
}

export function adaptar(id, texto) {
  const limpo = arrumar(texto);
  if (id === "instagram") return poucasHashtags(limpo);
  if (id === "shorts") return limpo.replaceAll("<", "‹").replaceAll(">", "›");
  return limpo;
}

export function partes(id, texto) {
  const limpo = arrumar(texto);
  if (id !== "shorts") return [{ nome: "Texto", texto: limpo, limite: REDES.find(r => r.id === id).limite }];
  const [primeira, ...resto] = limpo.split("\n");
  let titulo = primeira.trim(), descricao = resto.join("\n").trim();
  if (contar(titulo) > TITULO) {
    const trecho = [...titulo].slice(0, TITULO + 1).join(""), espaco = trecho.lastIndexOf(" ");
    titulo = (espaco > 0 ? trecho.slice(0, espaco) : [...trecho].slice(0, TITULO).join("")).trim();
    descricao = limpo;
  }
  return [{ nome: "Título", texto: titulo, limite: TITULO }, { nome: "Descrição", texto: descricao, limite: BYTES }];
}

export function conferir(id, texto, midia) {
  const { nome, limite } = REDES.find(r => r.id === id), limpo = arrumar(texto), problemas = [];
  const anotar = (tipo, frase, vertical) => problemas.push({ tipo, texto: frase, ...vertical && { vertical } });
  const tamanho = contar(limpo), video = midia?.tipo?.startsWith("video/"), imagem = midia?.tipo?.startsWith("image/");

  if (!limpo) {
    if (!midia && (id === "linkedin" || id === "facebook")) anotar("impede", "Não há o que publicar. Escreva um texto ou coloque uma imagem ou um vídeo.");
    else anotar("aviso", "O texto está vazio. Escreva pelo menos uma linha.");
  }
  if (id !== "shorts" && tamanho > limite) {
    anotar(id === "linkedin" || id === "instagram" ? "impede" : "aviso",
      `O texto tem ${numero(tamanho)} caracteres, e o limite para o ${nome} é ${numero(limite)}. Corte ${numero(tamanho - limite)} ou mais.`);
  }
  const modelo = limpo.match(MODELO)?.[0];
  if (modelo) anotar("aviso", `Falta preencher um trecho do modelo: ${modelo}. Troque pelo seu texto.`);

  if (id === "instagram") {
    const hashtags = limpo.match(HASHTAG)?.length ?? 0;
    if (hashtags > HASHTAGS) anotar("aviso", `O Instagram pode aceitar só ${HASHTAGS} hashtags. Apague ${hashtags - HASHTAGS}.`);
    if (LINK.test(limpo)) anotar("aviso", "No Instagram, o link no texto não abre ao tocar. Diga onde encontrar, como no link do perfil.");
    if (!midia) anotar("impede", "O Instagram pede uma imagem ou um vídeo. Coloque um no post ou crie um vídeo vertical.", true);
    if (midia?.tipo === "image/gif") anotar("aviso", "O Instagram não aceita GIF como foto. Troque por JPG, PNG ou um vídeo.");
    if (midia?.tipo === "image/webp") anotar("aviso", "O Instagram pode recusar imagem WebP. Troque por JPG ou PNG.");
  }

  if (id === "shorts" || id === "tiktok") {
    const { largura, altura, duracao } = midia ?? {}, medido = largura > 0 && altura > 0;
    if (!midia || imagem) anotar("impede", `Para o ${nome}, é preciso um vídeo. Crie um vídeo vertical.`, true);
    else if (video && id === "shorts" && medido && largura > altura) anotar("impede", "O Shorts só aceita vídeo vertical ou quadrado. Crie um vídeo vertical.", true);
    else if (video && id === "tiktok" && medido && largura >= altura) anotar("aviso", "No TikTok, o vídeo vertical fica melhor. Crie um vídeo vertical.", true);
    if (video && id === "shorts" && duracao > SEGUNDOS) anotar("aviso", "Com mais de 3 minutos, o YouTube publica como vídeo comum. Corte o vídeo no editor.");
  }

  if (id === "shorts") {
    const [titulo, descricao] = partes(id, limpo);
    if (/[<>]/.test(limpo)) anotar("impede", "O YouTube não aceita os sinais < e >. Apague ou escreva de outro jeito.");
    if (contar(limpo.split("\n")[0].trim()) > contar(titulo.texto)) anotar("aviso", "A primeira linha passa de 100 caracteres, e o título foi cortado. Encurte a primeira linha.");
    if (new TextEncoder().encode(descricao.texto).length > BYTES) anotar("impede", "A descrição passa do limite do YouTube, de 5.000 bytes. Encurte o texto, porque acentos e emojis ocupam mais.");
  }
  return problemas;
}
