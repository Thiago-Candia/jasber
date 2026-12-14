from datetime import timedelta

import pytest
from django.utils import timezone

from apps.chat.models import Channel, Message
from tests.conftest import auth, create_user


def _url(channel):
    return f"/api/v1/channels/{channel.id}/messages"


def _fill(channel, user, count):
    start = timezone.now() - timedelta(days=1)
    created = []
    for number in range(count):
        message = Message.objects.create(channel=channel, user=user, body=f"m{number}")
        Message.objects.filter(pk=message.pk).update(created_at=start + timedelta(seconds=number))
        created.append(message.pk)
    return created


@pytest.fixture
def history(fx):
    fx.welcome.delete()
    return _fill(fx.general, fx.alice, 120)


def _ids(response):
    return [m["id"] for m in response.json()]


def test_sin_parametros_devuelve_la_ultima_pagina(client, fx, history):
    response = client.get(_url(fx.general), **auth(fx.bob))
    assert response.status_code == 200
    assert _ids(response) == history[-50:]
    assert response["X-Has-More"] == "true"


def test_before_devuelve_los_mensajes_anteriores_en_orden(client, fx, history):
    response = client.get(_url(fx.general), {"before": history[70], "limit": 30}, **auth(fx.bob))
    assert _ids(response) == history[40:70]
    assert response["X-Has-More"] == "true"


def test_recorre_todo_el_historial_sin_duplicados_ni_huecos(client, fx, history):
    response = client.get(_url(fx.general), {"limit": 40}, **auth(fx.bob))
    loaded = _ids(response)
    while response["X-Has-More"] == "true":
        response = client.get(_url(fx.general), {"before": loaded[0], "limit": 40}, **auth(fx.bob))
        loaded = _ids(response) + loaded
    assert loaded == history


def test_la_ultima_pagina_avisa_que_no_hay_mas(client, fx, history):
    response = client.get(_url(fx.general), {"before": history[10]}, **auth(fx.bob))
    assert _ids(response) == history[:10]
    assert response["X-Has-More"] == "false"


def test_un_canal_corto_no_tiene_mas(client, fx):
    response = client.get(_url(fx.general), **auth(fx.bob))
    assert _ids(response) == [fx.welcome.id]
    assert response["X-Has-More"] == "false"


def test_el_limite_se_recorta_al_maximo(client, fx, history, settings):
    settings.MESSAGES_MAX_PAGE_SIZE = 25
    response = client.get(_url(fx.general), {"limit": 1000}, **auth(fx.bob))
    assert _ids(response) == history[-25:]


def test_respeta_el_tamano_de_pagina_configurado(client, fx, history, settings):
    settings.MESSAGES_PAGE_SIZE = 10
    assert _ids(client.get(_url(fx.general), **auth(fx.bob))) == history[-10:]


def test_ordena_por_fecha_y_desempata_por_id(client, fx):
    fx.welcome.delete()
    ids = _fill(fx.general, fx.alice, 4)
    same_time = timezone.now() - timedelta(hours=1)
    Message.objects.filter(pk__in=ids).update(created_at=same_time)
    Message.objects.filter(pk=ids[0]).update(created_at=same_time + timedelta(seconds=5))
    response = client.get(_url(fx.general), {"before": ids[0], "limit": 2}, **auth(fx.bob))
    assert _ids(response) == ids[2:4]
    older = client.get(_url(fx.general), {"before": ids[2], "limit": 2}, **auth(fx.bob))
    assert _ids(older) == ids[1:2]
    assert older["X-Has-More"] == "false"


def test_un_cursor_borrado_sigue_paginando_por_id(client, fx, history):
    Message.objects.filter(pk=history[60]).delete()
    response = client.get(_url(fx.general), {"before": history[60], "limit": 5}, **auth(fx.bob))
    assert _ids(response) == history[55:60]


def test_no_usa_mensajes_de_otro_canal_como_cursor(client, fx, history):
    random = Channel.objects.create(workspace=fx.acme, name="random", kind="public")
    foreign = Message.objects.create(channel=random, user=fx.alice, body="otro canal")
    response = client.get(_url(fx.general), {"before": foreign.id, "limit": 200}, **auth(fx.bob))
    assert response.status_code == 200
    assert "otro canal" not in [m["body"] for m in response.json()]


@pytest.mark.parametrize(
    ("params", "error"),
    [
        ({"limit": "0"}, "Limit no es válido"),
        ({"limit": "-5"}, "Limit no es válido"),
        ({"limit": "diez"}, "Limit no es válido"),
        ({"before": "abc"}, "Before no es válido"),
        ({"before": "9" * 30}, "Before no es válido"),
        ({"before": "²"}, "Before no es válido"),
    ],
)
def test_parametros_invalidos_responden_422(client, fx, params, error):
    response = client.get(_url(fx.general), params, **auth(fx.bob))
    assert response.status_code == 422
    assert response.json() == {"errors": [error]}


def test_un_canal_privado_ajeno_responde_404_aunque_pagine(client, fx):
    secreto = Channel.objects.create(workspace=fx.acme, name="secreto", kind="private")
    message = Message.objects.create(channel=secreto, user=fx.alice, body="x")
    response = client.get(_url(secreto), {"before": message.id + 1}, **auth(fx.bob))
    assert response.status_code == 404


def test_sin_autenticacion_responde_401(client, fx):
    assert client.get(_url(fx.general), {"limit": 5}).status_code == 401


def test_los_directos_tambien_paginan(client, fx):
    direct = Channel.direct_between(fx.acme, fx.alice, fx.bob)
    ids = _fill(direct, fx.alice, 12)
    url = f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{fx.bob.id}"
    latest = client.get(url, {"limit": 5}, **auth(fx.alice))
    assert _ids(latest) == ids[-5:]
    assert latest["X-Has-More"] == "true"
    older = client.get(url, {"before": ids[2], "limit": 5}, **auth(fx.alice))
    assert _ids(older) == ids[:2]
    assert older["X-Has-More"] == "false"


def test_un_directo_con_alguien_de_fuera_del_workspace_responde_404(client, fx):
    outsider = create_user("Fuera", "fuera@example.com")
    url = f"/api/v1/workspaces/{fx.acme.id}/direct_messages/{outsider.id}"
    assert client.get(url, {"limit": 5}, **auth(fx.alice)).status_code == 404


def test_expone_el_header_por_cors(client, fx):
    response = client.get(_url(fx.general), HTTP_ORIGIN="http://localhost:5173", **auth(fx.bob))
    assert "X-Has-More" in response["Access-Control-Expose-Headers"]
