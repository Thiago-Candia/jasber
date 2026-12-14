# Modelos

## Usuario (`apps/accounts/models.py`)

- `EMAIL_REGEXP` es una aproximación de `URI::MailTo::EMAIL_REGEXP` de Ruby.
- `PASSWORD_MAX_BYTES = 72` es el límite de bcrypt que aplica `has_secure_password`.
- `MAX_STRING_LENGTH = 255` es el largo de las columnas `varchar`.
- La contraseña se guarda en la misma columna que usaba `has_secure_password` en Rails (`password_digest`).
- `check_password` acepta además hashes bcrypt crudos de Rails (`$2a$...`) y los vuelve a hashear al vuelo con el hasher de Django.
- Permisos del Django Admin: solo los usuarios con `admin = true` entran al back-office (como `Admin::BaseController`).

### Validaciones

Mismas reglas y mensajes que `app/models/user.rb`, en el mismo orden: `has_secure_password`, nombre, email (presencia, unicidad, formato) y al final el largo mínimo de la contraseña.

Como en `has_secure_password`, `""` y `nil` no asignan contraseña; una contraseña de solo espacios es válida.

## Canales (`apps/chat/models.py`)

### `Channel.objects.accessible_by(user)`

Port de `Channel.accessible_by` (`app/models/channel.rb`). Devuelve los canales de los workspaces del usuario que sean públicos, o en los que el usuario figure en `channel_memberships` (privados y directos).

### `Channel.direct_between(workspace, user_a, user_b)`

Busca o crea el canal directo entre dos usuarios del workspace.

- A diferencia de Rails, exige que el canal tenga exactamente esos participantes. Así el "chat con uno mismo" se reutiliza y no coincide con los directos de dos personas.
- La creación se serializa por workspace (`select_for_update` en PostgreSQL) para evitar directos duplicados por condiciones de carrera.

### `PresenceConnection`

Un socket de workspace abierto (`channel_name` de Channels, único) y la última vez que dio señales (`last_seen_at`). No es un dato de negocio: lo escribe y lo lee solo `apps/chat/presence.py`, que también define cuánto dura una conexión sin renovarse. Ver [tiempo-real.md](tiempo-real.md#presencia).

### `ReadState`

Hasta qué mensaje leyó cada persona cada conversación (`last_read_message_id`, `0` si nunca la marcó), con una fila por usuario y canal (`read_states_user_channel_unique`). Guarda el id y no una clave foránea, para que borrar ese mensaje no reinicie la marca: los ids de mensaje crecen con el tiempo, así que "posterior a la marca" es `id > last_read_message_id`. Ver [api.md](api.md#no-leídos).

## Workspaces (`apps/workspaces/models.py`)

El token de invitación se genera con `secrets.token_urlsafe(16)`, equivalente a `SecureRandom.urlsafe_base64(16)`.

## Back-office

- `JasberAdminConfig` reemplaza el sitio de Django Admin para mostrar el dashboard de contadores del back-office Rails.
- `MessageAdmin` permite, como en Rails, listado, detalle y borrado de mensajes (sin alta ni edición).

## Datos de prueba

`python manage.py seed` es el port de `db/seeds.rb`. Es idempotente: se puede correr varias veces. Solo corre con `DJANGO_DEBUG=true`: crea un administrador con una contraseña pública, así que en producción falla a propósito.
