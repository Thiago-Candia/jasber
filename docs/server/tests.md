# Tests del backend

Se corren con `pytest` desde `server/`. La mayoría son ports de los tests de Rails.

| Archivo | Contenido | Equivale a |
|---|---|---|
| `conftest.py` | Fixtures: `alice` (dueña), `bob` (miembro), el workspace `acme`, el canal `#general` y un mensaje. | `test/test_helper.rb` + `test/fixtures/*.yml` |
| `test_auth.py` | Login/logout, registro, autenticación, perfil y recuperación de contraseña. | `sessions_controller_test`, `users_controller_test`, `integration/profile_avatar_test` |
| `test_workspaces.py` | Workspaces, permisos y membresías. | `workspaces_controller_test`, `permissions_test` |
| `test_channels.py` | Canales, mensajes, acceso a canales y mensajes directos. | `channels_controller_test`, `messages_controller_test`, `channel_access_test` |
| `test_message_pagination.py` | Historial paginado de canales y directos: última página por defecto, `before`, recorrido completo sin huecos ni duplicados, `X-Has-More`, máximo de `limit`, desempate por `id`, parámetros inválidos (422), permisos y header expuesto por CORS. | — |
| `test_models.py` | Validaciones de `User`, `Workspace`, `Channel` y `Message`. | `test/models/*_test.rb` |
| `test_attachments.py` | Adjuntos en mensajes (objetivo 5 y criterios de éxito 3 y 4 de la propuesta). | — |
| `test_realtime.py` | WebSocket de canales y de mensajes directos (criterio de éxito 2: mensajes sin recargar la página). | — |
| `test_presence.py` | Presencia: estado inicial por la API, varias pestañas, desconexión, aviso solo a workspaces compartidos, `ping` como señal de vida y limpieza de conexiones vencidas. | — |
| `test_admin_and_seed.py` | Back-office (Django Admin), seeds y health check. | — |
| `test_hardening.py` | Regresiones: XSS por avatar o imagen de workspace, entradas malformadas (422 y no 500), paridad fina con las validaciones de Rails, `PUT` como en `resources` y condiciones de carrera. | — |

## Notas

- Un usuario con hash bcrypt de Rails queda con la contraseña re-hasheada con el hasher de Django después de verificarla con `check_password`.
- Las imágenes de 8000 × 8000 (64 Mpx) superan el límite de píxeles.
- Las condiciones de carrera se simulan anulando la validación previa, como si dos requests la hubieran pasado a la vez.
- El WebSocket acepta la conexión aun con token inválido, para poder informar el código de cierre.
