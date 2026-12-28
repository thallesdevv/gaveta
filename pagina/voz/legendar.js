// Transcreve a fala em outra linha de execução, para a tela não travar.
// O som fica no aparelho: da internet vem só o modelo, uma vez.

import { env, pipeline } from "/voz/transformers.min.js";

const MODELO = "onnx-community/whisper-base_timestamped", VERSAO = "608c49e61301901684bc36cac8f74b95ff6b5a8e";

env.allowLocalModels = false;
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = { mjs: "/voz/ort.mjs", wasm: "/voz/ort.wasm" };

let motor;
function abrir() {
  const partes = new Map();
  return motor ??= pipeline("automatic-speech-recognition", MODELO, {
    dtype: "q8", device: "wasm", revision: VERSAO,
    progress_callback({ status, file, loaded, total }) {
      if (status !== "progress" || !total) return;
      partes.set(file, loaded);
      postMessage({ baixou: [...partes.values()].reduce((a, b) => a + b, 0) });
    },
  });
}

// Recebe pedaços de fala de até meio minuto, cada um com o segundo em que começa.
onmessage = async ({ data: pedacos }) => {
  try {
    const transcrever = await abrir(), palavras = [];
    for (const [i, { de, som }] of pedacos.entries()) {
      postMessage({ feito: i / pedacos.length });
      const { chunks } = await transcrever(som, { language: "portuguese", task: "transcribe", return_timestamps: "word" });
      const fim = som.length / 16000;
      for (const { text, timestamp: [a, b] } of chunks) {
        if (/[\p{L}\p{N}]/u.test(text)) palavras.push({ texto: text.trim(), de: de + Math.min(a ?? 0, fim), ate: de + Math.min(b ?? fim, fim) });
      }
    }
    postMessage({ palavras });
  } catch (erro) {
    postMessage({ erro: String(erro?.message ?? erro) });
  }
};
