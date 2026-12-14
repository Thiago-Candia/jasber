# API REST

## Rutas

Las rutas de `/api/v1` están en `server/config/api_urls.py`. Siguen el mismo contrato que `config/routes.rb` del backend Rails, sin barra final. `PUT` se acepta igual que `PATCH`, como en los `resources` de Rails.

| Módulo | Equivale a |
|---|---|
| `apps/accounts/views.py` (registro, sesión, perfil, recuperación de contraseña) | `users_controller`, `sessions_controller`, `profiles_controller`, `password_resets_controller` |
| `apps/workspaces/views.py` (workspaces, invitaciones, membresías) | `workspaces_controller`, `memberships_controller` |
| `apps/chat/views.py` (canales, mensajes, directos, adjuntos) | `channels_controller`, `messages_controller`, `direct_messages_controller` y el concern `ChannelMessages` |

`GET /up` es el health check (equivalente al de Rails).

## Autenticación

- `JWTAuthentication` lee `Authorization: Bearer <jwt>`. Como en Rails, se toma el último segmento del header.
- Un token ausente o inválido deja la request como anónima: las vistas protegidas responden 401 y las públicas (login, register, password-resets) siguen funcionando.
- El autenticador define `authenticate_header` (`Bearer`) para que DRF responda 401 (y no 403) cuando falta autenticación.
- Los tokens (`apps/core/tokens.py`) equivalen a `lib/json_web_token.rb`: HS256, 24 h de vigencia y claim `user_id`.
- El logout no hace nada en el servidor: JWT no guarda estado y el cliente descarta el token.

## Reglas de acceso

- Todo acceso a un canal pasa por `Channel.objects.accessible_by(user)`.
- Un workspace del que no sos miembro responde 404 (no se revela que existe). Si sos miembro pero no dueño, las acciones de dueño responden 403.
- Solo se pueden borrar mensajes propios; los ajenos responden 404, como en Rails.
- Decisión de la migración: el listado de canales muestra solo los canales accesibles (los privados ajenos ya no aparecen). Los directos siguen excluidos, como en Rails.

## Administración de workspaces y canales

- `serialize_workspace` incluye `owner_id`, para que el cliente muestre las acciones de administración solo a quien es dueño. Es un campo nuevo y retrocompatible.
- `POST /workspaces/:id/invite/regenerate` (solo el dueño) genera un token de invitación nuevo con `Workspace.regenerate_invite_token` y lo devuelve como `{"invite_token": "..."}`. El link anterior deja de funcionar (`/join/<token viejo>` responde 404). Un miembro que no es dueño recibe 403.
- `PATCH /workspaces/:id` acepta `name` e `image` (multipart); `image` vacío quita la imagen.
- `PATCH /channels/:id` solo cambia el nombre: el tipo (público o privado) no se puede cambiar después de crear el canal.
- Borrar un canal cierra con `4404` los WebSocket abiertos en él, y borrar un workspace cierra los de sus miembros (ver [tiempo-real.md](tiempo-real.md)).

## Miembros

- `GET /workspaces/:id/memberships` devuelve cada miembro como usuario, más `role` (`owner`, `admin` o `member`) y `membership_id`, que es el id que espera `DELETE /workspaces/:id/memberships/:membership_id`. Se ordenan por id de usuario.
- `POST /workspaces/:id/memberships` (solo el dueño) agrega por `email`, sin distinguir mayúsculas. Si no hay ninguna cuenta con ese email responde 404 con "No hay ninguna cuenta registrada con ese email"; si la persona ya es miembro, 422 con "Email ya es miembro del espacio de trabajo".
- `DELETE /workspaces/:id/memberships/:membership_id`: el dueño quita a cualquier miembro, y cualquier miembro puede borrar su propia membresía (salir). Quitar a otra persona sin ser dueño responde 403. El dueño no puede salir ni ser quitado: responde 422 con "El dueño no puede salir de su espacio de trabajo".
- Al quitar a alguien se revocan al instante sus WebSocket (`broadcast_access_changed`).

## Presencia

`GET /workspaces/:id/presence` devuelve el estado de cada miembro del workspace, en el mismo orden que `members`:

```json
[{"user_id": 1, "status": "online"}, {"user_id": 2, "status": "away"}]
```

- `status` es `online` (tiene al menos un socket de workspace abierto) o `away` (ninguno). Los cambios posteriores llegan por el evento `presence.changed` del WebSocket; el diseño está en [tiempo-real.md](tiempo-real.md#presencia).
- Como el resto de las rutas del workspace, quien no es miembro recibe 404.

## No leídos

Por persona y conversación se guarda hasta qué mensaje leyó (`ReadState`, ver [modelos.md](modelos.md#readstate)). Cada conversación se identifica con una clave: `channel:<id>` para canales y `dm:<id de la otra persona>` para directos (el directo con uno mismo es `dm:<id propio>`).

`GET /workspaces/:id/unread` devuelve una entrada por cada canal accesible y por cada directo que ya existe:

```json
[
  {"conversation": "channel:3", "channel_id": 3, "unread_count": 2, "last_read_message_id": 41},
  {"conversation": "dm:7", "channel_id": 12, "unread_count": 0, "last_read_message_id": 58}
]
```

- `unread_count` cuenta los mensajes posteriores a `last_read_message_id` escritos por otras personas: los propios nunca suman.
- `last_read_message_id` es `0` si la persona nunca marcó la conversación como leída; en ese caso cuentan todos los mensajes ajenos.
- `POST /channels/:id/read` y `POST /workspaces/:id/direct_messages/:user_id/read` marcan la conversación como leída y devuelven su entrada actualizada. Aceptan `message_id` opcional (hasta qué mensaje se leyó); sin él, se marca hasta el último. La marca nunca retrocede ni pasa del último mensaje de la conversación. Un `message_id` que no es un entero mayor o igual a cero responde 422 con "Message_id no es válido".
- Los permisos son los de los mensajes: un canal no accesible o un workspace ajeno responden 404.
- Los cambios llegan en vivo por el evento `unread.changed` del socket del workspace (ver [tiempo-real.md](tiempo-real.md#no-leídos)).

## Parámetros

- `param(request, key)` imita `params[:key]` de Rails: busca en el cuerpo (JSON, form o multipart) y, si no está, en el query string. Devuelve `None` si la clave no vino, para poder imitar `{...}.compact`.
- `text_param` es igual pero exige texto: números, listas u objetos responden 422 (no 500). `null` en JSON se trata como ausente.
- En el perfil, un valor vacío en `avatar` quita el avatar (como Active Storage).

## Errores y validaciones

- Todas las respuestas de error tienen la forma `{"errors": ["..."]}`.
- `ValidationFailed` se traduce a 422 con esa forma en el exception handler.
- Si dos requests simultáneas pasan la validación previa (por ejemplo, email o nombre de canal duplicado), el `IntegrityError` de la base también se responde como 422, con el mensaje `"El registro ya existe"`.
- Los mensajes de validación (`apps/core/validation.py`) usan el mismo texto que Rails + rails-i18n (locale `es`). El frontend muestra `errors` tal cual, así que se mantiene el formato `"<Atributo> <mensaje>"` de `errors.full_messages`.

## Serialización

`apps/core/serialization.py` genera el mismo JSON que los serializers de Rails. Se usan funciones simples (no `ModelSerializer`) para controlar el formato exacto que espera el cliente.

- Las fechas van en UTC con milisegundos y sufijo `Z` (`2026-11-06T04:02:03.123Z`), como Rails.
- `attachments` es un campo nuevo y retrocompatible de los mensajes.

## Recuperación de contraseña

- La respuesta es la misma exista o no el email.
- El mail se envía en un hilo aparte cuando `EMAIL_ASYNC` está activo (por defecto), equivalente a `deliver_later`: no bloquea la respuesta HTTP. Si falla el SMTP, el usuario recibe la misma respuesta y el error queda en el log.
