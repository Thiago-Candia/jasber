# Jasber · Backend Django

API REST (`/api/v1`) con autenticación JWT, WebSocket de tiempo real (Django Channels) y back-office en `/admin/`.
Reemplaza al backend Rails de `../server/` con el mismo contrato de API. La documentación técnica (contrato,
tiempo real, modelos, archivos y configuración) está en [docs/server/](../docs/server/README.md).

## Requisitos

- Python 3.12 o superior
- PostgreSQL (opcional en desarrollo: sin `DATABASE_URL` se usa SQLite)
- Redis (solo en producción, para el tiempo real con más de un proceso)

## Puesta en marcha

```bash
cd server
python -m venv .venv
.venv/Scripts/activate        # Windows (en Linux/macOS: source .venv/bin/activate)
pip install -r requirements/dev.txt
python manage.py migrate
python manage.py seed
python manage.py runserver 3000
```

Se sirve en `http://localhost:3000`, el valor por defecto de `VITE_URL_API` del cliente, así que el frontend
(`cd client && npm run dev`) funciona sin cambios.

`python manage.py seed` crea `admin@example.com` y `ana@example.com` (contraseña `password123`, solo en desarrollo: con `DJANGO_DEBUG=false` el comando se niega a correr) dentro del workspace
"Equipo Jasber". `admin@example.com` puede entrar a `http://localhost:3000/admin/`.

## Tests y calidad

```bash
pytest                 # 143 tests: los de Rails portados + adjuntos, WebSocket, admin, seeds y regresiones de seguridad
ruff check . && ruff format --check .
```

Para correrlos contra PostgreSQL, definí `DATABASE_URL` (así lo hace CI en `.github/workflows/server-django.yml`).

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/register`, `/api/v1/login` | Registro e inicio de sesión → `{token, user}` |
| DELETE | `/api/v1/logout` | 204 (JWT stateless) |
| POST / PATCH | `/api/v1/password-resets`, `/api/v1/password-resets/:token` | Recuperación de contraseña |
| GET / PATCH | `/api/v1/profile` | Perfil (`name`, `avatar` multipart) |
| GET / POST | `/api/v1/workspaces` | Mis workspaces / crear (`name`, `image`) |
| GET / PATCH (o PUT) / DELETE | `/api/v1/workspaces/:id` | Detalle / editar y borrar (dueño) |
| POST | `/api/v1/workspaces/:id/invite`, `/api/v1/join/:token` | Invitaciones |
| GET / POST / DELETE | `/api/v1/workspaces/:id/memberships[/:id]` | Miembros (alta y baja: dueño) |
| GET / POST | `/api/v1/workspaces/:id/channels` | Canales accesibles / crear (`name`, `kind` opcional) |
| GET / PATCH (o PUT) / DELETE | `/api/v1/channels/:id` | Canal (editar y borrar: dueño del workspace) |
| GET / POST | `/api/v1/channels/:id/messages` | Mensajes (`body`, `files` multipart) |
| DELETE | `/api/v1/messages/:id` | Borrar un mensaje propio |
| GET / POST | `/api/v1/workspaces/:id/direct_messages/:user_id` | Mensajes directos |
| GET | `/api/v1/attachments/:id` | Descarga autenticada de un adjunto |
| WS | `/ws/channels/:id/?token=<jwt>`, `/ws/workspaces/:id/direct_messages/:user_id/?token=<jwt>` | Eventos `message.created` / `message.deleted`; cierre 4401 (token) o 4404 (sin acceso) |
| GET | `/up` | Health check |

Errores: siempre `{"errors": ["..."]}`. 401 sin token válido, 404 si el recurso no existe o no es accesible,
403 si sos miembro pero la acción es del dueño, 422 por validación (también ante tipos inválidos en el JSON),
413 si el cuerpo supera `MAX_REQUEST_SIZE_MB`.

## Variables de entorno

Ver [.env.example](.env.example). En producción son obligatorias `DJANGO_DEBUG=false`, `SECRET_KEY`,
`ALLOWED_HOSTS`, `FRONTEND_URL` y `DATABASE_URL`; recomendadas `REDIS_URL` y las `EMAIL_*`.

## Despliegue en Railway

Servicio con *Root Directory* `server` (usa `Dockerfile` y `railway.json`), PostgreSQL, Redis y un volumen en
`/data`. El dominio público de Railway se agrega solo a `ALLOWED_HOSTS` y `CSRF_TRUSTED_ORIGINS`. Paso a paso,
junto con el frontend, en [docs/despliegue-railway.md](../docs/despliegue-railway.md).
