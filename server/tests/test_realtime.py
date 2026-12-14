import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator

from apps.chat.models import Channel, ChannelMembership
from apps.core.tokens import token_for
from apps.workspaces.models import Membership
from config.asgi import application
from tests.conftest import auth, create_user

ORIGIN = [(b"origin", b"http://localhost:5173")]

pytestmark = pytest.mark.django_db(transaction=True)


def _communicator(channel_id, token, headers=ORIGIN):
    return WebsocketCommunicator(application, f"/ws/channels/{channel_id}/?token={token}", headers=headers)


async def _assert_closed_with(socket, code):
    connected, _ = await socket.connect()
    assert connected
    assert await socket.receive_output(timeout=2) == {"type": "websocket.close", "code": code}


def test_recibe_los_mensajes_creados_y_borrados_por_la_api(client, fx):
    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        connected, _ = await socket.connect()
        assert connected

        post = sync_to_async(client.post)
        response = await post(f"/api/v1/channels/{fx.general.id}/messages", {"body": "En vivo"}, **auth(fx.alice))
        assert response.status_code == 201

        event = await socket.receive_json_from(timeout=2)
        assert event == {"event": "message.created", "message": response.json()}

        delete = sync_to_async(client.delete)
        assert (await delete(f"/api/v1/messages/{response.json()['id']}", **auth(fx.alice))).status_code == 204
        assert await socket.receive_json_from(timeout=2) == {
            "event": "message.deleted",
            "message_id": response.json()["id"],
        }

        await socket.send_json_to({"type": "ping"})
        assert await socket.receive_json_from(timeout=2) == {"event": "pong"}
        await socket.disconnect()

    async_to_sync(scenario)()


def _direct_communicator(workspace_id, user_id, token):
    path = f"/ws/workspaces/{workspace_id}/direct_messages/{user_id}/?token={token}"
    return WebsocketCommunicator(application, path, headers=ORIGIN)


def test_recibe_los_mensajes_directos_en_vivo(client, fx):
    async def scenario():
        socket = _direct_communicator(fx.acme.id, fx.alice.id, token_for(fx.bob))
        assert (await socket.connect())[0]

        post = sync_to_async(client.post)
        url = f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{fx.bob.id}"
        response = await post(url, {"body": "Hola Bob"}, **auth(fx.alice))
        assert response.status_code == 201
        assert await socket.receive_json_from(timeout=2) == {"event": "message.created", "message": response.json()}

        await post(f"/api/v1/channels/{fx.general.id}/messages", {"body": "En el canal"}, **auth(fx.alice))
        assert await socket.receive_nothing(timeout=0.3)
        await socket.disconnect()

    async_to_sync(scenario)()


def test_rechaza_mensajes_directos_fuera_del_workspace_con_4404(fx):
    carol = create_user("Carol", "carol@example.com")

    async def scenario():
        await _assert_closed_with(_direct_communicator(fx.acme.id, fx.alice.id, token_for(carol)), 4404)
        await _assert_closed_with(_direct_communicator(fx.acme.id, carol.id, token_for(fx.bob)), 4404)
        await _assert_closed_with(_direct_communicator(999999, fx.alice.id, token_for(fx.bob)), 4404)

    async_to_sync(scenario)()


def test_rechaza_token_invalido_con_4401(fx):
    async def scenario():
        await _assert_closed_with(_communicator(fx.general.id, "basura"), 4401)

    async_to_sync(scenario)()


def test_rechaza_canales_no_accesibles_con_4404(fx):
    carol = create_user("Carol", "carol@example.com")
    direct = Channel.direct_between(fx.acme, fx.alice, fx.bob)

    async def scenario():
        for channel_id in (fx.general.id, direct.id, 999999):
            await _assert_closed_with(_communicator(channel_id, token_for(carol)), 4404)

    async_to_sync(scenario)()


def test_rechaza_origenes_no_permitidos(fx):
    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob), headers=[(b"origin", b"https://evil.example")])
        connected, _ = await socket.connect()
        assert not connected

    async_to_sync(scenario)()


def test_cierra_el_socket_si_quitan_al_usuario_del_workspace(client, fx):
    membership = fx.acme.memberships.get(user=fx.bob)

    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        assert (await socket.connect())[0]

        delete = sync_to_async(client.delete)
        response = await delete(f"/api/v1/workspaces/{fx.acme.id}/memberships/{membership.id}", **auth(fx.alice))
        assert response.status_code == 204
        assert await socket.receive_output(timeout=2) == {"type": "websocket.close", "code": 4404}

    async_to_sync(scenario)()


def test_cierra_el_socket_si_borran_el_canal(client, fx):
    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        assert (await socket.connect())[0]

        delete = sync_to_async(client.delete)
        assert (await delete(f"/api/v1/channels/{fx.general.id}", **auth(fx.alice))).status_code == 204
        assert await socket.receive_output(timeout=2) == {"type": "websocket.close", "code": 4404}

    async_to_sync(scenario)()


def test_cierra_el_socket_cuando_vence_el_token(fx):
    from datetime import timedelta

    from django.utils import timezone

    from apps.core.tokens import encode

    almost_expired = encode({"user_id": fx.bob.id}, expires_at=timezone.now() + timedelta(seconds=1))

    async def scenario():
        socket = _communicator(fx.general.id, almost_expired)
        assert (await socket.connect())[0]
        assert await socket.receive_output(timeout=4) == {"type": "websocket.close", "code": 4401}

    async_to_sync(scenario)()


def _workspace_communicator(workspace_id, token):
    return WebsocketCommunicator(application, f"/ws/workspaces/{workspace_id}/?token={token}", headers=ORIGIN)


async def _open_workspace(workspace_id, user):
    socket = _workspace_communicator(workspace_id, token_for(user))
    assert (await socket.connect())[0]
    assert (await socket.receive_json_from(timeout=2))["event"] == "presence.changed"
    return socket


def test_avisa_por_el_socket_del_workspace_los_mensajes_de_canales(client, fx):
    async def scenario():
        bob = await _open_workspace(fx.acme.id, fx.bob)

        post = sync_to_async(client.post)
        response = await post(f"/api/v1/channels/{fx.general.id}/messages", {"body": "Aviso"}, **auth(fx.alice))
        assert response.status_code == 201
        assert await bob.receive_json_from(timeout=2) == {
            "event": "message.notified",
            "channel": {"id": fx.general.id, "kind": "public", "name": "general"},
            "message": response.json(),
        }
        await bob.disconnect()

    async_to_sync(scenario)()


def test_no_avisa_a_quien_escribio_el_mensaje(client, fx):
    async def scenario():
        alice = await _open_workspace(fx.acme.id, fx.alice)

        post = sync_to_async(client.post)
        await post(f"/api/v1/channels/{fx.general.id}/messages", {"body": "Propio"}, **auth(fx.alice))
        await post(f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{fx.alice.id}", {"body": "Nota"}, **auth(fx.alice))
        assert await alice.receive_nothing(timeout=0.3)
        await alice.disconnect()

    async_to_sync(scenario)()


def test_los_avisos_de_directos_y_privados_solo_llegan_a_sus_miembros(client, fx):
    carol = create_user("Carol", "carol@example.com")
    Membership.objects.create(user=carol, workspace=fx.acme, role="member")
    secret = Channel.objects.create(workspace=fx.acme, name="secreto", kind="private")
    ChannelMembership.objects.create(user=fx.alice, channel=secret)
    ChannelMembership.objects.create(user=fx.bob, channel=secret)

    async def scenario():
        carol_socket = await _open_workspace(fx.acme.id, carol)
        bob_socket = await _open_workspace(fx.acme.id, fx.bob)
        assert (await carol_socket.receive_json_from(timeout=2))["event"] == "presence.changed"

        post = sync_to_async(client.post)
        direct = await post(
            f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{fx.bob.id}", {"body": "Hola"}, **auth(fx.alice)
        )
        private = await post(f"/api/v1/channels/{secret.id}/messages", {"body": "Shh"}, **auth(fx.alice))

        first = await bob_socket.receive_json_from(timeout=2)
        second = await bob_socket.receive_json_from(timeout=2)
        assert first["message"] == direct.json()
        assert first["channel"]["kind"] == "direct"
        assert second["message"] == private.json()
        assert await carol_socket.receive_nothing(timeout=0.3)
        await carol_socket.disconnect()
        await bob_socket.disconnect()

    async_to_sync(scenario)()


def test_avisa_los_cambios_de_reacciones_a_quienes_miran_el_canal(client, fx):
    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        assert (await socket.connect())[0]
        url = f"/api/v1/messages/{fx.welcome.id}/reactions"

        post = sync_to_async(client.post)
        added = await post(url, {"emoji": "🎉"}, format="json", **auth(fx.alice))
        assert added.status_code == 201
        assert await socket.receive_json_from(timeout=2) == {"event": "reactions.updated", **added.json()}

        delete = sync_to_async(client.delete)
        removed = await delete(f"{url}?emoji=%F0%9F%8E%89", **auth(fx.alice))
        assert await socket.receive_json_from(timeout=2) == {
            "event": "reactions.updated",
            "message_id": fx.welcome.id,
            "reactions": [],
        }
        assert removed.json()["reactions"] == []
        await socket.disconnect()

    async_to_sync(scenario)()


def test_no_avisa_las_reacciones_que_no_cambiaron_nada(client, fx):
    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        assert (await socket.connect())[0]
        url = f"/api/v1/messages/{fx.welcome.id}/reactions"

        post = sync_to_async(client.post)
        await post(url, {"emoji": "🎉"}, format="json", **auth(fx.alice))
        await socket.receive_json_from(timeout=2)
        await post(url, {"emoji": "🎉"}, format="json", **auth(fx.alice))
        await sync_to_async(client.delete)(f"{url}?emoji=%F0%9F%91%8D", **auth(fx.alice))
        assert await socket.receive_nothing(timeout=0.3)
        await socket.disconnect()

    async_to_sync(scenario)()


def test_las_reacciones_de_otro_canal_no_llegan(client, fx):
    other = Channel.objects.create(workspace=fx.acme, name="random", kind="public")
    message = other.messages.create(user=fx.alice, body="En random")

    async def scenario():
        socket = _communicator(fx.general.id, token_for(fx.bob))
        assert (await socket.connect())[0]

        post = sync_to_async(client.post)
        url = f"/api/v1/messages/{message.id}/reactions"
        response = await post(url, {"emoji": "🎉"}, format="json", **auth(fx.alice))
        assert response.status_code == 201
        assert await socket.receive_nothing(timeout=0.3)
        await socket.disconnect()

    async_to_sync(scenario)()
