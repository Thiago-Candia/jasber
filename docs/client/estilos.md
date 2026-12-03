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

## Diseño responsivo

El cliente se usa desde 260 px de ancho, sin scroll horizontal. Se diseña para escritorio y se ajusta hacia abajo con `max-width`.

### Puntos de corte

| Punto de corte | Archivo | Qué cambia |
|---|---|---|
| `max-width: 768px` | `workspace.css` | La barra lateral pasa a ser un panel que se abre con el botón de menú y se cierra al elegir una conversación o al tocar el fondo. Se ocultan el nombre de la marca y el link "Mis espacios" de la barra superior. |
| `max-width: 768px` | `interaction.css` | La búsqueda queda como un botón cuadrado de 44 px, sin texto ni atajo. |
| `max-width: 768px`, `pointer: coarse` | `interaction.css` | Áreas táctiles de 44 × 44 px (ver abajo). |
| `max-width: 600px` | `base.css`, `layout.css` | Menos relleno en tarjetas y paneles, botones de ancho completo en las tarjetas de workspaces, botón de usuario solo con avatar (44 px de ancho mínimo) y sin el botón de crear workspace en el encabezado de inicio. |
| `max-width: 400px` | `layout.css` | Menos relleno en la página, las tarjetas y los paneles. Las tarjetas de workspaces se apilan: avatar, nombre y botón uno debajo del otro, para que el nombre no se corte a mitad de palabra. |
| `max-width: 400px` | `workspace.css` | En la barra superior, el workspace se muestra solo con su avatar. El nombre queda oculto a la vista, pero sigue siendo el nombre accesible del link. El logo y el botón de tema salen de la barra superior y pasan al pie de la barra lateral ("Mis espacios" y "Cambiar a tema claro/oscuro"). El encabezado de la conversación pasa las acciones (renombrar, borrar) a una segunda línea, y la conversación y el compositor usan menos relleno. |

### Áreas táctiles

La variable `--touch-target` (44 px) es el tamaño mínimo de lo que se toca con el dedo. Con `max-width: 768px` o con `pointer: coarse` (pantallas táctiles de cualquier ancho), toman ese tamaño:

- En el compositor: adjuntar, enviar y quitar un archivo de la lista.
- La barra de acciones de un mensaje (reaccionar, responder y más opciones). La barra se sube un poco para no tapar la primera línea del mensaje.
- El botón de descarga de cada adjunto.
- Los botones chicos (`.button--small`), como renombrar y borrar canal o quitar un miembro, y el botón "Ir al último mensaje" (44 px de alto).

En escritorio con mouse se mantienen los tamaños compactos (32 y 40 px).

`.icon-button` no se encoge (`flex-shrink: 0`). Sin eso, en la barra superior y en el encabezado de los modales los botones se achicaban por debajo de 44 px cuando el texto de al lado era largo.

### Modales

`.modal` limita su alto con `100dvh` (con `100vh` como respaldo), así en el celular no queda tapado por la barra del navegador, y se desplaza por dentro si no entra.

### Verificación

Se revisa a 260, 768 y 1280 px de ancho: login, registro, recuperación de contraseña, home, creación de workspace, unión por invitación, workspace, canal, mensaje directo, perfil y todos los modales. En cada pantalla se controla que no haya scroll horizontal (`document.documentElement.scrollWidth` igual al ancho de la ventana) y que los controles táctiles midan al menos 44 × 44 px. Las pruebas se hacen en Chrome, Firefox y Edge actuales, y en un teléfono o con la emulación del navegador.
