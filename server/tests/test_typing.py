import pytest
from asgiref.sync import async_to_sync
from channels.testing import WebsocketCommunicator

from apps.chat import consumers
from apps.core.tokens import token_for
from config.asgi import application

ORIGIN = [(b"origin", b"http://localhost:5173")]

pytestmark = pytest.mark.django_db(transaction=True)


async def _open(path, user):
    socket = WebsocketCommunicator(application, f"{path}?token={token_for(user)}", headers=ORIGIN)
    connected, _ = await socket.connect()
    assert connected
    return socket


def _typing(user, typing):
    return {"event": "typing.changed", "user_id": user.id, "name": user.name, "typing": typing}


def test_difunde_quien_escribe_al_resto_y_no_a_quien_lo_envia(fx):
    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        alice_other_tab = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)

        await alice.send_json_to({"type": "typing", "typing": False})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, False)

        assert await alice.receive_nothing(timeout=0.3)
        assert await alice_other_tab.receive_nothing(timeout=0.3)
        for socket in (alice, alice_other_tab, bob):
            await socket.disconnect()

    async_to_sync(scenario)()


def test_difunde_quien_escribe_en_mensajes_directos(fx):
    async def scenario():
        alice = await _open(f"/ws/workspaces/{fx.acme.id}/direct_messages/{fx.bob.id}/", fx.alice)
        bob = await _open(f"/ws/workspaces/{fx.acme.id}/direct_messages/{fx.alice.id}/", fx.bob)
        general = await _open(f"/ws/channels/{fx.general.id}/", fx.bob)

        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        assert await general.receive_nothing(timeout=0.3)
        for socket in (alice, bob, general):
            await socket.disconnect()

    async_to_sync(scenario)()


def test_no_repite_avisos_sin_cambio_dentro_del_intervalo(fx):
    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        await alice.send_json_to({"type": "typing", "typing": True})
        await alice.send_json_to({"type": "typing", "typing": True})
        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        assert await bob.receive_nothing(timeout=0.3)

        await alice.send_json_to({"type": "typing", "typing": False})
        await alice.send_json_to({"type": "typing", "typing": False})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, False)
        assert await bob.receive_nothing(timeout=0.3)

        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        for socket in (alice, bob):
            await socket.disconnect()

    async_to_sync(scenario)()


def test_limita_la_cantidad_de_avisos_por_conexion(fx, monkeypatch):
    monkeypatch.setattr(consumers, "TYPING_MAX_PER_WINDOW", 3)

    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        for typing in (True, False, True, False, True):
            await alice.send_json_to({"type": "typing", "typing": typing})

        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, False)
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        assert await bob.receive_nothing(timeout=0.3)

        await alice.disconnect()
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, False)
        await bob.disconnect()

    async_to_sync(scenario)()


def test_vuelve_a_avisar_pasado_el_intervalo(fx, monkeypatch):
    monkeypatch.setattr(consumers, "TYPING_REFRESH_INTERVAL", 0)

    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        await alice.send_json_to({"type": "typing", "typing": True})
        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)
        for socket in (alice, bob):
            await socket.disconnect()

    async_to_sync(scenario)()


def test_avisa_que_dejo_de_escribir_si_se_cierra_el_socket(fx):
    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        await alice.send_json_to({"type": "typing", "typing": True})
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, True)

        await alice.disconnect()
        assert await bob.receive_json_from(timeout=2) == _typing(fx.alice, False)
        await bob.disconnect()

    async_to_sync(scenario)()


def test_ignora_mensajes_desconocidos(fx):
    async def scenario():
        path = f"/ws/channels/{fx.general.id}/"
        alice = await _open(path, fx.alice)
        bob = await _open(path, fx.bob)

        await alice.send_json_to({"type": "otra-cosa"})
        await alice.send_json_to(["typing"])
        await alice.send_json_to({"type": "typing", "typing": False})
        assert await bob.receive_nothing(timeout=0.3)
        for socket in (alice, bob):
            await socket.disconnect()

    async_to_sync(scenario)()
