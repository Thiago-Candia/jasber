# Flujo de ramas

Jasber trabaja con dos ramas permanentes. Todo cambio entra primero en `develop`, y `develop` pasa a `main` solo cuando ese conjunto está listo para el deploy.

## Ramas permanentes

| Rama | Función | Quién escribe en ella |
|---|---|---|
| `main` | Lo que está en producción. Cada merge a `main` es un deploy. | Solo recibe PRs desde `develop`. |
| `develop` | La rama de integración: tiene todos los cambios terminados antes del deploy. Acá se prueba el conjunto de cambios antes de liberarlo. | Recibe los PRs de las ramas de issue. |

Nadie commitea directo en `main` ni en `develop`: todo entra por PR.

## Ramas de issue

Formato: `<nro-de-issue>-<tipo>/<tema>`, por ejemplo `3-feat/websocket-realtime-messages` o `24-fix/login-redirect`.

| Tipo | Uso | Sale de | Su PR apunta a |
|---|---|---|---|
| `feat` | Funcionalidad nueva | `develop` | `develop` |
| `fix` | Corrección de un error | `develop` | `develop` |

Reglas:

1. La rama sale de `develop` actualizado, nunca de `main` ni de otra rama de issue.
2. El PR apunta a `develop`, nunca a `main`.
3. Si un issue depende de otro que todavía no se mergeó, se espera ese merge en vez de salir de la otra rama. No hay PRs encadenados.
4. Al mergearse el PR, la rama del issue se borra.

## Ciclo de un cambio

```text
develop ──► <nro>-feat/<tema> ──PR──► develop ──PR (deploy)──► main
```

1. Actualizar `develop` y crear la rama del issue:

   ```powershell
   git switch develop
   git pull
   git switch -c 24-feat/tema
   ```

2. Trabajar y commitear en la rama del issue.
3. Subir la rama y abrir el PR contra `develop`:

   ```powershell
   git push -u origin 24-feat/tema
   gh pr create --base develop
   ```

4. Revisar y mergear el PR en `develop`.

## Deploy: de `develop` a `main`

Cuando `develop` tiene el conjunto de cambios listo para producción:

1. Verificar `develop`: tests y lint del cliente y del servidor en verde, y la app probada de punta a punta.
2. Abrir un PR de `develop` hacia `main`:

   ```powershell
   gh pr create --base main --head develop --title "release: <descripción>"
   ```

3. Mergearlo con merge commit (no squash ni rebase), así `main` y `develop` comparten historia.
4. Deployear desde `main`.

## Mantener `develop` al día

Si `main` recibe un cambio que no vino de `develop`, se lleva de vuelta a `develop` para que las ramas no se separen:

```powershell
git switch develop
git pull
git merge origin/main
git push
```
