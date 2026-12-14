# Rendimiento y carga diferida

El primer paquete de la app solo trae lo necesario para mostrar la pantalla. Lo pesado se descarga aparte.

| Qué | Cómo se carga | Por qué |
|---|---|---|
| Paleta Ctrl+K (`CommandPalette`) | `lazy(() => import(...))` en `WorkspaceScreen` | No hace falta hasta que se abre. |
| Selector de emojis (`EmojiPicker`) | `React.lazy` | `emoji-mart` pesa bastante. |
| Barra de acciones de mensaje (`MessageActions`, con Radix: menú, popover, tooltip) | `lazy` en `Message` | La barra recién se ve al pasar el mouse. |
| Funciones de animación de Motion (`utils/motionFeatures.js`) | `LazyMotion` | Gestos, variantes y `animate` no pesan en el primer paquete. |

## Historial paginado

Una conversación no carga todos sus mensajes: abre con la última página (50 mensajes, ver [la API](../server/api.md#historial-de-mensajes)) y pide las anteriores a medida que se sube.

- `channelService.getMessages` y `directMessageService.getMessages` reciben un cursor opcional (`{ before, limit }`) y devuelven `{ messages, hasMore }`. `hasMore` sale del header `X-Has-More` (`services/messagePage.js`; `httpClient` acepta `withHeaders` para devolver los headers junto con los datos).
- `useMessages` expone `hasMore`, `olderStatus` (`idle`, `loading` o `error`) y `loadOlder()`, que pide la página anterior al mensaje guardado más viejo de la lista. No pide nada si no hay más historial o si ya hay una carga en curso, y descarta los mensajes que ya están en la lista o que se borraron. Si mientras tanto la lista cambió de primer mensaje (por ejemplo, la reemplazó una reconexión), la página se ignora.
- `MessageList` llama a `loadOlder` desde `startReached` de `react-virtuoso`. Para que la vista no salte al anteponer mensajes, usa `firstItemIndex`: arranca en un número alto y baja tantas posiciones como mensajes se agregaron arriba, así Virtuoso conserva el mensaje que estabas leyendo en su lugar. Los mensajes antepuestos no se animan ni cuentan en "Ir al último mensaje".
- Arriba de la lista, mientras quedan mensajes anteriores, hay un esqueleto de dos filas (`role="status"`, con `aria-busy` mientras carga). Si la página falla, en su lugar aparece un aviso con "Reintentar". Sin más historial, no se muestra nada.
- Al reconectar el WebSocket se vuelve a pedir la última página. Si se solapa con lo que ya estaba cargado, se conservan las páginas anteriores; si no (estuviste tanto tiempo sin conexión que llegaron más de 50 mensajes), la lista vuelve a empezar desde la última página para no dejar un hueco en el medio.
- El separador "Mensajes nuevos" se calcula con los mensajes de la primera carga. Si hay más no leídos que los que entran en una página, queda antes del primer mensaje cargado.

## Precarga en segundo plano

`WorkspaceScreen` descarga en un rato libre, fuera del camino crítico, la paleta (a los 1,5 s) y el selector de emojis (a los 4 s). La paleta también se precarga al pasar el puntero sobre el botón de buscar (`onPointerEnter`). Así Ctrl+K y los emojis abren al instante la primera vez.
