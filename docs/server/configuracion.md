# Configuración del backend

Todo lo sensible o dependiente del entorno se lee de variables de entorno (`config/settings.py`). La lista completa con valores de ejemplo está en `server/.env.example`.

## Variables de entorno

Copiar `server/.env.example` a `server/.env` (o definirlas en el panel de Railway). Nunca subir valores reales.

| Variable | Descripción |
|---|---|
| `DJANGO_DEBUG` | Modo desarrollo. |
| `SECRET_KEY` | Obligatoria con `DJANGO_DEBUG=false`. Se genera con `python -c "import secrets; print(secrets.token_urlsafe(50))"`. |
| `JWT_SECRET` | Opcional: clave distinta para firmar los JWT. Por defecto se usa `SECRET_KEY`. |
| `ALLOWED_HOSTS` | Hosts aceptados. `healthcheck.railway.app` se agrega siempre (ver más abajo). |
| `FRONTEND_URL` | Origen del frontend: se usa para CORS, para el WebSocket y para el link del mail de recuperación. |
| `CSRF_TRUSTED_ORIGINS` | Orígenes confiables para CSRF (admin). |
| `DATABASE_URL` | Sin ella se usa SQLite local; en producción, PostgreSQL. Railway la inyecta con el plugin de PostgreSQL. |
| `REDIS_URL` | Capa de canales del tiempo real. Sin ella se usa una capa en memoria, que solo sirve con un proceso. |
| `MEDIA_ROOT` | Imágenes públicas (avatares e imágenes de workspace). |
| `PRIVATE_MEDIA_ROOT` | Adjuntos de mensajes (solo se sirven por la vista autenticada). |
| `MAX_ATTACHMENT_SIZE_MB`, `MAX_ATTACHMENTS_PER_MESSAGE`, `MAX_IMAGE_SIZE_MB` | Límites de archivos. |
| `MAX_REQUEST_SIZE_MB` | Corta requests gigantes antes de leerlas completas. Por defecto: adjuntos × cantidad + 1 MB. |
| `BLOCKED_ATTACHMENT_EXTENSIONS` | Extensiones no aceptadas como adjunto, separadas por comas. |
| `SECURE_HSTS_SECONDS` | HSTS en producción. |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `DEFAULT_FROM_EMAIL` | SMTP. Sin `EMAIL_HOST` los mails se imprimen en la consola. |

## Comportamientos de `settings.py`

- **Health check de Railway**: Railway hace el health check con el host `healthcheck.railway.app`. Sin él en `ALLOWED_HOSTS`, `/up` respondería 400 y el deploy nunca quedaría sano. Además `/up` está exento de la redirección a HTTPS, porque el health check entra por HTTP interno.
- **Mail**: con `EMAIL_ASYNC` activo (por defecto) el envío corre en un hilo aparte, equivalente a `deliver_later`, así no bloquea la respuesta HTTP.
- **Logging**: Django y daphne tienen su propio handler con `propagate: False`; sin eso cada línea se imprimiría dos veces.

## ASGI (`config/asgi.py`)

`get_asgi_application()` se llama antes de importar `channels` y las rutas del WebSocket, porque esos imports necesitan Django ya configurado. Por eso `ruff.toml` ignora la regla `E402` en ese archivo.

## Docker y Railway

- En el build, `collectstatic` corre con `SECRET_KEY=build-only`: no necesita secretos reales.
- El contenedor arranca como root solo para ajustar permisos del volumen. Railway monta el volumen en `/data` como root al arrancar (el `chown` del build no aplica), así que `docker-entrypoint.sh`, si corre como root, crea las carpetas de `/data`, les asigna dueño y vuelve a ejecutarse como el usuario `app` (`setpriv`) para migrar y levantar daphne.
