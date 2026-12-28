// Boas-vindas e ajudante. As respostas são prontas e ficam neste arquivo:
// a pergunta da pessoa não é enviada para lugar nenhum nem lida em voz alta.

"use strict";

(() => {
  const VOLTA = () => $("estudio").hidden;
  const IR = {
    videos: ["Abrir os vídeos", () => irPara("videos")],
    calendario: ["Abrir o calendário", () => irPara("calendario")],
    resultados: ["Abrir os resultados", () => irPara("resultados")],
    post: ["Escrever um post", () => $("novo").click()],
    perfil: ["Preencher meu nome", () => $("abrir-perfil").click()],
  };

  // Cada resposta: tela em que é sugerida, pergunta, palavras que ajudam a achar, resposta e botão.
  const RESPOSTAS = [
    ["inicio", "O que é o Gaveta?", "serve site sistema funciona faz para que redes", "É um lugar para guardar ideias, escrever posts para LinkedIn, Instagram, Facebook, YouTube Shorts e TikTok, editar os vídeos e planejar o mês. É grátis e não precisa de cadastro."],
    ["inicio", "Por onde eu começo?", "comecar inicio primeiro passo usar iniciar novo aprender tutorial escrever", "Escolha um modelo na tela inicial e troque os trechos entre colchetes. Se ainda não sabe o que escrever, anote uma ideia no menu e volte nela depois.", "post"],
    ["inicio", "Como guardo uma ideia?", "anotar ideia guardar lembrar salvar anotacao", "Escreva em \"Anotar uma ideia\", no menu, e aperte Enter. Quando quiser usar, abra a gaveta Ideias, no início, e clique nela. Ela vira um rascunho."],
    ["editor", "Como publico no LinkedIn?", "publicar postar linkedin enviar subir video", "Abra o post, clique em Publicar e escolha LinkedIn. Copie o texto, abra a rede pelo botão e baixe o arquivo, se houver. Depois de enviar lá, volte e clique em Já publiquei.", "post"],
    ["editor", "Como posto no Instagram?", "publicar postar instagram insta reels foto", "Abra o post, clique em Publicar e escolha Instagram. Ajuste o texto, copie, abra o Instagram e envie a imagem ou o vídeo. O post precisa ter um dos dois. Quem confirma o envio é você.", "post"],
    ["editor", "Como posto no Facebook?", "publicar postar facebook face", "Abra o post, clique em Publicar e escolha Facebook. Ajuste o texto, copie, abra o Facebook e anexe o arquivo, se houver. Quem confirma o envio é você.", "post"],
    ["editor", "Como posto no TikTok?", "publicar postar tiktok tik tok", "Abra o post, clique em Publicar e escolha TikTok. Ele precisa de um vídeo, de preferência vertical. Baixe o arquivo, abra o TikTok e cole o texto na descrição. Quem confirma o envio é você.", "post"],
    ["editor", "Como posto no YouTube Shorts?", "publicar postar youtube shorts short", "Abra o post, clique em Publicar e escolha YouTube Shorts. Ele precisa de um vídeo vertical ou quadrado, de até 3 minutos. Copie o título e a descrição, cada um no seu campo. Quem confirma o envio é você.", "post"],
    ["editor", "O Gaveta publica sozinho?", "publica posta automatico automaticamente direto sozinho nao envia publicou", "Não. Ele prepara o texto e o arquivo, abre a rede e mostra o passo a passo. Quem envia é você. O Gaveta não entra nas suas contas nem pede a sua senha.", "post"],
    ["editor", "Como faço a versão vertical do vídeo?", "vertical versao pe 9:16 deitado converter transformar adaptar reels shorts tiktok celular", "Abra o post, clique em Publicar e escolha a rede. Quando aparecer o botão Fazer vídeo vertical, clique nele. O original não muda. No editor, confira os textos, clique em Gerar vídeo e em Baixar MP4.", "post"],
    ["editor", "Como coloco imagem ou vídeo no post?", "imagem foto video anexar arquivo colocar midia adicionar post", "Com o post aberto, use Escolher arquivo. Valem PNG, JPG, GIF, WebP e MP4, de até 200 MB. Para montar um vídeo, use Criar vídeo."],
    ["editor", "Qual é o limite de texto?", "limite caracteres tamanho letras maximo texto post grande", "O post pode ter até 3.000 caracteres, o limite do LinkedIn, e a barra embaixo do texto mostra quanto você já usou. Ao publicar em outra rede, o contador mostra o limite dela. As primeiras linhas são as que mais aparecem, então comece pelo mais importante."],
    ["editor", "Onde coloco o link?", "link url endereco comentario primeiro site", "Você pode usar o campo Primeiro comentário. Na hora de publicar no LinkedIn, no Instagram ou no Facebook, o passo a passo tem um botão para copiá-lo. No Instagram, link em legenda não é clicável."],
    ["calendario", "Como agendo um post?", "agendar data marcar programar lembrete horario dia calendario avisar", "No post, preencha Lembrar em. No calendário, você também pode clicar em um dia. O Gaveta avisa na hora, mas só se estiver aberto, e quem publica é você.", "calendario"],
    ["resultados", "Como vejo meus resultados?", "resultado visualizacoes reacoes curtidas numeros desempenho metricas comentarios estatistica", "Abra um post publicado e anote as visualizações, as reações e os comentários que a rede mostra. A tela Resultados compara os posts.", "resultados"],
    ["inicio", "Onde meus posts ficam salvos?", "salvo salvar dados privacidade seguro nuvem servidor guardado seguranca onde ficam", () => ONLINE ? "Ficam só neste navegador, e ninguém mais vê. Se você limpar os dados do navegador, eles somem. Por isso, baixe uma cópia de vez em quando." : "Ficam na pasta dados, neste computador. Nada vai para a internet."],
    ["inicio", "Como faço uma cópia de segurança?", "copia backup baixar restaurar exportar importar recuperar perdi perder sumiu sumiram apagou outro computador passar levar", "No fim do menu, clique em Baixar cópia. Para trazer de volta, use Restaurar cópia, que não apaga nada. Os vídeos em edição têm uma cópia à parte, no botão Baixar de cada um."],
    ["inicio", "Como mudo meu nome?", "nome perfil titulo profissional trocar mudar foto", "Clique no seu nome, no fim do menu. Ele aparece na saudação e na prévia do post.", "perfil"],
    ["inicio", "Preciso pagar ou me cadastrar?", "gratis graca pago pagar preco custa cadastro conta login senha gratuito", "Não. O Gaveta é grátis e não tem conta nem senha."],
    ["inicio", "Funciona no celular?", "celular telefone android iphone aplicativo app mobile", "Os posts funcionam no celular. Para editar e gerar vídeo, prefira o computador, no Edge ou no Chrome. O celular não deixa uma página gravar a tela."],
    ["videos", "Como faço um vídeo?", "criar video fazer montar comecar edicao editar editor gravar", "Em Vídeos, clique em Novo vídeo. Você pode gravar na hora, abrir um arquivo ou usar um modelo pronto e só colocar os seus vídeos nos espaços.", "videos"],
    ["videos", "Como gravo a tela com a minha câmera?", "gravar tela camera rosto canto webcam bolinha gravacao microfone", "No editor, use Tela com câmera e aceite as permissões. Depois, clique na sua imagem para mover, aumentar, deixar em tela cheia ou esconder.", "videos"],
    ["editor", "Como transformo um post em vídeo?", "transformar texto post virar video automatico sozinho cenas sem gravar camera pronto", "Escreva o post e clique em Transformar o texto em vídeo. Escolha o visual e as cenas, e o vídeo abre no editor, pronto para ajustar e gerar."],
    ["estudio", "Como corto um pedaço do vídeo?", "cortar dividir pedaco trecho aparar remover apagar parte", "Leve a agulha até o ponto e clique em Dividir. Escolha a parte que sobrou e clique em Excluir. Também dá para puxar as pontas do trecho. Se errar, use Desfazer."],
    ["estudio", "Como coloco legendas?", "legenda automatica transcrever fala escrever subtitulo texto falado srt", "Clique em Legendas e em Criar automaticamente. Na primeira vez, baixa cerca de 80 MB. Confira a lista depois, porque nomes e palavras parecidas podem sair errados."],
    ["estudio", "Como melhoro o som da voz?", "som audio voz ruido barulho baixo volume chiado melhorar microfone tirar chiado", "Clique em Melhorar a voz e escolha a força. Comece pela Média e ouça no vídeo. Para cortar os silêncios, use Tirar pausas."],
    ["estudio", "Como dou zoom ou aponto algo?", "zoom aproximar seta circulo contorno destacar apontar mostrar detalhe", "Use Zoom, Seta ou Contorno. Arraste na imagem para o ponto certo e ajuste o tempo na linha de baixo."],
    ["estudio", "Como escondo uma senha ou um e-mail?", "esconder senha email tapar borrar desfocar ocultar privado censurar dados", "Clique em Esconder e arraste até cobrir o texto. Para senhas e documentos, escolha Cor lisa. Assista ao vídeo todo antes de publicar."],
    ["estudio", "O Gaveta faz os cortes sozinho?", "sozinho automatico automatica automaticamente magica botao mim ia video editar", "Sim. Coloque o vídeo e clique em Editar para mim. Ele corta as pausas, melhora a voz, cria as legendas e põe um título. Se não gostar, Desfazer volta tudo de uma vez."],
    ["estudio", "Como coloco uma narração?", "narracao narrar voz falar ler texto elevenlabs locucao locutor chave api conta ia vozes", "Clique em Narração e ligue a sua conta do ElevenLabs, que tem plano grátis. Depois, escreva o texto, escolha a voz e coloque no vídeo. As legendas saem junto. Se já tiver o áudio pronto, use Já tenho o áudio."],
    ["estudio", "Como coloco música?", "musica trilha som fundo cancao audio", "Clique em Música e escolha um arquivo do seu computador. Ela abaixa quando alguém fala. Use só músicas que você tem permissão para usar."],
    ["estudio", "Como faço uma capa?", "capa miniatura thumbnail imagem inicio primeira", "Clique em Capa do vídeo, escolha um momento e escreva um título. Ela pode abrir o vídeo ou ser baixada como imagem."],
    ["estudio", "Qual formato eu escolho?", "formato vertical quadrado deitado tamanho proporcao dimensao tela", "O Vertical 4:5 ocupa bastante espaço no celular. Para gravação de tela com letras pequenas, o Deitado 16:9 costuma ficar mais legível. Para trocar, clique fora dos trechos."],
    ["estudio", "Como termino o vídeo?", "gerar terminar exportar baixar mp4 finalizar pronto salvar acabar renderizar", "Clique em Gerar vídeo e deixe a aba aberta. No final, use Usar no post ou Baixar MP4. A edição continua salva para você mudar depois."],
    ["estudio", "O vídeo não gera. O que eu faço?", "erro travou nao gera problema falha bug lento trava funciona demora", "Abra o Gaveta no Edge ou no Chrome do computador e feche outras abas pesadas. Vídeos podem ter até 15 minutos. Se aparecer um aviso, ele diz o que falta."],
  ].map(([tela, pergunta, palavras, resposta, ir]) => ({ tela, pergunta, palavras, resposta, ir }));

  /* Procura */

  const VAZIAS = new Set("a o e as os um uma de do da dos das no na nos nas em por para pra pro com sem que qual quais como onde quando quem eu me meu meus minha minhas voce seu sua se ou ao aos isso esse essa este esta ele ela tem ter ser foi sao vou vai posso pode quero queria consigo da pra faco fazer faz colocar coloco ponho boto gostaria saber sobre favor oi ola aqui post posts".split(" "));
  const simples = texto => texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/e-mail/g, "email");
  // Guarda só o começo da palavra: "agendar", "agendo" e "agendado" viram a mesma coisa.
  const raizes = texto => [...new Set((simples(texto).match(/[a-z0-9]+/g) ?? []).filter(p => p.length > 1 && !VAZIAS.has(p)).map(p => p.slice(0, 5)))];

  function parecidas(a, b) {
    if (a === b) return 1;
    if (a.length < 4 || b.length < 4) return 0;
    // Aceita uma letra trocada, sobrando, faltando ou fora de ordem.
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (!i) return 0;
    const restos = [[a.slice(i + 1), b.slice(i + 1)], [a.slice(i), b.slice(i + 1)], [a.slice(i + 1), b.slice(i)], [a[i + 1] === b[i] && a[i] === b[i + 1] ? a.slice(i + 2) : null, b.slice(i + 2)]];
    return restos.some(([x, y]) => x !== null && (x === y || a.length === 5 && b.length === 5 && x && y && (x.startsWith(y) || y.startsWith(x)) && Math.abs(x.length - y.length) < 2)) ? .7 : 0;
  }

  const indice = RESPOSTAS.map(r => ({ r, titulo: raizes(r.pergunta), todas: [...new Set([...raizes(r.pergunta), ...raizes(r.palavras)])] }));
  // Palavra que aparece em muitas respostas ajuda menos a escolher.
  const peso = raiz => Math.log(1 + indice.length / (1 + indice.filter(i => i.todas.includes(raiz)).length));

  // "Post" está em quase tudo: sozinho não acha nada, só desempata.
  const dePost = /\bposts?\b/i;
  function procurar(pergunta) {
    const buscadas = raizes(pergunta);
    // "O que é isso aqui?" não tem nenhuma palavra para procurar.
    if (!buscadas.length && /\bo que e\b|\bpra que\b|\bpara que\b/.test(simples(pergunta))) return [{ r: RESPOSTAS[0], nota: 9 }];
    return indice.map(({ r, titulo, todas }) => {
      let nota = 0, noTitulo = 0;
      for (const raiz of buscadas) {
        const melhor = todas.reduce((m, outra) => { const n = parecidas(raiz, outra); return n > m.n ? { n, outra } : m; }, { n: 0 });
        if (titulo.includes(melhor.outra)) noTitulo++;
        if (melhor.n) nota += melhor.n * peso(melhor.outra) * (titulo.includes(melhor.outra) ? 1.35 : 1);
      }
      // No empate, ganha a pergunta que tem menos assunto sobrando.
      return { r, nota: nota && nota + noTitulo / (titulo.length || 1) / 2 + (dePost.test(pergunta) && dePost.test(r.pergunta) ? .5 : 0) };
    }).filter(i => i.nota > 1).sort((a, b) => b.nota - a.nota);
  }

  /* Voz do próprio navegador */

  const fala = window.speechSynthesis;
  const temVoz = () => !!vozBoa();
  // Só usa vozes que soam bem. As antigas do Windows e do Linux são robóticas:
  // sem outra opção, os botões de ouvir não aparecem.
  function vozBoa() {
    const robotica = v => /espeak/i.test(v.name + v.voiceURI) || v.localService && /^microsoft/i.test(v.name) && !/natural/i.test(v.name);
    const nota = v => (/pt[-_]br/i.test(v.lang) ? 8 : 0) + (/thalita/i.test(v.name) ? 4 : /francisca/i.test(v.name) ? 3 : /natural/i.test(v.name) ? 2 : /google|premium|enhanced|aprimorada/i.test(v.name) ? 1 : 0);
    return fala?.getVoices().filter(v => /^pt/i.test(v.lang) && !robotica(v)).sort((a, b) => nota(b) - nota(a))[0];
  }
  let vez = 0;
  function calar() {
    vez++;
    fala?.cancel();
    document.body.classList.remove("falando");
  }
  // Fala uma frase por vez e avisa qual é, para a tela acompanhar.
  function falar(frases, aoMudar = () => {}) {
    calar();
    const minha = vez, voz = vozBoa();
    if (!voz) return;
    document.body.classList.add("falando");
    const proxima = i => {
      if (minha !== vez) return;
      if (i === frases.length) { document.body.classList.remove("falando"); return aoMudar(-1); }
      const trecho = Object.assign(new SpeechSynthesisUtterance(frases[i]), { voice: voz, lang: voz.lang, rate: 1 });
      trecho.onend = () => proxima(i + 1);
      trecho.onerror = () => { if (minha === vez) { calar(); aoMudar(-1); } };
      // Sem guardar, alguns navegadores descartam a fala antes do fim.
      falar.atual = trecho;
      aoMudar(i);
      fala.speak(trecho);
    };
    proxima(0);
  }
  const mostrarVoz = () => { for (const id of ["vindas-ouvir", "ajudante-voz"]) $(id).hidden = !temVoz(); };
  fala?.addEventListener?.("voiceschanged", mostrarVoz);

  /* Boas-vindas */

  const passos = [...$("vindas-passos").children];
  const marcar = i => {
    passos.forEach((passo, n) => passo.classList.toggle("agora", n === i - 1));
    $("vindas-ouvir").lastChild.textContent = i < 0 ? "Ouvir" : "Parar";
  };
  window.receber = () => { mostrarVoz(); marcar(-1); $("vindas").showModal(); $("vindas-comecar").focus(); };
  $("vindas-ouvir").onclick = () => {
    if (document.body.classList.contains("falando")) { calar(); return marcar(-1); }
    falar(["Boas-vindas ao Gaveta. Aqui você planeja e escreve seus posts e publica nas suas redes, com um passo a passo.", ...passos.map(p => p.textContent.replace(/\s+/g, " ")), "Se tiver alguma dúvida, é só clicar em Ajuda."], marcar);
  };
  $("vindas-comecar").onclick = () => $("vindas").close();
  $("vindas").onclose = () => { calar(); localStorage.setItem("conheceu", "1"); };

  /* Ajudante */

  const conversa = $("conversa");
  let lendo = localStorage.getItem("ler-respostas") === "1";

  function balao(texto, quem) {
    const novo = document.createElement("div");
    novo.className = `balao ${quem}`;
    novo.append(Object.assign(document.createElement("p"), { textContent: texto }));
    conversa.append(novo);
    return novo;
  }
  const opcao = (texto, acao) => Object.assign(document.createElement("button"), { type: "button", textContent: texto, onclick: acao });
  function sugerir(lista) {
    conversa.querySelector(".sugestoes")?.remove();
    const caixa = Object.assign(document.createElement("div"), { className: "sugestoes" });
    caixa.append(...lista.map(r => opcao(r.pergunta, () => perguntar(r.pergunta, r))));
    conversa.append(caixa);
  }
  function telaAtual() {
    if (!VOLTA()) return "estudio";
    return ["editor", "videos", "calendario", "resultados"].find(id => !$(id).hidden) ?? "inicio";
  }

  function perguntar(pergunta, certa) {
    conversa.querySelector(".sugestoes")?.remove();
    const minha = balao(pergunta, "pessoa"), achadas = certa ? [] : procurar(pergunta), r = certa ?? achadas[0]?.r;
    if (!r) {
      balao("Não achei uma resposta para isso. Tente com outras palavras ou escolha uma destas.", "gaveta");
      sugerir(RESPOSTAS.filter(x => x.tela === telaAtual()).slice(0, 4));
    } else {
      const texto = typeof r.resposta === "function" ? r.resposta() : r.resposta, dele = balao(texto, "gaveta");
      // Se a dúvida foi escrita, mostra qual pergunta foi entendida.
      if (!certa) dele.prepend(Object.assign(document.createElement("strong"), { textContent: r.pergunta }));
      if (r.ir && VOLTA()) {
        const [nome, acao] = IR[r.ir];
        dele.append(opcao(nome, () => { if (innerWidth < 700 || r.ir === "perfil") fechar(); acao(); }));
      }
      if (lendo) falar([texto]);
      const outras = achadas.slice(1, 3).filter(i => i.nota > achadas[0].nota * .55).map(i => i.r);
      if (outras.length) sugerir(outras);
    }
    conversa.scrollTop = minha.offsetTop - 12;
    if (certa) (innerWidth >= 700 ? $("duvida") : conversa).focus({ preventScroll: true });
  }

  function abrirAjudante() {
    mostrarVoz();
    $("ajudante").hidden = false;
    $("chamar").ariaExpanded = "true";
    if (!conversa.children.length) balao("Como podemos ajudar?", "gaveta");
    const daqui = RESPOSTAS.filter(r => r.tela === telaAtual()), resto = RESPOSTAS.filter(r => r.tela === "inicio" && !daqui.includes(r));
    sugerir([...daqui, ...resto].slice(0, 5));
    conversa.scrollTop = conversa.scrollHeight;
    // No celular, o campo abriria o teclado por cima das respostas.
    $(innerWidth >= 700 ? "duvida" : "ajudante-fechar").focus();
  }
  function fechar() {
    calar();
    const dentro = $("ajudante").contains(document.activeElement);
    $("ajudante").hidden = true;
    $("chamar").ariaExpanded = "false";
    if (dentro) (VOLTA() ? $("chamar") : $("estudio-ajuda")).focus();
  }
  const alternar = () => $("ajudante").hidden ? abrirAjudante() : fechar();
  const mostrarLendo = () => { $("ajudante-voz").ariaPressed = String(lendo); };

  $("chamar").onclick = $("estudio-ajuda").onclick = alternar;
  $("ajuda-menu").onclick = () => { fecharMenu(); abrirAjudante(); };
  $("ajudante-fechar").onclick = fechar;
  $("rever").onclick = () => { fechar(); receber(); };
  $("ajudante-voz").onclick = () => {
    lendo = !lendo;
    localStorage.setItem("ler-respostas", lendo ? "1" : "0");
    mostrarLendo();
    const ultima = [...conversa.querySelectorAll(".gaveta p")].at(-1)?.textContent;
    if (lendo && ultima) falar([ultima]); else calar();
  };
  mostrarLendo();
  $("form-duvida").onsubmit = evento => {
    evento.preventDefault();
    const pergunta = $("duvida").value.trim();
    $("duvida").value = "";
    if (pergunta) perguntar(pergunta);
  };
  $("ajudante").onkeydown = evento => { evento.stopPropagation(); if (evento.key === "Escape") fechar(); };
  addEventListener("pagehide", calar);
  window.procurarAjuda = pergunta => procurar(pergunta).slice(0, 3).map(i => i.r.pergunta);
})();
