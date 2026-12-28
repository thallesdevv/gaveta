// Narração com as vozes do ElevenLabs, usando a conta da própria pessoa.
// A chave fica só neste navegador e vai direto daqui para o ElevenLabs.

const ENDERECO = "https://api.elevenlabs.io", GUARDADA = "chave-elevenlabs", MODELO = "eleven_multilingual_v2";

export const temChave = () => !!localStorage.getItem(GUARDADA);
export const esquecerChave = () => localStorage.removeItem(GUARDADA);

const MOTIVOS = {
  invalid_api_key: "O ElevenLabs não reconheceu essa chave. Copie de novo e cole aqui.",
  missing_permissions: "Falta uma permissão nessa chave. No ElevenLabs, libere Text to Speech e Voices.",
  quota_exceeded: "Os créditos do ElevenLabs acabaram ou não bastam para este texto. Encurte o texto ou espere o mês virar.",
  detected_unusual_activity: "O ElevenLabs bloqueou o uso grátis nesta rede. Desligue a VPN, se tiver, ou fale com o suporte deles.",
  voice_not_found: "Essa voz não existe mais na sua conta. Escolha outra.",
};

async function pedir(caminho, chave, corpo) {
  let resposta;
  try {
    resposta = await fetch(ENDERECO + caminho, {
      method: corpo ? "POST" : "GET",
      headers: { "xi-api-key": chave, ...(corpo && { "Content-Type": "application/json" }) },
      body: corpo && JSON.stringify(corpo),
    });
  } catch {
    throw new Error("Não deu para falar com o ElevenLabs. Confira a internet e tente de novo.");
  }
  if (resposta.ok) return resposta.json();
  const { detail } = await resposta.json().catch(() => ({})), motivo = detail?.status ?? detail?.code;
  throw new Error(MOTIVOS[motivo]
    ?? (resposta.status === 401 ? MOTIVOS.invalid_api_key
      : resposta.status === 402 || /free|paid|upgrade|subscription/i.test(detail?.message ?? "") ? "Essa voz só funciona no plano pago do ElevenLabs. Escolha outra ou crie uma sua em Voice Design."
        : resposta.status === 429 ? "O ElevenLabs está ocupado. Espere um pouco e tente de novo."
          : `O ElevenLabs não conseguiu atender (erro ${resposta.status}). Tente de novo.`));
}

const emPortugues = voz => voz.labels?.language === "pt" || (voz.verified_languages ?? []).some(l => l.language === "pt");

export async function buscarVozes(chave = localStorage.getItem(GUARDADA)) {
  const { voices } = await pedir("/v2/voices?page_size=100", chave);
  return voices.map(v => ({ id: v.voice_id, nome: v.name, genero: { female: "feminina", male: "masculina" }[v.labels?.gender], portugues: emPortugues(v) }))
    .sort((a, b) => b.portugues - a.portugues || a.nome.localeCompare(b.nome));
}

// Só guarda a chave depois que ela funcionou.
export async function ligarConta(chave) {
  const vozes = await buscarVozes(chave);
  localStorage.setItem(GUARDADA, chave);
  return vozes;
}

// O saldo pede uma permissão a mais, então pode faltar.
export const buscarSaldo = () => pedir("/v1/user/subscription", localStorage.getItem(GUARDADA))
  .then(s => ({ resta: Math.max(0, s.character_limit - s.character_count), total: s.character_limit, gratis: s.tier === "free" }), () => null);

// O ElevenLabs diz quando cada letra é falada. Aqui as letras viram palavras.
export function palavrasDasLetras({ characters, character_start_times_seconds: de, character_end_times_seconds: ate }) {
  const palavras = [];
  let nova = true;
  characters.forEach((letra, i) => {
    if (!letra.trim()) { nova = true; return; }
    if (nova && (/[\p{L}\p{N}]/u.test(letra) || !palavras.length || /["“'(¿¡[]/.test(letra))) palavras.push({ texto: "", de: de[i], ate: ate[i] });
    else if (nova) palavras.at(-1).texto += "\u00a0";
    nova = false;
    const palavra = palavras.at(-1);
    palavra.texto += letra;
    palavra.ate = ate[i];
  });
  return palavras;
}

export async function narrar(texto, voz) {
  const { audio_base64, alignment } = await pedir(`/v1/text-to-speech/${encodeURIComponent(voz.id)}/with-timestamps?output_format=mp3_44100_128`, localStorage.getItem(GUARDADA), { text: texto, model_id: MODELO });
  const som = Uint8Array.from(atob(audio_base64), c => c.charCodeAt(0));
  return { arquivo: new File([som], `Narração de ${voz.nome}.mp3`, { type: "audio/mpeg" }), palavras: alignment ? palavrasDasLetras(alignment) : [] };
}
