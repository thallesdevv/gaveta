# Gaveta

Um lugar para escrever, organizar e agendar seus posts do LinkedIn. Roda só no
seu computador, em Python puro, sem instalar nada além do Python.

**Use agora:** https://gaveta-lovat.vercel.app

<img src="tela.jpg" width="640" alt="Calendário do Gaveta com posts publicados e agendados, em dados de exemplo">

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
| [vercel.json](vercel.json) | Publicação da versão online |
| [testes/](testes) | Testes do banco e da API |

O servidor só aceita conexões deste computador e recusa pedidos de outros sites.

## Testes

```bash
python -m unittest discover -s testes -t .
```
