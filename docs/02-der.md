# DER — Diagrama Entidad-Relación de Jasber (backend Django)

> **Fuente de verdad:** las migraciones de `server/apps/*/migrations/` (`accounts` 0001-0002, `workspaces` 0001-0002, `chat` 0001-0002), leídas con Django 6.1 (`MigrationLoader`) con tipos de PostgreSQL; contrastadas con `server/apps/*/models.py`.
> **Verificado:** 2026-11-06. El DER se generó desde ese esquema y se validó automáticamente: 7 tablas, 48 columnas y 9 claves foráneas, 0 discrepancias. `python manage.py makemigrations --check --dry-run` → *No changes detected* (modelos y migraciones en sincronía).
> **Versión editable en draw.io:** [`jasber-der.drawio`](jasber-der.drawio) (3 páginas: lógica, física, to-be). Se exporta a PNG, SVG o PDF desde draw.io con *Archivo → Exportar como*.

## Cómo leer los diagramas

Notación *crow's foot*: `||` exactamente uno · `o|` cero o uno · `|{` uno o más · `o{` cero o más.
`PK` clave primaria · `FK` foránea · `UK` única · `NN` not null. Nombres de tablas y columnas idénticos a la base (`db_table` y `db_column` de los modelos).
Las dos N:M del dominio (usuarios↔workspaces y usuarios↔canales) se resuelven con las entidades asociativas `memberships` y `channel_memberships` (campo `ManyToManyField(through=…)` en `Workspace.members` y `Channel.members`).

## 1. Vista lógica (as-is)

Entidades, atributos de negocio y relaciones; sin columnas FK ni de auditoría (`updated_at`). En Mermaid `attr` solo indica "atributo" (la vista lógica no lleva tipos).

```mermaid
erDiagram
    users ||--o{ workspaces : "posee (owner_id)"
    users ||--o{ memberships : "es miembro de"
    workspaces ||--o{ memberships : "tiene miembros"
    workspaces ||--o{ channels : "contiene"
    users ||--o{ channel_memberships : "participa en"
    channels ||--o{ channel_memberships : "tiene participantes"
    channels ||--o{ messages : "contiene"
    users ||--o{ messages : "envía"
    messages ||--o{ attachments : "tiene adjuntos"
    users ||--o{ presence_connections : "está conectado por"

    users {
        bigint id PK
        attr name
        attr email
        attr password_digest
        attr admin
        attr avatar
        attr reset_password_token
        attr reset_password_sent_at
        attr last_login
    }
    workspaces {
        bigint id PK
        attr name
        attr invite_token
        attr image
    }
    memberships {
        bigint id PK
        attr role
    }
    channels {
        bigint id PK
        attr name
        attr kind
    }
    channel_memberships {
        bigint id PK
    }
    messages {
        bigint id PK
        attr body
        attr created_at
    }
    attachments {
        bigint id PK
        attr file
        attr filename
        attr content_type
        attr byte_size
    }
    presence_connections {
        bigint id PK
        attr channel_name
        attr last_seen_at
    }
```

### Lectura en lenguaje natural

- Un **usuario** crea (posee) 0..N **workspaces**; cada workspace tiene exactamente un dueño.
- Un **usuario** es miembro de 0..N workspaces y un **workspace** tiene 0..N miembros: relación N:M resuelta por **memberships**, que además guarda el `role`.
- Un **workspace** contiene 0..N **canales** (públicos, privados o directos).
- Un **usuario** participa en 0..N canales y un **canal** tiene 0..N participantes: N:M resuelta por **channel_memberships**. El acceso a canales `private` y `direct` depende de esta tabla; los `public` se abren a todo miembro del workspace.
- Un **canal** contiene 0..N **mensajes** y cada mensaje lo escribe exactamente un **usuario**.
- Un **mensaje** puede tener 0..N **adjuntos** (`attachments`).
- Un **usuario** tiene 0..N **conexiones de presencia** (`presence_connections`), una por socket de workspace abierto. Con al menos una vigente está en línea.
- El avatar del usuario y la imagen del workspace ya no son relaciones: son columnas (`users.avatar`, `workspaces.image`) con la ruta del archivo.

## 2. Cardinalidades, con evidencia

| # | Relación (padre → hijo) | Cardinalidad (mín,máx) | Lectura | Evidencia |
|---|---|---|---|---|
| R1 | `users → workspaces` | (1,1) ── (0,N) | Todo workspace tiene exactamente **un** dueño; un usuario puede poseer 0..N workspaces. | `workspaces.owner_id` NN, FK; `apps/workspaces/models.py:15` |
| R2a | `users → memberships` | (1,1) ── (0,N) | Una membresía pertenece a exactamente un usuario; un usuario puede tener 0..N membresías. | `memberships.user_id` NN, FK; `apps/workspaces/models.py:54` |
| R2b | `workspaces → memberships` | (1,1) ── (0,N) | Una membresía pertenece a exactamente un workspace. Mínimo 0 en la BD; por regla de aplicación todo workspace creado por la API nace con la membresía `owner`. | `memberships.workspace_id` NN, FK; `apps/workspaces/models.py:55`; `workspaces/views.py:55` |
| R3 | `workspaces → channels` | (1,1) ── (0,N) | Un canal pertenece a exactamente un workspace. Por regla de aplicación el workspace nace con el canal `general`. | `channels.workspace_id` NN, FK; `apps/chat/models.py:28`; `workspaces/views.py:56` |
| R4a | `users → channel_memberships` | (1,1) ── (0,N) | Una participación pertenece a un usuario; un usuario puede participar en 0..N canales. | `channel_memberships.user_id` NN, FK; `apps/chat/models.py:106` |
| R4b | `channels → channel_memberships` | (1,1) ── (0,N) | Una participación pertenece a un canal. Un `direct` tiene 2 participaciones (1 si es consigo mismo); en `public` la participación es implícita (todo miembro del workspace accede). | `channel_memberships.channel_id` NN, FK; `apps/chat/models.py:107`; `chat/models.py:16-21,99-101` |
| R5 | `channels → messages` | (1,1) ── (0,N) | Un mensaje pertenece a exactamente un canal; un canal tiene 0..N mensajes. | `messages.channel_id` NN, FK; `apps/chat/models.py:124` |
| R6 | `users → messages` | (1,1) ── (0,N) | Un mensaje tiene exactamente un autor; un usuario escribe 0..N mensajes. | `messages.user_id` NN, FK; `apps/chat/models.py:125` |
| R7 | `messages → attachments` | (1,1) ── (0,N) | Un adjunto pertenece a exactamente un mensaje; un mensaje tiene 0..N adjuntos (máx. 10 por la vista). **Relación nueva respecto de Rails.** | `attachments.message_id` NN, FK; `apps/chat/models.py:162`; `chat/views.py:27-30` |
| R8 | `users → presence_connections` | (1,1) ── (0,N) | Una conexión pertenece a exactamente un usuario; un usuario tiene 0..N conexiones abiertas (una por pestaña). **Relación nueva respecto de Rails.** | `presence_connections.user_id` NN, FK; `apps/chat/models.py:178` |

El mínimo 0 del lado hijo es el que garantiza la BD; las reglas de aplicación que lo elevan están indicadas en la lectura. Todas las FK usan `on_delete=CASCADE` **a nivel ORM**: en PostgreSQL Django crea las FK sin `ON DELETE` y como `DEFERRABLE INITIALLY DEFERRED`; el borrado en cascada lo ejecuta el ORM (H9).

## 3. Vista física (as-is)

Todas las columnas con su tipo de PostgreSQL (`timestamptz` = `timestamp with time zone`). Cada FK lleva un índice automático (`IDX`) y los `UNIQUE`/`CHECK` se listan al final de cada tabla. Detalle de cada columna: [`03-diccionario-datos.md`](03-diccionario-datos.md).

```mermaid
erDiagram
    users ||--o{ workspaces : "posee (owner_id)"
    users ||--o{ memberships : "es miembro de"
    workspaces ||--o{ memberships : "tiene miembros"
    workspaces ||--o{ channels : "contiene"
    users ||--o{ channel_memberships : "participa en"
    channels ||--o{ channel_memberships : "tiene participantes"
    channels ||--o{ messages : "contiene"
    users ||--o{ messages : "envía"
    messages ||--o{ attachments : "tiene adjuntos"
    users ||--o{ presence_connections : "está conectado por"

    users {
        bigint id PK
        timestamptz last_login
        varchar(255) name "NN"
        varchar(255) email UK "NN"
        varchar(255) password_digest "NN"
        boolean admin "NN default false"
        varchar(100) avatar
        varchar(255) reset_password_token
        timestamptz reset_password_sent_at
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    workspaces {
        bigint id PK
        bigint owner_id FK "NN"
        varchar(255) name "NN"
        varchar(255) invite_token UK
        varchar(100) image
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    memberships {
        bigint id PK
        bigint user_id FK "NN"
        bigint workspace_id FK "NN"
        varchar(20) role "NN default member"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    channels {
        bigint id PK
        bigint workspace_id FK "NN"
        varchar(255) name
        varchar(20) kind "NN default public"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    channel_memberships {
        bigint id PK
        bigint channel_id FK "NN"
        bigint user_id FK "NN"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    messages {
        bigint id PK
        bigint channel_id FK "NN"
        bigint user_id FK "NN"
        text body "NN"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    attachments {
        bigint id PK
        bigint message_id FK "NN"
        varchar(100) file "NN"
        varchar(255) filename "NN"
        varchar(255) content_type "NN"
        bigint byte_size "NN"
        timestamptz created_at "NN"
    }
    presence_connections {
        bigint id PK
        bigint user_id FK "NN"
        varchar(255) channel_name UK "NN"
        timestamptz last_seen_at "NN"
        timestamptz created_at "NN"
    }
```

Índices, claves únicas y restricciones (no representables en Mermaid):

- `users`: IDX (reset_password_token)
- `users`: UK (lower(email))
- `attachments`: IDX (message_id)
- `attachments`: CK byte_size >= 0
- `channels`: IDX (workspace_id)
- `channels`: UK (lower(name), workspace_id) WHERE kind <> 'direct'
- `channel_memberships`: IDX (channel_id)
- `channel_memberships`: IDX (user_id)
- `channel_memberships`: UK (user_id, channel_id)
- `messages`: IDX (channel_id)
- `messages`: IDX (user_id)
- `memberships`: IDX (user_id)
- `memberships`: IDX (workspace_id)
- `memberships`: UK (user_id, workspace_id)
- `workspaces`: IDX (owner_id)
- `presence_connections`: IDX (user_id)
- `presence_connections`: IDX (last_seen_at)
- `presence_connections`: UK (channel_name)

**Qué cambió respecto del DER de Rails:** se eliminan las 3 tablas de Active Storage (avatar e imagen pasan a columnas `varchar(100)`); aparecen `attachments` y `presence_connections`; `users` suma `last_login` (heredado); `users` y `channels` ganan índices únicos insensibles a mayúsculas; `reset_password_token` gana índice; los defaults de `admin`, `role` y `kind` pasan a la BD (`db_default`); los `datetime` pasan de `timestamp` a `timestamptz`; `string` pasa de `varchar` sin límite a `varchar(255)`/`varchar(20)`.

## 4. Vista to-be (PROPUESTA — nada de esto está implementado)

As-is + correcciones de la auditoría ([`01-auditoria-modelos.md`](01-auditoria-modelos.md)) que siguen pendientes. Los `%%` son comentarios de Mermaid con restricciones/índices que el lenguaje no puede dibujar; en el `.drawio` aparecen coloreados.

```mermaid
erDiagram
    users ||--o{ workspaces : "posee (owner_id)"
    users ||--o{ memberships : "es miembro de"
    workspaces ||--o{ memberships : "tiene miembros"
    workspaces ||--o{ channels : "contiene"
    users ||--o{ channel_memberships : "participa en"
    channels ||--o{ channel_memberships : "tiene participantes"
    channels ||--o{ messages : "contiene"
    users ||--o{ messages : "envía"
    messages ||--o{ attachments : "tiene adjuntos"

    users {
        bigint id PK
        timestamptz last_login
        varchar(255) name "NN"
        varchar(255) email UK "NN"
        varchar(255) password_digest "NN"
        boolean admin "NN default false"
        varchar(100) avatar
        varchar(255) reset_password_digest "H4"
        timestamptz reset_password_sent_at
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    workspaces {
        bigint id PK
        bigint owner_id FK "NN"
        varchar(255) name "NN"
        varchar(255) invite_token UK "NN H5"
        varchar(100) image
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    memberships {
        bigint id PK
        bigint user_id FK "NN"
        bigint workspace_id FK "NN"
        varchar(20) role "NN default member"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    %% memberships: IDX (user_id)  [eliminar] <= H10
    %% memberships: CK role IN (owner, admin, member) <= H3
    %% memberships: ? role vs owner_id: decidir fuente de verdad <= H1
    channels {
        bigint id PK
        bigint workspace_id FK "NN"
        varchar(255) name
        varchar(20) kind "NN default public"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    %% channels: CK kind IN (public, private, direct) <= H3
    %% channels: CK kind='direct' OR name IS NOT NULL <= H3
    channel_memberships {
        bigint id PK
        bigint channel_id FK "NN"
        bigint user_id FK "NN"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    %% channel_memberships: IDX (user_id)  [eliminar] <= H10
    messages {
        bigint id PK
        bigint channel_id FK "NN"
        bigint user_id FK "NN"
        text body "NN"
        timestamptz created_at "NN"
        timestamptz updated_at "NN"
    }
    %% messages: IDX (channel_id)  [eliminar] <= H11
    %% messages: IDX (channel_id, created_at) <= H11
    attachments {
        bigint id PK
        bigint message_id FK "NN"
        varchar(100) file "NN"
        varchar(255) filename "NN"
        varchar(255) content_type "NN"
        bigint byte_size "NN"
        timestamptz created_at "NN"
    }
```

| Hallazgo | Cambio propuesto | Estado |
|---|---|---|
| H1 | Decidir la fuente de verdad del dueño: (a) `memberships.role` gobierna permisos y `workspaces.owner_id` queda como auditoría con restricción de sincronía; o (b) se elimina `owner` de los roles y manda `owner_id`. | **Requiere decisión** |
| H3 | `CHECK` de dominio en `memberships.role` y `channels.kind`; `CHECK (kind = 'direct' OR name IS NOT NULL)`. | Propuesta |
| H4 | Guardar un hash del token (`reset_password_digest`) en vez del token en claro. | Propuesta |
| H5 | `NOT NULL` en `workspaces.invite_token` (`null=False`). | Propuesta |
| H7 | Validar que el participante de un canal pertenece al workspace del canal (modelo o FK compuesta). | Propuesta |
| H9 | Definir política de borrado a nivel BD (`ON DELETE`) y de archivos huérfanos (H16). | **Requiere decisión** |
| H10 | Quitar los índices automáticos de FK redundantes (`memberships.user_id`, `channel_memberships.user_id`) con `db_index=False`. | Propuesta |
| H11 | Índice `(channel_id, created_at)` en `messages` (reemplaza al de `channel_id`). | Propuesta |
| H15 | Reacciones y "última lectura" viven solo en `localStorage` del cliente. Si se persisten: `message_reactions` y `channel_reads` (definición en el informe 01). **No dibujado.** | **Requiere decisión** |

## 5. Reglas de negocio que el DER no expresa

- **Autorización de workspace:** solo el dueño (`workspaces.owner_id`) edita/borra el workspace, gestiona membresías y edita/borra canales (`workspaces/models.py:29-30`; `workspaces/views.py:27-29,100,110`; `chat/views.py:93`). `memberships.role` no interviene (H1).
- **Visibilidad de canales:** `Channel.objects.accessible_by(user)` = canales de sus workspaces que sean `public` o donde figure en `channel_memberships` (`chat/models.py:16-21`); la usan el listado, el detalle, los mensajes, los adjuntos y el WebSocket.
- **Mensajes:** se leen/escriben solo en canales accesibles (`chat/views.py:113`); solo el autor borra (`chat/views.py:119`).
- **Mensajes directos:** `direct_between` busca o crea un canal `direct` con exactamente los participantes pedidos, de forma atómica (`chat/models.py:74-102`); el otro usuario debe ser miembro del workspace (`chat/views.py:132`).
- **Adjuntos:** máximo `MAX_ATTACHMENTS_PER_MESSAGE` (10) de `MAX_ATTACHMENT_SIZE_MB` (10) y extensiones bloqueadas (`chat/views.py:27-39`); descarga solo por `GET /api/v1/attachments/:id` con acceso al canal (`chat/views.py:137-149`).
- **Invitaciones:** `POST /join/:token` crea la membresía `member` (`workspaces/views.py:88-91`).
- **Back-office (Django Admin):** acceso solo para `users.admin = true`; permite crear membresías con cualquier rol y workspaces sin membresía `owner` ni canal `general` (`workspaces/admin.py`) — ver H1.

## 6. Fuera del alcance del DER

- **Tablas de Django:** `django_migrations`, `django_content_type`, `auth_permission`, `auth_group` (+ `auth_group_permissions`), `django_session` y `django_admin_log`. Las crea Django por las apps `contenttypes`, `auth`, `sessions` y `admin`. Solo `django_admin_log` se relaciona con el dominio (FK `user_id → users.id`).
- **Capa de tiempo real:** `CHANNEL_LAYERS` usa Redis (producción) o memoria; no persiste en la base.
- **Autenticación:** JWT sin estado (`apps/core/tokens.py`); no existe tabla de sesiones de la API y `DELETE /logout` no persiste nada (`accounts/views.py:58-62`).
- **Desarrollo vs. producción:** sin `DATABASE_URL` el backend usa SQLite (`config/settings.py:93-98`); los tipos de este DER son los de PostgreSQL (producción).
