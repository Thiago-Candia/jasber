import pytest
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError

THROTTLED = {"errors": ["Demasiados intentos. Probá de nuevo más tarde."]}


def _login(client, email, password="incorrecta", ip="10.0.0.1"):
    return client.post("/api/v1/login", {"email": email, "password": password}, format="json", REMOTE_ADDR=ip)


def test_login_limita_los_intentos_por_ip(client, fx):
    for _ in range(10):
        assert _login(client, fx.alice.email).status_code == 401

    response = _login(client, fx.alice.email, password="password123")
    assert response.status_code == 429
    assert response.json() == THROTTLED
    assert int(response["Retry-After"]) > 0

    assert _login(client, fx.alice.email, password="password123", ip="10.0.0.2").status_code == 200


def test_login_limita_los_intentos_por_cuenta_aunque_cambie_la_ip(client, fx):
    for attempt in range(20):
        assert _login(client, fx.alice.email.upper(), ip=f"10.0.1.{attempt}").status_code == 401

    assert _login(client, fx.alice.email, password="password123", ip="10.0.2.1").status_code == 429
    assert _login(client, fx.bob.email, password="password123", ip="10.0.2.1").status_code == 200


def test_recuperacion_de_contrasena_limita_los_pedidos(client, fx):
    for _ in range(10):
        response = client.post("/api/v1/password-resets", {"email": "nadie@example.com"}, format="json")
        assert response.status_code == 200

    response = client.post("/api/v1/password-resets", {"email": "nadie@example.com"}, format="json")
    assert response.status_code == 429
    assert response.json() == THROTTLED


def test_registro_limita_las_altas_por_ip(client, db):
    for number in range(10):
        payload = {"name": "N", "email": f"n{number}@example.com", "password": "password123"}
        assert client.post("/api/v1/register", payload, format="json").status_code == 201

    payload = {"name": "N", "email": "otro@example.com", "password": "password123"}
    assert client.post("/api/v1/register", payload, format="json").status_code == 429


def test_createsuperuser_exige_contrasena_de_8_caracteres():
    with pytest.raises(ValidationError):
        validate_password("corta")
    validate_password("una-clave-larga")
