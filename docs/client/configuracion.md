# Configuración del frontend

## Variables de entorno

Copiar `client/.env.example` a `client/.env` y ajustar.

| Variable | Descripción |
|---|---|
| `VITE_URL_API` | URL base de la API (por defecto `http://localhost:3000`). |

Las variables `VITE_*` quedan visibles en el navegador: nunca poner secretos ahí.

## Lint

Las excepciones de ESLint se configuran en `client/eslint.config.js`, no con comentarios en el código:

- `no-empty` permite bloques `catch {}` vacíos. Se usan cuando falla `localStorage` y no hay nada que hacer (el dato simplemente no se guarda).
- `react-refresh/only-export-components` permite exportar los hooks `useAuth`, `useTheme` y `useWorkspaces` desde el mismo archivo que su contexto.
