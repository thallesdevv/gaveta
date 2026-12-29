import http.client
import io
import json
import re
import sqlite3
import tempfile
import threading
import unittest
import zipfile
from contextlib import closing, redirect_stderr
from pathlib import Path
from unittest import mock

from app import Servidor
from banco import Banco, NaoEncontrado

RAIZ = Path(__file__).resolve().parent.parent


class TestBanco(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.arquivo = Path(pasta.name) / "teste.db"
        self.banco = Banco(self.arquivo)

    def test_situacao_segue_as_datas(self):
        id_ = self.banco.criar("Olá")["id"]
        self.assertEqual(self.banco.obter(id_)["situacao"], "rascunho")
        post = self.banco.alterar(id_, {"agendado_para": "2030-01-02T09:00"})
        self.assertEqual(post["situacao"], "agendado")
        post = self.banco.alterar(id_, {"publicado": True})
        self.assertEqual(post["situacao"], "publicado")
        post = self.banco.alterar(id_, {"publicado": False, "agendado_para": None})
        self.assertEqual(post["situacao"], "rascunho")

    def test_altera_so_o_que_recebe(self):
        id_ = self.banco.criar("Texto")["id"]
        self.banco.alterar(id_, {"comentario": "Link"})
        post = self.banco.obter(id_)
        self.assertEqual((post["texto"], post["comentario"]), ("Texto", "Link"))

    def test_guarda_entre_execucoes(self):
        self.banco.criar("Fica 🤔\nna segunda linha")
        self.assertEqual(
            Banco(self.arquivo).listar()[0]["texto"], "Fica 🤔\nna segunda linha"
        )

    def test_recusa_dados_invalidos(self):
        id_ = self.banco.criar()["id"]
        for dados in (
            {"texto": "a" * 3001},
            {"texto": None},
            {"agendado_para": "amanhã"},
            {"agendado_para": 5},
            {"agendado_para": "2030-01-02T09:00+03:00"},
            {"publicado": "sim"},
            {"id": 9},
            {"visualizacoes": -1},
            {"reacoes": 1.5},
            {"total_comentarios": True},
        ):
            with self.subTest(dados=str(dados)[:40]), self.assertRaises(ValueError):
                self.banco.alterar(id_, dados)

    def test_atualiza_banco_da_primeira_versao(self):
        antigo = self.arquivo.with_name("antigo.db")
        with closing(sqlite3.connect(antigo)) as conexao, conexao:
            conexao.executescript(
                """
                CREATE TABLE posts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    texto TEXT NOT NULL DEFAULT '', comentario TEXT NOT NULL DEFAULT '',
                    agendado_para TEXT, publicado_em TEXT, midia_arquivo TEXT,
                    midia_nome TEXT, midia_tipo TEXT, alterado_em TEXT NOT NULL
                );
                INSERT INTO posts (texto, alterado_em) VALUES ('Antigo', '2026-01-01');
                """
            )
        for _ in range(2):
            banco = Banco(antigo)
        post = banco.alterar(1, {"visualizacoes": 10})
        self.assertEqual((post["texto"], post["visualizacoes"]), ("Antigo", 10))

    def test_ideia_vira_rascunho(self):
        ideia = self.banco.criar_ideia("  Falar de testes ")
        post = self.banco.escrever_ideia(ideia["id"])
        self.assertEqual((post["texto"], post["situacao"]), ("Falar de testes", "rascunho"))
        self.assertEqual(self.banco.ideias(), [])
        with self.assertRaises(NaoEncontrado):
            self.banco.escrever_ideia(ideia["id"])
        self.assertEqual(len(self.banco.listar()), 1)
        for invalida in ("  ", None, "a" * 281):
            with self.assertRaises(ValueError):
                self.banco.criar_ideia(invalida)

    def test_duplicar_nao_leva_data_nem_resultado(self):
        id_ = self.banco.criar("Texto")["id"]
        self.banco.alterar(
            id_, {"comentario": "Link", "publicado": True, "visualizacoes": 5}
        )
        copia = self.banco.duplicar(id_)
        self.assertEqual((copia["texto"], copia["comentario"]), ("Texto", "Link"))
        self.assertEqual(copia["situacao"], "rascunho")
        self.assertIsNone(copia["visualizacoes"])

    def test_post_novo_nao_tem_rede_nem_texto_proprio(self):
        post = self.banco.criar("Oi")
        self.assertEqual((post["redes"], post["textos"]), ([], {}))
        ideia = self.banco.criar_ideia("Tema")
        post = self.banco.escrever_ideia(ideia["id"])
        self.assertEqual((post["redes"], post["textos"]), ([], {}))

    def test_post_publicado_antigo_conta_como_linkedin(self):
        antigo = self.arquivo.with_name("antigo.db")
        with closing(sqlite3.connect(antigo)) as conexao, conexao:
            conexao.executescript(
                """
                CREATE TABLE posts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    texto TEXT NOT NULL DEFAULT '', comentario TEXT NOT NULL DEFAULT '',
                    agendado_para TEXT, publicado_em TEXT, midia_arquivo TEXT,
                    midia_nome TEXT, midia_tipo TEXT, alterado_em TEXT NOT NULL,
                    visualizacoes INTEGER, reacoes INTEGER, total_comentarios INTEGER
                );
                INSERT INTO posts (texto, publicado_em, reacoes, alterado_em)
                    VALUES ('Saiu', '2026-01-02T09:00:00', 4, '2026-01-02T09:00:00');
                INSERT INTO posts (texto, alterado_em) VALUES ('Rascunho', '2026-01-01');
                """
            )
        for _ in range(2):
            banco = Banco(antigo)
        rascunho, saiu = banco.listar()
        self.assertEqual((saiu["redes"], saiu["textos"]), (["linkedin"], {}))
        self.assertEqual((saiu["texto"], saiu["reacoes"]), ("Saiu", 4))
        self.assertEqual(saiu["publicado_em"], "2026-01-02T09:00:00")
        self.assertEqual((rascunho["redes"], rascunho["textos"]), ([], {}))

    def test_redes_sem_repetir_e_em_ordem(self):
        id_ = self.banco.criar()["id"]
        post = self.banco.alterar(id_, {"redes": ["tiktok", "instagram", "tiktok", "linkedin"]})
        self.assertEqual(post["redes"], ["linkedin", "instagram", "tiktok"])
        # Marcar a rede não mexe na data.
        self.assertIsNone(post["publicado_em"])

    def test_textos_trocam_inteiros_e_vazio_sai(self):
        id_ = self.banco.criar()["id"]
        self.banco.alterar(id_, {"textos": {"instagram": "a", "tiktok": "b"}})
        post = self.banco.alterar(id_, {"textos": {"facebook": "c" * 5000, "shorts": ""}})
        self.assertEqual(post["textos"], {"facebook": "c" * 5000})
        self.assertEqual(Banco(self.arquivo).obter(id_)["textos"], post["textos"])

    def test_recusa_redes_e_textos_invalidos(self):
        id_ = self.banco.criar()["id"]
        for dados in (
            {"redes": "instagram"},
            {"redes": None},
            {"redes": ["orkut"]},
            {"redes": [1]},
            {"redes": [{}]},
            {"textos": None},
            {"textos": []},
            {"textos": {"linkedin": "x"}},
            {"textos": {"orkut": "x"}},
            {"textos": {"instagram": 1}},
            {"textos": {"instagram": None}},
            {"textos": {"instagram": "a" * 5001}},
        ):
            with self.subTest(dados=str(dados)[:40]), self.assertRaises(ValueError):
                self.banco.alterar(id_, dados)

    def test_publicar_e_despublicar_acertam_as_redes(self):
        id_ = self.banco.criar()["id"]
        post = self.banco.alterar(id_, {"publicado": True})
        self.assertEqual(post["redes"], ["linkedin"])
        data = post["publicado_em"]
        post = self.banco.alterar(id_, {"redes": []})
        self.assertEqual((post["redes"], post["publicado_em"]), ([], data))
        post = self.banco.alterar(id_, {"publicado": False})
        post = self.banco.alterar(id_, {"redes": ["instagram"], "publicado": True})
        self.assertEqual(post["redes"], ["instagram"])
        post = self.banco.alterar(id_, {"publicado": True})
        self.assertEqual(post["redes"], ["instagram"])
        post = self.banco.alterar(id_, {"publicado": False})
        self.assertEqual(post["redes"], [])
        post = self.banco.alterar(id_, {"publicado": False, "redes": ["tiktok"]})
        self.assertEqual(post["redes"], ["tiktok"])

    def test_duplicar_leva_os_textos_e_nao_as_redes(self):
        id_ = self.banco.criar("Texto")["id"]
        self.banco.alterar(id_, {"textos": {"instagram": "Outro"}, "publicado": True})
        copia = self.banco.duplicar(id_)
        self.assertEqual((copia["textos"], copia["redes"]), ({"instagram": "Outro"}, []))

    def test_post_inexistente(self):
        with self.assertRaises(NaoEncontrado):
            self.banco.alterar(99, {"texto": "x"})
        with self.assertRaises(NaoEncontrado):
            self.banco.excluir(99)


class TestServidor(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.servidor = Servidor(0, Path(pasta.name))
        threading.Thread(
            target=self.servidor.serve_forever, args=(0.01,), daemon=True
        ).start()
        self.addCleanup(self.servidor.server_close)
        self.addCleanup(self.servidor.shutdown)

    def pedir(self, metodo, caminho, corpo=None, **cabecalhos):
        conexao = http.client.HTTPConnection("127.0.0.1", self.servidor.server_port)
        self.addCleanup(conexao.close)
        if isinstance(corpo, dict):
            corpo = json.dumps(corpo)
        nomes = {nome.replace("_", "-"): valor for nome, valor in cabecalhos.items()}
        conexao.request(metodo, caminho, corpo, {"X-Gaveta": "1", **nomes})
        resposta = conexao.getresponse()
        dados = resposta.read()
        if "json" in resposta.headers["Content-Type"]:
            dados = json.loads(dados)
        return resposta.status, dados

    def test_ciclo_de_um_post(self):
        codigo, post = self.pedir("POST", "/api/posts", {"texto": "Oi"})
        self.assertEqual(codigo, 201)
        caminho = f"/api/posts/{post['id']}"
        codigo, post = self.pedir("PATCH", caminho, {"texto": "Olá"})
        self.assertEqual((codigo, post["texto"]), (200, "Olá"))
        self.assertEqual(len(self.pedir("GET", "/api/posts")[1]), 1)
        self.assertEqual(self.pedir("DELETE", caminho)[0], 200)
        self.assertEqual(self.pedir("GET", "/api/posts")[1], [])

    def test_midia_e_trocada_e_apagada_do_disco(self):
        id_ = self.pedir("POST", "/api/posts", {})[1]["id"]
        caminho = f"/api/posts/{id_}/midia"
        for conteudo in (b"um", b"dois"):
            codigo, post = self.pedir(
                "PUT", caminho, conteudo, Content_Type="image/png", X_Nome="f%C3%A9.png"
            )
            self.assertEqual((codigo, post["midia_nome"]), (200, "fé.png"))
            self.assertEqual(self.pedir("GET", caminho), (200, conteudo))
        self.assertEqual(len(list(self.servidor.midias.iterdir())), 1)
        self.pedir("DELETE", f"/api/posts/{id_}")
        self.assertEqual(list(self.servidor.midias.iterdir()), [])

    def test_entrega_so_o_pedaco_pedido_do_video(self):
        id_ = self.pedir("POST", "/api/posts", {})[1]["id"]
        caminho = f"/api/posts/{id_}/midia"
        self.pedir("PUT", caminho, b"0123456789", Content_Type="video/mp4")
        for pedaco, esperado in (
            ("bytes=2-4", (206, b"234")),
            ("bytes=7-", (206, b"789")),
            ("bytes=8-99", (206, b"89")),
            ("bytes=99-", (200, b"0123456789")),
            ("bytes=4-2", (200, b"0123456789")),
            ("nada", (200, b"0123456789")),
        ):
            self.assertEqual(self.pedir("GET", caminho, Range=pedaco), esperado, pedaco)

    def test_falha_do_disco_tem_explicacao(self):
        falha = sqlite3.OperationalError("database or disk is full")
        with mock.patch.object(self.servidor.banco, "listar", side_effect=falha), redirect_stderr(io.StringIO()):
            codigo, dados = self.pedir("GET", "/api/posts")
        self.assertEqual(codigo, 500)
        self.assertIn("espaço no disco", dados["erro"])

    def test_copia_e_restauracao(self):
        id_ = self.pedir("POST", "/api/posts", {"texto": "Guardado 🔹"})[1]["id"]
        self.pedir("PATCH", f"/api/posts/{id_}", {"publicado": True, "reacoes": 7})
        self.pedir("PUT", f"/api/posts/{id_}/midia", b"foto", Content_Type="image/png")
        self.pedir("POST", "/api/ideias", {"texto": "Tema"})
        codigo, copia = self.pedir("GET", "/api/copia")
        self.assertEqual(codigo, 200)
        antes = self.pedir("GET", "/api/posts")[1][0]

        # Com tudo no lugar, restaurar não repete nada.
        nada = {"posts": 0, "ideias": 0, "perfil": 0}
        self.assertEqual(self.pedir("POST", "/api/copia", copia), (200, nada))

        self.pedir("DELETE", f"/api/posts/{id_}")
        self.pedir("POST", "/api/posts", {"texto": "Mais novo"})
        novos = {**nada, "posts": 1}
        self.assertEqual(self.pedir("POST", "/api/copia", copia), (200, novos))
        posts = self.pedir("GET", "/api/posts")[1]
        self.assertEqual(len(posts), 2)
        depois = next(p for p in posts if p["texto"] == "Guardado 🔹")
        for campo in antes.keys() - {"id", "midia_arquivo"}:
            self.assertEqual(depois[campo], antes[campo], campo)
        foto = self.pedir("GET", f"/api/posts/{depois['id']}/midia")[1]
        self.assertEqual(foto, b"foto")

    def test_copia_devolve_a_midia_que_falta(self):
        nada = {"posts": 0, "ideias": 0, "perfil": 0}
        id_ = self.pedir("POST", "/api/posts", {})[1]["id"]
        midia = f"/api/posts/{id_}/midia"
        self.pedir("PUT", midia, b"um", Content_Type="video/mp4")
        copia = self.pedir("GET", "/api/copia")[1]

        # Um rascunho em branco não é o mesmo que um post só com vídeo.
        self.pedir("DELETE", midia)
        um = {**nada, "posts": 1}
        self.assertEqual(self.pedir("POST", "/api/copia", copia), (200, um))
        novo = self.pedir("GET", "/api/posts")[1][0]["id"]
        self.assertEqual(self.pedir("GET", f"/api/posts/{novo}/midia"), (200, b"um"))
        self.assertEqual(self.pedir("POST", "/api/copia", copia), (200, nada))

        # O mesmo tamanho com outro conteúdo também não é a mesma mídia.
        self.pedir("PUT", f"/api/posts/{novo}/midia", b"ab", Content_Type="video/mp4")
        self.assertEqual(self.pedir("POST", "/api/copia", copia), (200, um))

    def test_copia_sem_midia_nao_repete_o_post(self):
        id_ = self.pedir("POST", "/api/posts", {"texto": "Oi"})[1]["id"]
        copia = self.pedir("GET", "/api/copia")[1]
        self.pedir("PUT", f"/api/posts/{id_}/midia", b"um", Content_Type="image/png")
        self.assertEqual(self.pedir("POST", "/api/copia", copia)[1]["posts"], 0)

    def test_copia_devolve_o_perfil_so_se_estiver_vazio(self):
        ana, bia = {"nome": "Ana", "descricao": "Dev"}, {"nome": "Bia", "descricao": ""}
        self.pedir("PATCH", "/api/perfil", ana)
        copia = self.pedir("GET", "/api/copia")[1]
        self.pedir("PATCH", "/api/perfil", bia)
        self.assertEqual(self.pedir("POST", "/api/copia", copia)[1]["perfil"], 0)
        self.assertEqual(self.pedir("GET", "/api/perfil")[1], bia)
        self.pedir("PATCH", "/api/perfil", {"nome": "", "descricao": ""})
        self.assertEqual(self.pedir("POST", "/api/copia", copia)[1]["perfil"], 1)
        self.assertEqual(self.pedir("GET", "/api/perfil")[1], ana)

    def test_cabem_os_textos_de_todas_as_redes(self):
        id_ = self.pedir("POST", "/api/posts", {})[1]["id"]
        # No pior caso, cada emoji ocupa 12 bytes no pedido.
        longo = "🔹" * 5000
        textos = dict.fromkeys(("instagram", "facebook", "shorts", "tiktok"), longo)
        dados = {"texto": "🔹" * 3000, "comentario": "🔹" * 1250, "textos": textos}
        codigo, post = self.pedir("PATCH", f"/api/posts/{id_}", dados)
        self.assertEqual((codigo, post["textos"]), (200, textos))

    def test_copia_leva_redes_e_textos(self):
        id_ = self.pedir("POST", "/api/posts", {"texto": "Oi"})[1]["id"]
        dados = {"publicado": True, "redes": ["linkedin", "shorts"], "textos": {"shorts": "Curto"}}
        self.pedir("PATCH", f"/api/posts/{id_}", dados)
        copia = self.pedir("GET", "/api/copia")[1]
        # Mudar as redes ou os textos não faz o post parecer outro.
        self.pedir("PATCH", f"/api/posts/{id_}", {"redes": [], "textos": {}})
        self.assertEqual(self.pedir("POST", "/api/copia", copia)[1]["posts"], 0)
        self.pedir("DELETE", f"/api/posts/{id_}")
        self.assertEqual(self.pedir("POST", "/api/copia", copia)[1]["posts"], 1)
        post = self.pedir("GET", "/api/posts")[1][0]
        self.assertEqual((post["redes"], post["textos"]), (["linkedin", "shorts"], {"shorts": "Curto"}))

    def test_restaura_copia_antiga_e_recusa_rede_invalida(self):
        def pacote(*posts):
            saida = io.BytesIO()
            with zipfile.ZipFile(saida, "w") as zip_:
                zip_.writestr("gaveta.json", json.dumps({"posts": posts, "ideias": []}))
            return saida.getvalue()

        bom = {"texto": "Bom", "comentario": ""}
        for ruim in ({"redes": ["orkut"]}, {"redes": "linkedin"}, {"textos": {"linkedin": "x"}}, {"textos": []}):
            corpo = pacote(bom, {**bom, "texto": "Ruim", **ruim})
            self.assertEqual(self.pedir("POST", "/api/copia", corpo)[0], 400, ruim)
        self.assertEqual(self.pedir("GET", "/api/posts")[1], [])

        saiu = {**bom, "texto": "Saiu", "publicado_em": "2026-01-02T09:00:00"}
        self.assertEqual(self.pedir("POST", "/api/copia", pacote(bom, saiu))[1]["posts"], 2)
        posts = self.pedir("GET", "/api/posts")[1]
        self.assertEqual([p["redes"] for p in posts], [["linkedin"], []])
        self.assertEqual([p["textos"] for p in posts], [{}, {}])

    def test_salvar_funciona_durante_a_restauracao(self):
        banco = self.servidor.banco
        post = {"comentario": "", "midia_tipo": "image/png"}
        copia = {"posts": [{**post, "texto": t} for t in ("a", "b")], "ideias": []}

        def guardar(_):
            banco.criar("durante")  # Falharia se o banco estivesse travado.

        self.assertEqual(banco.restaurar(copia, guardar, lambda *_: False)["posts"], 2)
        self.assertEqual(len(banco.listar()), 4)

    def test_recusa_copia_estragada(self):
        def pacote(texto, nome="gaveta.json"):
            saida = io.BytesIO()
            with zipfile.ZipFile(saida, "w") as zip_:
                zip_.writestr(nome, texto)
                zip_.writestr("midias/../../fora.png", b"x")
            return saida.getvalue()

        bom = {"texto": "Bom", "comentario": ""}
        fora = {**bom, "midia_arquivo": "../../fora.png", "midia_tipo": "image/png"}
        ruins = [
            b"nada",
            pacote("{}", "outro.json"),
            pacote("{"),
            pacote("[]"),
            pacote("{}"),
            # O segundo post é inválido, então o primeiro também não pode entrar.
            pacote(json.dumps({"posts": [fora, {"texto": 1}], "ideias": []})),
        ]
        for corpo in ruins:
            self.assertEqual(self.pedir("POST", "/api/copia", corpo)[0], 400)
        self.assertEqual(self.pedir("GET", "/api/posts")[1], [])
        self.assertEqual(list(self.servidor.midias.iterdir()), [])

        self.pedir("POST", "/api/copia", pacote(json.dumps({"posts": [fora], "ideias": []})))
        arquivos = [arquivo.name for arquivo in self.servidor.midias.iterdir()]
        self.assertEqual(len(arquivos), 1)
        self.assertRegex(arquivos[0], r"^[0-9a-f]{32}\.png$")

    def test_entrega_a_pagina_e_so_ela(self):
        for caminho in ("/", "/app.js", "/estudio.js", "/filme.js", "/narracao.js", "/roteiro.js", "/redes.js", "/estudio.css"):
            self.assertEqual(self.pedir("GET", caminho)[0], 200, caminho)
        for caminho in ("/banco.py", "/online.js", "/../app.py"):
            self.assertEqual(self.pedir("GET", caminho)[0], 404, caminho)

    def test_ideias_pela_api(self):
        codigo, ideia = self.pedir("POST", "/api/ideias", {"texto": "Tema"})
        self.assertEqual(codigo, 201)
        self.assertEqual(self.pedir("GET", "/api/ideias")[1], [ideia])
        caminho = f"/api/ideias/{ideia['id']}"
        self.assertEqual(self.pedir("POST", f"{caminho}/escrever")[1]["texto"], "Tema")
        self.assertEqual(self.pedir("DELETE", caminho)[0], 404)

    def test_recusa_midia_que_executa_codigo(self):
        id_ = self.pedir("POST", "/api/posts", {})[1]["id"]
        for tipo in ("image/svg+xml", "text/html"):
            codigo, _ = self.pedir(
                "PUT", f"/api/posts/{id_}/midia", b"x", Content_Type=tipo
            )
            self.assertEqual(codigo, 400)

    def test_pagina_nao_repete_ids(self):
        # Com um id repetido, o JavaScript muda só o primeiro e o outro para.
        ids = re.findall(r'\sid="([^"]+)"', (RAIZ / "pagina" / "index.html").read_text(encoding="utf-8"))
        self.assertEqual([i for i in set(ids) if ids.count(i) > 1], [])

    def test_recusa_outros_sites(self):
        self.assertEqual(self.pedir("POST", "/api/posts", {}, X_Gaveta="")[0], 403)
        self.assertEqual(self.pedir("GET", "/api/posts", Host="site.com")[0], 403)

    def test_erros_tem_explicacao(self):
        self.assertEqual(self.pedir("POST", "/api/posts", "{")[0], 400)
        self.assertEqual(self.pedir("GET", "/../banco.py")[0], 404)
        codigo, dados = self.pedir("PATCH", "/api/posts/7", {"texto": "x"})
        self.assertEqual((codigo, dados["erro"]), (404, "o post 7 não existe"))

    def test_perfil(self):
        novo = {"nome": "Ana", "descricao": "Dev"}
        self.assertEqual(self.pedir("PATCH", "/api/perfil", novo), (200, novo))
        self.assertEqual(self.pedir("GET", "/api/perfil"), (200, novo))


if __name__ == "__main__":
    unittest.main()
