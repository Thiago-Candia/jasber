# Tiempo real (WebSocket)

## Conexión

```
ws(s)://<host>/ws/channels/<id>/?token=<jwt>
ws(s)://<host>/ws/workspaces/<id>/direct_messages/<user_id>/?token=<jwt>
```

- La ruta de mensajes directos replica la de la API REST: el cliente conoce el workspace y la persona, pero no el id del canal directo. `DirectMessageConsumer` lo resuelve con `Channel.direct_between` (creándolo si no existe) y después se comporta igual que el de canales: mismos eventos, grupos y códigos de cierre.
- Si quien se conecta no es miembro del workspace, o la otra persona no lo es, el socket se cierra con `4404`.

- Los navegadores no permiten headers en WebSocket, por eso el JWT viaja en el query string.
- El frontend vive en otro origen (otro servicio de Railway): el WebSocket acepta los mismos orígenes que CORS (`OriginValidator` en `config/asgi.py`).
- El socket se suscribe a sus grupos antes de aceptar la conexión, así no se pierde ningún evento posterior al handshake.

## Códigos de cierre

Si el token no es válido o el canal no es accesible, el socket se acepta y se cierra enseguida con un código que el cliente puede leer (si se rechazara sin aceptar, el cliente solo vería un 403 genérico).

| Código | Motivo |
|---|---|
| `4401` | Token ausente, inválido o vencido. |
| `4404` | Canal inexistente o no accesible (también si se pierde el acceso después). En mensajes directos, también si alguna de las dos personas no es miembro del workspace. |

Mientras está abierto, el acceso se revoca al instante si al usuario lo quitan del workspace, se borra el workspace o el canal, o vence el JWT.

## Mensajes

Los mensajes se envían por la API REST; el socket solo responde pings:

```json
{"type": "ping"}  →  {"event": "pong"}
```

Eventos que envía el servidor:

```json
{"event": "message.created", "message": { "...": "mismo JSON que la API REST" }}
{"event": "message.deleted", "message_id": 123}
```

## Grupos (`apps/chat/realtime.py`)

| Grupo | Quiénes | Para qué |
|---|---|---|
| `channel_<id>` | Sockets abiertos sobre un canal | Eventos de mensajes y canal borrado. |
| `user_<id>` | Sockets de un usuario | Revocar el acceso al instante cuando lo quitan de un workspace o se borra el workspace (`broadcast_access_changed` pide a esos sockets que vuelvan a verificar su acceso). |

Si la capa de canales falla (por ejemplo, Redis caído), el error se registra y la API REST sigue funcionando: el cliente puede caer al polling.
