# DER — Diagrama Entidad-Relación de Jasber (backend Django)

> **Fuente de verdad:** las migraciones de `server/apps/*/migrations/` (`accounts` 0001-0002, `workspaces` 0001-0002, `chat` 0001-0002), leídas con Django 6.1 (`MigrationLoader`) con tipos de PostgreSQL; contrastadas con `server/apps/*/models.py`.
> **Verificado:** 2026-11-06. El DER se generó desde ese esquema y se validó automáticamente: 7 tablas, 48 columnas y 9 claves foráneas, 0 discrepancias. `python manage.py makemigrations --check --dry-run` → *No changes detected* (modelos y migraciones en sincronía).
> **Versión editable en draw.io:** [`jasber-der.drawio`](jasber-der.drawio) (3 páginas: lógica, física y propuesta). Se exporta a PNG, SVG o PDF desde draw.io con *Archivo → Exportar como*.

## Cómo leer los diagramas

Notación de *pata de gallo*: `||` exactamente uno · `o|` cero o uno · `|{` uno o más · `o{` cero o más.
`PK` clave primaria · `FK` clave foránea · `UK` única · `IDX` índice · `CK` restricción de verificación · `NO NULO` no admite nulos. Los atributos van en lowerCamelCase, en español y, entre paréntesis, el nombre real de la base (`db_table` y `db_column` de los modelos). Los valores guardados ('owner', 'member', 'public', 'direct'...) se mantienen como están. En los bloques Mermaid los nombres de las tablas van en español sin tildes ni espacios (lo exige el lenguaje) y las palabras `PK`, `FK` y `UK` son palabras reservadas de Mermaid; el nombre real figura en el comentario de cada columna.
Las dos N:M del dominio (usuarios↔espacios de trabajo y usuarios↔canales) se resuelven con las entidades asociativas `memberships` y `channel_memberships` (campo `ManyToManyField(through=…)` en `Workspace.members` y `Channel.members`).

## 1. Vista lógica (actual)

Entidades, atributos de negocio y relaciones; sin columnas FK ni de auditoría (`updated_at`). En Mermaid, `atributo` solo indica que es un atributo (la vista lógica no lleva tipos).

```mermaid
erDiagram
    usuarios ||--o{ espacios_de_trabajo : "posee (duenoId)"
    usuarios ||--o{ membresias : "es miembro de"
    espacios_de_trabajo ||--o{ membresias : "tiene miembros"
    espacios_de_trabajo ||--o{ canales : "contiene"
    usuarios ||--o{ membresias_de_canal : "participa en"
    canales ||--o{ membresias_de_canal : "tiene participantes"
    canales ||--o{ mensajes : "contiene"
    usuarios ||--o{ mensajes : "envía"
    mensajes ||--o{ adjuntos : "tiene adjuntos"
    mensajes ||--o{ reacciones : "recibe"
    usuarios ||--o{ reacciones : "reacciona"

    usuarios {
        bigint id PK
        atributo nombre "real: name"
        atributo correoElectronico "real: email"
        atributo contrasenaCifrada "real: password_digest"
        atributo administrador "real: admin"
        atributo fotoDePerfil "real: avatar"
        atributo tokenDeRecuperacion "real: reset_password_token"
        atributo envioDeRecuperacion "real: reset_password_sent_at"
        atributo ultimoAcceso "real: last_login"
    }
    espacios_de_trabajo {
        bigint id PK
        atributo nombre "real: name"
        atributo tokenDeInvitacion "real: invite_token"
        atributo imagen "real: image"
    }
    membresias {
        bigint id PK
        atributo rol "real: role"
    }
    canales {
        bigint id PK
        atributo nombre "real: name"
        atributo tipo "real: kind"
    }
    membresias_de_canal {
        bigint id PK
    }
    mensajes {
        bigint id PK
        atributo texto "real: body"
        atributo fechaDeCreacion "real: created_at"
    }
    adjuntos {
        bigint id PK
        atributo archivo "real: file"
        atributo nombreDelArchivo "real: filename"
        atributo tipoDeContenido "real: content_type"
        atributo tamanoEnBytes "real: byte_size"
    }
    reacciones {
        bigint id PK
        atributo emoji "real: emoji"
        atributo fechaDeCreacion "real: created_at"
    }
```

### Lectura en lenguaje natural

- Un **usuario** crea (posee) 0..N **espacios de trabajo**; cada espacio de trabajo tiene exactamente un dueño.
- Un **usuario** es miembro de 0..N espacios de trabajo y un **espacio de trabajo** tiene 0..N miembros: relación N:M resuelta por **membresías**, que además guarda el `role`.
- Un **espacio de trabajo** contiene 0..N **canales** (públicos, privados o directos).
- Un **usuario** participa en 0..N canales y un **canal** tiene 0..N participantes: N:M resuelta por **membresías de canal**. El acceso a canales `private` y `direct` depende de esta tabla; los `public` se abren a todo miembro del espacio de trabajo.
- Un **canal** contiene 0..N **mensajes** y cada mensaje lo escribe exactamente un **usuario**.
- Un **mensaje** puede tener 0..N **adjuntos** (`attachments`).
- Un **usuario** puede reaccionar a 0..N **mensajes** y un mensaje puede tener 0..N **reacciones** (`reactions`). Cada reacción es un emoji de una persona en un mensaje; una persona puede poner varios emojis distintos en el mismo mensaje, pero no repetir uno.
- El avatar del usuario y la imagen del espacio de trabajo ya no son relaciones: son columnas (`users.avatar`, `workspaces.image`) con la ruta del archivo.

## 2. Cardinalidades, con evidencia

| # | Relación (padre → hijo) | Cardinalidad (mín,máx) | Lectura | Evidencia |
|---|---|---|---|---|
| R1 | Usuarios → Espacios de trabajo (`users → workspaces`) | (1,1) ── (0,N) | Todo espacio de trabajo tiene exactamente **un** dueño; un usuario puede poseer 0..N espacios de trabajo. | `workspaces.owner_id` NO NULO, FK; `apps/workspaces/models.py:15` |
| R2a | Usuarios → Membresías (`users → memberships`) | (1,1) ── (0,N) | Una membresía pertenece a exactamente un usuario; un usuario puede tener 0..N membresías. | `memberships.user_id` NO NULO, FK; `apps/workspaces/models.py:54` |
| R2b | Espacios de trabajo → Membresías (`workspaces → memberships`) | (1,1) ── (0,N) | Una membresía pertenece a exactamente un espacio de trabajo. Mínimo 0 en la BD; por regla de aplicación todo espacio de trabajo creado por la API nace con la membresía `owner`. | `memberships.workspace_id` NO NULO, FK; `apps/workspaces/models.py:55`; `workspaces/views.py:55` |
| R3 | Espacios de trabajo → Canales (`workspaces → channels`) | (1,1) ── (0,N) | Un canal pertenece a exactamente un espacio de trabajo. Por regla de aplicación el espacio de trabajo nace con el canal `general`. | `channels.workspace_id` NO NULO, FK; `apps/chat/models.py:28`; `workspaces/views.py:56` |
| R4a | Usuarios → Membresías de canal (`users → channel_memberships`) | (1,1) ── (0,N) | Una participación pertenece a un usuario; un usuario puede participar en 0..N canales. | `channel_memberships.user_id` NO NULO, FK; `apps/chat/models.py:106` |
| R4b | Canales → Membresías de canal (`channels → channel_memberships`) | (1,1) ── (0,N) | Una participación pertenece a un canal. Un `direct` tiene 2 participaciones (1 si es consigo mismo); en `public` la participación es implícita (todo miembro del espacio de trabajo accede). | `channel_memberships.channel_id` NO NULO, FK; `apps/chat/models.py:107`; `chat/models.py:16-21,99-101` |
| R5 | Canales → Mensajes (`channels → messages`) | (1,1) ── (0,N) | Un mensaje pertenece a exactamente un canal; un canal tiene 0..N mensajes. | `messages.channel_id` NO NULO, FK; `apps/chat/models.py:124` |
| R6 | Usuarios → Mensajes (`users → messages`) | (1,1) ── (0,N) | Un mensaje tiene exactamente un autor; un usuario escribe 0..N mensajes. | `messages.user_id` NO NULO, FK; `apps/chat/models.py:125` |
| R7 | Mensajes → Adjuntos (`messages → attachments`) | (1,1) ── (0,N) | Un adjunto pertenece a exactamente un mensaje; un mensaje tiene 0..N adjuntos (máx. 10 por la vista). **Relación nueva respecto de Rails.** | `attachments.message_id` NO NULO, FK; `apps/chat/models.py:162`; `chat/views.py:31-34` |
| R8a | Mensajes → Reacciones (`messages → reactions`) | (1,1) ── (0,N) | Una reacción pertenece a exactamente un mensaje; un mensaje tiene 0..N reacciones. **Relación nueva respecto de Rails.** | `reactions.message_id` NO NULO, FK; `apps/chat/models.py:194` |
| R8b | Usuarios → Reacciones (`users → reactions`) | (1,1) ── (0,N) | Una reacción es de exactamente una persona; una persona puede reaccionar 0..N veces, sin repetir emoji en un mismo mensaje. | `reactions.user_id` NO NULO, FK; `apps/chat/models.py:195`; UK `(message_id, user_id, emoji)` (`:203`) |

El mínimo 0 del lado hijo es el que garantiza la BD; las reglas de aplicación que lo elevan están indicadas en la lectura. Todas las claves foráneas usan `on_delete=CASCADE` **a nivel ORM**: en PostgreSQL Django crea las claves foráneas sin `ON DELETE` y como `DEFERRABLE INITIALLY DEFERRED`; el borrado en cascada lo ejecuta el ORM (H9).

## 3. Vista física (actual)

Todas las columnas con su tipo de PostgreSQL (`timestamptz` = `timestamp with time zone`). Cada FK lleva un índice automático (`IDX`) y las restricciones `UK` y `CK` se listan al final de cada tabla. Detalle de cada columna: [`03-diccionario-datos.md`](03-diccionario-datos.md).

```mermaid
erDiagram
    usuarios ||--o{ espacios_de_trabajo : "posee (duenoId)"
    usuarios ||--o{ membresias : "es miembro de"
    espacios_de_trabajo ||--o{ membresias : "tiene miembros"
    espacios_de_trabajo ||--o{ canales : "contiene"
    usuarios ||--o{ membresias_de_canal : "participa en"
    canales ||--o{ membresias_de_canal : "tiene participantes"
    canales ||--o{ mensajes : "contiene"
    usuarios ||--o{ mensajes : "envía"
    mensajes ||--o{ adjuntos : "tiene adjuntos"
    mensajes ||--o{ reacciones : "recibe"
    usuarios ||--o{ reacciones : "reacciona"

    usuarios {
        bigint id PK
        timestamptz ultimoAcceso "real: last_login"
        varchar(255) nombre "real: name, NO NULO"
        varchar(255) correoElectronico UK "real: email, NO NULO"
        varchar(255) contrasenaCifrada "real: password_digest, NO NULO"
        boolean administrador "real: admin, NO NULO por defecto false"
        varchar(100) fotoDePerfil "real: avatar"
        varchar(255) tokenDeRecuperacion "real: reset_password_token"
        timestamptz envioDeRecuperacion "real: reset_password_sent_at"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    espacios_de_trabajo {
        bigint id PK
        bigint duenoId FK "real: owner_id, NO NULO"
        varchar(255) nombre "real: name, NO NULO"
        varchar(255) tokenDeInvitacion UK "real: invite_token"
        varchar(100) imagen "real: image"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    membresias {
        bigint id PK
        bigint usuarioId FK "real: user_id, NO NULO"
        bigint espacioDeTrabajoId FK "real: workspace_id, NO NULO"
        varchar(20) rol "real: role, NO NULO por defecto member"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    canales {
        bigint id PK
        bigint espacioDeTrabajoId FK "real: workspace_id, NO NULO"
        varchar(255) nombre "real: name"
        varchar(20) tipo "real: kind, NO NULO por defecto public"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    membresias_de_canal {
        bigint id PK
        bigint canalId FK "real: channel_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    mensajes {
        bigint id PK
        bigint canalId FK "real: channel_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        text texto "real: body, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    adjuntos {
        bigint id PK
        bigint mensajeId FK "real: message_id, NO NULO"
        varchar(100) archivo "real: file, NO NULO"
        varchar(255) nombreDelArchivo "real: filename, NO NULO"
        varchar(255) tipoDeContenido "real: content_type, NO NULO"
        bigint tamanoEnBytes "real: byte_size, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
    }
    reacciones {
        bigint id PK
        bigint mensajeId FK "real: message_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        varchar(32) emoji "real: emoji, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
    }
```

Índices, claves únicas y restricciones (no representables en Mermaid):

- Usuarios (`users`): IDX: tokenDeRecuperacion (reset_password_token)
- Usuarios (`users`): UK: minúsculas de correoElectronico (lower(email))
- Adjuntos (`attachments`): IDX: mensajeId (message_id)
- Adjuntos (`attachments`): CK: tamanoEnBytes >= 0 (byte_size)
- Canales (`channels`): IDX: espacioDeTrabajoId (workspace_id)
- Canales (`channels`): UK: nombre + espacioDeTrabajoId (lower(name), workspace_id), no 'direct'
- Membresías de canal (`channel_memberships`): IDX: canalId (channel_id)
- Membresías de canal (`channel_memberships`): IDX: usuarioId (user_id)
- Membresías de canal (`channel_memberships`): UK: usuarioId + canalId (user_id, channel_id)
- Mensajes (`messages`): IDX: canalId (channel_id)
- Mensajes (`messages`): IDX: usuarioId (user_id)
- Membresías (`memberships`): IDX: usuarioId (user_id)
- Membresías (`memberships`): IDX: espacioDeTrabajoId (workspace_id)
- Membresías (`memberships`): UK: usuarioId + espacioDeTrabajoId (user_id, workspace_id)
- Espacios de trabajo (`workspaces`): IDX: duenoId (owner_id)
- Reacciones (`reactions`): IDX: mensajeId (message_id)
- Reacciones (`reactions`): IDX: usuarioId (user_id)
- Reacciones (`reactions`): UK: mensajeId + usuarioId + emoji (message_id, user_id, emoji)

**Qué cambió respecto del DER de Rails:** se eliminan las 3 tablas de Active Storage (avatar e imagen pasan a columnas `varchar(100)`); aparecen `attachments` y `reactions`; `users` suma `last_login` (heredado); `users` y `channels` ganan índices únicos insensibles a mayúsculas; `reset_password_token` gana índice; los valores por defecto de `admin`, `role` y `kind` pasan a la BD (`db_default`); los `datetime` pasan de `timestamp` a `timestamptz`; `string` pasa de `varchar` sin límite a `varchar(255)`/`varchar(20)`.

## 4. Vista propuesta (PROPUESTA — nada de esto está implementado)

Vista actual + correcciones de la auditoría ([`01-auditoria-modelos.md`](01-auditoria-modelos.md)) que siguen pendientes. Los `%%` son comentarios de Mermaid con restricciones/índices que el lenguaje no puede dibujar; en el `.drawio` aparecen coloreados.

```mermaid
erDiagram
    usuarios ||--o{ espacios_de_trabajo : "posee (duenoId)"
    usuarios ||--o{ membresias : "es miembro de"
    espacios_de_trabajo ||--o{ membresias : "tiene miembros"
    espacios_de_trabajo ||--o{ canales : "contiene"
    usuarios ||--o{ membresias_de_canal : "participa en"
    canales ||--o{ membresias_de_canal : "tiene participantes"
    canales ||--o{ mensajes : "contiene"
    usuarios ||--o{ mensajes : "envía"
    mensajes ||--o{ adjuntos : "tiene adjuntos"
    mensajes ||--o{ reacciones : "recibe"
    usuarios ||--o{ reacciones : "reacciona"

    usuarios {
        bigint id PK
        timestamptz ultimoAcceso "real: last_login"
        varchar(255) nombre "real: name, NO NULO"
        varchar(255) correoElectronico UK "real: email, NO NULO"
        varchar(255) contrasenaCifrada "real: password_digest, NO NULO"
        boolean administrador "real: admin, NO NULO por defecto false"
        varchar(100) fotoDePerfil "real: avatar"
        varchar(255) tokenCifrado "real: reset_password_digest, H4"
        timestamptz envioDeRecuperacion "real: reset_password_sent_at"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    espacios_de_trabajo {
        bigint id PK
        bigint duenoId FK "real: owner_id, NO NULO"
        varchar(255) nombre "real: name, NO NULO"
        varchar(255) tokenDeInvitacion UK "real: invite_token, NO NULO H5"
        varchar(100) imagen "real: image"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    membresias {
        bigint id PK
        bigint usuarioId FK "real: user_id, NO NULO"
        bigint espacioDeTrabajoId FK "real: workspace_id, NO NULO"
        varchar(20) rol "real: role, NO NULO por defecto member"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    %% membresias: IDX: usuarioId (user_id)  [eliminar]   <= H10
    %% membresias: CK: rol (role) solo 'owner', 'admin' o 'member'   <= H3
    %% membresias: ?   rol (role) vs duenoId (owner_id): decidir cuál manda   <= H1
    canales {
        bigint id PK
        bigint espacioDeTrabajoId FK "real: workspace_id, NO NULO"
        varchar(255) nombre "real: name"
        varchar(20) tipo "real: kind, NO NULO por defecto public"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    %% canales: CK: tipo (kind) solo 'public', 'private' o 'direct'   <= H3
    %% canales: CK: tipo 'direct' o nombre no nulo (kind, name)   <= H3
    membresias_de_canal {
        bigint id PK
        bigint canalId FK "real: channel_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    %% membresias_de_canal: IDX: usuarioId (user_id)  [eliminar]   <= H10
    mensajes {
        bigint id PK
        bigint canalId FK "real: channel_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        text texto "real: body, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
        timestamptz fechaDeModificacion "real: updated_at, NO NULO"
    }
    %% mensajes: IDX: canalId (channel_id)  [eliminar]   <= H11
    %% mensajes: IDX: canalId + fechaDeCreacion (channel_id, created_at)   <= H11
    adjuntos {
        bigint id PK
        bigint mensajeId FK "real: message_id, NO NULO"
        varchar(100) archivo "real: file, NO NULO"
        varchar(255) nombreDelArchivo "real: filename, NO NULO"
        varchar(255) tipoDeContenido "real: content_type, NO NULO"
        bigint tamanoEnBytes "real: byte_size, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
    }
    reacciones {
        bigint id PK
        bigint mensajeId FK "real: message_id, NO NULO"
        bigint usuarioId FK "real: user_id, NO NULO"
        varchar(32) emoji "real: emoji, NO NULO"
        timestamptz fechaDeCreacion "real: created_at, NO NULO"
    }
```

| Hallazgo | Cambio propuesto | Estado |
|---|---|---|
| H1 | Decidir la fuente de verdad del dueño: (a) `memberships.role` gobierna permisos y `workspaces.owner_id` queda como auditoría con restricción de sincronía; o (b) se elimina `owner` de los roles y manda `owner_id`. | **Requiere decisión** |
| H3 | Restricción de verificación (`CHECK`) de dominio en `memberships.role` y `channels.kind`; la verificación `CHECK (kind = 'direct' OR name IS NOT NULL)`. | Propuesta |
| H4 | Guardar un hash del token (`reset_password_digest`) en vez del token en claro. | Propuesta |
| H5 | No admitir nulos (`NOT NULL`) en `workspaces.invite_token` (`null=False`). | Propuesta |
| H7 | Validar que el participante de un canal pertenece al espacio de trabajo del canal (modelo o FK compuesta). | Propuesta |
| H9 | Definir política de borrado a nivel BD (`ON DELETE`) y de archivos huérfanos (H16). | **Requiere decisión** |
| H10 | Quitar los índices automáticos de FK redundantes (`memberships.user_id`, `channel_memberships.user_id`) con `db_index=False`. | Propuesta |
| H11 | Índice `(channel_id, created_at)` en `messages` (reemplaza al de `channel_id`). | Propuesta |
| H15 | La "última lectura" vive solo en `localStorage` del cliente. Si se persiste: `channel_reads` (definición en el informe 01). **No dibujado.** Las reacciones ya se guardan en `reactions` (#4). | **Requiere decisión** |

## 5. Reglas de negocio que el DER no expresa

- **Autorización de espacio de trabajo:** solo el dueño (`workspaces.owner_id`) edita/borra el espacio de trabajo, gestiona membresías y edita/borra canales (`workspaces/models.py:29-30`; `workspaces/views.py:27-29,100,110`; `chat/views.py:97`). `memberships.role` no interviene (H1).
- **Visibilidad de canales:** `Channel.objects.accessible_by(user)` = canales de sus espacios de trabajo que sean `public` o donde figure en `channel_memberships` (`chat/models.py:16-21`); la usan el listado, el detalle, los mensajes, los adjuntos y el WebSocket.
- **Mensajes:** se leen/escriben solo en canales accesibles (`chat/views.py:117`); solo el autor borra (`chat/views.py:123`).
- **Mensajes directos:** `direct_between` busca o crea un canal `direct` con exactamente los participantes pedidos, de forma atómica (`chat/models.py:74-102`); el otro usuario debe ser miembro del espacio de trabajo (`chat/views.py:136`).
- **Adjuntos:** máximo `MAX_ATTACHMENTS_PER_MESSAGE` (10) de `MAX_ATTACHMENT_SIZE_MB` (10) y extensiones bloqueadas (`chat/views.py:31-43`); descarga solo por `GET /api/v1/attachments/:id` con acceso al canal (`chat/views.py:141-153`).
- **Invitaciones:** `POST /join/:token` crea la membresía `member` (`workspaces/views.py:88-91`).
- **Back-office (Django Admin):** acceso solo para `users.admin = true`; permite crear membresías con cualquier rol y espacios de trabajo sin membresía `owner` ni canal `general` (`workspaces/admin.py`) — ver H1.

## 6. Fuera del alcance del DER

- **Tablas de Django:** `django_migrations`, `django_content_type`, `auth_permission`, `auth_group` (+ `auth_group_permissions`), `django_session` y `django_admin_log`. Las crea Django por las apps `contenttypes`, `auth`, `sessions` y `admin`. Solo `django_admin_log` se relaciona con el dominio (FK `user_id → users.id`).
- **Capa de tiempo real:** `CHANNEL_LAYERS` usa Redis (producción) o memoria; no persiste en la base.
- **Autenticación:** JWT sin estado (`apps/core/tokens.py`); no existe tabla de sesiones de la API y `DELETE /logout` no persiste nada (`accounts/views.py:58-62`).
- **Desarrollo vs. producción:** sin `DATABASE_URL` el backend usa SQLite (`config/settings.py:93-98`); los tipos de este DER son los de PostgreSQL (producción).
