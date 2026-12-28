# Gaveta

Um lugar para escrever, organizar e planejar seus posts, com editor de vídeo,
e publicar no LinkedIn, Instagram, Facebook, YouTube Shorts e TikTok. No computador, roda em Python puro, sem instalar mais nada.

**Use agora:** https://gaveta-lovat.vercel.app

<img src="tela.jpg" width="640" alt="Tela inicial do Gaveta, com as ideias, os rascunhos, os agendados e os publicados, em dados de exemplo">

## O que faz

- **Anotar ideias:** uma linha e Enter. Depois, um clique vira rascunho.
- **Escrever:** estruturas prontas para começar, contagem de caracteres,
  salvamento automático e dicas enquanto você digita.
- **Ver antes:** prévia do post com imagem ou vídeo e o corte do "…mais".
- **Organizar:** rascunhos, agendados e publicados em listas separadas.
- **Planejar:** calendário do mês, com um clique para marcar um post no dia.
- **Lembrar:** avisa quando chega a hora de publicar.
- **Publicar em cinco redes:** LinkedIn, Instagram, Facebook, YouTube Shorts e TikTok.
  Ajusta o texto para cada uma, avisa o que falta, copia, abre a rede e guia o envio
  do arquivo e, onde faz sentido, do primeiro comentário. Você marca onde já publicou.
- **Comparar:** você anota visualizações, reações e comentários, e a tela de
  resultados mostra o que funcionou melhor.
- **Tirar dúvidas:** um ajudante no canto da tela responde sobre o Gaveta e, se você
  quiser, lê em voz alta. As respostas são prontas, sem inteligência artificial.
  A voz é a do navegador e aparece no Edge e em outros que tenham uma voz natural.
- **Reaproveitar:** duplica um post que deu certo.

## Editor de vídeo

<img src="editor.jpg" width="640" alt="Editor de vídeo com prévia, linha do tempo, textos e legendas, em dados de exemplo">

- **Gravar** a tela, a câmera ou as duas juntas, com você em um canto que dá para
  mover, aumentar e esconder. Também abre vídeos e imagens.
- **Post que vira vídeo:** divide o texto do post em cenas, com as palavras
  acendendo no ritmo da leitura, e abre tudo pronto para ajustar.
- **Começar por um modelo:** mostrar projeto, dica rápida ou antes e depois.
- **Cortar, dividir, juntar** e trocar a ordem na linha do tempo.
- **Tirar pausas:** acha os silêncios da fala e corta de uma vez.
- **Legendas automáticas:** ouve a fala e escreve, com o tempo de cada palavra.
- **Zoom em um ponto, setas e contornos**, para mostrar o detalhe certo.
- **Esconder** um e-mail ou uma senha que apareceu na tela.
- **Editar para mim:** um botão corta as pausas, melhora a voz, cria as legendas e põe
  um título. Desfazer volta tudo de uma vez.
- **Narração:** uma voz do ElevenLabs lê o seu texto, e as legendas saem junto, no
  tempo certo. Cada pessoa usa a própria conta, e a chave fica só no navegador dela.
  Também dá para abrir um áudio pronto.
- **Melhorar a voz:** diminui o ruído de fundo e iguala o volume.
- **Capa:** escolhe um momento, põe um título e abre o vídeo com ele.
- **Textos e legendas**, com estilos e entradas. As legendas também podem vir de um
  texto colado, encaixado na fala, ou de um arquivo `.srt`. Elas acompanham os
  cortes e podem destacar palavra por palavra.
- **Logo ou foto** por cima do vídeo, e passagens entre os trechos.
- **Visuais prontos**, que mudam as cores e a letra do vídeo todo.
- **Formatos** vertical, quadrado, celular e deitado, com fundo desfocado ou liso.
- **Velocidade, zoom, volume e música.** A voz mantém o tom em qualquer velocidade,
  e a música abaixa quando alguém fala.
- **Desfazer** até 100 passos, com salvamento automático.
- **Gerar um MP4** e colocar direto no post.

Tudo acontece no navegador, com WebCodecs, sem enviar o vídeo para nenhum
servidor. A exceção é o texto da narração, que vai para o ElevenLabs quando você
usa essa função. Só a legenda automática usa bibliotecas, que ficam em
[pagina/voz](pagina/voz) com as licenças. No primeiro uso, ela baixa do Hugging Face
um modelo de voz de cerca de 80 MB, o Whisper Base. O som não sai do aparelho.

Gerar o vídeo foi testado no Edge. Outros navegadores
podem deixar editar, mas não gerar, e a página avisa quando isso acontece.

## Versão online

A mesma tela também roda na internet, sem o servidor em Python. Nela, o
[online.js](pagina/online.js) responde aos pedidos no lugar do servidor e guarda
tudo no navegador de cada pessoa. Nenhum post sai do aparelho.

Como os dados ficam no navegador, limpar os dados do site apaga os posts. O
Safari também pode apagar depois de uma semana sem visitas. Baixe uma cópia de
vez em quando.

## Como usar no computador

No Windows, dê dois cliques em `Gaveta.bat`. Ou, no terminal:

```bash
python app.py
```

Requer Python 3.10 ou mais recente. A página abre em http://127.0.0.1:8765.

## Limites

- O Gaveta **não publica sozinho**. As redes só permitem isso a aplicativos que elas
  autorizam, então o envio final é seu.
- Os limites de cada rede mudam sem aviso, então confira o que a própria rede mostra
  antes de publicar.
- O lembrete só aparece com o Gaveta aberto no navegador.
- A legenda automática erra nomes e palavras parecidas, então confira a lista
  antes de gerar. Em um aparelho com pouca memória, ela pode não abrir.
- Os vídeos em edição ficam só no navegador e não entram na cópia dos posts. Cada
  um pode ser baixado e aberto em outro computador. O vídeo pronto, depois de
  colocado no post, entra na cópia.

## Onde ficam os dados

Na pasta `dados/`, que não vai para o Git. O botão "Baixar cópia de
tudo" gera um ZIP com os posts e as mídias, e "Restaurar uma cópia" adiciona o
que estiver faltando, sem repetir nem apagar nada. O nome e o título da prévia só voltam
se os daqui estiverem vazios.

A cópia vale nas duas versões: dá para levar os posts do site para o computador
e do computador para o site.

## Como funciona

| Arquivo | Para que serve |
|---|---|
| [app.py](app.py) | Servidor local e API |
| [banco.py](banco.py) | Posts em SQLite |
| [pagina/](pagina) | A tela, sem frameworks |
| [pagina/404.html](pagina/404.html) | Página de erro da versão online |
| [pagina/ajudante.js](pagina/ajudante.js) | Boas-vindas e respostas do ajudante |
| [pagina/filme.js](pagina/filme.js) | Leitura, desenho e geração dos vídeos |
| [pagina/estudio.js](pagina/estudio.js) | Tela do editor de vídeo |
| [pagina/roteiro.js](pagina/roteiro.js) | Divide o texto do post em cenas |
| [pagina/redes.js](pagina/redes.js) | Texto e limites de cada rede |
| [pagina/voz/](pagina/voz) | Legenda automática |
| [vercel.json](vercel.json) | Publicação da versão online |
| [testes/](testes) | Testes do banco, da API, da cópia online, das cenas e das redes |

O servidor só aceita conexões deste computador e recusa pedidos de outros sites.

## Testes

Rodam sozinhos no GitHub a cada envio, em [testes.yml](.github/workflows/testes.yml).

```bash
python -m unittest discover -s testes -t .
node --test testes/online.test.mjs testes/roteiro.test.mjs testes/redes.test.mjs
```

O segundo testa a cópia da versão online, as cenas do vídeo e o texto de cada rede, e precisa do Node 22 ou mais recente.

## Se uma versão nova der problema

Na Vercel, abra o projeto, escolha uma publicação anterior e use "Instant Rollback".
O site volta em segundos, e os posts não mudam, porque ficam no navegador de cada
pessoa. Depois, desfaça a mudança com `git revert` e envie de novo.
