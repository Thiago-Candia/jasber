import runpy
from pathlib import Path

SETTINGS_PATH = Path(__file__).resolve().parent.parent / "config" / "settings.py"


def _load_settings(monkeypatch, **env):
    for name in ("RAILWAY_PUBLIC_DOMAIN", "ALLOWED_HOSTS", "CSRF_TRUSTED_ORIGINS"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    return runpy.run_path(str(SETTINGS_PATH))


def test_dominio_publico_de_railway_se_agrega_a_hosts_y_csrf(monkeypatch):
    settings = _load_settings(monkeypatch, RAILWAY_PUBLIC_DOMAIN="jasber-api.up.railway.app")

    assert "jasber-api.up.railway.app" in settings["ALLOWED_HOSTS"]
    assert "https://jasber-api.up.railway.app" in settings["CSRF_TRUSTED_ORIGINS"]


def test_dominio_de_railway_no_se_duplica(monkeypatch):
    settings = _load_settings(
        monkeypatch,
        RAILWAY_PUBLIC_DOMAIN="jasber-api.up.railway.app",
        ALLOWED_HOSTS="jasber-api.up.railway.app",
        CSRF_TRUSTED_ORIGINS="https://jasber-api.up.railway.app",
    )

    assert settings["ALLOWED_HOSTS"].count("jasber-api.up.railway.app") == 1
    assert settings["CSRF_TRUSTED_ORIGINS"] == ["https://jasber-api.up.railway.app"]


def test_sin_railway_no_se_agregan_dominios(monkeypatch):
    settings = _load_settings(monkeypatch)

    assert settings["CSRF_TRUSTED_ORIGINS"] == []
    assert settings["ALLOWED_HOSTS"] == ["localhost", "127.0.0.1", "[::1]", "healthcheck.railway.app"]
