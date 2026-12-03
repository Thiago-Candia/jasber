#!/bin/sh
set -e

mkdir -p "${MEDIA_ROOT:-/data/media}" "${PRIVATE_MEDIA_ROOT:-/data/private_media}"

if [ "$(id -u)" = "0" ]; then
  chown -R app:app /data
  exec setpriv --reuid=app --regid=app --init-groups "$0" "$@"
fi

python manage.py migrate --noinput
exec "$@"
