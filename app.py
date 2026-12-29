"""Gaveta: escreva, organize e agende seus posts do LinkedIn.

    python app.py

Abre em http://127.0.0.1:8765, só neste computador.
"""

import argparse
import json
import re
import shutil
import sqlite3
import sys
import tempfile
import threading
import uuid
import webbrowser
import zipfile
import zlib
from datetime import date
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import IO, Any
from urllib.parse import unquote, urlsplit

from banco import Banco, NaoEncontrado

RAIZ = Path(__file__).parent
PAGINA = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/estilo.css": ("estilo.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/ajudante.js": ("ajudante.js", "text/javascript; charset=utf-8"),
    "/roteiro.js": ("roteiro.js", "text/javascript; charset=utf-8"),
    "/narracao.js": ("narracao.js", "text/javascript; charset=utf-8"),
    "/filme.js": ("filme.js", "text/javascript; charset=utf-8"),
    "/estudio.js": ("estudio.js", "text/javascript; charset=utf-8"),
    "/redes.js": ("redes.js", "text/javascript; charset=utf-8"),
    "/estudio.css": ("estudio.css", "text/css; charset=utf-8"),
    "/voz/legendar.js": ("voz/legendar.js", "text/javascript; charset=utf-8"),
    "/voz/transformers.min.js": ("voz/transformers.min.js", "text/javascript; charset=utf-8"),
    "/voz/ort.mjs": ("voz/ort.mjs", "text/javascript; charset=utf-8"),
    "/voz/ort.wasm": ("voz/ort.wasm", "application/wasm"),
}
# Só formatos que o navegador mostra sem executar nada.
MIDIAS = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
}
# Cabem o texto, o comentário e os textos de cada rede, mesmo só com emojis.
LIMITE_JSON = 400_000
LIMITE_MIDIA = 200 * 1024 * 1024
LIMITE_TEXTOS = 100 * 1024 * 1024
LIMITE_COPIA = 4 * 1024**3 - 1


def _crc32(arquivo: Path) -> int:
    """A mesma soma de verificação que o ZIP guarda de cada arquivo."""
    soma = 0
    with arquivo.open("rb") as entrada:
        while parte := entrada.read(1 << 20):
            soma = zlib.crc32(parte, soma)
    return soma


class Erro(Exception):
    """Erro com o código HTTP que deve ser devolvido."""

    def __init__(self, codigo: HTTPStatus, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo


class Servidor(ThreadingHTTPServer):
    """Servidor local com o banco e a pasta de mídias."""

    daemon_threads = True
    # No Windows, evita que duas cópias dividam a mesma porta.
    allow_reuse_address = sys.platform != "win32"

    def __init__(self, porta: int, dados: Path) -> None:
        super().__init__(("127.0.0.1", porta), Pedido)
        self.banco = Banco(dados / "gaveta.db")
        self.midias = dados / "midias"
        self.midias.mkdir(exist_ok=True)


class Pedido(BaseHTTPRequestHandler):
    """Responde à página e à API."""

    server: Servidor

    def do_GET(self) -> None:
        self._atender()

    do_POST = do_PATCH = do_PUT = do_DELETE = do_GET

    def log_message(self, *_: Any) -> None:
        """Não enche o terminal com um registro por pedido."""

    def _atender(self) -> None:
        try:
            self._conferir_origem()
            self._rotear(urlsplit(self.path).path)
        except Erro as erro:
            self._json({"erro": str(erro)}, erro.codigo)
        except NaoEncontrado as erro:
            self._json({"erro": str(erro)}, HTTPStatus.NOT_FOUND)
        except ValueError as erro:
            self._json({"erro": str(erro)}, HTTPStatus.BAD_REQUEST)
        except ConnectionError:
            self.close_connection = True  # A página foi fechada no meio do pedido.
        except (sqlite3.Error, OSError) as erro:
            print(f"Erro ao guardar os dados: {erro}", file=sys.stderr)
            self.close_connection = True
            mensagem = "o computador não conseguiu ler ou guardar os dados. Veja se há espaço no disco"
            self._json({"erro": mensagem}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def _conferir_origem(self) -> None:
        """Impede que outros sites leiam ou alterem os posts."""
        porta = self.server.server_port
        if self.headers.get("Host") not in (f"127.0.0.1:{porta}", f"localhost:{porta}"):
            raise Erro(HTTPStatus.FORBIDDEN, "endereço não permitido")
        # Um site de fora não consegue mandar este cabeçalho sem autorização.
        if self.command != "GET" and self.headers.get("X-Gaveta") != "1":
            raise Erro(HTTPStatus.FORBIDDEN, "origem não permitida")

    def _rotear(self, caminho: str) -> None:
        banco, metodo = self.server.banco, self.command
        if metodo == "GET" and caminho in PAGINA:
            arquivo, tipo = PAGINA[caminho]
            return self._enviar((RAIZ / "pagina" / arquivo).read_bytes(), tipo)
        if caminho == "/api/posts":
            if metodo == "GET":
                return self._json(banco.listar())
            if metodo == "POST":
                post = banco.criar(self._ler_json().get("texto", ""))
                return self._json(post, HTTPStatus.CREATED)
        if caminho == "/api/perfil":
            if metodo == "GET":
                return self._json(banco.perfil())
            if metodo == "PATCH":
                return self._json(banco.alterar_perfil(self._ler_json()))
        if caminho == "/api/copia":
            if metodo == "GET":
                return self._enviar_copia()
            if metodo == "POST":
                return self._restaurar_copia()
        if caminho == "/api/ideias":
            if metodo == "GET":
                return self._json(banco.ideias())
            if metodo == "POST":
                ideia = banco.criar_ideia(self._ler_json().get("texto"))
                return self._json(ideia, HTTPStatus.CREATED)
        if achado := re.fullmatch(r"/api/ideias/(\d{1,15})", caminho):
            if metodo == "DELETE":
                banco.excluir_ideia(int(achado[1]))
                return self._json({})
        if achado := re.fullmatch(r"/api/ideias/(\d{1,15})/escrever", caminho):
            if metodo == "POST":
                post = banco.escrever_ideia(int(achado[1]))
                return self._json(post, HTTPStatus.CREATED)
        if achado := re.fullmatch(r"/api/posts/(\d{1,15})/duplicar", caminho):
            if metodo == "POST":
                post = banco.duplicar(int(achado[1]))
                return self._json(post, HTTPStatus.CREATED)
        if achado := re.fullmatch(r"/api/posts/(\d{1,15})", caminho):
            id_ = int(achado[1])
            if metodo == "PATCH":
                return self._json(banco.alterar(id_, self._ler_json()))
            if metodo == "DELETE":
                post = banco.obter(id_)
                banco.excluir(id_)
                self._apagar_midia(post)
                return self._json({})
        if achado := re.fullmatch(r"/api/posts/(\d{1,15})/midia", caminho):
            id_ = int(achado[1])
            if metodo == "GET":
                return self._enviar_midia(id_)
            if metodo == "PUT":
                return self._receber_midia(id_)
            if metodo == "DELETE":
                post = banco.obter(id_)
                novo = banco.definir_midia(id_, None, None, None)
                self._apagar_midia(post)
                return self._json(novo)
        raise Erro(HTTPStatus.NOT_FOUND, "não encontrado")

    def _tamanho(self, limite: int) -> int:
        try:
            tamanho = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Erro(HTTPStatus.LENGTH_REQUIRED, "falta o tamanho") from None
        if not 0 <= tamanho <= limite:
            self.close_connection = True
            raise Erro(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "arquivo grande demais")
        return tamanho

    def _ler_json(self) -> dict[str, Any]:
        try:
            dados = json.loads(self.rfile.read(self._tamanho(LIMITE_JSON)))
        except ValueError:
            raise ValueError("JSON inválido") from None
        if not isinstance(dados, dict):
            raise ValueError("esperava um objeto JSON")
        return dados

    def _receber(self, destino: IO[bytes], limite: int) -> None:
        falta = self._tamanho(limite)
        while falta:
            parte = self.rfile.read(min(falta, 1 << 20))
            if not parte:
                raise ValueError("o envio foi interrompido")
            destino.write(parte)
            falta -= len(parte)

    def _receber_midia(self, id_: int) -> None:
        anterior = self.server.banco.obter(id_)
        tipo = self.headers.get("Content-Type", "")
        if tipo not in MIDIAS:
            raise ValueError("use uma imagem (PNG, JPG, GIF, WebP) ou um vídeo MP4")
        nome = unquote(self.headers.get("X-Nome", "")).strip()[:200] or "arquivo"
        destino = self.server.midias / f"{uuid.uuid4().hex}{MIDIAS[tipo]}"
        try:
            with destino.open("wb") as arquivo:
                self._receber(arquivo, LIMITE_MIDIA)
            post = self.server.banco.definir_midia(id_, destino.name, nome, tipo)
        except BaseException:
            destino.unlink(missing_ok=True)
            raise
        self._apagar_midia(anterior)
        self._json(post)

    def _enviar_midia(self, id_: int) -> None:
        post = self.server.banco.obter(id_)
        arquivo = self.server.midias / (post["midia_arquivo"] or "")
        if not post["midia_arquivo"] or not arquivo.is_file():
            raise Erro(HTTPStatus.NOT_FOUND, "este post não tem mídia")
        tamanho = arquivo.stat().st_size
        inicio, fim, codigo, extras = 0, tamanho - 1, HTTPStatus.OK, {"Accept-Ranges": "bytes"}
        # Para avançar um vídeo, o navegador pede só um pedaço dele.
        pedaco = re.fullmatch(r"bytes=(\d{1,15})-(\d{0,15})", self.headers.get("Range", ""))
        if pedaco and int(pedaco[1]) < tamanho:
            inicio = int(pedaco[1])
            fim = min(int(pedaco[2] or fim), fim)
            if fim >= inicio:
                codigo = HTTPStatus.PARTIAL_CONTENT
                extras["Content-Range"] = f"bytes {inicio}-{fim}/{tamanho}"
            else:
                inicio, fim = 0, tamanho - 1
        with arquivo.open("rb") as entrada:
            entrada.seek(inicio)
            falta = fim - inicio + 1
            self._cabecalhos(post["midia_tipo"], falta, codigo, extras)
            try:
                while falta and (parte := entrada.read(min(falta, 1 << 20))):
                    self.wfile.write(parte)
                    falta -= len(parte)
            except ConnectionError:
                pass  # O navegador já tinha o que queria.

    def _enviar_copia(self) -> None:
        """Manda um ZIP com os textos e as mídias, igual ao da versão online."""
        banco = self.server.banco
        posts = banco.listar()[::-1]
        dados = {"posts": posts, "ideias": banco.ideias()[::-1], "perfil": banco.perfil()}
        with tempfile.TemporaryDirectory() as pasta:
            pacote = Path(pasta) / "copia.zip"
            with zipfile.ZipFile(pacote, "w") as zip_:
                zip_.writestr("gaveta.json", json.dumps(dados, ensure_ascii=False, indent=2))
                for post in posts:
                    midia = self.server.midias / (post["midia_arquivo"] or "")
                    if midia.is_file():
                        zip_.write(midia, f"midias/{midia.name}")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(pacote.stat().st_size))
            nome = f"gaveta-{date.today()}.zip"
            self.send_header("Content-Disposition", f'attachment; filename="{nome}"')
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with pacote.open("rb") as arquivo:
                try:
                    shutil.copyfileobj(arquivo, self.wfile)
                except ConnectionError:
                    pass  # A pessoa cancelou o download.

    def _restaurar_copia(self) -> None:
        """Lê o ZIP de uma cópia e adiciona o que ainda não existe aqui."""
        criados: list[Path] = []
        with tempfile.TemporaryFile() as pacote:
            self._receber(pacote, LIMITE_COPIA)
            try:
                with zipfile.ZipFile(pacote) as zip_:
                    if zip_.getinfo("gaveta.json").file_size > LIMITE_TEXTOS:
                        raise ValueError("a cópia é grande demais")
                    copia = json.loads(zip_.read("gaveta.json"))

                    nomes = set(zip_.namelist())

                    def achar(post: dict[str, Any]) -> zipfile.ZipInfo | None:
                        origem = f"midias/{post.get('midia_arquivo')}"
                        tipo = post.get("midia_tipo")
                        if not isinstance(tipo, str) or tipo not in MIDIAS:
                            return None
                        return zip_.getinfo(origem) if origem in nomes else None

                    def ja_tem(post: dict[str, Any], daqui: str | None) -> bool:
                        origem = achar(post)
                        if origem is None:
                            return True  # A cópia não tem mídia para trazer.
                        arquivo = self.server.midias / (daqui or "")
                        return (
                            arquivo.is_file()
                            and arquivo.stat().st_size == origem.file_size
                            and _crc32(arquivo) == origem.CRC
                        )

                    def guardar(post: dict[str, Any]) -> str | None:
                        origem = achar(post)
                        if origem is None:
                            return None
                        if origem.file_size > LIMITE_MIDIA:
                            raise ValueError("a cópia tem um arquivo grande demais")
                        # O nome do arquivo é sempre novo, nunca o que veio no ZIP.
                        destino = self.server.midias / f"{uuid.uuid4().hex}{MIDIAS[post['midia_tipo']]}"
                        criados.append(destino)
                        with zip_.open(origem) as entrada, destino.open("wb") as saida:
                            shutil.copyfileobj(entrada, saida)
                        return destino.name

                    if not isinstance(copia, dict):
                        raise ValueError("a cópia está incompleta")
                    novos = self.server.banco.restaurar(copia, guardar, ja_tem)
            except BaseException as erro:
                for arquivo in criados:
                    arquivo.unlink(missing_ok=True)
                estragado = (zipfile.BadZipFile, KeyError, json.JSONDecodeError)
                if isinstance(erro, estragado):
                    raise ValueError("este arquivo não é uma cópia do Gaveta") from None
                raise
        self._json(novos)

    def _apagar_midia(self, post: dict[str, Any]) -> None:
        if post["midia_arquivo"]:
            try:
                (self.server.midias / post["midia_arquivo"]).unlink(missing_ok=True)
            except PermissionError:
                pass  # Ainda aberto em outra janela: sobra só o arquivo.

    def _json(self, dados: Any, codigo: HTTPStatus = HTTPStatus.OK) -> None:
        corpo = json.dumps(dados, ensure_ascii=False).encode()
        self._enviar(corpo, "application/json; charset=utf-8", codigo)

    def _enviar(
        self, corpo: bytes, tipo: str, codigo: HTTPStatus = HTTPStatus.OK
    ) -> None:
        self._cabecalhos(tipo, len(corpo), codigo)
        try:
            self.wfile.write(corpo)
        except ConnectionError:
            pass  # A pessoa fechou a página antes do fim.

    def _cabecalhos(
        self, tipo: str, tamanho: int, codigo: HTTPStatus, extras: dict[str, str] | None = None
    ) -> None:
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(tamanho))
        for nome, valor in (extras or {}).items():
            self.send_header(nome, valor)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
            "script-src 'self' 'wasm-unsafe-eval'; "
            "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co "
            "https://api.elevenlabs.io; "
            "frame-ancestors 'none'",
        )
        # Isolada, a página pode usar vários núcleos na legenda automática.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.end_headers()


def main() -> None:
    leitor = argparse.ArgumentParser(description="Gaveta: seus posts do LinkedIn")
    leitor.add_argument("--porta", type=int, default=8765)
    leitor.add_argument("--dados", type=Path, default=RAIZ / "dados")
    leitor.add_argument("--sem-navegador", action="store_true")
    opcoes = leitor.parse_args()
    endereco = f"http://127.0.0.1:{opcoes.porta}"
    try:
        servidor = Servidor(opcoes.porta, opcoes.dados)
    except OSError:
        sys.exit(f"A porta {opcoes.porta} está ocupada. O Gaveta já está aberto? {endereco}")
    print(f"Gaveta aberto em {endereco}\nPara fechar, aperte Ctrl+C.", flush=True)
    if not opcoes.sem_navegador:
        threading.Timer(0.3, webbrowser.open, (endereco,)).start()
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("Até logo!")
    finally:
        servidor.server_close()


if __name__ == "__main__":
    main()
