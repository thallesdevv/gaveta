// Motor do editor: lê vídeos, desenha cada quadro e gera o MP4 final.
// Tudo acontece no navegador, sem enviar nada para a internet.

export const QPS = 30;
export const TAXA = 48000;
export const FORMATOS = { "4:5": [1080, 1350], "1:1": [1080, 1080], "9:16": [1080, 1920], "16:9": [1920, 1080] };
export const FONTES = {
  moderna: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif',
  classica: 'Georgia, "Times New Roman", serif',
  forte: 'Impact, "Arial Black", sans-serif',
  codigo: 'Consolas, Menlo, monospace',
};
const TAMANHO_MAXIMO = 180 * 1024 * 1024;

/* Tempo */

export const duracaoDe = trecho => (trecho.fim - trecho.inicio) / trecho.velocidade;
export const duracaoTotal = projeto => projeto.trechos.reduce((soma, t) => soma + duracaoDe(t), 0);

export function localizar(projeto, tempo) {
  let comeco = 0;
  for (const [indice, trecho] of projeto.trechos.entries()) {
    const duracao = duracaoDe(trecho);
    if (tempo < comeco + duracao - 1e-6 || indice === projeto.trechos.length - 1) return { trecho, indice, comeco, dentro: Math.min(Math.max(tempo - comeco, 0), duracao) };
    comeco += duracao;
  }
  return null;
}

/* Desenho */

const TRANSICAO = .45;
const suave = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };

// Um quadro é { imagem, largura, altura, giro }. O giro vem de vídeos de celular.
function colocar(ctx, { imagem, largura, altura, giro = 0 }, x, y, l, a) {
  const deitado = giro % 180 !== 0;
  ctx.save();
  ctx.translate(x + l / 2, y + a / 2);
  ctx.rotate(giro * Math.PI / 180);
  if (deitado) ctx.drawImage(imagem, 0, 0, altura, largura, -a / 2, -l / 2, a, l);
  else ctx.drawImage(imagem, 0, 0, largura, altura, -l / 2, -a / 2, l, a);
  ctx.restore();
}

let miudo, medio, passada;
function desfocar(ctx, quadro, L, A) {
  // Reduzir e ampliar desfoca de graça e funciona em todo navegador.
  miudo ??= document.createElement("canvas").getContext("2d");
  const l = 24, a = Math.round(24 * A / L);
  if (miudo.canvas.width !== l || miudo.canvas.height !== a) Object.assign(miudo.canvas, { width: l, height: a });
  const escala = Math.max(l / quadro.largura, a / quadro.altura), ql = quadro.largura * escala, qa = quadro.altura * escala;
  miudo.imageSmoothingQuality = "high";
  colocar(miudo, quadro, (l - ql) / 2, (a - qa) / 2, ql, qa);
  // Ampliar em duas etapas é bem mais leve do que ir direto ao tamanho final.
  medio ??= document.createElement("canvas").getContext("2d");
  const ml = l * 9, ma = a * 9;
  if (medio.canvas.width !== ml || medio.canvas.height !== ma) Object.assign(medio.canvas, { width: ml, height: ma });
  medio.imageSmoothingQuality = "high";
  medio.drawImage(miudo.canvas, 1, 1, l - 2, a - 2, 0, 0, ml, ma);
  ctx.imageSmoothingQuality = "low";
  ctx.drawImage(medio.canvas, 0, 0, L, A);
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "rgb(0 0 0 / .28)";
  ctx.fillRect(0, 0, L, A);
}

export function medirTexto(ctx, texto, L, A) {
  if (texto.arquivo) {
    const l = texto.tamanho * Math.min(L, A) / 1080, a = texto.forma === "redonda" ? l : l * texto.proporcao;
    return { tamanho: Math.min(L, A) * .03, x: texto.x * L - l / 2, y: texto.y * A - a / 2, l, a };
  }
  const tamanho = texto.tamanho * Math.min(L, A) / 1080, limite = L * .88;
  ctx.font = `${texto.fonte === "forte" ? 400 : 700} ${tamanho}px ${FONTES[texto.fonte] ?? FONTES.moderna}`;
  const linhas = [];
  for (const paragrafo of texto.texto.split("\n")) {
    let linha = "";
    for (const palavra of paragrafo.split(" ")) {
      const maior = linha ? `${linha} ${palavra}` : palavra;
      if (linha && ctx.measureText(maior).width > limite) { linhas.push(linha); linha = palavra; } else linha = maior;
    }
    linhas.push(linha);
  }
  const larguras = linhas.map(linha => ctx.measureText(linha).width), entre = tamanho * 1.2;
  const l = Math.max(...larguras, tamanho), a = entre * linhas.length;
  return { linhas, larguras, tamanho, entre, x: texto.x * L - l / 2, y: texto.y * A - a / 2, l, a };
}

export const textoVisivel = (texto, tempo) => texto.tudo || (tempo >= texto.de - 1e-6 && tempo < texto.ate - 1e-6);

// Logo ou foto por cima do vídeo.
function desenharFigura(ctx, item, m, quadro) {
  const { x, y, l, a } = m;
  ctx.globalAlpha *= item.opacidade ?? 1;
  if (item.forma !== "normal") {
    ctx.beginPath();
    ctx.roundRect(x, y, l, a, item.forma === "redonda" ? l / 2 : Math.min(l, a) * .12);
    ctx.clip();
  }
  const escala = Math.max(l / quadro.largura, a / quadro.altura), ql = quadro.largura * escala, qa = quadro.altura * escala;
  ctx.imageSmoothingQuality = "high";
  colocar(ctx, quadro, x + (l - ql) / 2, y + (a - qa) / 2, ql, qa);
}

// Qual palavra está sendo dita, pelo tamanho de cada uma.
export function palavraAtual(palavras, parte) {
  const pesos = palavras.map(p => p.length + 2);
  let resta = Math.min(Math.max(parte, 0), .9999) * pesos.reduce((a, b) => a + b, 0);
  return pesos.findIndex(peso => (resta -= peso) < 0);
}

function desenharTexto(ctx, texto, tempo, total, L, A, figura) {
  const m = medirTexto(ctx, texto, L, A), de = texto.tudo ? 0 : texto.de, ate = texto.tudo ? total : texto.ate;
  const parado = texto.animacao === "nenhuma" || texto.animacao === "palavra";
  const entrada = parado ? 1 : suave((tempo - de) / .3), saida = parado || texto.tudo ? 1 : suave((ate - tempo) / .2);
  ctx.save();
  ctx.globalAlpha = Math.min(entrada, saida);
  if (texto.animacao === "subir") ctx.translate(0, (1 - entrada) * m.tamanho * .6);
  if (texto.arquivo) {
    const quadro = figura(texto.arquivo);
    if (quadro) desenharFigura(ctx, texto, m, quadro);
    ctx.restore();
    return;
  }
  const palavras = m.linhas.map(linha => linha.split(" "));
  let atual = texto.animacao === "palavra" ? palavraAtual(palavras.flat(), (tempo - de) / (ate - de)) : -1;
  let restam = texto.animacao === "digitar" ? Math.floor((tempo - de) * 28) : Infinity;
  if (texto.animacao === "digitar") ctx.globalAlpha = saida;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  m.linhas.forEach((inteira, i) => {
    const linha = [...inteira].slice(0, Math.max(restam, 0)).join("");
    restam -= [...inteira].length;
    if (!linha) return;
    const x = texto.x * L - m.larguras[i] / 2, y = m.y + m.entre * (i + .5);
    if (texto.estilo === "caixa") {
      const folga = m.tamanho * .32;
      ctx.fillStyle = texto.fundo;
      ctx.beginPath();
      ctx.roundRect(x - folga, y - m.entre / 2 - folga * .12, ctx.measureText(linha).width + folga * 2, m.entre + folga * .24, m.tamanho * .18);
      ctx.fill();
    } else if (texto.estilo === "contorno") {
      ctx.strokeStyle = texto.fundo;
      ctx.lineWidth = m.tamanho * .16;
      ctx.strokeText(linha, x, y);
    } else {
      ctx.shadowColor = "rgb(0 0 0 / .45)";
      ctx.shadowBlur = m.tamanho * .18;
      ctx.shadowOffsetY = m.tamanho * .03;
    }
    ctx.fillStyle = texto.cor;
    ctx.fillText(linha, x, y);
    ctx.shadowColor = "transparent";
    if (atual >= 0 && atual < palavras[i].length) {
      const antes = palavras[i].slice(0, atual).map(p => `${p} `).join("");
      ctx.fillStyle = texto.destaque ?? "#ffd166";
      ctx.fillText(palavras[i][atual], x + ctx.measureText(antes).width, y);
    }
    atual -= palavras[i].length;
  });
  ctx.restore();
}

function desenharTrecho(ctx, projeto, trecho, dentro, quadro) {
  const { width: L, height: A } = ctx.canvas;
  ctx.fillStyle = trecho?.tipo === "cor" ? trecho.cor : projeto.cor;
  ctx.fillRect(0, 0, L, A);
  if (!quadro || trecho.tipo === "cor") return;
  if (projeto.fundo === "desfoque" && trecho.encaixe !== "preencher") desfocar(ctx, quadro, L, A);
  const caber = trecho.encaixe === "preencher" ? Math.max : Math.min;
  const zoom = trecho.zoom * (trecho.movimento ? 1 + .08 * dentro / duracaoDe(trecho) : 1);
  const escala = caber(L / quadro.largura, A / quadro.altura) * zoom, l = quadro.largura * escala, a = quadro.altura * escala;
  colocar(ctx, quadro, (L - l) / 2 + trecho.x * L, (A - a) / 2 + trecho.y * A, l, a);
}

const misturaCom = (projeto, indice) => indice > 0 && ["fundir", "deslizar"].includes(projeto.trechos[indice].transicao);

// Durante a passagem, devolve também o trecho que está saindo.
export function passagem(projeto, lugar) {
  const { trecho, indice, dentro } = lugar, duracao = Math.min(TRANSICAO, duracaoDe(trecho) / 2);
  if (!trecho.transicao || trecho.transicao === "nenhuma" || dentro >= duracao) return null;
  return { parte: suave(dentro / duracao), anterior: misturaCom(projeto, indice) ? projeto.trechos[indice - 1] : null };
}

// "anterior" é o último quadro do trecho que sai, e "figura" acha a imagem de um arquivo.
export function desenhar(ctx, projeto, tempo, quadro, { anterior = null, figura = () => null } = {}) {
  const { width: L, height: A } = ctx.canvas, total = duracaoTotal(projeto), lugar = localizar(projeto, tempo), troca = lugar && passagem(projeto, lugar);
  ctx.globalAlpha = 1;
  if (troca?.anterior && (anterior || troca.anterior.tipo === "cor")) {
    passada ??= document.createElement("canvas").getContext("2d");
    if (passada.canvas.width !== L || passada.canvas.height !== A) Object.assign(passada.canvas, { width: L, height: A });
    desenharTrecho(passada, projeto, troca.anterior, duracaoDe(troca.anterior), anterior);
    const desliza = lugar.trecho.transicao === "deslizar";
    ctx.save();
    if (desliza) ctx.translate(Math.round((1 - troca.parte) * L), 0);
    desenharTrecho(ctx, projeto, lugar.trecho, lugar.dentro, quadro);
    ctx.restore();
    if (!desliza) ctx.globalAlpha = 1 - troca.parte;
    ctx.drawImage(passada.canvas, desliza ? -Math.round(troca.parte * L) : 0, 0);
    ctx.globalAlpha = 1;
  } else {
    desenharTrecho(ctx, projeto, lugar?.trecho, lugar?.dentro, quadro);
    if (troca && !troca.anterior) {
      ctx.globalAlpha = 1 - troca.parte;
      ctx.fillStyle = projeto.cor;
      ctx.fillRect(0, 0, L, A);
      ctx.globalAlpha = 1;
    }
  }
  for (const texto of projeto.textos) if (texto.texto.trim() && textoVisivel(texto, tempo)) desenharTexto(ctx, texto, tempo, total, L, A, figura);
  if (projeto.barra && total) {
    const alto = Math.round(Math.min(L, A) * .011);
    ctx.fillStyle = "rgb(255 255 255 / .28)";
    ctx.fillRect(0, A - alto, L, alto);
    ctx.fillStyle = projeto.corBarra;
    ctx.fillRect(0, A - alto, L * Math.min(tempo / total, 1), alto);
  }
}

/* Leitura de MP4 */

function* caixas(v, inicio, fim) {
  while (inicio + 8 <= fim) {
    let tamanho = v.getUint32(inicio), cabeca = 8;
    if (tamanho === 1) { tamanho = Number(v.getBigUint64(inicio + 8)); cabeca = 16; } else if (tamanho === 0) tamanho = fim - inicio;
    if (tamanho < cabeca) return;
    yield { tipo: nomeEm(v, inicio + 4), inicio: inicio + cabeca, fim: Math.min(inicio + tamanho, fim) };
    inicio += tamanho;
  }
}
const nomeEm = (v, i) => String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3));

function achar(v, dentro, ...caminho) {
  for (const tipo of caminho) {
    dentro = dentro && [...caixas(v, dentro.inicio, dentro.fim)].find(c => c.tipo === tipo);
  }
  return dentro;
}

function codecDe(tipo, b) {
  const hexa = n => n.toString(16).padStart(2, "0");
  if (tipo.startsWith("avc")) return `${tipo}.${hexa(b[1])}${hexa(b[2])}${hexa(b[3])}`;
  let compativel = 0;
  for (let i = 0; i < 32; i++) if (b[2 + (i >> 3)] & (128 >> (i & 7))) compativel += 2 ** i;
  const limites = [...b.slice(6, 12)];
  while (limites.length && !limites.at(-1)) limites.pop();
  return [tipo, ["", "A", "B", "C"][b[1] >> 6] + (b[1] & 31), compativel.toString(16), (b[1] & 32 ? "H" : "L") + b[12], ...limites.map(n => n.toString(16))].join(".");
}

// Gravações do navegador vêm em partes, cada uma com a própria lista de amostras.
function lerPartes(partes, trilha, m, mvex, escala, desvio, amostras) {
  const trex = mvex && [...caixas(m, mvex.inicio, mvex.fim)].find(c => c.tipo === "trex" && m.getUint32(c.inicio + 4) === trilha);
  const [passoPadrao, tamanhoPadrao, sinaisPadrao] = trex ? [12, 16, 20].map(i => m.getUint32(trex.inicio + i)) : [0, 0, 0];
  let dts = 0;
  for (const { lugar, v } of partes) {
    const moof = [...caixas(v, 0, v.byteLength)][0];
    for (const traf of [...caixas(v, moof.inicio, moof.fim)].filter(c => c.tipo === "traf")) {
      const tfhd = achar(v, traf, "tfhd"), marcas = v.getUint32(tfhd.inicio) & 0xffffff;
      if (v.getUint32(tfhd.inicio + 4) !== trilha) continue;
      let p = tfhd.inicio + 8, base = lugar, passo = passoPadrao, tamanho = tamanhoPadrao, sinais = sinaisPadrao;
      if (marcas & 1) { base = Number(v.getBigUint64(p)); p += 8; }
      if (marcas & 2) p += 4;
      if (marcas & 8) { passo = v.getUint32(p); p += 4; }
      if (marcas & 16) { tamanho = v.getUint32(p); p += 4; }
      if (marcas & 32) sinais = v.getUint32(p);
      const tfdt = achar(v, traf, "tfdt");
      if (tfdt) dts = v.getUint8(tfdt.inicio) ? Number(v.getBigUint64(tfdt.inicio + 4)) : v.getUint32(tfdt.inicio + 4);
      let onde = base;
      for (const trun of [...caixas(v, traf.inicio, traf.fim)].filter(c => c.tipo === "trun")) {
        const tem = v.getUint32(trun.inicio) & 0xffffff, quantas = v.getUint32(trun.inicio + 4);
        let q = trun.inicio + 8, primeiro = null;
        if (tem & 1) { onde = base + v.getInt32(q); q += 4; }
        if (tem & 4) { primeiro = v.getUint32(q); q += 4; }
        for (let i = 0; i < quantas; i++) {
          let dura = passo, t = tamanho, sinal = i === 0 && primeiro !== null ? primeiro : sinais, atraso = 0;
          if (tem & 0x100) { dura = v.getUint32(q); q += 4; }
          if (tem & 0x200) { t = v.getUint32(q); q += 4; }
          if (tem & 0x400) { sinal = v.getUint32(q); q += 4; }
          if (tem & 0x800) { atraso = v.getInt32(q); q += 4; }
          amostras.push({ tamanho: t, chave: !(sinal & 0x10000), lugar: onde, tempo: (dts + atraso) / escala + desvio });
          onde += t;
          dts += dura;
        }
      }
    }
  }
}

// Devolve as amostras do vídeo, ou null quando o arquivo não é um MP4 comum.
async function lerMp4(blob) {
  let moov = null;
  const partes = [];
  for (let lugar = 0; lugar + 8 <= blob.size;) {
    const v = new DataView(await blob.slice(lugar, lugar + 16).arrayBuffer());
    let tamanho = v.getUint32(0);
    if (tamanho === 1) tamanho = Number(v.getBigUint64(8)); else if (tamanho === 0) tamanho = blob.size - lugar;
    const tipo = nomeEm(v, 4);
    if (tamanho < 8) return null;
    if (tipo === "moof") partes.push({ lugar, v: new DataView(await blob.slice(lugar, lugar + tamanho).arrayBuffer()) });
    if (tipo === "moov") moov = new DataView(await blob.slice(lugar, lugar + tamanho).arrayBuffer());
    lugar += tamanho;
  }
  if (!moov) return null;
  const v = moov, raiz = achar(v, { inicio: 0, fim: v.byteLength }, "moov"), mvhd = achar(v, raiz, "mvhd");
  const escalaFilme = v.getUint32(mvhd.inicio + (v.getUint8(mvhd.inicio) ? 20 : 12));
  for (const trilha of [...caixas(v, raiz.inicio, raiz.fim)].filter(c => c.tipo === "trak")) {
    const hdlr = achar(v, trilha, "mdia", "hdlr");
    if (!hdlr || nomeEm(v, hdlr.inicio + 8) !== "vide") continue;
    const tabela = achar(v, trilha, "mdia", "minf", "stbl"), parte = nome => achar(v, tabela, nome);
    const entrada = [...caixas(v, parte("stsd").inicio + 8, parte("stsd").fim)][0];
    if (!/^(avc[13]|hvc1|hev1)$/.test(entrada.tipo)) return null;
    const ajuste = [...caixas(v, entrada.inicio + 78, entrada.fim)].find(c => c.tipo === "avcC" || c.tipo === "hvcC");
    if (!ajuste) return null;
    const descricao = new Uint8Array(v.buffer.slice(ajuste.inicio, ajuste.fim));
    const mdhd = achar(v, trilha, "mdia", "mdhd"), escala = v.getUint32(mdhd.inicio + (v.getUint8(mdhd.inicio) ? 20 : 12));
    const tkhd = achar(v, trilha, "tkhd"), matriz = tkhd.inicio + (v.getUint8(tkhd.inicio) ? 52 : 40);
    const giro = (Math.round(Math.atan2(v.getInt32(matriz + 4), v.getInt32(matriz)) * 180 / Math.PI) + 360) % 360;

    // A lista de edição diz em que momento o vídeo começa de verdade.
    let desvio = 0;
    const elst = achar(v, trilha, "edts", "elst");
    if (elst) {
      const longo = v.getUint8(elst.inicio);
      for (let i = 0, n = v.getUint32(elst.inicio + 4), p = elst.inicio + 8; i < n; i++, p += longo ? 20 : 12) {
        const dura = longo ? Number(v.getBigUint64(p)) : v.getUint32(p), midia = longo ? Number(v.getBigInt64(p + 8)) : v.getInt32(p + 4);
        if (midia >= 0) { desvio -= midia / escala; break; }
        desvio += dura / escalaFilme;
      }
    }
    const stsz = parte("stsz"), fixo = v.getUint32(stsz.inicio + 4), quantas = v.getUint32(stsz.inicio + 8);
    const amostras = Array.from({ length: quantas }, (_, i) => ({ tamanho: fixo || v.getUint32(stsz.inicio + 12 + i * 4), chave: false }));
    const stss = parte("stss");
    if (stss) for (let i = 0; i < v.getUint32(stss.inicio + 4); i++) amostras[v.getUint32(stss.inicio + 8 + i * 4) - 1].chave = true;
    else for (const amostra of amostras) amostra.chave = true;
    const stts = parte("stts"), ctts = parte("ctts");
    for (let i = 0, k = 0, dts = 0; i < v.getUint32(stts.inicio + 4); i++) {
      const passo = v.getUint32(stts.inicio + 12 + i * 8);
      for (let n = v.getUint32(stts.inicio + 8 + i * 8); n > 0 && k < quantas; n--, dts += passo) amostras[k++].tempo = dts / escala + desvio;
    }
    if (ctts) for (let i = 0, k = 0; i < v.getUint32(ctts.inicio + 4); i++) {
      const atraso = v.getInt32(ctts.inicio + 12 + i * 8) / escala;
      for (let n = v.getUint32(ctts.inicio + 8 + i * 8); n > 0 && k < quantas; n--) amostras[k++].tempo += atraso;
    }
    const stsc = parte("stsc"), co = parte("stco") ?? parte("co64"), longo = co.tipo === "co64", grupos = v.getUint32(stsc.inicio + 4);
    for (let bloco = 0, g = 0, k = 0; bloco < v.getUint32(co.inicio + 4); bloco++) {
      while (g + 1 < grupos && v.getUint32(stsc.inicio + 8 + (g + 1) * 12) <= bloco + 1) g++;
      let lugar = longo ? Number(v.getBigUint64(co.inicio + 8 + bloco * 8)) : v.getUint32(co.inicio + 8 + bloco * 4);
      for (let n = v.getUint32(stsc.inicio + 12 + g * 12); n > 0 && k < quantas; n--) { amostras[k].lugar = lugar; lugar += amostras[k++].tamanho; }
    }
    if (partes.length) lerPartes(partes, v.getUint32(tkhd.inicio + (v.getUint8(tkhd.inicio) ? 20 : 12)), v, achar(v, raiz, "mvex"), escala, desvio, amostras);
    return { amostras, giro, ajuste: { codec: codecDe(entrada.tipo, descricao), description: descricao } };
  }
  return null;
}

/* Quadros na ordem, para gerar o vídeo */

class LeitorRapido {
  constructor(blob, { amostras, giro, ajuste }) {
    Object.assign(this, { blob, amostras, giro, ajuste, fila: [], atual: null, proxima: 0, acabou: false, bloco: null, erro: null, acordar: () => {} });
    this.primeiro = Math.min(...amostras.map(a => a.tempo));
  }
  ligar() {
    this.decodificador = new VideoDecoder({
      output: quadro => { this.fila.push(quadro); this.acordar(); },
      error: erro => { this.erro = erro; this.acordar(); },
    });
    this.decodificador.ondequeue = () => this.acordar();
    this.decodificador.configure(this.ajuste);
  }
  async alimentar() {
    const amostra = this.amostras[this.proxima++];
    if (!this.bloco || amostra.lugar < this.bloco.inicio || amostra.lugar + amostra.tamanho > this.bloco.fim) {
      const fim = Math.min(amostra.lugar + Math.max(amostra.tamanho, 8 << 20), this.blob.size);
      this.bloco = { inicio: amostra.lugar, fim, dados: await this.blob.slice(amostra.lugar, fim).arrayBuffer() };
    }
    const dados = new Uint8Array(this.bloco.dados, amostra.lugar - this.bloco.inicio, amostra.tamanho);
    this.decodificador.decode(new EncodedVideoChunk({ type: amostra.chave ? "key" : "delta", timestamp: Math.round(amostra.tempo * 1e6), data: dados }));
  }
  async quadro(tempo) {
    if (!this.decodificador) {
      this.ligar();
      // Começa no último quadro completo antes do ponto pedido.
      this.amostras.forEach((a, i) => { if (a.chave && a.tempo <= Math.max(tempo, this.primeiro) + 1e-4) this.proxima = i; });
    }
    for (;;) {
      if (this.erro) throw this.erro;
      while (this.fila.length && (!this.atual || this.fila[0].timestamp / 1e6 <= tempo + 1e-3)) { this.atual?.close(); this.atual = this.fila.shift(); }
      if (this.atual && (this.fila.length || this.acabou)) break;
      if (this.acabou) return null;
      if (this.proxima >= this.amostras.length) { await this.decodificador.flush(); this.acabou = true; continue; }
      const aviso = new Promise(certo => { this.acordar = certo; });
      while (this.decodificador.decodeQueueSize < 4 && this.proxima < this.amostras.length && !this.fila.length) await this.alimentar();
      if (!this.fila.length && this.decodificador.decodeQueueSize) await aviso;
    }
    const { displayWidth: l, displayHeight: a } = this.atual, deitado = this.giro % 180 !== 0;
    return { imagem: this.atual, largura: deitado ? a : l, altura: deitado ? l : a, giro: this.giro };
  }
  fechar() {
    this.atual?.close();
    this.fila.forEach(q => q.close());
    if (this.decodificador?.state !== "closed") this.decodificador?.close();
  }
}

// Mais lento, mas abre tudo o que o navegador sabe tocar.
class LeitorComum {
  constructor(blob) { this.url = URL.createObjectURL(blob); }
  async quadro(tempo) {
    if (!this.video) {
      this.video = Object.assign(document.createElement("video"), { muted: true, preload: "auto", src: this.url });
      await new Promise((certo, errado) => { this.video.onloadeddata = certo; this.video.onerror = () => errado(new Error("o navegador não conseguiu ler um dos vídeos")); });
    }
    if (Math.abs(this.video.currentTime - tempo) > .001) {
      const pronto = new Promise(certo => { this.video.onseeked = certo; });
      this.video.currentTime = tempo;
      await pronto;
    }
    return { imagem: this.video, largura: this.video.videoWidth, altura: this.video.videoHeight };
  }
  fechar() {
    this.video?.removeAttribute("src");
    this.video?.load();
    URL.revokeObjectURL(this.url);
  }
}

export async function criarLeitor(blob) {
  try {
    const mp4 = await lerMp4(blob);
    if (mp4?.amostras.length && (await VideoDecoder.isConfigSupported(mp4.ajuste)).supported) return new LeitorRapido(blob, mp4);
  } catch { /* Arquivo fora do comum: usa o caminho lento. */ }
  return new LeitorComum(blob);
}

export async function abrirImagem(blob) {
  const imagem = await createImageBitmap(blob);
  return { imagem, largura: imagem.width, altura: imagem.height };
}

/* Som */

export async function decodificarSom(blob) {
  try {
    return await new OfflineAudioContext(2, 1, TAXA).decodeAudioData(await blob.arrayBuffer());
  } catch {
    return null; // Sem som.
  }
}

// Muda a velocidade sem mudar o tom da voz: junta pedaços que combinam entre si.
export function esticar(canais, velocidade) {
  const janela = 2048, passo = 1024, busca = 512, entrada = canais[0].length, tamanho = Math.floor(entrada / velocidade);
  if (entrada < janela * 2) return canais.map(c => c.slice(0, tamanho));
  const guia = canais[0], saida = canais.map(() => new Float32Array(tamanho + janela));
  const curva = Float32Array.from({ length: janela }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / janela));
  let anterior = 0;
  for (let s = 0; s < tamanho; s += passo) {
    const ideal = Math.round(s * velocidade);
    let melhor = Math.min(ideal, entrada - janela);
    if (s) {
      const alvo = anterior + passo;
      let nota = -Infinity;
      for (let c = Math.max(0, ideal - busca); c <= Math.min(ideal + busca, entrada - janela); c += 8) {
        let soma = 0, forca = 1e-6;
        for (let i = 0; i < passo && alvo + i < entrada; i += 8) { soma += guia[alvo + i] * guia[c + i]; forca += guia[c + i] ** 2; }
        if (soma / Math.sqrt(forca) > nota) { nota = soma / Math.sqrt(forca); melhor = c; }
      }
    }
    canais.forEach((canal, n) => { for (let i = 0; i < janela; i++) saida[n][s + i] += canal[melhor + i] * (s || i > passo ? curva[i] : 1); });
    anterior = melhor;
  }
  return saida.map(c => c.slice(0, tamanho));
}

// Acha as partes com fala em uma onda de 50 medidas por segundo. Responde em segundos do arquivo.
export function acharFalas(onda, inicio, fim, pausa = .5) {
  const parte = onda.subarray(Math.floor(inicio * 50), Math.ceil(fim * 50));
  if (!parte.length) return [];
  const ordem = Float32Array.from(parte).sort(), em = n => ordem[Math.floor((ordem.length - 1) * n)];
  // O limite acompanha a gravação: acima do ruído do lugar e abaixo da voz.
  const ruido = em(.1), voz = em(.95), limite = Math.max(.012, Math.min(ruido * 2.5, voz * .4), voz * .1), falas = [];
  parte.forEach((nivel, i) => {
    if (nivel < limite) return;
    const agora = inicio + i / 50;
    if (falas.length && agora - falas.at(-1).ate < pausa) falas.at(-1).ate = agora + .02; else falas.push({ de: agora, ate: agora + .02 });
  });
  // Estalos curtos não são fala. A folga evita cortar o começo e o fim das palavras.
  return falas.filter(f => f.ate - f.de >= .08).map(f => ({ de: Math.max(inicio, f.de - .1), ate: Math.min(fim, f.ate + .14) }));
}

export const FALANDO = .04, MUSICA_BAIXA = .3;

// Volume da música ao longo do vídeo: desce quando alguém fala e volta devagar.
function curvaDaMusica({ volume, abaixar }, voz, total) {
  const curva = new Float32Array(Math.max(2, Math.ceil(total * 20) + 1)), fim = Math.min(1.5, total / 3);
  let peso = 1, espera = 0;
  for (let i = 0; i < curva.length; i++) {
    if (abaixar) {
      espera = Math.max(voz[i] ?? 0, voz[i + 1] ?? 0, voz[i + 2] ?? 0) > FALANDO ? 8 : espera - 1;
      const alvo = espera > 0 ? MUSICA_BAIXA : 1;
      peso += (alvo - peso) * (alvo < peso ? .45 : .12);
    }
    curva[i] = volume * peso * Math.min(1, Math.max(0, (total - i / (curva.length - 1) * total) / fim));
  }
  return curva;
}

async function misturar(projeto, arquivos) {
  const total = duracaoTotal(projeto), contexto = new OfflineAudioContext(2, Math.ceil(total * TAXA), TAXA), sons = new Map();
  const som = async id => {
    if (!sons.has(id)) sons.set(id, await decodificarSom(arquivos.get(id).blob));
    return sons.get(id);
  };
  const voz = new Float32Array(Math.ceil(total * 20) + 1);
  let comeco = 0, tem = false;
  for (const trecho of projeto.trechos) {
    const duracao = duracaoDe(trecho), buffer = trecho.tipo === "video" && trecho.volume > 0 ? await som(trecho.arquivo) : null;
    if (buffer) {
      let canais = Array.from({ length: Math.min(buffer.numberOfChannels, 2) }, (_, n) => buffer.getChannelData(n).slice(Math.round(trecho.inicio * TAXA), Math.round(trecho.fim * TAXA)));
      if (canais[0].length) {
        if (trecho.velocidade !== 1) canais = esticar(canais, trecho.velocidade);
        const pedaco = contexto.createBuffer(canais.length, canais[0].length, TAXA), fonte = contexto.createBufferSource(), volume = contexto.createGain();
        canais.forEach((canal, n) => pedaco.copyToChannel(canal, n));
        for (let i = 0; i < canais[0].length; i += 8) {
          const k = Math.floor((comeco + i / TAXA) * 20);
          voz[k] = Math.max(voz[k], Math.abs(canais[0][i]) * trecho.volume);
        }
        // Subidas e descidas curtas evitam estalos nos cortes.
        const subida = (trecho.transicao ?? "nenhuma") !== "nenhuma" ? .35 : .008;
        volume.gain.setValueAtTime(0, comeco);
        volume.gain.linearRampToValueAtTime(trecho.volume, comeco + Math.min(subida, duracao / 2));
        volume.gain.setValueAtTime(trecho.volume, comeco + Math.max(duracao - .008, duracao / 2));
        volume.gain.linearRampToValueAtTime(0, comeco + duracao);
        fonte.buffer = pedaco;
        fonte.connect(volume).connect(contexto.destination);
        fonte.start(comeco);
        tem = true;
      }
    }
    comeco += duracao;
  }
  const musica = projeto.musica && projeto.musica.volume > 0 ? await som(projeto.musica.arquivo) : null;
  if (musica) {
    const fonte = contexto.createBufferSource(), volume = contexto.createGain();
    Object.assign(fonte, { buffer: musica, loop: true });
    volume.gain.setValueCurveAtTime(curvaDaMusica(projeto.musica, voz, total), 0, total);
    fonte.connect(volume).connect(contexto.destination);
    fonte.start(0, (projeto.musica.inicio ?? 0) % musica.duration);
    tem = true;
  }
  return tem ? contexto.startRendering() : null;
}

/* Escrita do MP4 */

const u32 = (...n) => { const v = new DataView(new ArrayBuffer(n.length * 4)); n.forEach((x, i) => v.setUint32(i * 4, x)); return new Uint8Array(v.buffer); };
const u16 = (...n) => { const v = new DataView(new ArrayBuffer(n.length * 2)); n.forEach((x, i) => v.setUint16(i * 2, x)); return new Uint8Array(v.buffer); };
const letras = texto => Uint8Array.from(texto, c => c.charCodeAt(0));
const vazio = n => new Uint8Array(n);

function juntar(partes) {
  const tudo = new Uint8Array(partes.reduce((soma, p) => soma + p.length, 0));
  let lugar = 0;
  for (const parte of partes) { tudo.set(parte, lugar); lugar += parte.length; }
  return tudo;
}
const caixa = (tipo, ...partes) => { const corpo = juntar(partes); return juntar([u32(corpo.length + 8), letras(tipo), corpo]); };
const MATRIZ = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function esds(ajuste) {
  const item = (tipo, ...partes) => { const corpo = juntar(partes); return juntar([Uint8Array.of(tipo, corpo.length), corpo]); };
  return caixa("esds", u32(0), item(3, u16(0), vazio(1), item(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), u32(192000, 160000), item(5, ajuste)), item(6, Uint8Array.of(2))));
}

function montarMp4(trilhas) {
  // Alterna um segundo de cada trilha, para tocar enquanto carrega.
  const pedacos = [];
  for (const trilha of trilhas) {
    let bloco = null, tempo = 0;
    trilha.amostras.forEach((amostra, i) => {
      if (!bloco || tempo >= bloco.tempo + 1) pedacos.push(bloco = { trilha, tempo, primeira: i, quantas: 0, tamanho: 0 });
      bloco.quantas++;
      bloco.tamanho += amostra.dados.length;
      tempo += trilha.passo / trilha.escala;
    });
  }
  pedacos.sort((a, b) => a.tempo - b.tempo || trilhas.indexOf(a.trilha) - trilhas.indexOf(b.trilha));
  const dura = Math.max(...trilhas.map(t => t.amostras.length * t.passo / t.escala)), filme = Math.round(dura * 1000);
  const criarMoov = inicio => {
    for (const pedaco of pedacos) { pedaco.lugar = inicio; inicio += pedaco.tamanho; }
    return caixa("moov", caixa("mvhd", u32(0, 0, 0, 1000, filme, 0x10000), u16(0x100, 0), vazio(8), MATRIZ, vazio(24), u32(trilhas.length + 1)), ...trilhas.map((trilha, n) => {
      const { amostras, passo, escala, video } = trilha, meus = pedacos.filter(p => p.trilha === trilha), dela = amostras.length * passo;
      const entrada = video
        ? caixa("avc1", vazio(6), u16(1), vazio(16), u16(video.L, video.A), u32(0x480000, 0x480000, 0), u16(1), vazio(32), u16(24, 0xffff), caixa("avcC", trilha.ajuste))
        : caixa("mp4a", vazio(6), u16(1), vazio(8), u16(2, 16, 0, 0), u32(TAXA * 65536), esds(trilha.ajuste));
      const tabela = caixa("stbl",
        caixa("stsd", u32(0, 1), entrada), caixa("stts", u32(0, 1, amostras.length, passo)),
        ...(video ? [caixa("stss", (chaves => u32(0, chaves.length, ...chaves))(amostras.flatMap((a, i) => a.chave ? i + 1 : [])))] : []),
        caixa("stsc", u32(0, meus.length, ...meus.flatMap((p, i) => [i + 1, p.quantas, 1]))),
        caixa("stsz", u32(0, 0, amostras.length), juntar(amostras.map(a => u32(a.dados.length)))),
        caixa("stco", u32(0, meus.length, ...meus.map(p => p.lugar))));
      return caixa("trak",
        caixa("tkhd", u32(3, 0, 0, n + 1, 0, Math.round(dela / escala * 1000)), vazio(8), u16(0, 0, video ? 0 : 0x100, 0), MATRIZ, video ? u32(video.L << 16, video.A << 16) : u32(0, 0)),
        caixa("mdia", caixa("mdhd", u32(0, 0, 0, escala, dela), u16(0x55c4, 0)), caixa("hdlr", u32(0, 0), letras(video ? "vide" : "soun"), vazio(12), letras("Gaveta\0")),
          caixa("minf", video ? caixa("vmhd", u32(1), vazio(8)) : caixa("smhd", vazio(8)), caixa("dinf", caixa("dref", u32(0, 1), caixa("url ", u32(1)))), tabela)));
    }));
  };
  const ftyp = caixa("ftyp", letras("isom"), u32(512), letras("isomiso2avc1mp41"));
  const moov = criarMoov(ftyp.length + criarMoov(0).length + 8), tamanho = pedacos.reduce((soma, p) => soma + p.tamanho, 0);
  const dados = pedacos.flatMap(p => p.trilha.amostras.slice(p.primeira, p.primeira + p.quantas).map(a => a.dados));
  return new Blob([ftyp, moov, u32(tamanho + 8), letras("mdat"), ...dados], { type: "video/mp4" });
}

/* Geração */

export const podeGerar = () => ["VideoEncoder", "VideoDecoder", "AudioEncoder", "OfflineAudioContext"].every(nome => nome in window);

export class Cancelado extends Error {}

async function ajusteDeVideo(L, A, total) {
  const bitrate = Math.round(Math.min(8e6, TAMANHO_MAXIMO * 8 / total - 2e5));
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) {
    const ajuste = { codec, width: L, height: A, framerate: QPS, bitrate, avc: { format: "avc" }, latencyMode: "quality" };
    if ((await VideoEncoder.isConfigSupported(ajuste)).supported) return ajuste;
  }
  throw new Error("este navegador não consegue gerar vídeos; tente no Chrome ou no Edge");
}

function criarSaida(Codificador) {
  const saida = { amostras: [], ajuste: null, erro: null };
  saida.codificador = new Codificador({
    output(pedaco, meta) {
      const dados = new Uint8Array(pedaco.byteLength);
      pedaco.copyTo(dados);
      saida.amostras.push({ dados, chave: pedaco.type === "key" });
      const d = meta?.decoderConfig?.description;
      if (d) saida.ajuste = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d.slice(0));
    },
    error(erro) { saida.erro = erro; },
  });
  return saida;
}

async function gerarSom(projeto, arquivos) {
  const som = await misturar(projeto, arquivos);
  if (!som) return null;
  const ajuste = { codec: "mp4a.40.2", sampleRate: TAXA, numberOfChannels: 2, bitrate: 160000 };
  if (!(await AudioEncoder.isConfigSupported(ajuste)).supported) throw new Error("este navegador não consegue gravar o som; tente no Chrome ou no Edge, ou tire o som");
  const saida = criarSaida(AudioEncoder);
  saida.codificador.configure(ajuste);
  for (let i = 0; i < som.length; i += TAXA) {
    const n = Math.min(TAXA, som.length - i), dados = new Float32Array(n * 2);
    dados.set(som.getChannelData(0).subarray(i, i + n));
    dados.set(som.getChannelData(1).subarray(i, i + n), n);
    const parte = new AudioData({ format: "f32-planar", sampleRate: TAXA, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / TAXA * 1e6), data: dados });
    saida.codificador.encode(parte);
    parte.close();
  }
  await saida.codificador.flush();
  saida.codificador.close();
  if (saida.erro) throw saida.erro;
  return { amostras: saida.amostras, ajuste: saida.ajuste, passo: 1024, escala: TAXA };
}

export async function gerar(projeto, arquivos, { progresso = () => {}, sinal } = {}) {
  const [L, A] = FORMATOS[projeto.formato], total = duracaoTotal(projeto), quantos = Math.max(1, Math.round(total * QPS));
  const ajuste = await ajusteDeVideo(L, A, total), tela = Object.assign(document.createElement("canvas"), { width: L, height: A }), ctx = tela.getContext("2d");
  const parar = () => { if (sinal?.aborted) throw new Cancelado(); };
  const som = await gerarSom(projeto, arquivos);
  parar();
  const saida = criarSaida(VideoEncoder);
  const figuras = new Map();
  let leitor = null, aberto = null, quadro = null, anterior = null;
  try {
    for (const { arquivo } of projeto.textos) if (arquivo && arquivos.has(arquivo) && !figuras.has(arquivo)) figuras.set(arquivo, await abrirImagem(arquivos.get(arquivo).blob));
    saida.codificador.configure(ajuste);
    for (let i = 0; i < quantos; i++) {
      parar();
      if (saida.erro) throw saida.erro;
      const tempo = i / QPS, { trecho, indice, dentro } = localizar(projeto, tempo);
      if (trecho !== aberto) {
        // O quadro some quando o leitor fecha, então guarda uma cópia para a passagem.
        anterior = null;
        if (quadro && misturaCom(projeto, indice)) {
          const { largura, altura } = quadro, copia = Object.assign(document.createElement("canvas"), { width: largura, height: altura });
          colocar(copia.getContext("2d"), quadro, 0, 0, largura, altura);
          anterior = { imagem: copia, largura, altura };
        }
        leitor?.fechar();
        const blob = arquivos.get(trecho.arquivo)?.blob;
        if (trecho.tipo === "video") leitor = await criarLeitor(blob);
        else if (trecho.tipo === "cor") leitor = { quadro: async () => null, fechar() {} };
        else { const imagem = await abrirImagem(blob); leitor = { quadro: async () => imagem, fechar: () => imagem.imagem.close() }; }
        aberto = trecho;
      }
      const ponto = Math.min(trecho.inicio + dentro * trecho.velocidade, trecho.fim - .001);
      quadro = null;
      try {
        quadro = await leitor.quadro(ponto);
      } catch (erro) {
        if (!(leitor instanceof LeitorRapido)) throw erro;
        leitor.fechar();
        leitor = new LeitorComum(arquivos.get(trecho.arquivo).blob);
        quadro = await leitor.quadro(ponto);
      }
      desenhar(ctx, projeto, tempo, quadro, { anterior, figura: id => figuras.get(id) });
      const pronto = new VideoFrame(tela, { timestamp: Math.round(i * 1e6 / QPS), duration: Math.round(1e6 / QPS) });
      saida.codificador.encode(pronto, { keyFrame: i % (QPS * 2) === 0 });
      pronto.close();
      while (saida.codificador.encodeQueueSize > 6 && !saida.erro) await new Promise(certo => saida.codificador.addEventListener("dequeue", certo, { once: true }));
      progresso((i + 1) / quantos);
    }
    await saida.codificador.flush();
    if (saida.erro) throw saida.erro;
  } finally {
    leitor?.fechar();
    for (const { imagem } of figuras.values()) imagem.close();
    if (saida.codificador.state !== "closed") saida.codificador.close();
  }
  const video = { amostras: saida.amostras, ajuste: saida.ajuste, passo: 1000, escala: QPS * 1000, video: { L, A } };
  return montarMp4(som ? [video, som] : [video]);
}
