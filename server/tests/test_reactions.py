from urllib.parse import quote

import pytest
from django.db import IntegrityError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.chat.models import Channel, ChannelMembership, Message, Reaction
from apps.core.validation import ValidationFailed
from apps.workspaces.models import Membership
from tests.conftest import auth, create_user


def _url(message):
    return f"/api/v1/messages/{message.id}/reactions"


def _react(client, message, user, emoji="👍"):
    return client.post(_url(message), {"emoji": emoji}, format="json", **auth(user))


def _unreact(client, message, user, emoji="👍"):
    return client.delete(f"{_url(message)}?emoji={quote(emoji)}", **auth(user))


def _private_channel(fx, *members):
    channel = Channel.objects.create(workspace=fx.acme, name="secreto", kind="private")
    for member in members:
        ChannelMembership.objects.create(user=member, channel=channel)
    return channel


def test_una_persona_no_puede_repetir_el_mismo_emoji_en_un_mensaje(fx):
    Reaction.objects.create(message=fx.welcome, user=fx.bob, emoji="👍")
    with pytest.raises(IntegrityError), transaction.atomic():
        Reaction.objects.create(message=fx.welcome, user=fx.bob, emoji="👍")
    Reaction.objects.create(message=fx.welcome, user=fx.bob, emoji="🎉")
    Reaction.objects.create(message=fx.welcome, user=fx.alice, emoji="👍")
    assert fx.welcome.reactions.count() == 3


@pytest.mark.parametrize(
    ("emoji", "error"),
    [
        (None, "Emoji no puede estar en blanco"),
        ("  ", "Emoji no puede estar en blanco"),
        (" 👍", "Emoji no es válido"),
        ("👍" * 33, "Emoji es demasiado largo (32 caracteres máximo)"),
    ],
)
def test_valida_el_emoji(fx, emoji, error):
    with pytest.raises(ValidationFailed) as caught:
        Reaction(message=fx.welcome, user=fx.bob, emoji=emoji).validate()
    assert caught.value.errors == [error]


def test_acepta_emojis_compuestos(fx):
    Reaction(message=fx.welcome, user=fx.bob, emoji="👩🏽‍💻").validate()
    Reaction(message=fx.welcome, user=fx.bob, emoji="🇦🇷").validate()


def test_las_reacciones_se_borran_con_el_mensaje(fx):
    Reaction.objects.create(message=fx.welcome, user=fx.bob, emoji="👍")
    fx.welcome.delete()
    assert Reaction.objects.count() == 0


def test_agrega_la_reaccion_propia_y_devuelve_las_del_mensaje(client, fx):
    Reaction.objects.create(message=fx.welcome, user=fx.alice, emoji="🎉")

    response = _react(client, fx.welcome, fx.bob)

    assert response.status_code == 201
    assert response.json() == {
        "message_id": fx.welcome.id,
        "reactions": [{"emoji": "🎉", "user_ids": [fx.alice.id]}, {"emoji": "👍", "user_ids": [fx.bob.id]}],
    }


def test_agregar_dos_veces_el_mismo_emoji_no_lo_duplica(client, fx):
    assert _react(client, fx.welcome, fx.bob).status_code == 201
    again = _react(client, fx.welcome, fx.bob)

    assert again.status_code == 200
    assert again.json()["reactions"] == [{"emoji": "👍", "user_ids": [fx.bob.id]}]
    assert fx.welcome.reactions.count() == 1


def test_quita_solo_la_reaccion_propia(client, fx):
    _react(client, fx.welcome, fx.alice)
    _react(client, fx.welcome, fx.bob)

    response = _unreact(client, fx.welcome, fx.bob)

    assert response.status_code == 200
    assert response.json() == {"message_id": fx.welcome.id, "reactions": [{"emoji": "👍", "user_ids": [fx.alice.id]}]}


def test_quitar_una_reaccion_que_no_existe_no_cambia_nada(client, fx):
    _react(client, fx.welcome, fx.alice)

    response = _unreact(client, fx.welcome, fx.bob)

    assert response.status_code == 200
    assert response.json()["reactions"] == [{"emoji": "👍", "user_ids": [fx.alice.id]}]


def test_quita_emojis_compuestos(client, fx):
    _react(client, fx.welcome, fx.bob, "👩🏽‍💻")

    response = _unreact(client, fx.welcome, fx.bob, "👩🏽‍💻")

    assert response.json()["reactions"] == []


def test_rechaza_un_emoji_vacio_con_422(client, fx):
    response = client.post(_url(fx.welcome), {}, format="json", **auth(fx.bob))
    assert response.status_code == 422
    assert response.json() == {"errors": ["Emoji no puede estar en blanco"]}
    assert client.delete(_url(fx.welcome), **auth(fx.bob)).status_code == 422
    assert client.post(_url(fx.welcome), {"emoji": ["👍"]}, format="json", **auth(fx.bob)).status_code == 422


def test_pide_autenticacion(client, fx):
    assert client.post(_url(fx.welcome), {"emoji": "👍"}, format="json").status_code == 401


def test_no_se_puede_reaccionar_en_un_canal_sin_acceso(client, fx):
    secret = _private_channel(fx, fx.alice)
    message = Message.objects.create(channel=secret, user=fx.alice, body="Solo para mí")
    Reaction.objects.create(message=message, user=fx.alice, emoji="👍")

    assert _react(client, message, fx.bob).status_code == 404
    assert _unreact(client, message, fx.bob).status_code == 404
    assert message.reactions.count() == 1


def test_no_se_puede_reaccionar_desde_otro_workspace(client, fx):
    outsider = create_user("Ajeno", "ajeno@example.com")
    assert _react(client, fx.welcome, outsider).status_code == 404
    missing = client.post("/api/v1/messages/999999/reactions", {"emoji": "👍"}, format="json", **auth(fx.bob))
    assert missing.status_code == 404


def test_en_un_directo_reaccionan_solo_sus_miembros(client, fx):
    carol = create_user("Carol", "carol@example.com")
    Membership.objects.create(user=carol, workspace=fx.acme, role="member")
    direct = Channel.direct_between(fx.acme, fx.alice, fx.bob)
    message = Message.objects.create(channel=direct, user=fx.alice, body="Hola Bob")

    assert _react(client, message, fx.bob).status_code == 201
    assert _react(client, message, carol).status_code == 404


def test_los_mensajes_incluyen_sus_reacciones_en_orden_de_creacion(client, fx):
    _react(client, fx.welcome, fx.bob, "🎉")
    _react(client, fx.welcome, fx.alice, "👍")
    _react(client, fx.welcome, fx.alice, "🎉")

    messages = client.get(f"/api/v1/channels/{fx.general.id}/messages", **auth(fx.bob)).json()

    assert messages[0]["reactions"] == [
        {"emoji": "🎉", "user_ids": [fx.bob.id, fx.alice.id]},
        {"emoji": "👍", "user_ids": [fx.alice.id]},
    ]


def test_un_mensaje_nuevo_llega_sin_reacciones(client, fx):
    response = client.post(f"/api/v1/channels/{fx.general.id}/messages", {"body": "Hola"}, **auth(fx.bob))
    assert response.json()["reactions"] == []


def test_el_historial_no_hace_una_consulta_por_mensaje(client, fx):
    url = f"/api/v1/channels/{fx.general.id}/messages"

    def count_queries():
        with CaptureQueriesContext(connection) as context:
            assert client.get(url, **auth(fx.bob)).status_code == 200
        return len(context.captured_queries)

    baseline = count_queries()
    for index in range(5):
        message = Message.objects.create(channel=fx.general, user=fx.alice, body=f"Mensaje {index}")
        Reaction.objects.create(message=message, user=fx.bob, emoji="👍")

    assert count_queries() == baseline
