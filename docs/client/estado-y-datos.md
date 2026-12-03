# Estado y datos

## Envío optimista

`useMessages` maneja los mensajes de una conversación con envío optimista:

1. Al enviar, el mensaje aparece al instante con `localStatus: "sending"`.
2. Cuando la API responde, se reemplaza por el mensaje real conservando su `clientId`, así React no lo vuelve a montar.
3. Si falla, queda con `localStatus: "failed"` para reintentarlo o descartarlo.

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
