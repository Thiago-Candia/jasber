from datetime import timedelta

import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator
from django.utils import timezone

from apps.chat import presence
from apps.chat.models import PresenceConnection
from apps.core.tokens import token_for
from apps.workspaces.models import Membership, Workspace
from config.asgi import application
from tests.conftest import auth, create_user

ORIGIN = [(b"origin", b"http://localhost:5173")]

pytestmark = pytest.mark.django_db(transaction=True)


def _workspace_socket(workspace_id, token):
    return WebsocketCommunicator(application, f"/ws/workspaces/{workspace_id}/?token={token}", headers=ORIGIN)


async def _open(workspace_id, user):
    socket = _workspace_socket(workspace_id, token_for(user))
    connected, _ = await socket.connect()
    assert connected
    return socket


def _presence_event(user, status):
    return {"event": "presence.changed", "user_id": user.id, "status": status}


def _statuses(client, workspace, user):
    response = client.get(f"/api/v1/workspaces/{workspace.id}/presence", **auth(user))
    assert response.status_code == 200
    return {item["user_id"]: item["status"] for item in response.json()}


def test_informa_el_estado_inicial_de_los_miembros(client, fx):
    assert client.get(f"/api/v1/workspaces/{fx.acme.id}/presence", **auth(fx.bob)).json() == [
        {"user_id": fx.alice.id, "status": "away"},
        {"user_id": fx.bob.id, "status": "away"},
    ]

    PresenceConnection.objects.create(user=fx.alice, channel_name="pestana-1", last_seen_at=timezone.now())
    assert _statuses(client, fx.acme, fx.bob) == {fx.alice.id: "online", fx.bob.id: "away"}


def test_la_presencia_solo_se_consulta_desde_el_workspace(client, fx):
    carol = create_user("Carol", "carol@example.com")

    assert client.get(f"/api/v1/workspaces/{fx.acme.id}/presence", **auth(carol)).status_code == 404
    assert client.get(f"/api/v1/workspaces/{fx.acme.id}/presence").status_code == 401


def test_avisa_en_linea_al_conectar_y_ausente_al_cerrar_la_ultima_pestana(client, fx):
    async def scenario():
        bob = await _open(fx.acme.id, fx.bob)
        assert await bob.receive_json_from(timeout=2) == _presence_event(fx.bob, "online")

        first_tab = await _open(fx.acme.id, fx.alice)
        assert await bob.receive_json_from(timeout=2) == _presence_event(fx.alice, "online")

        second_tab = await _open(fx.acme.id, fx.alice)
        assert await bob.receive_nothing(timeout=0.3)

        await first_tab.disconnect()
        assert await bob.receive_nothing(timeout=0.3)
        assert (await sync_to_async(_statuses)(client, fx.acme, fx.bob))[fx.alice.id] == "online"

        await second_tab.disconnect()
        assert await bob.receive_json_from(timeout=2) == _presence_event(fx.alice, "away")
        assert (await sync_to_async(_statuses)(client, fx.acme, fx.bob))[fx.alice.id] == "away"
        await bob.disconnect()

    async_to_sync(scenario)()
    assert not PresenceConnection.objects.exists()


def test_solo_avisa_a_los_miembros_de_los_workspaces_compartidos(fx):
    carol = create_user("Carol", "carol@example.com")
    other = Workspace.objects.create(name="Otro", owner=carol)
    Membership.objects.create(user=carol, workspace=other, role="owner")

    async def scenario():
        carol_socket = await _open(other.id, carol)
        assert await carol_socket.receive_json_from(timeout=2) == _presence_event(carol, "online")

        alice = await _open(fx.acme.id, fx.alice)
        assert await carol_socket.receive_nothing(timeout=0.3)
        await alice.disconnect()
        assert await carol_socket.receive_nothing(timeout=0.3)
        await carol_socket.disconnect()

    async_to_sync(scenario)()


def test_rechaza_el_socket_de_workspace_sin_acceso(fx):
    carol = create_user("Carol", "carol@example.com")

    async def assert_closed_with(socket, code):
        assert (await socket.connect())[0]
        assert await socket.receive_output(timeout=2) == {"type": "websocket.close", "code": code}

    async def scenario():
        await assert_closed_with(_workspace_socket(fx.acme.id, "basura"), 4401)
        await assert_closed_with(_workspace_socket(fx.acme.id, token_for(carol)), 4404)
        await assert_closed_with(_workspace_socket(999999, token_for(fx.bob)), 4404)

    async_to_sync(scenario)()
    assert not PresenceConnection.objects.exists()


def test_el_ping_limpia_las_conexiones_vencidas_de_otros(fx):
    stale_at = timezone.now() - presence.TTL - timedelta(seconds=1)

    async def scenario():
        alice = await _open(fx.acme.id, fx.alice)
        await alice.receive_json_from(timeout=2)
        await sync_to_async(PresenceConnection.objects.create)(
            user=fx.bob, channel_name="pestana-caida", last_seen_at=stale_at
        )

        await alice.send_json_to({"type": "ping"})
        events = [await alice.receive_json_from(timeout=2), await alice.receive_json_from(timeout=2)]
        assert _presence_event(fx.bob, "away") in events
        assert {"event": "pong"} in events
        await alice.disconnect()

    async_to_sync(scenario)()
    assert not PresenceConnection.objects.filter(channel_name="pestana-caida").exists()


def test_el_ping_renueva_la_conexion(fx):
    async def scenario():
        socket = await _open(fx.acme.id, fx.alice)
        await socket.receive_json_from(timeout=2)
        old = timezone.now() - timedelta(minutes=10)
        await sync_to_async(PresenceConnection.objects.update)(last_seen_at=old)

        await socket.send_json_to({"type": "ping"})
        assert await socket.receive_json_from(timeout=2) == {"event": "pong"}
        connection = await sync_to_async(PresenceConnection.objects.get)()
        assert connection.last_seen_at > old
        await socket.disconnect()

    async_to_sync(scenario)()


def test_las_conexiones_vencidas_no_cuentan_y_se_limpian_al_conectar(client, fx):
    stale_at = timezone.now() - presence.TTL - timedelta(seconds=1)
    PresenceConnection.objects.create(user=fx.alice, channel_name="pestana-caida", last_seen_at=stale_at)
    assert _statuses(client, fx.acme, fx.bob)[fx.alice.id] == "away"

    async def scenario():
        bob = await _open(fx.acme.id, fx.bob)
        events = [await bob.receive_json_from(timeout=2), await bob.receive_json_from(timeout=2)]
        assert _presence_event(fx.alice, "away") in events
        assert _presence_event(fx.bob, "online") in events
        await bob.disconnect()

    async_to_sync(scenario)()
    assert not PresenceConnection.objects.filter(channel_name="pestana-caida").exists()


def test_quitar_a_alguien_del_workspace_cierra_su_socket_y_borra_su_conexion(client, fx):
    membership = fx.acme.memberships.get(user=fx.bob)

    async def scenario():
        alice = await _open(fx.acme.id, fx.alice)
        await alice.receive_json_from(timeout=2)
        bob = await _open(fx.acme.id, fx.bob)
        assert await alice.receive_json_from(timeout=2) == _presence_event(fx.bob, "online")
        await bob.receive_json_from(timeout=2)

        delete = sync_to_async(client.delete)
        response = await delete(f"/api/v1/workspaces/{fx.acme.id}/memberships/{membership.id}", **auth(fx.alice))
        assert response.status_code == 204
        assert await bob.receive_output(timeout=2) == {"type": "websocket.close", "code": 4404}
        await bob.disconnect()
        assert await alice.receive_nothing(timeout=0.3)
        await alice.disconnect()

    async_to_sync(scenario)()
    assert not PresenceConnection.objects.filter(user=fx.bob).exists()
