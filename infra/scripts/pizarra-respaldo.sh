#!/bin/sh
# Copia consistente de la base de la pizarra (VACUUM INTO, sirve con el servicio andando).
# Guarda 30 dias en /opt/pizarra/respaldos. Lo corre pizarra-respaldo.timer todos los dias.
set -e
cd /
DEST=/opt/pizarra/respaldos
F="$DEST/walden-$(date +%Y%m%d-%H%M%S).db"
/opt/pizarra/node/bin/node --no-warnings -e "
const { DatabaseSync } = require(\"node:sqlite\")
const db = new DatabaseSync(\"/opt/pizarra/data/walden.db\")
db.exec(\"VACUUM INTO \" + JSON.stringify(process.argv[1]).replace(/\"/g, \"\x27\"))
" "$F"
find "$DEST" -name "walden-*.db" -mtime +30 -delete
echo "respaldo: $F"
