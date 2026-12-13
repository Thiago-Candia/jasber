# Despliegue en Railway

Jasber se despliega en un único proyecto de Railway con cuatro piezas: el backend (`server/`), el frontend
(`client/`), PostgreSQL y Redis. Los dos servicios de código se construyen con su propio `Dockerfile` y
`railway.json`, y se despliegan desde la rama `main` (ver [flujo-de-ramas.md](flujo-de-ramas.md)).

```text
navegador ──► jasber-web (Caddy, client/)  ──► archivos estáticos del build de Vite
        └──► jasber-api (daphne, server/) ──► PostgreSQL · Redis · volumen /data
```

## 1. Crear el proyecto

1. En Railway: *New Project* → *Deploy from GitHub repo* → elegir el repositorio.
2. Agregar *Database → PostgreSQL* y *Database → Redis*.

## 2. Servicio del backend (`jasber-api`)

| Ajuste | Valor |
|---|---|
| *Root Directory* | `server` |
| *Branch* | `main` |
| Volumen | montado en `/data` (avatares, imágenes de workspace y adjuntos) |
| Dominio | *Settings → Networking → Generate Domain* |

Variables:

| Variable | Valor |
|---|---|
| `DJANGO_DEBUG` | `false` |
| `SECRET_KEY` | `python -c "import secrets; print(secrets.token_urlsafe(50))"` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |
| `FRONTEND_URL` | `https://${{jasber-web.RAILWAY_PUBLIC_DOMAIN}}` |
| `EMAIL_*` | Opcionales: sin `EMAIL_HOST` los mails de recuperación se imprimen en los logs. |

`ALLOWED_HOSTS` y `CSRF_TRUSTED_ORIGINS` no hace falta definirlos: `settings.py` agrega solo el dominio público
que Railway inyecta en `RAILWAY_PUBLIC_DOMAIN`, además de `healthcheck.railway.app` para el health check de `/up`.
Si se usa un dominio propio, se suma en esas dos variables.

Al arrancar, `docker-entrypoint.sh` corre las migraciones.

`python manage.py seed` no corre en producción (falla con `DJANGO_DEBUG=false`): crearía `admin@example.com` con acceso al back-office y la
contraseña `password123`, publicada en el repositorio. Para el back-office, crear un administrador
propio con una contraseña fuerte:

```powershell
railway ssh --service jasber-api python manage.py createsuperuser
```

## 3. Servicio del frontend (`jasber-web`)

| Ajuste | Valor |
|---|---|
| *Root Directory* | `client` |
| *Branch* | `main` |
| Dominio | *Settings → Networking → Generate Domain* |

Variables (Vite las incrusta en el bundle al compilar, por eso son *build args* del `Dockerfile`):

| Variable | Valor |
|---|---|
| `VITE_URL_API` | `https://${{jasber-api.RAILWAY_PUBLIC_DOMAIN}}` |
| `VITE_URL_WS` | Opcional: por defecto se deriva de `VITE_URL_API` (`wss://…`). |

El contenedor compila con Node y sirve `dist/` con Caddy en el puerto `$PORT`. `client/Caddyfile` manda toda ruta
que no sea un archivo a `index.html` (React Router) y cachea `/assets/*` como inmutable. Si cambia
`VITE_URL_API`, hay que volver a desplegar el frontend para que el bundle lo tome.

## 4. Verificar

1. `https://<jasber-api>/up` responde 200.
2. `https://<jasber-web>/` carga el login; una ruta interna recargada (F5) no da 404.
3. Registrar dos cuentas, crear un workspace e invitar a la segunda; enviar un mensaje: debe aparecer en tiempo
   real en la otra sesión (WebSocket sobre `wss://`).
4. Subir un adjunto y volver a desplegar el backend: el archivo sigue disponible (volumen en `/data`).
