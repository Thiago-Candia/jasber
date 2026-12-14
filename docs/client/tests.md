# Tests del frontend

Se usan Vitest y Testing Library sobre jsdom (`npm test`).

## Preparación (`src/test/setup.js`)

jsdom no trae algunas APIs del navegador que usan Radix y `cmdk` (por ejemplo `ResizeObserver`), y tampoco `scrollBy`, que Virtuoso usa al anteponer ítems. `setup.js` las define con implementaciones mínimas.

## `TestProviders`

Es lo mínimo que necesitan los componentes de la conversación para renderizar en jsdom:

- Proveedor de tooltips de Radix.
- Motion sin animaciones (`reducedMotion="always"`).
- Lista virtualizada con tamaño simulado (`VirtuosoMockContext`): jsdom no calcula alturas y Virtuoso, sin ellas, no dibuja ningún ítem.

## Dobles de prueba

- `Conversation.test.jsx` reemplaza el selector de emojis real por un botón: `emoji-mart` es pesado y usa custom elements.
- `utils/theme.test.js` prueba `applyTheme` sin renderizar: crea su propio `<meta name="theme-color">`, controla el color de cada tema y que no falle si la página no tiene esa etiqueta.
- `MessageList.test.jsx` reemplaza Virtuoso por una lista simple que expone las props que usa `MessageList`, para poder simular "estoy abajo / arriba", el scroll y `startReached`. Como Virtuoso, numera los ítems desde `firstItemIndex` y dibuja el `Header` con su `context`, así se prueba que anteponer una página no hace saltar la vista. El mock igual exporta `VirtuosoMockContext`, porque `TestProviders` lo importa.
- `hooks/useMessages.test.js` prueba el historial paginado con un cargador falso que responde por cursor: última página al abrir, páginas anteriores hasta el primer mensaje, una sola carga a la vez, error y reintento, y que una reconexión conserve las páginas ya cargadas. `services/messagePage.test.js` prueba el query string (`before`, `limit`) y la lectura de `X-Has-More`.
- Los tests de tiempo real reemplazan el `WebSocket` global por `FakeWebSocket` (`src/test/FakeWebSocket.js`), que guarda cada conexión en `FakeWebSocket.instances` y deja simular al servidor con `open()`, `emit(evento)` y `drop(código)`. Como el espacio de trabajo abre dos sockets (el de la conversación y el de presencia), `FakeWebSocket.lastFor(ruta)` devuelve el último abierto en una ruta (`"/ws/workspaces/5/"`). `installFakeWebSocket()` lo instala con `vi.stubGlobal` y `vi.unstubAllGlobals()` lo quita.
- `WorkspaceScreen.test.jsx` monta la app completa (`AppRoutes`) en una ruta del espacio de trabajo y responde cada request según su método y ruta (`"PATCH /channels/10"`), con un 404 para lo que no está previsto. Reemplaza `matchMedia` (que jsdom no trae) y responde que se prefiere movimiento reducido, para que `auto-animate` no intente animar la barra lateral. `WorkspaceMembers.test.jsx` usa la misma preparación para el modal de miembros, `WorkspacePresence.test.jsx` para la presencia y `WorkspaceNotifications.test.jsx` para los avisos de mensajes (reemplaza `sonner`, `Notification` y `document.visibilityState`).
- Los tests de adjuntos espían `fetch` para comprobar que la descarga lleva el token, y reemplazan `URL.createObjectURL`, `URL.revokeObjectURL` y `HTMLAnchorElement.prototype.click`, que jsdom no implementa o que dispararían una descarga real.
- `utils/messageFormat.test.js` cubre el intérprete de formato (cada formato, combinaciones, HTML como texto, esquemas no permitidos, puntuación final de los enlaces y código sin interpretar). `MessageComposer.test.jsx` prueba los botones y atajos sobre texto seleccionado, y `Message.test.jsx` el formato junto con la cita de respuesta y los atributos de los enlaces.
