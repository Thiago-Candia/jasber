# Rendimiento y carga diferida

El primer paquete de la app solo trae lo necesario para mostrar la pantalla. Lo pesado se descarga aparte.

| Qué | Cómo se carga | Por qué |
|---|---|---|
| Paleta Ctrl+K (`CommandPalette`) | `lazy(() => import(...))` en `WorkspaceScreen` | No hace falta hasta que se abre. |
| Selector de emojis (`EmojiPicker`) | `React.lazy` | `emoji-mart` pesa bastante. |
| Barra de acciones de mensaje (`MessageActions`, con Radix: menú, popover, tooltip) | `lazy` en `Message` | La barra recién se ve al pasar el mouse. |
| Funciones de animación de Motion (`utils/motionFeatures.js`) | `LazyMotion` | Gestos, variantes y `animate` no pesan en el primer paquete. |

## Precarga en segundo plano

`WorkspaceScreen` descarga en un rato libre, fuera del camino crítico, la paleta (a los 1,5 s) y el selector de emojis (a los 4 s). La paleta también se precarga al pasar el puntero sobre el botón de buscar (`onPointerEnter`). Así Ctrl+K y los emojis abren al instante la primera vez.
