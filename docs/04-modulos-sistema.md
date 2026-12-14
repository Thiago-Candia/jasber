# Módulos del sistema — Jasber (backend Django)

> **Verificado el 2026-11-06** contra `server/config/urls.py`, `server/config/api_urls.py`, `server/apps/*/{models,views,admin,consumers,routing}.py`, `client/src/screens`, `client/src/components` y `client/src/services`.
> Referencias `archivo:línea` relativas a `server/apps/`. Los colores coinciden con el DER ([`02-der.md`](02-der.md) y [`jasber-der.drawio`](jasber-der.drawio)).
> Respecto del backend Rails se **agregan** los módulos de tiempo real (M9) y adjuntos (dentro de M7), y el back-office pasa a ser Django Admin (M10).

## 1. Vista general

| Módulo | Color en el DER | Tablas propias | Tablas que usa de otros módulos |
|---|---|---|---|
| M1. Autenticación y cuentas | Azul | `users` | — |
| M2. Recuperación de contraseña | Azul | (columnas `reset_password_*` de `users`) | `users` |
| M3. Perfil de usuario | Azul | — | `users` |
| M4. Workspaces | Verde | `workspaces` | `users` |
| M5. Membresías e invitaciones | Verde | `memberships` | `users`, `workspaces` |
| M6. Canales | Naranja | `channels`, `channel_memberships` | `workspaces`, `users`, `memberships` |
| M7. Mensajes y adjuntos | Amarillo | `messages`, `attachments`, `reactions` | `channels`, `users`, `channel_memberships` |
| M8. Mensajes directos | Naranja | (`channels` con `kind='direct'`) | `channels`, `channel_memberships`, `messages`, `memberships` |
| M9. Tiempo real (WebSocket) | — | `presence_connections` | `channels`, `channel_memberships`, `memberships`, `users` |
| M10. Back-office (Django Admin) | — | — | todas |
| M11. Archivos (avatar e imagen) | — | (columnas `users.avatar`, `workspaces.image`) | `users`, `workspaces` |
| Transversal | — | — | — |

Todas las rutas de la API cuelgan de `/api/v1/` (`config/urls.py`) y, salvo las marcadas "pública", exigen `Authorization: Bearer <JWT>` (autenticación DRF propia en `core/authentication.py`; las vistas públicas declaran `AllowAny`).

```
 Cliente React ──(JWT)──► /api/v1 ──► M1…M8, M11        Navegador ──(JWT en query)──► /ws/channels/<id>/ ──► M9
 Navegador admin ──(sesión)──► /admin/ ──► M10                      │
                                   └──────────► PostgreSQL ◄────────┘
```

---

## M1. Autenticación y cuentas

- **Propósito:** alta de usuarios, inicio de sesión y emisión del JWT.
- **Modelo / tabla:** `User` / `users` (`accounts/models.py:34`).
- **Endpoints:**

| Método y ruta | Vista | Acceso |
|---|---|---|
| `POST /register` | `accounts/views.py:31-42` | Pública. Devuelve `{ token, user }` (`201`) |
| `POST /login` | `accounts/views.py:45-55` | Pública. `401` si credenciales inválidas |
| `DELETE /logout` | `accounts/views.py:58-62` | Pública; responde `204` sin persistir nada (el cliente descarta el token) |

- **Frontend:** `RegisterScreen`, `LoginScreen`, `AuthContext`, `auth.service.js`, `session.js`, `routes.jsx` (`ProtectedRoute`/`PublicOnlyRoute`).
- **Reglas:** email único sin distinguir mayúsculas y guardado en minúsculas (`accounts/models.py:36,54,121-123`); contraseña ≥ 8 (`:14`); hasher por defecto de Django, que acepta además hashes bcrypt heredados de Rails (`:79`); JWT HS256 de 24 h con `{ user_id }` (`core/tokens.py`; ver [server/api.md](server/api.md#autenticación)).

## M2. Recuperación de contraseña

- **Propósito:** restablecer la contraseña por enlace enviado por email.
- **Tabla:** `users.reset_password_token`, `users.reset_password_sent_at`.
- **Endpoints:** `POST /password-resets` (`accounts/views.py:84-96`, pública, responde siempre igual) y `PATCH /password-resets/:token` (`:99-117`, pública; falla si el token no existe o tiene más de 2 h, `:19,107`).
- **Email:** `build_password_reset_email` (`accounts/emails.py`) con enlace `FRONTEND_URL/rewrite-password?reset_token=…`; se envía después del commit en un hilo; sin `EMAIL_HOST` se imprime en consola.
- **Frontend:** `ResetPasswordScreen` (`/reset-password`), `RewritePasswordScreen` (`/rewrite-password`).
- **Observaciones:** token en texto plano (H4).

## M3. Perfil de usuario

- **Propósito:** ver y editar nombre y avatar propios.
- **Tabla:** `users` (`name`, `avatar`).
- **Endpoints:** `GET`, `PATCH`, `PUT /profile` (`accounts/views.py:65-82`). Un `avatar` vacío lo quita; un archivo que no es imagen responde `422` (`core/images.py`).
- **Frontend:** `ProfileModal`, `UserButton`, `Avatar`, `ImageField`, `profile.service.js`.
- **Reglas:** solo se edita el perfil propio (`request.user`).

## M4. Workspaces

- **Propósito:** espacios de trabajo con nombre, imagen, dueño, miembros y canales.
- **Tabla:** `workspaces` (`name`, `owner_id`, `invite_token`, `image`).
- **Endpoints:**

| Método y ruta | Vista | Quién puede |
|---|---|---|
| `GET /workspaces` | `workspaces/views.py:46-50` | Los workspaces del usuario (`workspaces_for`) |
| `POST /workspaces` | `:51-59` | Cualquier usuario. En una transacción crea el workspace, la membresía `owner` y el canal público `general` |
| `GET /workspaces/:id` | `:62-66` | Miembros |
| `PATCH`/`PUT /workspaces/:id` | `:68,76-78` | Solo el dueño (`require_owner`) |
| `DELETE /workspaces/:id` | `:69-74` | Solo el dueño. Cascada a membresías, canales y mensajes; avisa por WebSocket a los miembros |

- **Frontend:** `HomeScreen`, `CreateWorkspaceScreen`, `WorkspaceScreen`, `WorkspaceWelcome`, `WorkspaceSidebar`, `workspace.service.js` (usa `getAll` y `create`).
- **Observaciones:** el cliente no consume `GET/PATCH/DELETE /workspaces/:id`. El Admin crea workspaces sin membresía `owner` ni canal `general` (H1).

## M5. Membresías e invitaciones

- **Propósito:** incorporar usuarios a un workspace, por enlace o por email.
- **Tabla:** `memberships` (`user_id`, `workspace_id`, `role`); `workspaces.invite_token`.
- **Endpoints:**

| Método y ruta | Vista | Quién puede |
|---|---|---|
| `POST /workspaces/:id/invite` | `workspaces/views.py:81-84` | Miembros: devuelve el `invite_token` |
| `POST /join/:token` | `:87-91` | Cualquier usuario con sesión: crea membresía `member` (idempotente) |
| `GET /workspaces/:id/memberships` | `:94-98` | Miembros: lista los miembros |
| `POST /workspaces/:id/memberships` | `:100-104` | Solo el dueño; agrega por `email` con rol `member` |
| `DELETE /workspaces/:id/memberships/:pk` | `:107-115` | Solo el dueño; avisa por WebSocket al usuario removido |

- **Frontend:** `InviteModal`, `JoinWorkspaceScreen` (`/join/:token`; sin sesión pasa por el login y vuelve), `workspace.service.js` (`createInvite`, `join`).
- **Reglas:** unicidad `(user_id, workspace_id)` en BD y en `validate()`; `role` solo validado en la aplicación y **no usado para autorizar** (H1, H3). El cliente no consume los endpoints de `memberships`: los miembros llegan dentro del serializer de workspace.

## M6. Canales

- **Propósito:** canales públicos y privados dentro de un workspace.
- **Tablas:** `channels` (`workspace_id`, `name`, `kind`), `channel_memberships`.
- **Endpoints:**

| Método y ruta | Vista | Quién puede |
|---|---|---|
| `GET /workspaces/:id/channels` | `chat/views.py:72-78` | Miembros; solo canales accesibles y no `direct` (`accessible_by`) |
| `POST /workspaces/:id/channels` | `:80-88` | Miembros. `kind` = `public` (defecto) o `private` (`CREATABLE_KINDS`, `:20`); agrega al creador a `channel_memberships` |
| `GET /channels/:id` | `:91-95` | Quien pase `accessible_by` |
| `PATCH`/`PUT /channels/:id` | `:107-112` | Solo el dueño del workspace (`:97`) |
| `DELETE /channels/:id` | `:100-105` | Solo el dueño del workspace; cascada a participaciones, mensajes y adjuntos; avisa por WebSocket |

- **Regla de acceso:** `Channel.objects.accessible_by(user)` = canales de los workspaces del usuario que sean `public` **o** donde figure en `channel_memberships` (`chat/models.py:16-21`).
- **Frontend:** `ChannelScreen` (`/workspace/:workspace_id/channel/:channel_id`), `CreateChannelModal`, `WorkspaceSidebar`, `channel.service.js` (`getByWorkspace`, `create`; el cliente envía solo `name`, por lo que crea canales públicos).
- **Observaciones:** nombre único por workspace garantizado por la BD (índice parcial); el cliente no consume `GET/PATCH/DELETE /channels/:id`.

## M7. Mensajes y adjuntos

- **Propósito:** leer y publicar mensajes en un canal, con archivos adjuntos opcionales, y reaccionar a ellos con emojis.
- **Tablas:** `messages` (`channel_id`, `user_id`, `body`), `attachments` (`message_id`, `file`, `filename`, `content_type`, `byte_size`), `reactions` (`message_id`, `user_id`, `emoji`).
- **Endpoints:**

| Método y ruta | Vista | Quién puede |
|---|---|---|
| `GET /channels/:id/messages` | `chat/views.py:115-118` → `_channel_messages_response` (`:46-48`) | Quien acceda al canal; orden `created_at, id` |
| `POST /channels/:id/messages` | `:50-69` | Idem. Acepta `body` y `files` (multipart); mensaje con solo adjuntos permitido |
| `DELETE /messages/:id` | `:121-130` | Solo el autor (`request.user.messages`); borra los archivos después del commit |
| `GET /attachments/:id` | `:141-153` | Descarga autenticada: solo si el canal del mensaje es accesible; `Content-Disposition: attachment` |
| `POST /messages/:id/reactions` | `:169-183` | Quien acceda al canal del mensaje (`_accessible_message`, `:157-159`). Agrega la reacción propia con `emoji`; idempotente (`get_or_create`) |
| `DELETE /messages/:id/reactions?emoji=` | `:169-183` | Idem. Quita la reacción propia; idempotente |

- **Límites (solo en la vista):** 10 adjuntos por mensaje, 10 MB cada uno, extensiones ejecutables bloqueadas (`chat/views.py:31-43`; `MAX_ATTACHMENT_SIZE_MB`, `MAX_ATTACHMENTS_PER_MESSAGE`, `BLOCKED_ATTACHMENT_EXTENSIONS`).
- **Almacenamiento:** `PrivateFileSystemStorage` (`chat/models.py:144-158`): fuera de `/media/`, sin URL pública.
- **Frontend:** `Conversation`, `MessageList`, `Message`, `MessageComposer`, `channel.service.js` (`getMessages`, `sendMessage` con `body`), `message.service.js` (`remove`: borrar mensajes propios), `reaction.service.js` (`add`, `remove`) con `useReactions`.
- **Observaciones:** **el cliente aún no envía ni muestra adjuntos**. Los mensajes no se editan. "Mensajes nuevos" (última lectura), presencia e indicador de escritura existen en la interfaz (`UnreadBadge`, `PresenceDot`, `TypingIndicator`) **sin tablas ni endpoints**: se guardan en `localStorage` (H15). Las reacciones ya se guardan en `reactions` (#4). Archivos huérfanos al borrar en cascada (H16).

## M8. Mensajes directos

- **Propósito:** conversación privada entre dos miembros del mismo workspace.
- **Tablas:** un canal `kind='direct'` sin nombre, con 2 filas en `channel_memberships` (1 si es consigo mismo), más `messages` y `attachments`.
- **Endpoints:** `GET` y `POST /workspaces/:id/direct_messages/:user_id` (`chat/views.py:133-138`; reutilizan la misma lógica de mensajes que M7).
- **Reglas:** el destinatario debe ser miembro del workspace (`:136`); `Channel.direct_between` busca o crea el canal de forma atómica y reutiliza el chat consigo mismo (`chat/models.py:74-102`).
- **Frontend:** `DirectMessageScreen` (`/workspace/:workspace_id/dm/:user_id`), `directMessage.service.js`.

## M9. Tiempo real (WebSocket)

- **Propósito:** entregar mensajes nuevos y borrados sin recargar, y mostrar quién está en línea.
- **Persistencia:** los eventos viajan por Django Channels (`CHANNEL_LAYERS`: Redis en producción, memoria si no hay `REDIS_URL`). Solo la presencia persiste: un registro por socket de workspace abierto en `presence_connections` (`chat/presence.py`).
- **Endpoints:** `ws(s)://<host>/ws/channels/<id>/?token=<jwt>`, `ws(s)://<host>/ws/workspaces/<id>/direct_messages/<user_id>/?token=<jwt>` y `ws(s)://<host>/ws/workspaces/<id>/?token=<jwt>` (`chat/routing.py`, `chat/consumers.py`). Cierran con `4401` (token ausente, inválido o vencido) o `4404` (canal o workspace inexistente o no accesible). `GET /workspaces/:id/presence` da el estado inicial de los miembros (`workspaces/views.py`, `presence_list`).
- **Eventos al cliente:** `message.created`, `message.deleted`, `reactions.updated` y `presence.changed`, además de avisos de canal borrado y cambio de acceso (`chat/realtime.py`). Los de mensajes se emiten después del commit desde las vistas REST; los de presencia, al abrirse el primer socket de workspace de una persona o cerrarse el último.
- **Reglas:** el acceso se revalida: se corta si al usuario lo quitan del workspace, se borra el workspace o el canal, o vence el JWT (`chat/consumers.py`; ver [server/tiempo-real.md](server/tiempo-real.md#códigos-de-cierre)).
- **Frontend:** `services/realtime.js`, que usan `useMessages` (conversación abierta) y `usePresence` (presencia del workspace, con `presence.service.js`).

## M10. Back-office (Django Admin)

- **Propósito:** administración interna por parte de usuarios con `users.admin = true`.
- **Ruta:** `/admin/` (`config/urls.py`). `is_staff` y permisos se derivan de `users.admin` (`accounts/models.py:60-72`).
- **Modelos administrables:**

| Admin | Qué permite | Tablas |
|---|---|---|
| `UserAdmin` (`accounts/admin.py:35`) | Alta/edición de usuarios y marca `admin` | `users` |
| `WorkspaceAdmin` (`workspaces/admin.py:20`) | CRUD con membresías y canales en línea | `workspaces`, `memberships`, `channels` |
| `MembershipAdmin` (`workspaces/admin.py:29`) | CRUD de membresías (`role` libre) | `memberships` |
| `ChannelAdmin` (`chat/admin.py:12`) | CRUD con participantes en línea; `kind` editable | `channels`, `channel_memberships` |
| `MessageAdmin` (`chat/admin.py:37`) | Listado, detalle y borrado; adjuntos y reacciones en línea (solo lectura) | `messages`, `attachments`, `reactions` |
| Dashboard (`core/admin_site.py`) | Contadores de usuarios, workspaces y mensajes | `users`, `workspaces`, `messages` |

- **Observaciones:** puede dejar datos inconsistentes con la API (H1, H7).

## M11. Archivos (avatar e imagen de workspace)

- **Propósito:** imágenes de perfil y de workspace.
- **Almacenamiento:** columnas `users.avatar` y `workspaces.image` (`varchar(100)` con la ruta relativa) en `MEDIA_ROOT`, servidas públicamente bajo `/media/` (vista `public_media` en `core/views.py`). Validadas como imagen real con Pillow (`core/images.py`).
- **Frontend:** `ImageField` (subida con `FormData` en `POST /workspaces` y `PATCH /profile`), `Avatar`; las URLs relativas se completan con `VITE_URL_API` (`client/src/utils/assets.js`).
- **Observaciones:** los archivos no se borran al eliminar el registro dueño (H16). Reemplaza a las tres tablas de Active Storage del backend Rails.

## Transversal

| Aspecto | Dónde |
|---|---|
| Autenticación API | `core/authentication.py` + `core/tokens.py` (JWT en `Authorization: Bearer`) |
| CORS | `django-cors-headers`: `http://localhost:5173` + `FRONTEND_URL`, solo `/api/*` (`config/settings.py:40-41`) |
| Errores | `core/exceptions.py`: `404` "Recurso no encontrado", `403`, `422` con `{ "errors": [...] }`; textos en `core/validation.py` |
| Serializadores | `core/serialization.py` (`serialize_user`, `serialize_workspace`, `serialize_channel`, `serialize_message`, `serialize_reactions`) |
| Límite de tamaño de petición | `RequestSizeLimitMiddleware` (`core/middleware.py`) |
| Salud | `GET /up` |
| Datos de prueba | `python manage.py seed` (`core/management/commands/seed.py`) |
| Cliente HTTP | `client/src/services/httpClient.js` (`API_URL` desde `VITE_URL_API`) |
| Despliegue | `server/Dockerfile` + `railway.json`; frontend también en Railway (`client/Dockerfile` + Caddy); sin CI configurado (ruff y pytest se corren a mano) |

## Cobertura de la API por el cliente

| Endpoint | ¿Lo usa el frontend? |
|---|---|
| `register`, `login`, `password-resets` (2), `profile` (GET, PATCH) | Sí |
| `GET/POST workspaces`, `POST workspaces/:id/invite`, `POST join/:token` | Sí |
| `GET/POST workspaces/:id/channels` (solo `name`), `GET/POST channels/:id/messages` (solo `body`) | Sí |
| `GET/POST workspaces/:id/direct_messages/:user_id` | Sí |
| `DELETE messages/:id` | Sí |
| `POST/DELETE messages/:id/reactions` | Sí |
| `GET/PATCH/DELETE workspaces/:id`, `workspaces/:id/memberships` (3 operaciones) | No |
| `GET/PATCH/DELETE channels/:id` | No |
| `GET attachments/:id` y el campo `files` de `POST …/messages` | No |
| WebSocket `/ws/channels/:id/` | No |
| `GET workspaces/:id/presence` y WebSocket `/ws/workspaces/:id/` | Sí (`usePresence`) |
| `DELETE logout` | No (el cierre de sesión es local: `AuthContext.logout`) |
