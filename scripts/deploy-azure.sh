#!/usr/bin/env bash
# Sube una versión nueva de la pizarra al servidor de Azure (Servidor-Sebigus) y la reinicia.
#
#   bash scripts/deploy-azure.sh        (desde Git Bash, en la carpeta del proyecto o en cualquier lado)
#
# Qué hace: compila acá, sube el paquete, hace un respaldo de la base, instala dependencias en una
# carpeta nueva, cambia la versión de golpe y reinicia pizarra.service. El túnel (pizarra-tunel) no
# se toca, así que el link sigue siendo el mismo. Si algo falla antes del cambio, queda la versión vieja.
set -euo pipefail

HOST="${WALDEN_HOST:-admin@191.239.245.105}"
KEY="${WALDEN_KEY:-$HOME/.ssh/id_ed25519}"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

cd "$(dirname "$0")/.."
[ -d "/c/Program Files/nodejs" ] && export PATH="/c/Program Files/nodejs:$PATH"

echo "› Compilando…"
npm run build >/dev/null

PKG="$(mktemp -d)/pizarra-app.tgz"
tar -czf "$PKG" dist dist-server package.json package-lock.json
echo "› Subiendo ($(du -h "$PKG" | cut -f1))…"
scp -q -i "$KEY" -o BatchMode=yes "$PKG" "$HOST:/tmp/pizarra-app.tgz"
rm -f "$PKG"

echo "› Instalando en el servidor…"
"${SSH[@]}" 'set -e
  cd /tmp
  BK=$(sudo -n -u pizarra /opt/pizarra/respaldo.sh | sed -n "s/^respaldo: //p")
  echo "respaldo: $BK"
  sudo -n rm -rf /opt/pizarra/app.new /opt/pizarra/app.old
  sudo -n install -d -o pizarra -g pizarra /opt/pizarra/app.new
  sudo -n tar -xzf /tmp/pizarra-app.tgz -C /opt/pizarra/app.new
  rm -f /tmp/pizarra-app.tgz
  sudo -n chown -R pizarra:pizarra /opt/pizarra/app.new
  cd /opt/pizarra/app.new
  sudo -n -u pizarra env HOME=/opt/pizarra PATH=/opt/pizarra/node/bin:/usr/bin:/bin \
    npm ci --omit=dev --no-audit --no-fund --loglevel=error
  sudo -n mv /opt/pizarra/app /opt/pizarra/app.old
  sudo -n mv /opt/pizarra/app.new /opt/pizarra/app
  sudo -n systemctl restart pizarra.service
  for i in $(seq 1 20); do curl -fs http://127.0.0.1:8787/api/health >/dev/null && break; sleep 1; done
  if curl -fs http://127.0.0.1:8787/api/health >/dev/null; then
    sudo -n rm -rf /opt/pizarra/app.old
    echo "✓ Versión nueva andando."
  else
    echo "✖ La versión nueva no arrancó: vuelvo a la anterior." >&2
    sudo -n journalctl -u pizarra -o cat --no-pager -n 20 >&2
    sudo -n systemctl stop pizarra.service
    sudo -n rm -rf /opt/pizarra/app.failed
    sudo -n mv /opt/pizarra/app /opt/pizarra/app.failed
    sudo -n mv /opt/pizarra/app.old /opt/pizarra/app
    # La versión nueva pudo haber migrado la base a un esquema que la anterior no acepta:
    # se restaura el respaldo que se hizo al empezar este deploy (y se guarda la base tal como quedó).
    if [ -n "$BK" ] && [ -f "$BK" ]; then
      sudo -n -u pizarra cp /opt/pizarra/data/walden.db "/opt/pizarra/respaldos/walden-fallido-$(date +%Y%m%d-%H%M%S).db" 2>/dev/null || true
      sudo -n rm -f /opt/pizarra/data/walden.db-wal /opt/pizarra/data/walden.db-shm
      sudo -n install -o pizarra -g pizarra -m 640 "$BK" /opt/pizarra/data/walden.db
      echo "  Base restaurada desde $BK" >&2
    fi
    sudo -n systemctl start pizarra.service
    for i in $(seq 1 20); do curl -fs http://127.0.0.1:8787/api/health >/dev/null && break; sleep 1; done
    if curl -fs http://127.0.0.1:8787/api/health >/dev/null; then
      echo "  La versión anterior quedó andando." >&2
    else
      echo "  ⚠ La versión anterior TAMPOCO arrancó: revisar con sudo journalctl -u pizarra" >&2
    fi
    exit 1
  fi
  echo "  Link: $(/opt/pizarra/url-actual.sh)"'
