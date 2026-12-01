# Archivos

## Imágenes públicas (avatar e imagen de workspace)

Se guardan en `MEDIA_ROOT` y se sirven desde `/media`, como los blobs de Active Storage. Como se sirven en el mismo origen que la API y el admin, `apps/core/images.py` aplica estas reglas:

- Solo se aceptan PNG, JPEG, GIF y WEBP verificados por Pillow.
- El nombre y la extensión los decide el servidor (nunca el cliente), para que un `x.html` o `x.svg` no se sirva como HTML o SVG ejecutable.
- Se limita el tamaño del archivo (`MAX_IMAGE_SIZE_MB`) y de la imagen (40 millones de píxeles) para frenar bombas de descompresión.

Defensa en profundidad: la vista `public_media` responde con `X-Content-Type-Options: nosniff` y `Content-Security-Policy: default-src 'none'; sandbox`, así la respuesta no puede ejecutar scripts ni ser reinterpretada.

## Adjuntos de mensajes

- Se guardan en `PRIVATE_MEDIA_ROOT`, fuera de `MEDIA_ROOT`, con `PrivateFileSystemStorage`: no tienen URL pública.
- Solo se descargan por la vista autenticada `attachment_download`, que entrega el archivo únicamente si el canal es accesible para el usuario.
- Los ejecutables y scripts no se aceptan (`BLOCKED_ATTACHMENT_EXTENSIONS`, configurable, separado por comas).
- Al borrar un mensaje, sus archivos se borran solo después de que el borrado en la base se confirmó.

## Tamaño de las requests

`RequestSizeLimitMiddleware` rechaza con 413 los cuerpos más grandes que `MAX_REQUEST_SIZE_MB` sin leerlos completos. Por defecto el límite es tamaño máximo de adjunto × cantidad máxima de adjuntos + 1 MB de margen.
