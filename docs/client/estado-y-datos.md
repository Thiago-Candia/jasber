# Estado y datos

## Envío optimista

`useMessages` maneja los mensajes de una conversación con envío optimista:

1. Al enviar, el mensaje aparece al instante con `localStatus: "sending"`.
2. Cuando la API responde, se reemplaza por el mensaje real conservando su `clientId`, así React no lo vuelve a montar.
3. Si falla, queda con `localStatus: "failed"` para reintentarlo o descartarlo.

## Tiempo real

Con `realtimePath`, `useMessages` abre el WebSocket de la conversación (`services/realtime.js`) y lo cierra al salir de ella. Los mensajes se siguen enviando por la API REST: el socket solo trae los eventos `message.created` y `message.deleted`.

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

## Última vez visto

`utils/lastSeen.js` guarda en el navegador la marca de "última vez que vi esta conversación" (claves `lastSeen:<storageKey>`). Sirve para mostrar el separador "Mensajes nuevos" al volver a abrirla. Si no hay almacenamiento disponible, simplemente no se recuerda.

## Tema

- `utils/theme.js` guarda el tema elegido. Sin almacenamiento disponible, el tema vale solo para esa visita.
- `main.jsx` aplica el tema antes del primer render, para que no haya un destello con el tema equivocado.
- `applyTheme` también actualiza `<meta name="theme-color">` con el color de `THEME_COLORS` del tema elegido, para que la barra del navegador y la de la app instalada acompañen al tema (ver [estilos.md](estilos.md#aplicación-instalable)).
