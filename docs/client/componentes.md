# Componentes

## Proveedores globales

`AppProviders` monta los proveedores de interacción de toda la app: animaciones de Motion (respetan `prefers-reduced-motion`), tooltips accesibles de Radix y avisos efímeros (toasts).

## Conversación

### `Conversation`

Props principales:

| Prop | Uso |
|---|---|
| `currentUser` | Quien escribe. Se usa para mostrar sus mensajes mientras se envían y para marcar sus reacciones. |
| `storageKey` | Identifica la conversación para recordar qué mensajes ya se vieron. Las reacciones ya no dependen de esta clave: vienen con los mensajes (ver [estado-y-datos.md](estado-y-datos.md#reacciones)). |
| `realtimePath` | Ruta del WebSocket de la conversación (`channelService.realtimePath` o `directMessageService.realtimePath`). Sin ella no hay actualización en vivo. |
| `onAccessLost` | Se llama cuando el servidor cierra el socket con `4404` (la conversación se borró o se perdió el acceso). Sin ella, la conversación se recarga y muestra el error de la API. |
| `headerActions` | Botones que se muestran a la derecha del título. `ChannelScreen` los usa para "Renombrar" y "Borrar" el canal. |
| `typingNames` | Nombres de quienes están escribiendo. Hoy nadie lo informa (ver `TypingIndicator`). |

Mientras la conexión en vivo se está recuperando, el encabezado muestra "Sin conexión en vivo. Reconectando…" en un `role="status"`; el resto del tiempo ese aviso queda vacío y oculto.

Al responder un mensaje que ya era una respuesta, se cita solo lo que escribió la persona, no la cita anterior.

### `Message`

Una respuesta se guarda en el cuerpo del mensaje como primera línea `> Nombre: texto citado`, seguida del mensaje nuevo. `Message` separa esa línea para mostrar la cita; la cita se muestra como texto plano, sin formato. El resto del cuerpo se muestra formateado (ver [Formato de texto](#formato-de-texto)).

### Formato de texto

El formato viaja dentro de `body` como texto con marcas livianas; la API no lo conoce ni lo valida.

| Formato | Sintaxis |
|---|---|
| Negrita | `*texto*` |
| Cursiva | `_texto_` |
| Tachado | `~texto~` |
| Código en línea | `` `texto` `` |
| Bloque de código | ```` ```texto``` ```` (puede ocupar varias líneas) |
| Enlace | `http://...` o `https://...`, detectado solo |

- `utils/messageFormat.js` es un módulo puro: `parseMessage(texto)` devuelve una lista de nodos (`text`, `bold`, `italic`, `strike`, `code`, `block`, `link`) y `FormattedText` los convierte en elementos de React. No se genera HTML ni se usa `dangerouslySetInnerHTML`: cualquier `<etiqueta>` queda como texto.
- Una marca abre solo si va pegada al texto que sigue, no está pegada a una letra o número anterior y no se repite (`**` queda como texto), y cierra si va pegada al texto previo y no a una letra o número posterior. Por eso `2 * 3 * 4` y `nombre_de_variable` no se formatean. Un formato no cruza saltos de línea y las marcas sin cierre quedan como texto.
- Negrita, cursiva y tachado se pueden anidar (`*hola _mundo_*`) y pueden contener enlaces.
- El contenido de código (en línea y bloque) no se interpreta: no hay formato ni enlaces adentro, y sus marcas no cierran un formato externo.
- Solo se crean enlaces `http` y `https` (se valida con `URL`); `javascript:`, `data:` y los demás esquemas quedan como texto. Abren con `target="_blank"` y `rel="noopener noreferrer"`. Se descartan del enlace los signos finales (`. , ; : ! ? ' " * _ ~ ]`) y el `)` que no tiene su `(`.
- Los saltos de línea se respetan (`white-space: pre-wrap`). El salto pegado a un bloque de código no suma una línea vacía.
- Seguridad y costo: no se crean enlaces con usuario o contraseña (`https://google.com@evil.com` queda como texto) y un bloque de código vacío (` `````` `) queda como texto. El costo del intérprete es lineal en la práctica: si un marcador no encuentra cierre en una línea, las aperturas posteriores de ese marcador en la misma línea no lo vuelven a buscar; si una URL candidata se rechaza (host inválido o con credenciales), no se vuelve a evaluar ninguna posición dentro de ese tramo; y una URL se lee hasta un máximo de 2048 caracteres. Estas memorias valen por cada texto que se interpreta (el texto de un mensaje, de un tramo entre bloques de código o el interior de un formato). Aun así, un mensaje de más de `MAX_FORMAT_LENGTH` (20 000 caracteres) se muestra como texto plano, sin formato ni enlaces. `FormattedText` memoriza el resultado por texto (`useMemo`).
- Donde se muestra un texto corto se usa `toPlainText`, que quita las marcas y deja el contenido. `buildSnippet` (`Conversation.jsx`) quita la cita anterior, pasa el cuerpo por `toPlainText` y recién después corta a 80 caracteres. Ese snippet es el que se muestra en "Respondiendo a" y el que se guarda como cita al responder, así que la cita nunca muestra asteriscos ni cortes a mitad de una marca.
- Copiar un mensaje (`MessageActions`) copia el `body` original, con las marcas: es el texto que la persona escribió y lo que el servidor guarda.
- `Message` renderiza el cuerpo dentro de un `div` (no un `p`) porque los bloques de código son `pre`.

### `MessageActions`

Barra que aparece al pasar el mouse (o al enfocar con teclado) sobre un mensaje: copiar, responder, reaccionar y borrar.

- "Borrar" está en el menú "Más opciones" y solo aparece si `Message` recibe `onDelete`, que pasa únicamente en mensajes propios ya enviados (los pendientes o fallidos no montan la barra y los ajenos no reciben `onDelete`). Al elegirla, `Conversation` abre un `ConfirmDialog`; recién al confirmar se llama a `useMessages.remove`. El diálogo se cierra al confirmar, sin esperar a la API (el resultado se ve en la lista o en el aviso), y también se cierra solo si el mensaje desaparece mientras está abierto (por ejemplo, porque otra sesión lo borró). La comparación del autor usa `sameId`.
- Al elegir "Borrar", `MessageActions` recién llama a `onDelete` en el `onCloseAutoFocus` del menú, y ahí cancela que Radix devuelva el foco a "Más opciones". Si el diálogo se abriera antes, el menú (modal) le sacaría el foco y quedaría en `body`, detrás del diálogo.
- `Message` la carga con `lazy`, junto con los componentes de Radix que usa (menú, popover, tooltip), porque la barra recién se ve al pasar el mouse.
- El selector de emojis se carga con `lazy` dentro de la barra. `WorkspaceScreen` lo precarga en un rato libre para que el primer uso no espere la descarga.
- Al cerrar un popover, Radix devuelve el foco al botón y el tooltip quedaba abierto. Por eso `skipTooltipOnProgrammaticFocus` no abre el tooltip cuando el foco no es visible; con teclado (foco visible) sí se muestra.

### Borrar un mensaje

`useMessages.remove(message)` quita el mensaje de la lista antes de llamar a `DELETE /messages/:id` (`messageService.remove`, el mismo endpoint para canales y directos). Si la API falla, lo vuelve a insertar en orden cronológico (`created_at` y, si empatan, `id`; no por índice, porque la lista pudo cambiar mientras tanto) y muestra un aviso (`toast.error`). Si responde 404 (otra sesión ya lo borró) no lo restaura. Si el mensaje ya no está en la lista cuando se llama a `remove`, no hace nada. Los ids borrados se recuerdan durante la conversación: el historial que se vuelve a pedir al reconectar el WebSocket los descarta, para que una respuesta pedida antes del borrado no lo haga reaparecer. El evento `message.deleted` del WebSocket también quita el mensaje y es idempotente: si ya no está en la lista, no hace nada, así que no choca con el borrado optimista ni con el de otras sesiones. Los adjuntos se borran junto con el mensaje en la API. Tras recargar, el mensaje no vuelve porque lo borró el servidor.

### `MessageComposer`

`onSend(body, files)` se llama sin esperar la respuesta de la API: el mensaje aparece al instante en la lista (envío optimista) y ahí mismo se ve si se está enviando o si falló. Ver [estado-y-datos.md](estado-y-datos.md#envío-optimista).

- Los archivos se eligen con el botón del clip (`input type="file"` oculto, con `multiple`), pegándolos en el campo de texto o arrastrándolos sobre el compositor.
- Antes de enviar se listan con nombre y tamaño, y cada uno tiene un botón para quitarlo.
- `utils/attachments.js` valida en el cliente los mismos límites que la API (`server/config/settings.py`): hasta 10 archivos por mensaje, hasta 10 MB cada uno y sin las extensiones bloqueadas. Se repiten en el cliente para avisar antes de subir nada; la API sigue siendo la que decide. Si cambian en el servidor, hay que cambiarlos en los dos lados.
- Cada archivo rechazado muestra su motivo en una lista con `role="alert"`. El mismo archivo (mismo nombre, tamaño y fecha) no se agrega dos veces.
- El input se vacía después de cada elección, para poder volver a elegir un archivo que se quitó.
- Se puede enviar un mensaje solo con adjuntos, sin texto.
- Sobre el campo hay un grupo de formato (`role="group"` con nombre "Formato de texto"; no es un `toolbar` para no tener que implementar tabindex rotativo, así que cada botón es una parada de Tab) con botones accesibles: negrita, cursiva, tachado, código en línea y bloque de código. Cada uno envuelve el texto seleccionado con sus marcas (`applyFormat`); sin selección inserta las marcas y deja el cursor en el medio. Los botones no toman el foco con el mouse o el toque (`mousedown` con `preventDefault`), así el campo no lo pierde ni el teclado del celular se cierra. El formato se inserta con `document.execCommand("insertText")` para que Ctrl+Z lo deshaga; si el navegador no lo soporta (o devuelve `false`, como jsdom) se actualiza el estado directamente y el deshacer nativo se pierde. Después de aplicar el formato el campo queda enfocado con el texto seleccionado.
- Atajos: Ctrl/Cmd+B (negrita) y Ctrl/Cmd+I (cursiva), anunciados con `aria-keyshortcuts`. No actúan con Shift, Alt ni mientras se compone con un IME. Los botones miden `--touch-target` y solo se reducen a 32 px con `@media (hover: hover)`. Los botones se deshabilitan junto con el compositor.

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

## Contraseñas

### `PasswordStrength`

Indicador de seguridad que se muestra debajo del campo de contraseña en `RegisterScreen` y `RewritePasswordScreen`. Recibe `password` y un `id`, que la pantalla (con `useId`) también pasa al `TextField` como `describedBy` para que el lector de pantalla lea la descripción al enfocar el campo.

La lógica pura está en `utils/passwordStrength.js` (`evaluatePassword` devuelve `requirements`, `meetsMinimums` y `level`).

**Mínimos de la API** (obligatorios; son los únicos que reflejan reglas reales del servidor, `apps/accounts/models.py`):

- Al menos 8 caracteres (`PASSWORD_MIN_LENGTH`, se cuenta por caracteres, no por unidades UTF-16: un emoji cuenta como uno).
- Como máximo 72 bytes (`PASSWORD_MAX_BYTES`), medidos en UTF-8 con `TextEncoder`: un carácter como "ñ" ocupa 2 bytes, así que 37 caracteres ya superan el límite.

El servidor no usa los `AUTH_PASSWORD_VALIDATORS` de Django (similitud con el usuario, contraseña común, solo numérica), por eso el cliente no los exige.

**Recomendaciones** (no bloquean el envío): mayúsculas y minúsculas, al menos un número, al menos un símbolo (cualquier carácter que no sea letra, número ni espacio) y 12 caracteres o más.

**Nivel**:

- Débil: no cumple los mínimos, o cumple como mucho una recomendación.
- Media: cumple los mínimos y dos o tres recomendaciones.
- Fuerte: cumple los mínimos y las cuatro recomendaciones.

Sin texto escrito no hay nivel.

**Accesibilidad**: el nivel está en un `role="status"` (región `aria-live="polite"`), que solo contiene el nivel para que no se vuelva a anunciar toda la lista en cada tecla. El nivel se escribe con texto ("Seguridad: Media") y la barra es decorativa (`aria-hidden`). Cada requisito lleva "✓" o "✗" (ocultos al lector de pantalla) más un texto "cumplido" o "pendiente" visible solo para lectores, y los obligatorios dicen "(obligatorio)". El color nunca es la única señal.

**Envío**: `validateNewPassword` (`utils/validation.js`) aplica los mismos mínimos. Si no se cumplen, la pantalla muestra el error en el campo y no llama a la API.

## Presencia y no leídos

- `PresenceDot`: punto de presencia (`online`, `away` u `offline`). Si `status` no es un valor conocido no dibuja nada: así no se muestra nada mientras todavía no llegó el estado inicial. Se usa en la lista de mensajes directos de `WorkspaceSidebar` y, con la prop `presence` de `Conversation`, al lado del título del directo (fuera del `h1`, para no cambiar el nombre accesible del encabezado).
- `UnreadBadge`: contador de no leídos con entrada animada. No dibuja nada si `count` es 0 o no viene. Los contadores salen de `useMessageNotifications` (ver [estado-y-datos.md](estado-y-datos.md#avisos-de-mensajes-nuevos)).

## Administración del espacio de trabajo

Las acciones de administración solo se muestran a quien es dueño (`isWorkspaceOwner` en `utils/permissions.js`, que compara `workspace.owner_id` con el usuario actual). La API igual valida y responde 403 a cualquier otra persona; ese error se muestra con `error.message` como cualquier otro.

- `WorkspaceScreen` muestra el botón "Configurar el espacio de trabajo" en la barra superior y pasa a sus pantallas hijas (por el contexto del `Outlet`) `isOwner`, `openChannelModal(tipo, canal)` y `onAccessLost`. Un solo estado `modal` (`{ type, channel }`) decide qué modal está abierto.
- `WorkspaceSettingsModal`: edita el nombre y la imagen. La imagen nueva se valida igual que al crear el espacio; "Quitar la imagen actual" manda `image` vacío. Abajo tiene la sección para borrar el espacio de trabajo.
- `ConfirmDialog`: confirmación genérica para acciones destructivas. Con `requiredText`, el botón queda deshabilitado hasta que se escribe ese texto exacto (se usa con el nombre del espacio de trabajo antes de borrarlo). `onConfirm` es la llamada a la API: mientras corre, el botón muestra `pendingLabel`, y si falla se muestra el error sin cerrar el modal.
- `RenameChannelModal`: normaliza el nombre igual que `CreateChannelModal` (`normalizeChannelName` en `utils/channels.js`) y actualiza la lista de canales de la barra lateral con la respuesta.
- `InviteModal`: con `canRegenerate`, después de generar el link ofrece "Regenerar link". El link anterior deja de funcionar.

- `MembersModal` ("Ver miembros" en la barra lateral): lista los miembros con `membershipService.getAll`, cada uno con avatar, nombre, email y rol. El dueño ve el formulario "Agregar por email" y "Quitar" en cada persona que no es dueña; quien no es dueño ve "Salir del espacio de trabajo" en su propia fila. Quitar y salir piden confirmación en la misma fila, sin abrir otro modal encima.
  - Al agregar o quitar, avisa a `WorkspaceScreen` con `onMembersChange`, que actualiza `workspace.members`: así la sección "Mensajes directos" de la barra lateral cambia al instante.
  - Al salir, `WorkspaceScreen` quita el espacio de la lista y lleva a `/home`. Esa llamada pasa por `guard` (el mismo `runDeletion` de los borrados), porque el servidor también cierra el socket de quien sale.
  - Los errores de la API (email sin cuenta, ya es miembro, sin permiso) se muestran con su mensaje.

Después de borrar:

- **Un canal**: se quita de la barra lateral y se abre el primer canal que queda; si no queda ninguno, la bienvenida del espacio de trabajo.
- **El espacio de trabajo**: se quita de la lista de espacios (`removeWorkspace`) y se vuelve a `/home`.

## Barra lateral

- `SidebarSection`: sección que se pliega y despliega con una transición suave.
- `WorkspaceSidebar`: debajo de "+ Invitar personas" tiene "Ver miembros" (`onShowMembers`). Recibe `unreadCounts` con la forma `{ "channel:3": 2, "dm:7": 1 }` y `activity` con las mismas claves: ordena canales y directos con la actividad más reciente primero (sin actividad, queda el orden original, con tu propio directo arriba). Con `notificationPermission === "default"` muestra "Activar notificaciones", que llama a `onEnableNotifications`.

## Paleta de comandos (Ctrl+K)

- `CommandPalette` permite saltar a un canal o a un mensaje directo, o lanzar una acción del espacio de trabajo.
- La búsqueda usa las palabras clave de cada ítem: primero muestra los que empiezan igual que el texto buscado y después los que lo contienen.
- `useCommandShortcut` registra el atajo global Ctrl+K (Cmd+K en Mac).
- En `WorkspaceScreen`, el estado `palette` vale `null` mientras la paleta nunca se abrió (y por eso no se carga); después pasa a `"open"` o `"closed"`.
