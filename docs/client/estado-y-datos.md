# Estado y datos

## Envío optimista

`useMessages` maneja los mensajes de una conversación con envío optimista:

1. Al enviar, el mensaje aparece al instante con `localStatus: "sending"`.
2. Cuando la API responde, se reemplaza por el mensaje real conservando su `clientId`, así React no lo vuelve a montar.
3. Si falla, queda con `localStatus: "failed"` para reintentarlo o descartarlo.

## Tiempo real

Con `realtimePath`, `useMessages` abre el WebSocket de la conversación (`services/realtime.js`) y lo cierra al salir de ella. Los mensajes se siguen enviando por la API REST (y se borran con `DELETE /messages/:id`, ver [componentes.md](componentes.md#borrar-un-mensaje)): el socket solo trae los eventos `message.created`, `message.deleted` y `reactions.updated`.

- **Sin duplicados.** Aplicar un evento es idempotente: si el mensaje ya está en la lista no se agrega de nuevo, y si ya no está no se borra nada. `reactions.updated` reemplaza las reacciones del mensaje por las que trae el evento, así que recibirlo dos veces no cambia nada.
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
- Los eventos que no son de presencia los pasa al segundo argumento, `usePresence(workspaceId, onOtherEvent)`, así el mismo socket sirve para los avisos de mensajes sin abrir otro (que contaría como otra conexión de presencia).

## Avisos de mensajes nuevos

`useMessageNotifications(workspaceId, activeKey, openConversation)` recibe los `message.notified` del socket del espacio de trabajo (ver [server/tiempo-real.md](../server/tiempo-real.md#avisos-de-mensajes)). `WorkspaceScreen` le pasa la conversación abierta, deducida de la ruta (`activeConversationKey`), y una función que navega a otra.

- Cada conversación se identifica con una clave `channel:<id>` o `dm:<user_id>` (`utils/notifications.js`). En un directo la clave es la de quien escribió, porque es la persona que aparece en la barra lateral.
- Si el mensaje es de la conversación abierta y la pestaña está a la vista, solo la marca como reciente. Si no, suma uno a `unreadCounts`, la marca como reciente y muestra un toast (`sonner`) con quién escribió, dónde, un adelanto y la acción "Ver".
- Con la pestaña en segundo plano y el permiso concedido, también muestra una notificación del sistema (`Notification`). Al hacerle clic enfoca la ventana y abre la conversación. El permiso se pide desde el botón "Activar notificaciones" de la barra lateral, que solo aparece mientras el navegador no tiene una decisión (`default`): pedirlo sin un gesto de la persona lo bloquean varios navegadores.
- Al abrir una conversación, o al volver a la pestaña con ella abierta (`visibilitychange`), su contador se borra.
- `activity` guarda un número creciente por conversación con el orden de llegada; `WorkspaceSidebar` lo usa para subir al principio de cada sección la conversación con el mensaje más reciente.
- Contadores y orden viven en memoria: se pierden al recargar o al cambiar de espacio de trabajo. Persistirlos queda para #7.
- Limitaciones: Chrome para Android no permite `new Notification(...)` (solo `ServiceWorkerRegistration.showNotification`, y el cliente no registra service worker), así que ahí solo se ven el toast y el contador; el error se ignora. Un mensaje que su autor borra no retira el aviso ya mostrado.

## Adjuntos

- `buildMessageBody(body, files)` arma el cuerpo del envío: sin archivos manda JSON (`{ body }`); con archivos, `FormData` con `body` (si hay texto) y un `files` por archivo. `httpClient` no fija `Content-Type` para `FormData`, así el navegador agrega el `boundary`.
- El borrador optimista guarda los `File` originales (`files`) y sus adjuntos locales (`localAttachments`). Si el envío falla, "Reintentar" vuelve a mandar esos mismos archivos.
- `attachmentService.download(id)` devuelve el archivo como `Blob` (`api.getBlob`) y guarda la promesa por id. La lista virtualizada desmonta los mensajes que salen de pantalla; con la caché, al volver a verlos no se descargan de nuevo.
- La caché pertenece a la sesión: si cambia el token (otra persona inicia sesión o se cierra la sesión), se descarta, para que nadie reciba un archivo descargado con la sesión de otra persona. Una descarga que falla se quita de la caché para poder reintentarla.

## Reacciones

Las reacciones se guardan en el servidor (`reactions`, ver [server/api.md](../server/api.md#reacciones)) y las ve toda persona con acceso a la conversación. Ya no se usa `localStorage`: lo que quedó guardado con la clave `reactions:v1` en versiones anteriores no se migra ni se lee.

- **De dónde salen.** Cada mensaje de la API trae `reactions: [{ emoji, user_ids }]`. `useMessages` las guarda dentro del mensaje, como el resto de sus datos, y las actualiza con el evento `reactions.updated` del WebSocket y con `updateMessage(messageId, update)`.
- **Formato en el cliente.** `utils/reactions.js` convierte de y hacia la API (`fromApi`, `toApi`) al formato `[{ emoji, userIds }]` que usan los componentes, en el mismo orden en que llegan. `setReaction(reactions, emoji, userId, reacted)` deja a la persona con o sin ese emoji; `toggleReaction` lo alterna.
- **`reaction.service.js`.** `add(messageId, emoji)` hace `POST /messages/:id/reactions` y `remove(messageId, emoji)` hace `DELETE /messages/:id/reactions?emoji=…`.
- **`useReactions({ messages, updateMessage, currentUserId })`** devuelve `reactions` (`{ [messageId]: [{ emoji, userIds }] }`) y `toggle(messageId, emoji)`. La conversión de cada mensaje se cachea por la lista que trae la API, así un mensaje que no cambió recibe el mismo arreglo.

### Toggle optimista

1. `toggle` decide si agregar o quitar según lo que se ve en ese momento, y anota la operación como pendiente. Las reacciones que se muestran son las confirmadas del mensaje con las pendientes aplicadas encima, así el cambio se ve al instante.
2. Cuando la API responde bien, la operación se aplica a las reacciones confirmadas del mensaje y se quita de las pendientes. No se reemplazan por la lista que devuelve la API: esa lista pudo armarse antes que un `reactions.updated` que ya llegó, y pisarlo borraría una reacción de otra persona.
3. Si la API falla, la operación se descarta (lo que se ve vuelve a ser lo confirmado) y se avisa con `toast.error`. No hace falta guardar el estado anterior para deshacer.
4. Mientras hay una operación pendiente, un `reactions.updated` que no la incluye (por ejemplo, la reacción de otra persona que se guardó antes) no la borra de la pantalla: la pendiente se sigue aplicando encima. Y si el evento ya la incluye, aplicarla de nuevo no la duplica, porque `setReaction` deja un estado, no suma.
5. Las operaciones sobre un mismo mensaje y emoji se mandan de a una, en orden: si alguien toca el chip dos veces rápido, el `DELETE` sale recién cuando terminó el `POST`, así el servidor termina en el mismo estado que la pantalla.

Los mensajes que todavía se están enviando o que fallaron no aceptan reacciones (no tienen id del servidor).

## Última vez visto

`utils/lastSeen.js` guarda en el navegador la marca de "última vez que vi esta conversación" (claves `lastSeen:<storageKey>`). Sirve para mostrar el separador "Mensajes nuevos" al volver a abrirla. Si no hay almacenamiento disponible, simplemente no se recuerda.

## Tema

- `utils/theme.js` guarda el tema elegido. Sin almacenamiento disponible, el tema vale solo para esa visita.
- `main.jsx` aplica el tema antes del primer render, para que no haya un destello con el tema equivocado.
- `applyTheme` también actualiza `<meta name="theme-color">` con el color de `THEME_COLORS` del tema elegido, para que la barra del navegador y la de la app instalada acompañen al tema (ver [estilos.md](estilos.md#aplicación-instalable)).
