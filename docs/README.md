# Documentación de Jasber

Toda la documentación técnica del proyecto vive en esta carpeta. El código fuente no lleva comentarios: lo que antes se explicaba con comentarios o docstrings está acá.

## Estructura

| Carpeta | Contenido |
|---|---|
| [`client/`](client/README.md) | Frontend (React 19 + Vite): componentes, estado, rendimiento, estilos y tests. |
| [`server/`](server/README.md) | Backend (Django 6.1 + DRF + Channels): API, tiempo real, modelos, archivos, configuración y tests. |

## Modelo de datos y módulos

Documentos de análisis del backend Django, verificados contra las migraciones y el código. Las referencias `archivo:línea` son relativas a `server/apps/` salvo que se indique otra ruta.

| Documento | Contenido |
|---|---|
| [01-auditoria-modelos.md](01-auditoria-modelos.md) | Auditoría de modelos contra la base de datos: relaciones, validaciones frente a restricciones de la BD y hallazgos vigentes. |
| [02-der.md](02-der.md) | Diagrama entidad-relación: vista lógica, cardinalidades con evidencia, vista física y propuesta to-be. |
| [03-diccionario-datos.md](03-diccionario-datos.md) | Diccionario de datos de cada tabla: usuarios, espacios de trabajo, membresías, canales, membresías de canal, mensajes, adjuntos y reacciones. Los nombres van en español (atributos en lowerCamelCase) y, entre paréntesis, el nombre real de la base (`users`, `workspaces`, `memberships`, `channels`, `channel_memberships`, `messages`, `attachments` y `reactions`). |
| [04-modulos-sistema.md](04-modulos-sistema.md) | Módulos del sistema (autenticación, perfil, workspaces, membresías, canales, mensajes, directos y back-office) con sus endpoints y reglas. |
| [jasber-der.drawio](jasber-der.drawio) | Versión editable del DER en draw.io (vista lógica, física y to-be). |
| [esquema-django.json](esquema-django.json) | Esquema de la base generado desde las migraciones: tablas, columnas y línea del modelo de cada una. Es la fuente del DER y del diccionario de datos. |

Los temas que cruzan a los dos lados (contrato de la API, eventos del WebSocket) se documentan en `server/` y el cliente los referencia.

## Convención: sin comentarios en el código

- No se agregan comentarios (`//`, `/* */`, `{/* */}`, `#`) ni docstrings en el código fuente, los estilos, el `Dockerfile`, los scripts ni los `.env.example`.
- Las únicas excepciones son las líneas que el intérprete necesita para funcionar, como el shebang (`#!/bin/sh`).
- Las excepciones de lint no se marcan en línea (`eslint-disable`, `noqa`): se configuran en `client/eslint.config.js` o `server/ruff.toml`.
- Si algo necesita explicación (una decisión de diseño, un comportamiento no obvio, un contrato), se documenta en el archivo de `docs/` que corresponda, en el mismo PR que el cambio de código.
- Antes de escribir una explicación, conviene intentar que el código no la necesite: mejores nombres, funciones más chicas, constantes con nombre.
