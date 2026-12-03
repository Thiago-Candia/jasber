# Componentes

## Proveedores globales

`AppProviders` monta los proveedores de interacción de toda la app: animaciones de Motion (respetan `prefers-reduced-motion`), tooltips accesibles de Radix y avisos efímeros (toasts).

## Conversación

### `Conversation`

Props principales:

| Prop | Uso |
|---|---|
| `currentUser` | Quien escribe. Se usa para mostrar sus mensajes mientras se envían y para marcar sus reacciones. |
| `storageKey` | Identifica la conversación para recordar qué mensajes ya se vieron y sus reacciones. |
| `realtimePath` | Ruta del WebSocket de la conversación (`channelService.realtimePath` o `directMessageService.realtimePath`). Sin ella no hay actualización en vivo. |
| `typingNames` | Nombres de quienes están escribiendo. Hoy nadie lo informa (ver `TypingIndicator`). |

Mientras la conexión en vivo se está recuperando, el encabezado muestra "Sin conexión en vivo. Reconectando…" en un `role="status"`; el resto del tiempo ese aviso queda vacío y oculto.

Al responder un mensaje que ya era una respuesta, se cita solo lo que escribió la persona, no la cita anterior.

### `Message`

Una respuesta se guarda en el cuerpo del mensaje como primera línea `> Nombre: texto citado`, seguida del mensaje nuevo. `Message` separa esa línea para mostrar la cita.

### `MessageActions`

Barra que aparece al pasar el mouse (o al enfocar con teclado) sobre un mensaje: copiar, responder, reaccionar y borrar.

- `Message` la carga con `lazy`, junto con los componentes de Radix que usa (menú, popover, tooltip), porque la barra recién se ve al pasar el mouse.
- El selector de emojis se carga con `lazy` dentro de la barra. `WorkspaceScreen` lo precarga en un rato libre para que el primer uso no espere la descarga.
- Al cerrar un popover, Radix devuelve el foco al botón y el tooltip quedaba abierto. Por eso `skipTooltipOnProgrammaticFocus` no abre el tooltip cuando el foco no es visible; con teclado (foco visible) sí se muestra.

### `MessageComposer`

`onSend(body, files)` se llama sin esperar la respuesta de la API: el mensaje aparece al instante en la lista (envío optimista) y ahí mismo se ve si se está enviando o si falló. Ver [estado-y-datos.md](estado-y-datos.md#envío-optimista).

- Los archivos se eligen con el botón del clip (`input type="file"` oculto, con `multiple`), pegándolos en el campo de texto o arrastrándolos sobre el compositor.
- Antes de enviar se listan con nombre y tamaño, y cada uno tiene un botón para quitarlo.
- `utils/attachments.js` valida en el cliente los mismos límites que la API (`server/config/settings.py`): hasta 10 archivos por mensaje, hasta 10 MB cada uno y sin las extensiones bloqueadas. Se repiten en el cliente para avisar antes de subir nada; la API sigue siendo la que decide. Si cambian en el servidor, hay que cambiarlos en los dos lados.
- Cada archivo rechazado muestra su motivo en una lista con `role="alert"`. El mismo archivo (mismo nombre, tamaño y fecha) no se agrega dos veces.
- El input se vacía después de cada elección, para poder volver a elegir un archivo que se quitó.
- Se puede enviar un mensaje solo con adjuntos, sin texto.

### `MessageAttachments`

Muestra los adjuntos de un mensaje: una tarjeta por archivo con nombre, tamaño legible (`formatBytes`) y un botón para descargarlo.

- Los adjuntos no tienen URL pública: `GET /api/v1/attachments/:id` exige el token. Por eso no alcanza con un `<a href>` ni con un `<img src>`: el archivo se pide con `attachmentService.download` y se usa desde memoria (`URL.createObjectURL`).
- La descarga crea un enlace temporal con `download` igual al nombre original del archivo y libera la URL un segundo después, cuando el navegador ya empezó a bajarlo.
- Solo PNG, JPEG, GIF, WebP y AVIF muestran vista previa (`isPreviewableImage`). SVG se trata como un archivo común porque puede incluir scripts.
- La vista previa tiene un alto fijo, así la lista virtualizada no salta cuando termina de cargar la imagen.
- Mientras el mensaje se está enviando, los adjuntos se muestran desde el archivo local, sin descargar nada y sin botón de descarga.

### Responder a un mensaje con adjuntos

Si el mensaje no tiene texto, la cita usa el nombre de su primer archivo.

### `MessageList`

- La lista virtualizada (`react-virtuoso`) se monta recién cuando ya hay mensajes cargados. Así la posición inicial (el primer mensaje nuevo, o el final) se decide una sola vez.
- Si el mensaje nuevo lo escribió el usuario actual, la lista siempre baja hasta él, aunque estuviera leyendo más arriba.
- Virtuoso necesita un contenedor con alto definido: la lista va dentro de un contenedor que llena el espacio disponible.

### `EmojiPicker`

Selector de emojis basado en `emoji-mart`. Se carga con `React.lazy` porque pesa bastante. `@emoji-mart/react` todavía no soporta React 19, así que el `Picker` se monta a mano sobre un elemento del DOM.

### `TypingIndicator`

Muestra "Fulano está escribiendo…". Solo existe la parte visual: el servidor todavía no informa quién escribe. Cuando lo haga, alcanza con pasarle `names` desde la conversación.

### `StatusView`

Incluye los esqueletos de carga, que mantienen la forma del contenido mientras llega, con un brillo suave.

## Presencia y no leídos

- `PresenceDot`: punto de presencia. Si `status` no es un valor conocido no dibuja nada, así puede quedar puesto en la interfaz hasta que la API informe quién está conectado.
- `UnreadBadge`: contador de no leídos con entrada animada. No dibuja nada si `count` es 0 o no viene. La API todavía no informa no leídos: queda listo para cuando exista.

## Barra lateral

- `SidebarSection`: sección que se pliega y despliega con una transición suave.
- `WorkspaceSidebar`: recibe `unreadCounts` con la forma `{ "channel:3": 2, "dm:7": 1 }`. Como la API todavía no informa no leídos, hoy llega vacío y los contadores no se muestran.

## Paleta de comandos (Ctrl+K)

- `CommandPalette` permite saltar a un canal o a un mensaje directo, o lanzar una acción del espacio de trabajo.
- La búsqueda usa las palabras clave de cada ítem: primero muestra los que empiezan igual que el texto buscado y después los que lo contienen.
- `useCommandShortcut` registra el atajo global Ctrl+K (Cmd+K en Mac).
- En `WorkspaceScreen`, el estado `palette` vale `null` mientras la paleta nunca se abrió (y por eso no se carga); después pasa a `"open"` o `"closed"`.
