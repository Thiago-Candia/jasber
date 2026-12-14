# Estado y datos

## Envío optimista

`useMessages` maneja los mensajes de una conversación con envío optimista:

1. Al enviar, el mensaje aparece al instante con `localStatus: "sending"`.
2. Cuando la API responde, se reemplaza por el mensaje real conservando su `clientId`, así React no lo vuelve a montar.
3. Si falla, queda con `localStatus: "failed"` para reintentarlo o descartarlo.

## Tiempo real

Con `realtimePath`, `useMessages` abre el WebSocket de la conversación (`services/realtime.js`) y lo cierra al salir de ella. Los mensajes se siguen enviando por la API REST (y se borran con `DELETE /messages/:id`, ver [componentes.md](componentes.md#borrar-un-mensaje)): el socket solo trae los eventos `message.created` y `message.deleted`.

- **Sin duplicados.** Aplicar un evento es idempotente: si el mensaje ya está en la lista no se agrega de nuevo, y si ya no está no se borra nada.
- **Eco de un mensaje propio.** Si llega `message.created` de un mensaje que todavía se está enviando desde este navegador (mismo autor, mismo texto y misma cantidad de adjuntos), ocupa el lugar del borrador en vez de agregarse al final. Cuando después responde la API, el borrador ya no existe y no se duplica.
- **Eventos durante la carga.** Los que llegan antes de que termine de cargar el historial se guardan y se aplican apenas termina.
- **Reconexión.** `openRealtime` reintenta solo si la conexión se cae, con esperas de 1, 2, 5, 10 y 30 segundos, y reintenta enseguida cuando el navegador vuelve a tener red (`online`). Cada 25 segundos manda un `ping` para que los proxies no corten el socket por inactividad.
- **Lo que pasó sin conexión.** Al abrirse (o reabrirse) el socket con el historial ya cargado, se vuelve a pedir el historial sin mostrar la carga y se combina con la lista: se conservan los `clientId` y los borradores que se están enviando o fallaron.
- **Cierres del servidor.** `4401` (token ausente, inválido o vencido) cierra la sesión igual que un 401 de la API, salvo que el token ya haya cambiado. `4404` (conversación inexistente o sin acceso) no se reintenta: si la conversación recibió `onAccessLost`, se la llama; si no, se recarga la conversación para que la API muestre el motivo.
- **Estado de la conexión.** `useMessages` devuelve `connection`: `idle` sin tiempo real, `connecting`, `open`, `reconnecting` o `closed`.

Solo se escucha la conversación abierta: los mensajes de otras conversaciones aparecen al abrirlas.

### Pérdida de acceso

El servidor cierra con `4404` el socket de quien tiene abierto un canal que se borra, o de quien pierde el acceso al espacio de trabajo (si lo quitan como miembro o si se borra). `WorkspaceScreen` lo recibe por `onAccessLost` y vuelve a pedir el espacio de trabajo:

- Si responde 404, la persona ya no es miembro: se quita el espacio de su lista (`removeWorkspace`) y se la lleva a `/home` con un aviso.
- Si responde bien, actualiza el espacio (con sus miembros), recarga los canales y lleva a la bienvenida del espacio con el aviso "Esa conversación ya no está disponible".

Quien borra un canal o el espacio de trabajo también recibe ese cierre, a veces antes que la respuesta de la API. Mientras el borrado está en curso, `WorkspaceScreen` ignora `onAccessLost` (`deletingRef`), para no navegar dos veces; la marca se limpia al cambiar de ruta o si el borrado falla.

Los cambios que no cierran la conversación abierta (un canal renombrado, otro canal borrado) se ven al recargar la lista de canales. Si a alguien lo quitan mientras no tiene ninguna conversación abierta, no hay socket que avise: la próxima llamada a la API responde 404 y la pantalla muestra ese error.

## Presencia

`WorkspaceScreen` llama a `usePresence(workspaceId)` mientras el espacio de trabajo está en pantalla y pasa el resultado (`{ [userId]: "online" | "away" }`) a `WorkspaceSidebar` y, por el contexto del `Outlet`, a `DirectMessageScreen`.

- Abre el socket del espacio de trabajo (`presenceService.realtimePath`, `/ws/workspaces/:id/`), aparte del de la conversación: queda abierto aunque se cambie de canal, así la persona no aparece ausente y en línea en cada navegación. El servidor cuenta ese socket como "en línea" (ver [server/tiempo-real.md](../server/tiempo-real.md#presencia)).
- Cada vez que el socket se abre (también al reconectarse), pide el estado de todos (`presenceService.getAll`) y lo reemplaza, porque mientras estuvo desconectado pudo perderse cambios.
- Aplica cada `presence.changed` al instante. Los que llegan mientras se espera el estado inicial se vuelven a aplicar sobre él, para que una respuesta más vieja no pise un cambio más nuevo. Si el socket se reconecta antes de que llegue la respuesta, solo se usa la del último pedido.
- Al cambiar de espacio de trabajo se cierra el socket anterior y se empieza sin estados, en vez de mostrar los del espacio anterior.
- El `ping` de `openRealtime` (cada 25 segundos) es también la señal de vida que el servidor usa para no contar conexiones caídas.
- Los eventos que no son de presencia los pasa al segundo argumento, `usePresence(workspaceId, onOtherEvent, onOpen)`, así el mismo socket sirve para los avisos de mensajes y los no leídos sin abrir otro (que contaría como otra conexión de presencia). `onOpen` se llama cada vez que el socket se abre, también al reconectarse. `WorkspaceScreen` reparte cada evento entre `useMessageNotifications` y `useUnread`.

## Avisos de mensajes nuevos

`useMessageNotifications(workspaceId, activeKey, openConversation)` recibe los `message.notified` del socket del espacio de trabajo (ver [server/tiempo-real.md](../server/tiempo-real.md#avisos-de-mensajes)). `WorkspaceScreen` le pasa la conversación abierta, deducida de la ruta (`activeConversationKey`), y una función que navega a otra.

- Cada conversación se identifica con una clave `channel:<id>` o `dm:<user_id>` (`utils/notifications.js`). En un directo la clave es la de quien escribió, porque es la persona que aparece en la barra lateral.
- Si el mensaje es de la conversación abierta y la pestaña está a la vista, solo la marca como reciente. Si no, la marca como reciente y muestra un toast (`sonner`) con quién escribió, dónde, un adelanto y la acción "Ver".
- Con la pestaña en segundo plano y el permiso concedido, también muestra una notificación del sistema (`Notification`). Al hacerle clic enfoca la ventana y abre la conversación. El permiso se pide desde el botón "Activar notificaciones" de la barra lateral, que solo aparece mientras el navegador no tiene una decisión (`default`): pedirlo sin un gesto de la persona lo bloquean varios navegadores.
- No cuenta mensajes: los contadores son los del servidor (ver [No leídos](#no-leídos)).
- `activity` guarda un número creciente por conversación con el orden de llegada; `WorkspaceSidebar` lo usa para subir al principio de cada sección la conversación con el mensaje más reciente.
- El orden vive en memoria: se pierde al recargar o al cambiar de espacio de trabajo.
- Limitaciones: Chrome para Android no permite `new Notification(...)` (solo `ServiceWorkerRegistration.showNotification`, y el cliente no registra service worker), así que ahí solo se ven el toast y el contador; el error se ignora. Un mensaje que su autor borra no retira el aviso ya mostrado.

## No leídos

`WorkspaceScreen` llama a `useUnread(workspaceId)`, que devuelve `{ status, entries, apply, handleEvent, resync }`. `entries` tiene la forma `{ "channel:3": { unread_count, last_read_message_id }, "dm:7": { ... } }` (ver [server/api.md](../server/api.md#no-leídos)).

- Pide `GET /workspaces/:id/unread` al montarse y cada vez que se abre el socket del espacio de trabajo (`resync`, que `WorkspaceScreen` pasa como `onOpen` de `usePresence`), y aplica cada `unread.changed` al instante (`handleEvent`). Los que llegan mientras se espera la respuesta se vuelven a aplicar sobre ella. Una entrada con una marca más vieja que la que ya tiene se descarta, para que una respuesta atrasada no vuelva a mostrar un contador ya leído.
- Si el pedido falla, `status` pasa igual a `"ready"` sin entradas: las conversaciones se muestran sin contadores ni separador.
- `unreadCountsOf(entries, activeConversation)` arma los `unreadCounts` de `WorkspaceSidebar`. Mientras la pestaña está a la vista deja afuera la conversación abierta (`activeConversationKey`), para que su contador no parpadee mientras se marca como leída; con la pestaña en segundo plano sí la cuenta.
- `ChannelScreen` y `DirectMessageScreen` reciben `unread` por el contexto del `Outlet` y le pasan a `Conversation` el estado (`readStatus`), la marca del servidor (`lastReadMessageId`) y `markRead(messageId)`, que llama a `unreadService` y aplica la entrada que devuelve.

## Mensajes nuevos

`Conversation` usa la marca del servidor para el separador "Mensajes nuevos", así es el mismo en todos los dispositivos:

- Toma la marca la primera vez que la conoce y no la cambia mientras la conversación está abierta, para que el separador no salte al marcarla como leída. Hasta conocerla muestra el esqueleto de carga.
- `findFirstUnreadId` (`utils/unread.js`) ubica el primer mensaje ajeno con id mayor que la marca. Si la marca es `0` (nunca se abrió) no hay separador.
- Con la lista cargada y la pestaña a la vista (`useDocumentVisible`), llama a `markRead` con el id del último mensaje ya guardado (`latestReadableId`, que ignora los que se están enviando) si es más nuevo que la marca del servidor. Al llegar mensajes mientras está abierta vuelve a marcar; si el pedido falla, lo reintenta con el próximo mensaje o al volver a la pestaña.

## Adjuntos

- `buildMessageBody(body, files)` arma el cuerpo del envío: sin archivos manda JSON (`{ body }`); con archivos, `FormData` con `body` (si hay texto) y un `files` por archivo. `httpClient` no fija `Content-Type` para `FormData`, así el navegador agrega el `boundary`.
- El borrador optimista guarda los `File` originales (`files`) y sus adjuntos locales (`localAttachments`). Si el envío falla, "Reintentar" vuelve a mandar esos mismos archivos.
- `attachmentService.download(id)` devuelve el archivo como `Blob` (`api.getBlob`) y guarda la promesa por id. La lista virtualizada desmonta los mensajes que salen de pantalla; con la caché, al volver a verlos no se descargan de nuevo.
- La caché pertenece a la sesión: si cambia el token (otra persona inicia sesión o se cierra la sesión), se descarta, para que nadie reciba un archivo descargado con la sesión de otra persona. Una descarga que falla se quita de la caché para poder reintentarla.

## Reacciones

La API todavía no tiene endpoints de reacciones, así que hoy se guardan en el navegador (`localStorage`, clave `reactions:v1`).

- `reaction.service.js` es la capa de reacciones:
  - `getByConversation(conversationKey)` devuelve `{ [messageId]: [{ emoji, userIds }] }`.
  - `toggle(conversationKey, messageId, emoji, userId)` agrega o quita la reacción de `userId` y devuelve las reacciones actualizadas de ese mensaje.
- `utils/reactions.js` define el formato de las reacciones de un mensaje: `[{ emoji, userIds: [...] }]`, en el orden en que se crearon.
- `useReactions` expone las reacciones de una conversación. Si no hay `conversationKey`, viven solo en memoria.
- Si el navegador no tiene almacenamiento disponible, las reacciones valen solo mientras la pantalla está abierta.

Cuando existan los endpoints, alcanza con reemplazar el cuerpo de las funciones de `reactionService` por llamadas a `api` (por ejemplo `GET`/`POST`/`DELETE` sobre `/messages/:id/reactions`). El resto de la app no cambia, porque todo pasa por `useReactions`.

## Tema

- `utils/theme.js` guarda el tema elegido. Sin almacenamiento disponible, el tema vale solo para esa visita.
- `main.jsx` aplica el tema antes del primer render, para que no haya un destello con el tema equivocado.
- `applyTheme` también actualiza `<meta name="theme-color">` con el color de `THEME_COLORS` del tema elegido, para que la barra del navegador y la de la app instalada acompañen al tema (ver [estilos.md](estilos.md#aplicación-instalable)).
