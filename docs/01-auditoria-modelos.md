# Auditoría de modelos ↔ base de datos — Jasber (backend Django)

> **Alcance:** `server/apps/*/models.py` ↔ migraciones `server/apps/*/migrations/` ↔ esquema real de PostgreSQL ↔ uso en `server/apps/*/views.py` y `admin.py`.
> **Fecha de verificación:** 2026-11-06. **Backend auditado:** Django 6.1.3 (el backend Rails original fue reemplazado; su auditoría no forma parte de este repositorio).
> Este informe no modifica código: las correcciones son **propuestas** pendientes de aprobación.

## 0. Qué se ejecutó y qué no

| Verificación | Resultado |
|---|---|
| `python manage.py makemigrations --check --dry-run` (entorno `server/.venv`) | **`No changes detected`**: `models.py` y migraciones están en sincronía |
| Lectura del esquema con Django (`MigrationLoader`, tipos de PostgreSQL), sin conectarse a ninguna base | 7 tablas, 48 columnas, 9 FKs; el DER las cruza automáticamente (0 discrepancias) |
| `pytest` completo (121 tests) | **Todos pasan** (salida 0). Corrió contra **SQLite**, no PostgreSQL. El proyecto no tiene CI configurado: no hay una corrida automática contra PostgreSQL |
| Hallazgos sobre locks (`select_for_update`), concurrencia y borrado de archivos | **Por lectura de código**, sin prueba específica |

## 1. Conclusión

**Los modelos y sus relaciones son correctos y coinciden con la base real**: mismas tablas, mismas FKs, mismas claves únicas; no hay campos de relación sin columna ni columnas FK sin campo (secciones 2 y 3). Las dos N:M se resuelven con modelos intermedios (`through`).

El port a Django **resolvió 4 de los 15 hallazgos del backend Rails** (H2, H8, H12, H13) y dejó vigentes los que dependen de decisiones de diseño. Con los 5 nuevos (H16 a H20) hay **16 hallazgos vigentes**.

| Estado | Hallazgos |
|---|---|
| ✅ Resueltos en Django | H2 (nombre de canal único), H8 (DM atómico y consigo mismo), H12 (adjuntos de mensaje), H13 (listado de canales con `accessible_by`) |
| Alta | H1 (dueño duplicado) |
| Media | H3, H4 (parcial), H6, H7, H9, H16 (archivos huérfanos, nuevo) |
| Baja | H5, H10, H11, H18, H19 |
| Info | H14, H15, H17, H20 |

## 2. Verificación de relaciones (modelo ↔ columna ↔ FK ↔ índice)

Rutas relativas a `server/apps/`. Todas las FK: `bigint NOT NULL`, índice automático, restricción `DEFERRABLE INITIALLY DEFERRED`, `on_delete=CASCADE` en el ORM.

| Modelo | Campo (línea) | Relación | Columna en la BD | Restricciones | Resultado |
|---|---|---|---|---|---|
| `Workspace` | `owner` (`workspaces/models.py:15`) | N:1 a `User` (`related_name=owned_workspaces`) | `workspaces.owner_id` | FK → `users.id` | ✔ |
| `Workspace` | `members` (`:18`) | N:M a `User` a través de `Membership` | tabla `memberships` | — | ✔ |
| `Membership` | `user` (`workspaces/models.py:54`), `workspace` (`:55`) | N:1 a `User` y a `Workspace` | `memberships.user_id`, `workspace_id` | FKs + UNIQUE `(user_id, workspace_id)` (`:63-65`) | ✔ |
| `Channel` | `workspace` (`chat/models.py:28`) | N:1 a `Workspace` | `channels.workspace_id` | FK → `workspaces.id` | ✔ |
| `Channel` | `members` (`:31`) | N:M a `User` a través de `ChannelMembership` | tabla `channel_memberships` | — | ✔ |
| `ChannelMembership` | `user` (`chat/models.py:106`), `channel` (`:107`) | N:1 a `User` y a `Channel` | `channel_memberships.user_id`, `channel_id` | FKs + UNIQUE `(user_id, channel_id)` (`:113-117`) | ✔ |
| `Message` | `channel` (`chat/models.py:124`), `user` (`:125`) | N:1 a `Channel` y a `User` | `messages.channel_id`, `user_id` | FKs | ✔ |
| `Attachment` | `message` (`chat/models.py:162`) | N:1 a `Message` (`related_name=attachments`) | `attachments.message_id` | FK → `messages.id` | ✔ |
| `User` | `avatar` (`accounts/models.py:39`) / `Workspace.image` (`workspaces/models.py:17`) | Archivo (no es relación) | `users.avatar`, `workspaces.image` = `varchar(100)` con la ruta | — | ✔ (reemplaza a Active Storage) |

**Modelos sin tabla:** ninguno. **Tablas sin modelo del dominio:** solo las de framework de Django (`django_migrations`, `django_content_type`, `auth_*`, `django_session`, `django_admin_log`).

## 3. Verificación de validaciones del modelo contra restricciones de la BD

| Regla en la aplicación | Línea | ¿La impone la BD? | Resultado |
|---|---|---|---|
| `User.name` obligatorio | `accounts/models.py:91` | `NOT NULL` (admite `''`) | ✔ |
| `User.email`: formato, minúsculas, único con/sin mayúsculas | `accounts/models.py:36,54,91,121-123` | `UNIQUE (email)` + `UNIQUE (lower(email))` | ✔ |
| `User.password` ≥ 8 caracteres | `accounts/models.py:14,116-117` | Solo `password_digest NOT NULL` | ✔ (regla de aplicación) |
| `Workspace.name` obligatorio, ≤ 255 | `workspaces/models.py:36-42` | `NOT NULL`, `varchar(255)` | ✔ |
| `Membership.role ∈ {owner,admin,member}` | `workspaces/models.py:51-52,72` | Solo `NOT NULL` + `DEFAULT 'member'` | ✘ sin `CHECK` — **H3** |
| `Membership` único `(user, workspace)` | `workspaces/models.py:74-76` | UNIQUE `(user_id, workspace_id)` | ✔ |
| `Channel.kind ∈ {public,private,direct}` | `chat/models.py:25-26,58` | Solo `NOT NULL` + `DEFAULT 'public'` | ✘ sin `CHECK` — **H3** |
| `Channel.name` obligatorio salvo `direct` | `chat/models.py:60-64` | `name` admite `NULL` | ✘ — **H3** |
| `Channel.name` único por workspace, sin mayúsculas, salvo `direct` | `chat/models.py:65-71` | UNIQUE parcial `(lower(name), workspace_id) WHERE kind <> 'direct'` | ✔ (**H2 resuelto**) |
| `ChannelMembership` único `(user, channel)` | `chat/models.py:113-117` | UNIQUE | ✔ |
| `Message`: texto **o** adjuntos | `chat/models.py:137-141` | `body NOT NULL` (admite `''`) | ✘ — **H19** |
| `Attachment.byte_size ≥ 0` | `chat/models.py:166` | `CHECK (byte_size >= 0)` | ✔ |
| Adjuntos: máx. 10 por mensaje, 10 MB, extensiones bloqueadas | `chat/views.py:31-43` | No | ✔ (regla de aplicación) |

Cobertura de tests de modelo: `tests/test_models.py` cubre `User`, `Workspace`, `Channel` (incluye `direct_between` y `accessible_by`) y `Message`; **no hay tests directos de `Membership` ni `ChannelMembership`** (sí indirectos en `test_workspaces.py` y `test_channels.py`).

## 4. Estado de los hallazgos de la auditoría Rails

| # | Hallazgo (versión Rails) | Estado en Django | Evidencia |
|---|---|---|---|
| H1 | Dueño duplicado (`owner_id` y `role='owner'`); `role` no se usa para autorizar | **Persiste** | `workspaces/models.py:29-30`; `workspaces/views.py:27-29`; `role` solo se escribe en `:55,90,103` |
| H2 | Nombre de canal único solo en el modelo | ✅ **Resuelto** | UNIQUE parcial `channels_name_ci_unique_per_workspace` (`chat/models.py:40-47`, migración `chat/0001`) |
| H3 | Dominios sin `CHECK`; `channels.name` nullable | **Persiste** | `choices` y `validate()` no crean restricciones en la BD |
| H4 | Token de recuperación sin índice y en texto plano | **Parcial**: ya tiene índice (`accounts/models.py:40`); sigue en texto plano | `accounts/views.py:92` |
| H5 | `invite_token` nullable | **Persiste** (impacto menor: la BD nace sin filas previas) | `workspaces/models.py:16` (`null=True`) |
| H6 | `channel_memberships` ambigua en canales públicos | **Persiste** | `chat/views.py:87` (se registra al creador de públicos y privados) |
| H7 | Integridad entre niveles no garantizada | **Persiste** | `chat/models.py:105-120` sin validación; `chat/admin.py:6-11` permite cualquier usuario |
| H8 | `direct_between` no atómico y duplicaba el chat consigo mismo | ✅ **Resuelto** | `transaction.atomic` + `select_for_update` (`chat/models.py:79-80`); exige exactamente esos participantes (`:85-92`); tests `tests/test_models.py:73,79` |
| H9 | FKs sin `ON DELETE`; la cascada la hace la aplicación | **Persiste** | `on_delete=CASCADE` es del ORM; `User` borra workspaces propios (`workspaces/models.py:15`) y mensajes (`chat/models.py:125`) |
| H10 | Índices redundantes | **Persiste** | Índice automático de FK sobre `memberships.user_id` y `channel_memberships.user_id` además de los UNIQUE compuestos |
| H11 | Falta índice `(channel_id, created_at)` | **Persiste** | `_messages_of` ordena por `created_at, id` (`chat/views.py:23-28`) |
| H12 | Sin adjuntos en mensajes | ✅ **Resuelto** | Tabla `attachments` (`chat/models.py:161-174`) |
| H13 | Listado de canales exponía los privados | ✅ **Resuelto** | `chat/views.py:77` usa `accessible_by`; documentado en [server/api.md](server/api.md#reglas-de-acceso) |
| H14 | Autenticación sin estado | **Persiste** | `accounts/views.py:58-62` (logout no persiste) |
| H15 | Reacciones y última lectura solo en el navegador | **Parcial** | Reacciones resueltas en #4: tabla `reactions` (`chat/models.py:191-218`) y `POST`/`DELETE /messages/:id/reactions`. La última lectura sigue en `client/src/utils/lastSeen.js` |

## 5. Hallazgos vigentes

### H1 — Dueño duplicado y roles sin efecto · **Alta**

- **Qué pasa:** el dueño está en `workspaces.owner_id` y también en `memberships.role = 'owner'`, sin restricción que los sincronice. La autorización usa **solo** `owner_id` (`Workspace.owned_by`, `workspaces/models.py:29-30`; `require_owner`, `workspaces/views.py:27-29`; canales, `chat/views.py:97`). `role` **no se lee en ninguna vista**; `admin` nunca se asigna.
- **Agravante en el Admin:** `WorkspaceAdmin` permite crear un workspace eligiendo el dueño y cargar membresías a mano (`workspaces/admin.py:20-26`), y `MembershipAdmin` acepta cualquier `role` (`:29-33`). La API, en cambio, crea siempre membresía `owner` y canal `general` en una transacción (`workspaces/views.py:53-56`). Un dueño sin membresía no puede abrir su workspace por la API (`workspaces_for`, `workspaces/views.py:18-20`).
- **Propuesta (requiere decisión):** (a) `role` gobierna los permisos y `owner_id` queda como dato de auditoría con restricción de sincronía; o (b) se elimina `owner` de los roles y manda `owner_id`. En ambos casos, que el Admin use la misma lógica de alta que la API.

### H3 — Dominios sin `CHECK` y `channels.name` nullable · **Media**

- **Qué pasa:** `choices` y `validate()` viven en Python; el esquema no tiene restricciones para `role`, `kind` ni para `name` en canales no directos. `Model.save()` no llama a `validate()`: las vistas lo invocan a mano.
- **Propuesta:**

```python
# PROPUESTA — no aplicada (en Meta.constraints)
models.CheckConstraint(condition=Q(role__in=["owner", "admin", "member"]), name="memberships_role_check")
models.CheckConstraint(condition=Q(kind__in=["public", "private", "direct"]), name="channels_kind_check")
models.CheckConstraint(condition=Q(kind="direct") | Q(name__isnull=False), name="channels_name_check")
```

### H4 — Token de recuperación en texto plano · **Media** (parcial: ya tiene índice)

- El token se guarda tal cual (`accounts/views.py:92`) y se busca por igualdad (`:103`). Quien lea la BD o un backup puede restablecer contraseñas mientras no venza (2 h, `:19,107`).
- **Propuesta:** guardar un hash (`reset_password_digest`) y comparar el hash del token recibido; el token en claro solo viaja en el mail.

### H5 — `workspaces.invite_token` nullable · **Baja**

- `null=True` (`workspaces/models.py:16`) aunque `save()` siempre lo asigna (`:44-47`). Propuesta: `null=False`.

### H6 — Semántica ambigua de `channel_memberships` en canales públicos · **Media**

- El acceso a canales `public` es implícito (todo miembro del workspace, `chat/models.py:16-21`), pero `chat/views.py:87` igual registra al creador. En `private`/`direct` la fila es obligatoria. La misma tabla significa "participa" o "tiene acceso" según `kind`.
- **Propuesta:** documentar la regla (hecho en el DER) y decidir si en públicos se registra siempre o nunca.

### H7 — Integridad entre niveles no garantizada · **Media**

- Nada impide un `ChannelMembership` de un usuario que no es miembro del workspace del canal (`chat/models.py:105-120`); `ChannelMembershipInline` del Admin ofrece cualquier usuario (`chat/admin.py:6-11`). Tampoco se verifica que el autor de un mensaje pertenezca al canal más allá de la vista (`chat/views.py:117`).
- **Propuesta:** validación en el modelo; FK compuesta solo si se justifica.

### H9 — FKs sin `ON DELETE`; cascada en el ORM · **Media**

- Django crea las FK sin `ON DELETE` (acción `NO ACTION`) y las difiere hasta el commit; la cascada la hace el ORM. Un `DELETE` por SQL directo falla o deja huérfanos. Además, borrar un usuario elimina los workspaces que posee (con sus canales y mensajes) **y todos sus mensajes**, incluso en workspaces ajenos.
- **Propuesta (requiere decisión):** política explícita: cascada a nivel BD, o conservar mensajes con autor anonimizado (`user` nullable + `SET_NULL`).

### H10 — Índices redundantes · **Baja**

- Django indexa cada FK; `memberships.user_id` y `channel_memberships.user_id` quedan cubiertos por los UNIQUE compuestos que empiezan por `user_id`. Propuesta: `db_index=False` en esas dos FK.

### H11 — Falta índice para el listado de mensajes · **Baja**

- El listado hace `WHERE channel_id = ? ORDER BY created_at, id` (`chat/views.py:23-28`) y solo existe el índice por `channel_id`. Propuesta: `Index(fields=["channel", "created_at"])`.

### H14 — Autenticación sin estado · **Info**

- JWT HS256 de 24 h (`apps/core/tokens.py`); `DELETE /logout` responde `204` sin persistir nada (`accounts/views.py:58-62`): un token robado vale hasta vencer. En el WebSocket el token viaja por query string (`chat/consumers.py`; ver [server/tiempo-real.md](server/tiempo-real.md#conexión)) y puede quedar en logs de acceso. Decisión de diseño documentada.

### H15 — Funciones del cliente sin soporte en la BD · **Info**

- La **marca de última lectura** se guarda en `localStorage` (`client/src/utils/lastSeen.js`); el backend no tiene tabla ni endpoint. Hay además componentes de "escribiendo" y no leídos sin soporte de servidor. Las lecturas no se comparten entre usuarios ni dispositivos.
- Las **reacciones** se persisten desde #4 en `reactions (message_id FK, user_id FK, emoji, UNIQUE(message_id, user_id, emoji))`, como proponía este informe.
- **Si se persiste la lectura** (no dibujado en el DER to-be): `channel_reads (user_id FK, channel_id FK, last_read_at, UNIQUE(user_id, channel_id))`.

### H16 — Archivos huérfanos al borrar en cascada · **Media** · (nuevo)

- **Qué pasa:** al borrar filas, Django **no** borra los archivos. Solo se limpian a mano en `DELETE /messages/:id` (`chat/views.py:125-129`) y al reemplazar o quitar avatar/imagen (`accounts/views.py:75-76`, `workspaces/views.py:39-40`). Borrar un canal (`chat/views.py:103`), un workspace (`workspaces/views.py:72`) o un usuario (Admin) elimina las filas de `messages`/`attachments` por cascada, pero los archivos quedan en `PRIVATE_MEDIA_ROOT` y `MEDIA_ROOT`: sin fila que los referencie, inalcanzables y **sin poder borrarse desde la aplicación**. No hay señales `post_delete` en el código (`grep` sobre `server/apps`).
- **Propuesta:** `post_delete` sobre `Attachment`, `User.avatar` y `Workspace.image` (con `transaction.on_commit`, como ya hace `message_detail`), o una tarea periódica de limpieza. Relevante porque los adjuntos son privados.

### H17 — `users.last_login` heredado sin uso · **Info** · (nuevo)

- `AbstractBaseUser` agrega `last_login`; solo lo actualiza el login del Admin de Django. El login por API (`accounts/views.py:48`) no lo toca, así que el valor no refleja la actividad real. Se muestra como solo-lectura (`accounts/admin.py:41`).

### H18 — Timestamps sin `DEFAULT` en la BD · **Baja** · (nuevo)

- `created_at`/`updated_at` son `NOT NULL` y los completa Django (`auto_now_add`/`auto_now`); las migraciones `0002` agregaron `db_default` solo a `admin`, `role` y `kind`. Un `INSERT` por SQL (importaciones, scripts) debe enviar los timestamps. Propuesta: `db_default=Now()` si se prevén cargas fuera del ORM.

### H19 — La regla "texto o adjuntos" no la impone la BD · **Baja** · (nuevo)

- `messages.body` es `NOT NULL` pero admite `''`; que un mensaje vacío tenga al menos un adjunto lo valida `Message.validate(has_attachments=…)` (`chat/models.py:137-141`). Por SQL puede existir un mensaje vacío sin adjuntos. Difícil de expresar como `CHECK` (requiere mirar otra tabla).

### H20 — Desarrollo en SQLite, producción en PostgreSQL · **Info** · (nuevo)

- Sin `DATABASE_URL` el backend usa SQLite (`config/settings.py:93-98`). En SQLite `select_for_update` no bloquea (el bloqueo de `chat/models.py:80` solo serializa en PostgreSQL; ver [server/modelos.md](server/modelos.md#canales-appschatmodelspy)), por lo que la serialización de `direct_between` (H8) solo está garantizada en PostgreSQL. Los tests de esta auditoría corrieron en SQLite y no hay CI que los corra contra PostgreSQL.

## 6. Verificado sin problemas

- Las 9 FKs del esquema tienen su campo `ForeignKey` y viceversa; `makemigrations --check` no detecta diferencias.
- Las dos N:M tienen UNIQUE compuesto que respalda la validación de unicidad.
- `accessible_by` se usa de forma consistente en listado, detalle, mensajes, adjuntos y WebSocket (`chat/views.py:77,89,113,139`; `chat/consumers.py`).
- La creación de un workspace es atómica: workspace + membresía `owner` + canal `general` (`workspaces/views.py:53-56`).
- `direct_between` es atómico y reutiliza el chat consigo mismo (H8).
- Los adjuntos no tienen URL pública: se sirven solo por una vista autenticada (`chat/views.py:141-153`).

## 7. Decisiones que necesitan al equipo

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| D1 | Fuente de verdad del dueño (H1) | (a) `role` manda; (b) `owner_id` manda y se quita `owner` de los roles | (b): es lo que ya usa todo el código; menor cambio |
| D2 | Política de borrado de usuario y de archivos (H9, H16) | Cascada total / conservar mensajes anonimizados; limpiar archivos con señales | Definirla antes de la entrega del TFI; los adjuntos privados no deberían quedar huérfanos |
| D3 | Semántica de `channel_memberships` en públicos (H6) | Siempre / nunca registrar | Nunca registrar en públicos (acceso implícito); usar la tabla solo para `private` y `direct` |
| D4 | Persistir lecturas (H15) | Mantener `localStorage` / crear tabla | Depende del alcance del TFI. Las reacciones ya se persisten (#4) |
