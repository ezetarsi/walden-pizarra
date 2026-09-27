#!/usr/bin/env bash
# Sube el plan de implementación (plan/plan.json) y el timeline de desarrollo (plan/desarrollo.json) al
# servidor de Azure: se ven al toque en /plan.
#
#   bash scripts/plan-push.sh                          (valida y sube los dos)
#   bash scripts/plan-push.sh --solo-plan              (solo el plan de implementación)
#   bash scripts/plan-push.sh --solo-dev               (solo el timeline de desarrollo)
#   bash scripts/plan-push.sh --solo-plan otro.json    (otro archivo: con un archivo, decí cuál de los dos es)
#   bash scripts/plan-push.sh --validar                (solo los revisa acá, no sube nada; se combina con --solo-*)
#
# Qué hace: valida los archivos acá con el CLI (formato, fechas, ids y referencias; el timeline, además,
# contra el plan que se sube), los copia a /tmp del servidor y, como usuario pizarra, carga primero el
# plan (`plan import`) y después el timeline (`plan dev import`, que se revisa contra el plan recién
# cargado). Los dos quedan en su historial (se guardan las últimas 100 versiones de cada uno) y las copias
# temporales se borran. No reinicia nada: la página lee todo en cada visita. El servidor tiene que tener
# una versión que conozca el timeline (bash scripts/deploy-azure.sh).
# Quién figura como autor: WALDEN_PLAN_POR (por defecto ezequiel).
set -euo pipefail

HOST="${WALDEN_HOST:-admin@191.239.245.105}"
KEY="${WALDEN_KEY:-$HOME/.ssh/id_ed25519}"
POR="${WALDEN_PLAN_POR:-ezequiel}"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

SOLO_VALIDAR=0
SOLO=""
FILE=""
for arg in "$@"; do
  case "$arg" in
    --validar) SOLO_VALIDAR=1 ;;
    --solo-plan | --solo-dev)
      want="${arg#--solo-}"
      if [ -n "$SOLO" ] && [ "$SOLO" != "$want" ]; then
        echo "✖ Elegí uno solo: --solo-plan o --solo-dev (sin ninguno se suben los dos)." >&2
        exit 1
      fi
      SOLO="$want"
      ;;
    -h | --help)
      # Imprime el comentario del principio (hasta la primera línea que no es comentario).
      awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
      exit 0
      ;;
    -*)
      echo "✖ Opción desconocida: $arg (probá con --help)" >&2
      exit 1
      ;;
    *)
      if [ -n "$FILE" ]; then
        echo "✖ Pasá un solo archivo." >&2
        exit 1
      fi
      FILE="$arg"
      ;;
  esac
done

if [ -n "$FILE" ] && [ -z "$SOLO" ]; then
  echo "✖ Con un archivo, decí cuál es: --solo-plan $FILE (plan de implementación) o --solo-dev $FILE (timeline de desarrollo)." >&2
  exit 1
fi

if ! [[ "$POR" =~ ^[a-z0-9][a-z0-9._-]{1,31}$ ]]; then
  echo "✖ WALDEN_PLAN_POR tiene que ser un usuario de la pizarra (ej. ezequiel), no \"$POR\"." >&2
  exit 1
fi

# Un archivo pasado a mano se resuelve desde donde se corrió el script (antes de movernos al proyecto).
# Queda como ruta absoluta estilo /c/…: scp tomaría "C:\…" como host:ruta.
if [ -n "$FILE" ]; then
  if [ ! -f "$FILE" ]; then
    echo "✖ No encontré el archivo $FILE" >&2
    exit 1
  fi
  FILE="$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")"
fi

cd "$(dirname "$0")/.."
[ -d "/c/Program Files/nodejs" ] && export PATH="/c/Program Files/nodejs:$PATH"

PLAN_FILE=""
DEV_FILE=""
case "$SOLO" in
  plan) PLAN_FILE="${FILE:-$PWD/plan/plan.json}" ;;
  dev) DEV_FILE="${FILE:-$PWD/plan/desarrollo.json}" ;;
  *)
    PLAN_FILE="$PWD/plan/plan.json"
    DEV_FILE="$PWD/plan/desarrollo.json"
    ;;
esac

CLI=(npx tsx server/cli/plan.ts)

if [ -n "$PLAN_FILE" ]; then
  echo "› Revisando el plan de implementación ($PLAN_FILE)…"
  if ! "${CLI[@]}" validate "$PLAN_FILE"; then
    echo "✖ El plan tiene errores: corregilos y volvé a correr el script. No se subió nada." >&2
    exit 1
  fi
fi

if [ -n "$DEV_FILE" ]; then
  echo "› Revisando el timeline de desarrollo ($DEV_FILE)…"
  # Con los dos, las "impl" se revisan contra el plan que se va a subir; con --solo-dev, contra
  # plan/plan.json (y en el servidor, contra el plan que ya está cargado ahí).
  DEV_ARGS=(dev validate "$DEV_FILE")
  if [ -n "$PLAN_FILE" ]; then DEV_ARGS+=(--plan "$PLAN_FILE"); fi
  if ! "${CLI[@]}" "${DEV_ARGS[@]}"; then
    echo "✖ El timeline de desarrollo tiene errores: corregilos y volvé a correr el script. No se subió nada." >&2
    exit 1
  fi
fi

if [ "$SOLO_VALIDAR" = 1 ]; then
  echo "› Solo validación (--validar): no se subió nada."
  exit 0
fi

STAMP="$(date +%s)-$$"
REMOTE_PLAN=""
REMOTE_DEV=""
SUBIDOS=()
CARGANDO=0
# Si algo falla después de subir y antes de que el servidor tome los archivos, no dejarlos en /tmp.
# (Una vez que arranca la carga, los borra el script remoto.)
limpiar() {
  if [ "$CARGANDO" = 0 ] && [ "${#SUBIDOS[@]}" -gt 0 ]; then
    "${SSH[@]}" rm -f -- "${SUBIDOS[@]}" >/dev/null 2>&1 || true
  fi
}
trap limpiar EXIT

echo "› Subiendo…"
if [ -n "$PLAN_FILE" ]; then
  REMOTE_PLAN="/tmp/walden-plan-$STAMP.json"
  SUBIDOS+=("$REMOTE_PLAN")
  scp -q -i "$KEY" -o BatchMode=yes "$PLAN_FILE" "$HOST:$REMOTE_PLAN"
fi
if [ -n "$DEV_FILE" ]; then
  REMOTE_DEV="/tmp/walden-desarrollo-$STAMP.json"
  SUBIDOS+=("$REMOTE_DEV")
  scp -q -i "$KEY" -o BatchMode=yes "$DEV_FILE" "$HOST:$REMOTE_DEV"
fi

echo "› Cargando en el servidor…"
CARGANDO=1
# El script remoto va por la entrada estándar; el usuario y las rutas van como argumentos (ya validados).
# ssh junta los argumentos en una sola línea: un argumento vacío desaparecería, por eso "-" = no se sube.
"${SSH[@]}" bash -s -- "$POR" "${REMOTE_PLAN:--}" "${REMOTE_DEV:--}" <<'REMOTO'
set -euo pipefail
por="$1"
plan="$2"
dev="$3"
[ "$plan" = - ] && plan=""
[ "$dev" = - ] && dev=""
trap 'rm -f -- ${plan:+"$plan"} ${dev:+"$dev"}' EXIT
# /home/admin no es legible para el usuario pizarra: el CLI arranca en la carpeta de la app (suya, y la
# misma en la que deploy-azure.sh ya entra). No en /tmp: el CLI lee un .env de la carpeta actual y en
# /tmp cualquier usuario del servidor podría dejar uno.
cd /opt/pizarra/app
cli=/opt/pizarra/app/dist-server/cli/plan.js
correr() {
  sudo -n -u pizarra env DATA_DIR=/opt/pizarra/data /opt/pizarra/node/bin/node "$cli" "$@"
}
if [ ! -f "$cli" ]; then
  echo "✖ El servidor todavía no tiene la versión con el plan. Primero corré: bash scripts/deploy-azure.sh" >&2
  exit 1
fi
# Una versión vieja del CLI no conoce "dev": se revisa antes de cargar nada, así no queda uno sí y el otro no.
if [ -n "$dev" ] && ! correr dev help >/dev/null 2>&1; then
  echo "✖ El servidor todavía no tiene la versión con el timeline de desarrollo. Primero corré: bash scripts/deploy-azure.sh" >&2
  exit 1
fi
for f in ${plan:+"$plan"} ${dev:+"$dev"}; do chmod 644 "$f"; done
if [ -n "$plan" ]; then
  echo "› Plan de implementación:"
  correr import "$plan" --por "$por"
fi
if [ -n "$dev" ]; then
  echo "› Timeline de desarrollo:"
  if ! correr dev import "$dev" --por "$por"; then
    if [ -n "$plan" ]; then
      echo "✖ El plan de implementación quedó cargado, pero el timeline de desarrollo no (mirá el error de arriba)." >&2
    fi
    exit 1
  fi
fi
if [ -x /opt/pizarra/url-actual.sh ]; then
  echo "  Link: $(/opt/pizarra/url-actual.sh 2>/dev/null || echo '(no se pudo leer)')  → sección «Plan»"
fi
REMOTO
