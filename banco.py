"""Guarda os posts em um arquivo SQLite."""

import json
import sqlite3
from collections.abc import Callable
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Any

LIMITE_TEXTO = 3000
LIMITE_COMENTARIO = 1250
LIMITE_IDEIA = 280
LIMITE_TEXTO_REDE = 5000
# A ordem em que as redes são guardadas e mostradas.
REDES = ("linkedin", "instagram", "facebook", "shorts", "tiktok")
RESULTADOS = ("visualizacoes", "reacoes", "total_comentarios")
CAMPOS = {
    "texto", "comentario", "agendado_para", "publicado", "redes", "textos", *RESULTADOS
}

ESQUEMA = """
CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    texto TEXT NOT NULL DEFAULT '',
    comentario TEXT NOT NULL DEFAULT '',
    agendado_para TEXT,
    publicado_em TEXT,
    midia_arquivo TEXT,
    midia_nome TEXT,
    midia_tipo TEXT,
    alterado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS perfil (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nome TEXT NOT NULL,
    descricao TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ideias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    texto TEXT NOT NULL
);
INSERT OR IGNORE INTO perfil VALUES (1, '', '');
"""


class NaoEncontrado(LookupError):
    """O post ou a ideia não existe."""


def _agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _texto(valor: Any, campo: str, limite: int) -> str:
    if not isinstance(valor, str):
        raise ValueError(f"{campo} deve ser um texto")
    if len(valor) > limite:
        raise ValueError(f"{campo} passa de {limite} caracteres")
    return valor


def _numero(valor: Any, campo: str) -> int | None:
    if valor is None:
        return None
    if not isinstance(valor, int) or isinstance(valor, bool):
        raise ValueError(f"{campo} deve ser um número inteiro")
    if not 0 <= valor <= 1_000_000_000:
        raise ValueError(f"{campo} está fora do limite")
    return valor


def _horario(valor: Any, precisao: str = "minutes") -> str | None:
    """Valida um horário local, como ``2026-12-24T09:00``."""
    if valor is None:
        return None
    try:
        horario = datetime.fromisoformat(valor)
    except (TypeError, ValueError):
        raise ValueError("data ou hora inválida") from None
    if horario.tzinfo is not None:
        raise ValueError("use o horário local, sem fuso")
    return horario.isoformat(timespec=precisao)


def _redes(valor: Any) -> list[str]:
    if not isinstance(valor, list) or not all(rede in REDES for rede in valor):
        raise ValueError("lista de redes inválida")
    return [rede for rede in REDES if rede in valor]


def _textos(valor: Any) -> dict[str, str]:
    """Só os textos ajustados; o do LinkedIn é o próprio texto do post."""
    if not isinstance(valor, dict) or not valor.keys() <= set(REDES[1:]):
        raise ValueError("textos por rede inválidos")
    textos = {
        rede: _texto(texto, "o texto da rede", LIMITE_TEXTO_REDE)
        for rede, texto in valor.items()
    }
    return {rede: texto for rede, texto in textos.items() if texto}


def _json(valor: Any) -> str:
    return json.dumps(valor, ensure_ascii=False)


class Banco:
    """Operações sobre os posts e o perfil."""

    def __init__(self, arquivo: Path) -> None:
        self.arquivo = arquivo
        arquivo.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._abrir()) as conexao:
            conexao.executescript(ESQUEMA)
            # Bancos da primeira versão ainda não têm os resultados.
            existentes = {c["name"] for c in conexao.execute("PRAGMA table_info(posts)")}
            # Nem as redes: vazias (NULL), valem o que a data de publicação indica.
            novas = dict.fromkeys(RESULTADOS, "INTEGER") | {"redes": "TEXT", "textos": "TEXT"}
            for coluna, tipo in novas.items():
                if coluna not in existentes:
                    conexao.execute(f"ALTER TABLE posts ADD COLUMN {coluna} {tipo}")
            conexao.commit()

    def _abrir(self) -> sqlite3.Connection:
        conexao = sqlite3.connect(self.arquivo)
        conexao.row_factory = sqlite3.Row
        return conexao

    def _executar(self, sql: str, valores: tuple[Any, ...] = ()) -> sqlite3.Cursor:
        with closing(self._abrir()) as conexao, conexao:
            return conexao.execute(sql, valores)

    @staticmethod
    def _post(linha: sqlite3.Row) -> dict[str, Any]:
        post = dict(linha)
        if post["redes"] is None:
            post["redes"] = ["linkedin"] if post["publicado_em"] else []
        else:
            post["redes"] = json.loads(post["redes"])
        post["textos"] = json.loads(post["textos"] or "{}")
        if post["publicado_em"]:
            post["situacao"] = "publicado"
        elif post["agendado_para"]:
            post["situacao"] = "agendado"
        else:
            post["situacao"] = "rascunho"
        return post

    def listar(self) -> list[dict[str, Any]]:
        with closing(self._abrir()) as conexao:
            linhas = conexao.execute("SELECT * FROM posts ORDER BY id DESC")
            return [self._post(linha) for linha in linhas]

    def obter(self, id_: int) -> dict[str, Any]:
        with closing(self._abrir()) as conexao:
            linha = conexao.execute(
                "SELECT * FROM posts WHERE id = ?", (id_,)
            ).fetchone()
        if linha is None:
            raise NaoEncontrado(f"o post {id_} não existe")
        return self._post(linha)

    def criar(self, texto: str = "") -> dict[str, Any]:
        texto = _texto(texto, "o texto", LIMITE_TEXTO)
        cursor = self._executar(
            "INSERT INTO posts (texto, alterado_em) VALUES (?, ?)", (texto, _agora())
        )
        return self.obter(cursor.lastrowid)

    def alterar(self, id_: int, dados: dict[str, Any]) -> dict[str, Any]:
        """Altera só os campos recebidos."""
        post = self.obter(id_)
        desconhecidos = dados.keys() - CAMPOS
        if desconhecidos:
            raise ValueError(f"campo desconhecido: {', '.join(sorted(desconhecidos))}")
        colunas: dict[str, Any] = {}
        if "texto" in dados:
            colunas["texto"] = _texto(dados["texto"], "o texto", LIMITE_TEXTO)
        if "comentario" in dados:
            colunas["comentario"] = _texto(
                dados["comentario"], "o comentário", LIMITE_COMENTARIO
            )
        if "agendado_para" in dados:
            colunas["agendado_para"] = _horario(dados["agendado_para"])
        if "publicado" in dados:
            if not isinstance(dados["publicado"], bool):
                raise ValueError("publicado deve ser verdadeiro ou falso")
            colunas["publicado_em"] = _agora() if dados["publicado"] else None
            if not dados["publicado"]:
                colunas["redes"] = _json([])
            elif not post["redes"]:
                colunas["redes"] = _json(["linkedin"])
        if "redes" in dados:
            colunas["redes"] = _json(_redes(dados["redes"]))
        if "textos" in dados:
            colunas["textos"] = _json(_textos(dados["textos"]))
        for campo in RESULTADOS:
            if campo in dados:
                colunas[campo] = _numero(dados[campo], campo)
        return self._gravar(id_, colunas)

    def duplicar(self, id_: int) -> dict[str, Any]:
        """Cria um rascunho com os mesmos textos e o mesmo comentário."""
        post = self.obter(id_)
        novo = self.criar(post["texto"])
        dados = {"comentario": post["comentario"], "textos": post["textos"]}
        return self.alterar(novo["id"], dados)

    def definir_midia(
        self, id_: int, arquivo: str | None, nome: str | None, tipo: str | None
    ) -> dict[str, Any]:
        colunas = {"midia_arquivo": arquivo, "midia_nome": nome, "midia_tipo": tipo}
        return self._gravar(id_, colunas)

    def _gravar(self, id_: int, colunas: dict[str, Any]) -> dict[str, Any]:
        colunas["alterado_em"] = _agora()
        # Os nomes vêm sempre do código acima, nunca de quem usa o sistema.
        trechos = ", ".join(f"{coluna} = ?" for coluna in colunas)
        self._executar(
            f"UPDATE posts SET {trechos} WHERE id = ?", (*colunas.values(), id_)
        )
        return self.obter(id_)

    def excluir(self, id_: int) -> None:
        self.obter(id_)
        self._executar("DELETE FROM posts WHERE id = ?", (id_,))

    def ideias(self) -> list[dict[str, Any]]:
        with closing(self._abrir()) as conexao:
            linhas = conexao.execute("SELECT * FROM ideias ORDER BY id DESC")
            return [dict(linha) for linha in linhas]

    def criar_ideia(self, texto: Any) -> dict[str, Any]:
        texto = _texto(texto, "a ideia", LIMITE_IDEIA).strip()
        if not texto:
            raise ValueError("a ideia está vazia")
        cursor = self._executar("INSERT INTO ideias (texto) VALUES (?)", (texto,))
        return {"id": cursor.lastrowid, "texto": texto}

    def excluir_ideia(self, id_: int) -> None:
        if not self._executar("DELETE FROM ideias WHERE id = ?", (id_,)).rowcount:
            raise NaoEncontrado(f"a ideia {id_} não existe")

    def escrever_ideia(self, id_: int) -> dict[str, Any]:
        """Transforma a ideia em rascunho, sem risco de perder uma das duas."""
        with closing(self._abrir()) as conexao, conexao:
            novo = conexao.execute(
                "INSERT INTO posts (texto, alterado_em)"
                " SELECT texto, ? FROM ideias WHERE id = ?",
                (_agora(), id_),
            )
            if not novo.rowcount:
                raise NaoEncontrado(f"a ideia {id_} não existe")
            conexao.execute("DELETE FROM ideias WHERE id = ?", (id_,))
        return self.obter(novo.lastrowid)

    def restaurar(
        self,
        copia: dict[str, Any],
        guardar_midia: Callable[[dict[str, Any]], str | None],
        ja_tem_midia: Callable[[dict[str, Any], str | None], bool],
    ) -> dict[str, int]:
        """Adiciona o que falta de uma cópia, sem mudar nem repetir o que já existe.

        ``ja_tem_midia`` diz se a mídia do post da cópia é a mesma do arquivo daqui.
        """
        posts, ideias = copia.get("posts"), copia.get("ideias")
        if not isinstance(posts, list) or not isinstance(ideias, list):
            raise ValueError("a cópia está incompleta")
        chave = ("texto", "comentario", "agendado_para", "publicado_em")
        novos = {"posts": 0, "ideias": 0, "perfil": 0}
        with closing(self._abrir()) as conexao, conexao:
            linhas = conexao.execute("SELECT * FROM posts").fetchall()
            existentes: dict[tuple[Any, ...], list[str | None]] = {}
            for linha in linhas:
                iguais = existentes.setdefault(tuple(linha[c] for c in chave), [])
                iguais.append(linha["midia_arquivo"])
            # As mídias são copiadas antes da primeira gravação, que trava o banco.
            faltam: list[dict[str, Any]] = []
            for post in posts:
                if not isinstance(post, dict):
                    raise ValueError("a cópia tem um post inválido")
                colunas = {
                    "texto": _texto(post.get("texto"), "o texto", LIMITE_TEXTO),
                    "comentario": _texto(
                        post.get("comentario"), "o comentário", LIMITE_COMENTARIO
                    ),
                    "agendado_para": _horario(post.get("agendado_para")),
                    "publicado_em": _horario(post.get("publicado_em"), "seconds"),
                    "alterado_em": _horario(post.get("alterado_em"), "seconds")
                    or _agora(),
                    **{c: _numero(post.get(c), c) for c in RESULTADOS},
                }
                # Cópias antigas não têm estes campos. Eles não contam na comparação.
                if post.get("redes") is not None:
                    colunas["redes"] = _json(_redes(post["redes"]))
                if post.get("textos") is not None:
                    colunas["textos"] = _json(_textos(post["textos"]))
                iguais = existentes.get(tuple(colunas[c] for c in chave), [])
                if any(ja_tem_midia(post, arquivo) for arquivo in iguais):
                    continue
                if arquivo := guardar_midia(post):
                    colunas["midia_arquivo"] = arquivo
                    colunas["midia_tipo"] = post["midia_tipo"]
                    colunas["midia_nome"] = str(post.get("midia_nome") or "arquivo")[:200]
                faltam.append(colunas)
            for colunas in faltam:
                nomes = ", ".join(colunas)
                marcas = ", ".join("?" * len(colunas))
                conexao.execute(
                    f"INSERT INTO posts ({nomes}) VALUES ({marcas})",
                    tuple(colunas.values()),
                )
                novos["posts"] += 1
            guardadas = {i["texto"] for i in conexao.execute("SELECT texto FROM ideias")}
            for ideia in ideias:
                valor = ideia.get("texto") if isinstance(ideia, dict) else None
                texto = _texto(valor, "a ideia", LIMITE_IDEIA)
                if texto not in guardadas:
                    conexao.execute("INSERT INTO ideias (texto) VALUES (?)", (texto,))
                    novos["ideias"] += 1
            if isinstance(perfil := copia.get("perfil"), dict):
                nome = _texto(perfil.get("nome", ""), "o nome", 100)
                descricao = _texto(perfil.get("descricao", ""), "a descrição", 220)
                if nome or descricao:
                    # Um perfil já preenchido aqui continua como está.
                    novos["perfil"] = conexao.execute(
                        "UPDATE perfil SET nome = ?, descricao = ?"
                        " WHERE nome = '' AND descricao = ''",
                        (nome, descricao),
                    ).rowcount
        return novos

    def perfil(self) -> dict[str, str]:
        with closing(self._abrir()) as conexao:
            return dict(
                conexao.execute("SELECT nome, descricao FROM perfil").fetchone()
            )

    def alterar_perfil(self, dados: dict[str, Any]) -> dict[str, str]:
        nome = _texto(dados.get("nome", ""), "o nome", 100)
        descricao = _texto(dados.get("descricao", ""), "a descrição", 220)
        self._executar("UPDATE perfil SET nome = ?, descricao = ?", (nome, descricao))
        return self.perfil()
