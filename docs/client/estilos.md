# Estilos

Los estilos son CSS plano, separado en cuatro archivos que se importan en `main.jsx`.

## `base.css`

En orden: variables y tema claro, tema oscuro, transición de tema, botones, formularios, estados (carga, vacío, error), avatar, modal, marca y botón de usuario.

- El tema oscuro se activa con `data-theme="dark"` en `<html>` (lo pone `ThemeContext`).
- Todo texto cumple un contraste de 4,5:1 (WCAG AA) en los dos temas. Para el naranja hay tres variables:
  - `--color-accent`: el relleno (botón principal, enviar, contadores).
  - `--color-on-accent`: el texto sobre ese relleno. Es blanco en el tema claro y casi negro (`#1b1a17`) en el oscuro, porque el blanco sobre `#ea6a2f` da 3,18:1.
  - `--color-accent-text`: el texto naranja sobre fondos tintados, como las acciones de la barra lateral y la etiqueta "Dueño". Es un tono más oscuro en el tema claro y más claro en el oscuro.
- El logo (`.brand__mark`) queda blanco en los dos temas: es un logotipo, igual al favicon y a los íconos de la app.
- Al cambiar de tema hay una transición breve: la clase la agrega `ThemeContext` y se quita sola.

## `layout.css`

Pantallas de autenticación (`.auth-page`, `.auth-card`), encabezado de la app, paneles y tarjetas de workspaces de la pantalla de inicio.

- Toda la tarjeta de un workspace se puede tocar o clickear: el link "Abrir" la cubre entera con un `::after` en posición absoluta. El foco con teclado marca la tarjeta entera. El nombre del workspace ocupa hasta dos líneas y, si es más largo, termina en puntos suspensivos.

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

## Diseño responsivo y móvil

El cliente se usa desde 260 px de ancho, sin scroll horizontal, y se comporta como una aplicación móvil en iOS (Safari) y Android (Chrome). Se diseña para escritorio y se ajusta hacia abajo con `max-width`.

### Base móvil

- `index.html` declara el viewport con `viewport-fit=cover` (la página ocupa también la zona del notch y de la barra de gestos) e `interactive-widget=resizes-content` (en Android el teclado achica la página en vez de taparla, así el compositor queda a la vista).
- `:root` fija `text-size-adjust: 100%` (Safari no agranda el texto al girar el teléfono) y quita el resaltado gris al tocar (`-webkit-tap-highlight-color`).
- Los controles (`a`, `button`, campos y roles de botón, opción y menú) usan `touch-action: manipulation`: un doble toque sobre ellos no hace zoom.
- Los campos de texto no fijan tamaño: heredan el tamaño base del navegador (16 px). Con menos, Safari de iOS hace zoom al enfocarlos, así que no hay que achicar la fuente de `body` ni de los campos. El buscador del selector de emojis vive en un shadow DOM y no hereda: emoji-mart lo dibuja a `--font-size - 1px`, por eso en pantallas táctiles `--font-size` vale 17 px.
- Sin el resaltado del navegador, en pantallas sin hover (`hover: none`) los links, botones y opciones de menú bajan su opacidad a 0,7 mientras se tocan, como respuesta inmediata al toque.
- `.workspace` mide `100dvh` (con `100%` como respaldo): sigue a la barra del navegador que aparece y desaparece.
- Las zonas que se desplazan por dentro (lista de mensajes, barra lateral, modales, paleta Ctrl+K y lista de miembros) usan `overscroll-behavior: contain`. Al llegar al borde, el gesto no pasa a la página: no se dispara el tirón para recargar ni rebota toda la app.

### Zonas seguras

`base.css` define `--safe-top`, `--safe-right`, `--safe-bottom` y `--safe-left` con `env(safe-area-inset-*)` (0 donde no hay notch). Se suman al relleno de:

| Elemento | Zona |
|---|---|
| Barra superior del workspace y encabezado de inicio | Arriba |
| `.workspace` | Izquierda y derecha (teléfono girado) |
| Compositor | Abajo: `max(1.25rem, 0.5rem + --safe-bottom)`, para no sumar dos márgenes |
| Barra lateral | Abajo |
| Pantallas de autenticación, `.page`, `.page__main`, `.page--center` | Las que correspondan a cada una |
| Fondo de los modales, modal como hoja inferior y paleta Ctrl+K | Las que correspondan a cada una |

### Aplicación instalable

El cliente es una PWA instalable, sin service worker ni modo sin conexión.

- `public/manifest.webmanifest`: nombre, `start_url` `/home`, `display: standalone`, colores e íconos de 192 y 512 px (uno `maskable`, con el `#` dentro de la zona segura del 80 %).
- iOS no usa los íconos del manifiesto: `apple-touch-icon.png` (180 px, sin transparencia) y los metadatos `apple-mobile-web-app-*`. La barra de estado usa el estilo `default`, porque `black-translucent` deja texto blanco sobre la barra clara.
- `theme-color` pinta la barra del navegador y la de la app instalada. Arranca con el color claro, y `applyTheme` (`utils/theme.js`) lo cambia al color de `--color-surface` del tema elegido (`THEME_COLORS`).
- Los íconos son PNG hechos a mano con el diseño de `favicon.svg`: el SVG se renderizó a 512 px con Chrome sin interfaz (`chrome --headless --screenshot`) y se redujo a 192 y 180 px con Pillow. Las versiones `maskable` y `apple-touch-icon` usan fondo completo y un `#` más chico. Si cambia la marca, hay que regenerarlos de la misma forma.
- `public/robots.txt` permite todo (`User-agent: *`, `Allow: /`). Sin él, el servidor responde `index.html` en esa ruta y Lighthouse lo marca como inválido.

### Puntos de corte

| Punto de corte | Archivo | Qué cambia |
|---|---|---|
| `max-width: 768px` | `workspace.css` | La barra lateral pasa a ser un panel que se abre con el botón de menú y se cierra al elegir una conversación o al tocar el fondo. Se ocultan el nombre de la marca y el link "Mis espacios" de la barra superior. |
| `max-width: 768px` | `interaction.css` | La búsqueda queda como un botón cuadrado de 44 px, sin texto ni atajo. |
| `max-width: 768px`, `pointer: coarse` | `interaction.css` | Áreas táctiles de 44 × 44 px (ver abajo). |
| `max-width: 600px` | `base.css`, `layout.css` | Menos relleno en tarjetas y paneles, botón de usuario solo con avatar (44 px de ancho mínimo) y sin el botón de crear workspace en el encabezado de inicio. Los paneles con `.panel--section` (lista de workspaces y formulario de crear workspace) pierden el borde y el fondo, para no anidar una tarjeta dentro de otra. La tarjeta de cada workspace muestra solo una flecha en lugar del botón "Abrir". La sección de crear workspace se arma en grilla: el ícono y la pregunta arriba, el botón a todo el ancho abajo. Las acciones de los formularios (`.form__actions`), también en los modales, se apilan a todo el ancho con la acción principal arriba, y el botón secundario lleva borde. |
| `max-width: 600px` | `base.css`, `interaction.css` | Los modales se abren como hoja inferior: todo el ancho, esquinas redondeadas solo arriba, menos relleno y entrada desde abajo (`sheet-in`, solo `transform` y `opacity`). |
| `max-width: 400px` | `layout.css` | Menos relleno en la página, las tarjetas y los paneles, y títulos de panel más chicos. En las tarjetas de workspaces, el avatar y el ícono de crear workspace pasan a 40 px. |
| `max-width: 400px` | `workspace.css`, `interaction.css` | En la barra superior, el workspace se muestra solo con su avatar. El nombre queda oculto a la vista, pero sigue siendo el nombre accesible del link. El logo y el botón de tema salen de la barra superior y pasan al pie de la barra lateral ("Mis espacios" y "Cambiar a tema claro/oscuro"). El encabezado de la conversación pasa las acciones (renombrar, borrar) a una segunda línea. La conversación, el compositor, la barra de acciones, el indicador de escritura y el separador de nuevos usan menos relleno. |

### Áreas táctiles

La variable `--touch-target` (44 px) es el tamaño mínimo de lo que se toca con el dedo. Con `max-width: 768px` o con `pointer: coarse` (pantallas táctiles de cualquier ancho), toman ese tamaño:

- En el compositor: el campo de texto (alto mínimo), adjuntar, enviar, quitar un archivo de la lista y cancelar la respuesta.
- La barra de acciones de un mensaje (reaccionar, responder y más opciones). La barra se sube un poco para no tapar la primera línea del mensaje.
- El botón de descarga de cada adjunto y las reacciones.
- En la barra lateral: canales, mensajes directos, títulos plegables y las acciones (agregar canal, invitar, ver miembros).
- Los ítems del menú del mensaje y de la paleta Ctrl+K.
- Los botones chicos (`.button--small`), como renombrar y borrar canal o quitar un miembro, y el botón "Ir al último mensaje" (44 px de alto).

La marca (`.brand`) mide al menos 44 × 44 px en cualquier pantalla, también cuando solo se ve el logo.

En escritorio con mouse se mantienen los tamaños compactos (32, 36 y 40 px).

`.icon-button` no se encoge (`flex-shrink: 0`). Sin eso, en la barra superior y en el encabezado de los modales los botones se achicaban por debajo de 44 px cuando el texto de al lado era largo.

### Modales, menús y selector de emojis

- `.modal` limita su alto con `100dvh` menos las zonas seguras (con `100vh` como respaldo), y se desplaza por dentro si no entra.
- El selector de emojis mide `min(360px, 50dvh - 44px)` de alto (200 px como mínimo). Así siempre entra en el lado con más espacio del botón que lo abre, y Radix puede ubicarlo arriba o abajo. Con un alto atado al espacio disponible de un solo lado, se achicaba en vez de cambiar de lado.
- La paleta Ctrl+K usa `dvh` para su posición y su alto, así entra con el teclado abierto.

### Verificación

**Pantallas**: login, registro, recuperación y cambio de contraseña, home, creación de workspace, unión por invitación, workspace, canal, mensaje directo, barra lateral abierta, paleta Ctrl+K, selector de emojis, menú del mensaje, perfil y todos los modales (miembros, invitar, configuración, crear y renombrar canal, borrar canal).

**Herramientas**:

- Emulación de dispositivos del navegador (Chrome y Edge DevTools, modo de diseño adaptable de Firefox) a 260, 360 (Android chico), 390 (iPhone 12 a 15), 768 y 1280 px.
- Un script en la consola (procedimiento manual, no está en el repositorio) que recorre las rutas y abre cada modal. En cada paso controla que `document.documentElement.scrollWidth` no supere el ancho de la ventana, que ningún control visible mida menos de 44 × 44 px (salvo los links dentro de un texto) y que los modales entren en pantalla.
- Lighthouse en modo móvil y escritorio, sobre el build de producción (`npm run build` y `npm run preview`). Para las pantallas con sesión, el build se sirve en el puerto 5173 (el único origen que acepta el CORS del server local, con `npx vite preview --port 5173`), Lighthouse se conecta a un Chrome ya abierto (`--port`) con el token y el tema guardados en `localStorage`, y se usa `--disable-storage-reset` para que no los borre.
- La instalación se comprueba con `Page.getInstallabilityErrors` del protocolo de DevTools de Chrome, o en DevTools › Application › Manifest.
- En dispositivos reales: `npm run dev -- --host` y abrir la IP de la computadora desde el teléfono, en la misma red. El server tiene que aceptar ese origen (`FRONTEND_URL` y `ALLOWED_HOSTS`). Si no hay iPhone, sirven BrowserStack o LambdaTest.

**Resultados** (mediciones del autor del 11/12/2026, y Lighthouse del 13/12/2026; los informes de Lighthouse y las capturas van adjuntos al PR):

- Rutas, barra lateral, modales y paleta, con el script: sin scroll horizontal ni controles de menos de 44 px a 260, 360, 390 y 768 px, y sin scroll horizontal a 1280 px.
- Pantallas públicas a 260 px: sin fallas.
- Lighthouse móvil en tema claro y oscuro sobre login, registro, recuperación de contraseña, creación de workspace y canal: 100 en las cuatro categorías. Sobre home: Performance 99 y 100 en las otras tres. En escritorio, sobre login y home en tema claro: 100 en las cuatro.
- Contraste de texto medido con un script en home, bienvenida, canal, barra lateral, modales de miembros, invitar y perfil, y paleta, en los dos temas: ningún texto por debajo de 4,5:1 (3:1 para texto grande).
- Chrome no informa errores de instalación.
- Falta probar en un iPhone y un Android físicos, y en Firefox y Edge.

Limitaciones conocidas:

- El manifiesto no admite colores por tema: `background_color` y `theme_color` son los del tema claro. Al abrir la app instalada en Android con tema oscuro, la pantalla de inicio se ve clara un instante.
- `THEME_COLORS` repite a mano `--color-surface` de cada tema. Si cambia ese color en `base.css`, hay que cambiarlo también en `utils/theme.js`.
- Safari de iOS no achica la página cuando se abre el teclado (ignora `interactive-widget`). Desplaza la vista hasta el campo enfocado, así que el compositor queda visible, pero la barra superior puede salir de pantalla mientras se escribe.
