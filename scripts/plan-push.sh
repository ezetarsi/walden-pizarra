#!/usr/bin/env bash
# Sube el plan de implementación (plan/plan.json) al servidor de Azure: se ve al toque en /plan.
#
#   bash scripts/plan-push.sh                (sube plan/plan.json)
#   bash scripts/plan-push.sh otro.json      (sube otro archivo)
#   bash scripts/plan-push.sh --validar      (solo lo revisa acá, no sube nada)
#
# Qué hace: valida el archivo acá con el CLI (formato, fechas, ids y referencias), lo copia a /tmp
# del servidor, lo carga con `plan import` como usuario pizarra (queda en el historial: se guardan las
# últimas 100 versiones) y borra la copia temporal. No reinicia nada: la página lee el plan en cada
# visita. El servidor tiene que tener una versión con el plan (bash scripts/deploy-azure.sh).
# Quién figura como autor: WALDEN_PLAN_POR (por defecto ezequiel).
set -euo pipefail

HOST="${WALDEN_HOST:-admin@191.239.245.105}"
KEY="${WALDEN_KEY:-$HOME/.ssh/id_ed25519}"
POR="${WALDEN_PLAN_POR:-ezequiel}"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

SOLO_VALIDAR=0
FILE=""
for arg in "$@"; do
  case "$arg" in
    --validar) SOLO_VALIDAR=1 ;;
    -h | --help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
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
FILE="${FILE:-$PWD/plan/plan.json}"

echo "› Revisando $FILE…"
if ! npx tsx server/cli/plan.ts validate "$FILE"; then
  echo "✖ El plan tiene errores: corregilos y volvé a correr el script. No se subió nada." >&2
  exit 1
fi

if [ "$SOLO_VALIDAR" = 1 ]; then
  echo "› Solo validación (--validar): no se subió nada."
  exit 0
fi

REMOTE="/tmp/walden-plan-$(date +%s)-$$.json"
echo "› Subiendo…"
scp -q -i "$KEY" -o BatchMode=yes "$FILE" "$HOST:$REMOTE"

echo "› Cargando en el servidor…"
# El script remoto va por la entrada estándar; la ruta y el usuario van como argumentos (ya validados).
"${SSH[@]}" bash -s -- "$REMOTE" "$POR" <<'REMOTO'
set -euo pipefail
f="$1"
por="$2"
trap 'rm -f "$f"' EXIT
# /home/admin no es legible para el usuario pizarra: el CLI arranca en la carpeta de la app (suya, y la
# misma en la que deploy-azure.sh ya entra). No en /tmp: el CLI lee un .env de la carpeta actual y en
# /tmp cualquier usuario del servidor podría dejar uno.
cd /opt/pizarra/app
if [ ! -f /opt/pizarra/app/dist-server/cli/plan.js ]; then
  echo "✖ El servidor todavía no tiene la versión con el plan. Primero corré: bash scripts/deploy-azure.sh" >&2
  exit 1
fi
chmod 644 "$f"
sudo -n -u pizarra env DATA_DIR=/opt/pizarra/data /opt/pizarra/node/bin/node \
  /opt/pizarra/app/dist-server/cli/plan.js import "$f" --por "$por"
if [ -x /opt/pizarra/url-actual.sh ]; then
  echo "  Link: $(/opt/pizarra/url-actual.sh 2>/dev/null || echo '(no se pudo leer)')  → sección «Plan»"
fi
REMOTO
