# Estilos

Los estilos son CSS plano, separado en cuatro archivos que se importan en `main.jsx`.

## `base.css`

En orden: variables y tema claro, tema oscuro, transición de tema, botones, formularios, estados (carga, vacío, error), avatar, modal, marca y botón de usuario.

- El tema oscuro se activa con `data-theme="dark"` en `<html>` (lo pone `ThemeContext`).
- Al cambiar de tema hay una transición breve: la clase la agrega `ThemeContext` y se quita sola.

## `layout.css`

Pantallas de autenticación (`.auth-page`, `.auth-card`), encabezado de la app, paneles y tarjetas de workspaces de la pantalla de inicio.

## `workspace.css`

En orden: barra lateral, bienvenida y conversación. En pantallas chicas la barra lateral se abre como panel.

## `interaction.css`

Interacciones del chat: acciones y reacciones de mensajes, paleta Ctrl+K, esqueletos de carga, barra lateral plegable, tema y microdetalles. En orden:

1. Esqueletos de carga.
2. Mensajes: estados, citas y separador de nuevos.
3. Barra de acciones sobre un mensaje. En pantallas táctiles no hay hover: la barra aparece en el mensaje que se toca.
4. Tooltip, popover y menú (Radix).
5. Reacciones.
6. Botón "Ir al último mensaje".
7. Aviso de respuesta sobre el campo de texto.
8. Indicador de escritura y presencia.
9. Barra lateral plegable.
10. Búsqueda, tema y paleta Ctrl+K.
11. Modales con entrada suave.

### Regla de animación

Se anima solo `transform` y `opacity`, entre 150 y 250 ms. Las excepciones son:

- El plegado de secciones de la barra lateral, que necesita animar su alto.
- El cambio de tema.

Con `prefers-reduced-motion: reduce`:

- Se apagan las animaciones y transiciones de `interaction.css` (incluido el plegado de secciones) y la transición de la barra lateral en pantallas chicas.
- `ThemeContext` no agrega la transición de cambio de tema.
- El spinner de carga no se apaga, pero gira más lento.
