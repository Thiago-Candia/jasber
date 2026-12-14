import pytest
from asgiref.sync import async_to_sync, sync_to_async
from channels.testing import WebsocketCommunicator

from apps.chat.models import Channel, ChannelMembership, Message, ReadState
from apps.core.tokens import token_for
from apps.workspaces.models import Membership, Workspace
from config.asgi import application
from tests.conftest import auth, create_user

ORIGIN = [(b"origin", b"http://localhost:5173")]


def _summary(client, workspace, user):
    response = client.get(f"/api/v1/workspaces/{workspace.id}/unread", **auth(user))
    assert response.status_code == 200
    return {entry["conversation"]: entry for entry in response.json()}


def _counts(client, workspace, user):
    return {key: entry["unread_count"] for key, entry in _summary(client, workspace, user).items()}


def _post(client, channel, user, body):
    response = client.post(f"/api/v1/channels/{channel.id}/messages", {"body": body}, format="json", **auth(user))
    assert response.status_code == 201
    return response.json()


def _post_direct(client, workspace, sender, recipient, body):
    url = f"/api/v1/workspaces/{workspace.id}/direct_messages/{recipient.id}"
    response = client.post(url, {"body": body}, format="json", **auth(sender))
    assert response.status_code == 201
    return response.json()


def _read(client, channel, user, **data):
    return client.post(f"/api/v1/channels/{channel.id}/read", data, format="json", **auth(user))


def test_cuenta_los_mensajes_de_otros_sin_leer(client, fx):
    assert _counts(client, fx.acme, fx.bob) == {f"channel:{fx.general.id}": 1}
    assert _counts(client, fx.acme, fx.alice) == {f"channel:{fx.general.id}": 0}

    _post(client, fx.general, fx.alice, "Hola")
    _post(client, fx.general, fx.alice, "¿Están?")

    assert _counts(client, fx.acme, fx.bob)[f"channel:{fx.general.id}"] == 3


def test_los_mensajes_propios_no_suman(client, fx):
    _read(client, fx.general, fx.bob)
    _post(client, fx.general, fx.bob, "Mío")

    assert _counts(client, fx.acme, fx.bob)[f"channel:{fx.general.id}"] == 0


def test_marcar_leido_limpia_el_contador_y_guarda_la_marca(client, fx):
    second = _post(client, fx.general, fx.alice, "Nuevo")

    response = _read(client, fx.general, fx.bob)

    assert response.status_code == 200
    assert response.json() == {
        "conversation": f"channel:{fx.general.id}",
        "channel_id": fx.general.id,
        "unread_count": 0,
        "last_read_message_id": second["id"],
    }
    assert _summary(client, fx.acme, fx.bob)[f"channel:{fx.general.id}"]["last_read_message_id"] == second["id"]


def test_marcar_hasta_un_mensaje_deja_los_posteriores_sin_leer(client, fx):
    second = _post(client, fx.general, fx.alice, "Segundo")
    _post(client, fx.general, fx.alice, "Tercero")

    entry = _read(client, fx.general, fx.bob, message_id=second["id"]).json()

    assert entry["last_read_message_id"] == second["id"]
    assert entry["unread_count"] == 1


def test_la_marca_no_retrocede_ni_pasa_del_ultimo_mensaje(client, fx):
    latest = _post(client, fx.general, fx.alice, "Último")

    beyond = _read(client, fx.general, fx.bob, message_id=latest["id"] + 100).json()
    behind = _read(client, fx.general, fx.bob, message_id=fx.welcome.id).json()

    assert beyond["last_read_message_id"] == latest["id"]
    assert behind["last_read_message_id"] == latest["id"]
    assert ReadState.objects.get(user=fx.bob, channel=fx.general).last_read_message_id == latest["id"]


@pytest.mark.parametrize("value", ["abc", -1, True])
def test_rechaza_un_message_id_invalido(client, fx, value):
    response = _read(client, fx.general, fx.bob, message_id=value)

    assert response.status_code == 422
    assert response.json() == {"errors": ["Message_id no es válido"]}


def test_los_directos_se_cuentan_por_persona(client, fx):
    _post_direct(client, fx.acme, fx.alice, fx.bob, "Hola Bob")

    assert _counts(client, fx.acme, fx.bob)[f"dm:{fx.alice.id}"] == 1
    assert _counts(client, fx.acme, fx.alice)[f"dm:{fx.bob.id}"] == 0

    read = client.post(f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{fx.alice.id}/read", **auth(fx.bob))

    assert read.status_code == 200
    assert read.json()["conversation"] == f"dm:{fx.alice.id}"
    assert _counts(client, fx.acme, fx.bob)[f"dm:{fx.alice.id}"] == 0


def test_el_directo_con_uno_mismo_no_tiene_no_leidos(client, fx):
    _post_direct(client, fx.acme, fx.bob, fx.bob, "Nota")

    assert _counts(client, fx.acme, fx.bob)[f"dm:{fx.bob.id}"] == 0


def test_no_informa_conversaciones_ajenas(client, fx):
    secret = Channel.objects.create(workspace=fx.acme, name="secreto", kind="private")
    ChannelMembership.objects.create(user=fx.alice, channel=secret)
    Message.objects.create(channel=secret, user=fx.alice, body="Solo Alice")
    carol = create_user("Carol", "carol@example.com")
    Membership.objects.create(user=carol, workspace=fx.acme, role="member")
    direct = Channel.direct_between(fx.acme, fx.alice, fx.bob)
    Message.objects.create(channel=direct, user=fx.alice, body="Privado")

    assert set(_counts(client, fx.acme, carol)) == {f"channel:{fx.general.id}"}
    assert _read(client, secret, carol).status_code == 404
    assert _read(client, direct, carol).status_code == 404


def test_los_no_leidos_requieren_ser_miembro(client, fx):
    carol = create_user("Carol", "carol@example.com")
    other = Workspace.objects.create(name="Otro", owner=carol, invite_token="otro-token")

    assert client.get(f"/api/v1/workspaces/{fx.acme.id}/unread", **auth(carol)).status_code == 404
    assert client.get(f"/api/v1/workspaces/{fx.acme.id}/unread").status_code == 401
    assert _read(client, fx.general, carol).status_code == 404
    assert (
        client.post(f"/api/v1/workspaces/{other.id}/direct_messages/{fx.alice.id}/read", **auth(carol)).status_code
        == 404
    )


def test_borrar_un_mensaje_lo_descuenta(client, fx):
    message = _post(client, fx.general, fx.alice, "Me borro")
    assert _counts(client, fx.acme, fx.bob)[f"channel:{fx.general.id}"] == 2

    assert client.delete(f"/api/v1/messages/{message['id']}", **auth(fx.alice)).status_code == 204

    assert _counts(client, fx.acme, fx.bob)[f"channel:{fx.general.id}"] == 1


async def _open_workspace(workspace_id, user):
    socket = WebsocketCommunicator(
        application, f"/ws/workspaces/{workspace_id}/?token={token_for(user)}", headers=ORIGIN
    )
    connected, _ = await socket.connect()
    assert connected
    return socket


async def _next_unread(socket):
    while True:
        event = await socket.receive_json_from(timeout=2)
        if event["event"] == "unread.changed":
            return event


@pytest.mark.django_db(transaction=True)
def test_avisa_en_tiempo_real_los_contadores(client, fx):
    async def scenario():
        bob_phone = await _open_workspace(fx.acme.id, fx.bob)
        alice = await _open_workspace(fx.acme.id, fx.alice)

        message = await sync_to_async(_post)(client, fx.general, fx.alice, "En vivo")
        assert await _next_unread(bob_phone) == {
            "event": "unread.changed",
            "conversation": f"channel:{fx.general.id}",
            "channel_id": fx.general.id,
            "unread_count": 2,
            "last_read_message_id": 0,
        }

        await sync_to_async(_read)(client, fx.general, fx.bob)
        event = await _next_unread(bob_phone)
        assert event["unread_count"] == 0
        assert event["last_read_message_id"] == message["id"]

        await bob_phone.disconnect()
        await alice.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_el_aviso_no_llega_a_otros_espacios_ni_a_quien_escribe(client, fx):
    other = Workspace.objects.create(name="Otro", owner=fx.bob, invite_token="otro-token")
    Membership.objects.create(user=fx.bob, workspace=other, role="owner")
    Membership.objects.create(user=fx.alice, workspace=other, role="member")

    async def scenario():
        bob_other = await _open_workspace(other.id, fx.bob)
        alice = await _open_workspace(fx.acme.id, fx.alice)
        await sync_to_async(_post)(client, fx.general, fx.alice, "Solo Acme")

        for socket in (bob_other, alice):
            while not await socket.receive_nothing(timeout=0.3):
                assert (await socket.receive_json_from())["event"] != "unread.changed"
        await bob_other.disconnect()
        await alice.disconnect()

    async_to_sync(scenario)()


@pytest.mark.django_db(transaction=True)
def test_las_conversaciones_abiertas_ignoran_el_aviso(client, fx):
    async def scenario():
        socket = WebsocketCommunicator(
            application, f"/ws/channels/{fx.general.id}/?token={token_for(fx.bob)}", headers=ORIGIN
        )
        connected, _ = await socket.connect()
        assert connected
        await sync_to_async(_post)(client, fx.general, fx.alice, "Hola")
        assert (await socket.receive_json_from(timeout=2))["event"] == "message.created"
        assert await socket.receive_nothing(timeout=0.3)
        await socket.disconnect()

    async_to_sync(scenario)()
