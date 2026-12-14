# Tiempo real (WebSocket)

## Conexión

```
ws(s)://<host>/ws/channels/<id>/?token=<jwt>
ws(s)://<host>/ws/workspaces/<id>/direct_messages/<user_id>/?token=<jwt>
ws(s)://<host>/ws/workspaces/<id>/?token=<jwt>
```

- La ruta de mensajes directos replica la de la API REST: el cliente conoce el workspace y la persona, pero no el id del canal directo. `DirectMessageConsumer` lo resuelve con `Channel.direct_between` (creándolo si no existe) y después se comporta igual que el de canales: mismos eventos, grupos y códigos de cierre.
- Si quien se conecta no es miembro del workspace, o la otra persona no lo es, el socket se cierra con `4404`.
- `ws/workspaces/<id>/` es el socket del workspace (`WorkspaceConsumer`): el cliente lo abre mientras el workspace está en pantalla, sin importar qué conversación tenga abierta. Por él llegan la presencia (ver [Presencia](#presencia)) y los avisos de mensajes nuevos (ver [Avisos de mensajes](#avisos-de-mensajes)). Si quien se conecta no es miembro, se cierra con `4404`.

- Los navegadores no permiten headers en WebSocket, por eso el JWT viaja en el query string.
- El frontend vive en otro origen (otro servicio de Railway): el WebSocket acepta los mismos orígenes que CORS (`OriginValidator` en `config/asgi.py`).
- El socket se suscribe a sus grupos antes de aceptar la conexión, así no se pierde ningún evento posterior al handshake.

## Códigos de cierre

Si el token no es válido o el canal no es accesible, el socket se acepta y se cierra enseguida con un código que el cliente puede leer (si se rechazara sin aceptar, el cliente solo vería un 403 genérico).

| Código | Motivo |
|---|---|
| `4401` | Token ausente, inválido o vencido. |
| `4404` | Canal inexistente o no accesible (también si se pierde el acceso después). En mensajes directos, también si alguna de las dos personas no es miembro del workspace. En el socket del workspace, si quien se conecta no es miembro (o deja de serlo). |

Mientras está abierto, el acceso se revoca al instante si al usuario lo quitan del workspace, se borra el workspace o el canal, o vence el JWT.

## Mensajes

Los mensajes se envían por la API REST. Por el socket el cliente solo manda pings y, en los sockets de canal y de directo, avisos de que está escribiendo (ver [Está escribiendo](#está-escribiendo)):

```json
{"type": "ping"}  →  {"event": "pong"}
{"type": "typing", "typing": true}
```

Eventos que envía el servidor:

```json
{"event": "message.created", "message": { "...": "mismo JSON que la API REST" }}
{"event": "message.deleted", "message_id": 123}
{"event": "typing.changed", "user_id": 7, "name": "Ana Pérez", "typing": true}
{"event": "presence.changed", "user_id": 7, "status": "online"}
{"event": "message.notified", "channel": {"id": 3, "kind": "public", "name": "general"}, "message": { "...": "mismo JSON que la API REST" }}
```

`presence.changed` y `message.notified` solo llegan por el socket del workspace; `message.created`, `message.deleted` y `typing.changed` solo por los sockets de canal y de directo. Cualquier otro mensaje del cliente se ignora.

## Está escribiendo

El cliente manda `{"type": "typing", "typing": true}` mientras la persona tipea y `{"type": "typing", "typing": false}` cuando para. `ChannelConsumer` (y por herencia `DirectMessageConsumer`) lo difunde al grupo `channel_<id>` como `typing.changed`, con el id y el nombre de la persona. Nada se guarda en la base: el estado vive en cada conexión.

- **Sin eco.** Cada socket descarta los `typing.changed` de su propio usuario, así no vuelve a quien lo mandó ni a sus otras pestañas.
- **Límite por conexión.** Un aviso igual al estado actual no se difunde: `false` sin estar escribiendo nunca, y `true` estando ya escribiendo solo si pasaron `TYPING_REFRESH_INTERVAL` (2 s) desde el último `true`, para renovar el plazo en los demás. Además, cada conexión difunde a lo sumo `TYPING_MAX_PER_WINDOW` (10) avisos cada `TYPING_WINDOW` (10 s); los que pasan el límite se descartan sin cerrar el socket.
- **Cierre.** Si el socket se cierra mientras la persona estaba escribiendo, se difunde `typing: false` (aunque se haya llegado al límite).
- **Vencimiento en el cliente.** Si el proceso se cae, el aviso de cierre no sale. Por eso el cliente quita a una persona si no recibe un nuevo `true` en unos segundos (ver [estado-y-datos.md](../client/estado-y-datos.md#está-escribiendo)).

## Consumers (`apps/chat/consumers.py`)

`RealtimeConsumer` resuelve lo común a todos los sockets como método plantilla: lee el JWT, cierra con `4401` o `4404`, se suscribe a los grupos, acepta, programa el cierre al vencer el token, responde los `ping` y revalida el acceso con `access.changed`. Cada subclase completa los pasos que cambian:

| Paso | Para qué | `ChannelConsumer` / `DirectMessageConsumer` | `WorkspaceConsumer` |
|---|---|---|---|
| `authorize()` | Grupos propios del socket, o `None` para cerrar con `4404`. | `channel_<id>` si el canal es accesible. | `workspace_<id>` y `workspace_<id>_user_<user_id>` si es miembro. |
| `has_access()` | Revalidar el acceso al recibir `access.changed`. | `Channel.objects.accessible_by`. | Membresía en el workspace. |
| `opened()` / `closed()` | Ganchos al aceptar y al desconectarse (solo si se había aceptado). | `closed()` avisa que dejó de escribir. | Registra y quita la conexión de presencia. |
| `heartbeat()` | Gancho de cada `ping`. | — | Renueva la conexión de presencia. |
| `received()` | Mensajes del cliente que no son `ping`. | Avisos de `typing`. | — |

## Grupos (`apps/chat/realtime.py`)

| Grupo | Quiénes | Para qué |
|---|---|---|
| `channel_<id>` | Sockets abiertos sobre un canal | Eventos de mensajes, quién escribe y canal borrado. |
| `workspace_<id>` | Sockets del workspace abiertos por sus miembros | Avisos de presencia (`broadcast_presence_changed`) y de mensajes en canales públicos (`broadcast_message_notified`). |
| `workspace_<id>_user_<user_id>` | Sockets del workspace de una persona | Avisos de mensajes en canales privados y directos dirigidos a ella (`broadcast_message_notified`). |
| `user_<id>` | Sockets de un usuario | Revocar el acceso al instante cuando lo quitan de un workspace o se borra el workspace (`broadcast_access_changed` pide a esos sockets que vuelvan a verificar su acceso). |

Si la capa de canales falla (por ejemplo, Redis caído), el error se registra y la API REST sigue funcionando: el cliente puede caer al polling.

## Avisos de mensajes

Al crear un mensaje, además de `message.created` en `channel_<id>`, `broadcast_message_notified` manda `message.notified` al socket del workspace de cada persona que puede ver el canal, para que el cliente muestre el aviso y el contador aunque tenga abierta otra conversación.

- Canal público: un solo envío a `workspace_<id>`, que ya reúne a todos los que pueden verlo. Así el costo no crece con la cantidad de miembros.
- Canal privado o directo: un envío al grupo de cada miembro del canal que sigue siendo miembro del workspace (`workspace_<id>_user_<user_id>`), nunca a `workspace_<id>`, para que no llegue a quien no participa. Filtrar por el workspace cierra la ventana en la que alguien recién quitado todavía no procesó `access.changed`. Los destinatarios se calculan después del commit.
- Quien escribió nunca lo recibe: el evento interno lleva `author_id` y `WorkspaceConsumer` lo descarta para esa persona (en los privados y directos, además, no se le envía). `author_id` no se reenvía al cliente.
- `channel.kind` permite al cliente distinguir directos: en un directo la conversación es la de `message.sender`. `channel.name` es `null` en los directos.
- No se guarda nada: los no leídos persistentes quedan para #7.
- Borrar el mensaje no retira el aviso: `message.deleted` solo viaja por el socket de la conversación, así que el contador, el toast y la notificación del sistema que ya se mostraron quedan.

## Presencia

Una persona está **en línea** (`online`) si tiene al menos un socket de workspace abierto, en cualquier workspace y en cualquier pestaña; con ninguno está **ausente** (`away`). La lógica vive en `apps/chat/presence.py`; `WorkspaceConsumer` solo la invoca desde sus ganchos.

### Registro de conexiones

- Cada socket de workspace abierto es una fila de `presence_connections` (`PresenceConnection`), identificada por su `channel_name` de Channels. Varias pestañas son varias filas, así que cerrar una no cambia el estado mientras quede otra.
- El registro va en la base y no en la capa de canales: la capa no permite consultar quién está en un grupo, y la base es la misma para todos los procesos. Por eso funciona igual con `InMemoryChannelLayer` (desarrollo) y con Redis (producción).
- Si el proceso se cae, `disconnect` no corre y la fila queda. Para que no cuente para siempre, cada `ping` del cliente (cada 25 s) renueva `last_seen_at`, y solo cuentan las filas renovadas en los últimos `TTL` (75 s, tres pings). Las vencidas se borran en la siguiente conexión o `ping` de cualquier persona (es decir, a lo sumo 25 s después de vencer mientras haya alguien conectado), y si su dueño quedó sin conexiones se avisa que está ausente.
- Si un `ping` llega para una conexión que ya no está (por ejemplo, se borró por vencida), se vuelve a registrar.

### Cambios de estado

- `connect` registra la conexión y, si la persona no tenía otra viva, avisa `online`. `disconnect` borra la conexión y, si no le queda ninguna viva, avisa `away`. Las conexiones intermedias no generan eventos.
- El aviso se manda al grupo `workspace_<id>` de cada workspace de la persona (`broadcast_presence_changed`), así solo lo reciben quienes comparten un workspace con ella.
- Si dos pestañas se abren o se cierran al mismo tiempo puede llegar el mismo estado dos veces: el evento es idempotente.
- Dentro de un proceso, `connect` y `disconnect` corren de a uno (`database_sync_to_async` usa un solo hilo). Con varios procesos ASGI, una pestaña que se cierra en uno y otra que se abre en otro al mismo instante pueden publicar `away` después de `online`; el estado correcto vuelve con el siguiente cambio o con la resincronización del cliente al reconectarse. Hoy el servidor corre en un solo proceso.
- Quien es quitado de un workspace pierde el socket de ese workspace (`4404`), y el aviso de ausente, si corresponde, llega solo a los workspaces en los que sigue siendo miembro.

### Estado inicial

`GET /api/v1/workspaces/:id/presence` devuelve el estado de cada miembro (ver [api.md](api.md#presencia)). El cliente lo pide cada vez que se abre el socket del workspace, así también se pone al día después de una reconexión.
