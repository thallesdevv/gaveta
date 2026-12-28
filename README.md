# Gaveta

Um lugar para escrever, organizar e planejar seus posts do LinkedIn, com editor
de vídeo. No computador, roda em Python puro, sem instalar mais nada.

**Use agora:** https://gaveta-lovat.vercel.app

<img src="tela.jpg" width="640" alt="Tela inicial do Gaveta, com as gavetas de ideias, rascunhos, agendados e publicados, em dados de exemplo">

## O que faz

- **Anotar ideias:** uma linha e Enter. Depois, um clique vira rascunho.
- **Escrever:** estruturas prontas para começar, contagem de caracteres,
  salvamento automático e dicas enquanto você digita.
- **Ver antes:** prévia do post com imagem ou vídeo e o corte do "…mais".
- **Organizar:** rascunhos, agendados e publicados em listas separadas.
- **Planejar:** calendário do mês, com um clique para marcar um post no dia.
- **Lembrar:** avisa quando chega a hora de publicar.
- **Publicar:** copia o texto, abre o LinkedIn e guia o envio do arquivo e do
  primeiro comentário.
- **Comparar:** você anota visualizações, reações e comentários, e a tela de
  resultados mostra o que funcionou melhor.
- **Reaproveitar:** duplica um post que deu certo.

## Editor de vídeo

<img src="editor.jpg" width="640" alt="Editor de vídeo com prévia, linha do tempo, textos e legendas, em dados de exemplo">

- **Gravar** a tela ou a câmera, ou abrir vídeos e imagens.
- **Cortar, dividir, juntar** e trocar a ordem na linha do tempo.
- **Tirar pausas:** acha os silêncios da fala e corta de uma vez.
- **Textos e legendas**, com estilos e entradas. As legendas podem vir de um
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
servidor e sem bibliotecas. Gerar o vídeo foi testado no Edge. Outros navegadores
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

- O Gaveta **não publica sozinho**. O LinkedIn só permite isso a aplicativos
  autorizados, então o envio final é seu.
- O lembrete só aparece com o Gaveta aberto no navegador.
- As legendas não são automáticas: você cola o texto e confere o tempo.
- Os vídeos em edição ficam só no navegador e não entram na cópia dos posts. Cada
  um pode ser baixado e aberto em outro computador. O vídeo pronto, depois de
  colocado no post, entra na cópia.

## Onde ficam os dados

Na pasta `dados/`, que não vai para o Git. O botão "Baixar cópia de
tudo" gera um ZIP com os posts e as mídias, e "Restaurar uma cópia" adiciona o
que estiver faltando, sem repetir nem apagar nada.

A cópia vale nas duas versões: dá para levar os posts do site para o computador
e do computador para o site.

## Como funciona

| Arquivo | Para que serve |
|---|---|
| [app.py](app.py) | Servidor local e API |
| [banco.py](banco.py) | Posts em SQLite |
| [pagina/](pagina) | A tela, sem frameworks |
| [pagina/filme.js](pagina/filme.js) | Leitura, desenho e geração dos vídeos |
| [pagina/estudio.js](pagina/estudio.js) | Tela do editor de vídeo |
| [vercel.json](vercel.json) | Publicação da versão online |
| [testes/](testes) | Testes do banco e da API |

O servidor só aceita conexões deste computador e recusa pedidos de outros sites.

## Testes

```bash
python -m unittest discover -s testes -t .
```
