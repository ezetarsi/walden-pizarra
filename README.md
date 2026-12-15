# Walden · Pizarra

Pizarra colaborativa **en tiempo real** para diseñar entre todos el nuevo ecosistema de Walden:
el ERP que reemplaza a ECOMAP, la sincronización con Mercado Libre y Tienda Nube, el WMS y el
Catálogo Mayorista.

La usan tres personas: **Ezequiel** (Sebigus, arma el proyecto), **Brian** (Director de Operaciones)
y **Valentin** (lleva la operación de Walden). Cada uno entra con su usuario y ve en vivo lo que
hacen los demás: cursores, selecciones, quién está escribiendo, presentaciones.

## Qué se puede hacer

- **Mapas conceptuales conectables**: *sistemas* (los "globos": ECOMAP, Mercado Libre, Walden ERP…),
  *notas* (idea, pregunta, problema, decisión, dato), *módulos*, *personas*, *zonas* y *textos*.
- **Conexiones con significado**: datos, sincronización (↔), "reemplaza", "depende de" y relación,
  con etiquetas, colores, partículas animadas y trazado curvo, recto o escalonado.
- **Edición en vivo y multiusuario** (Yjs): todo se guarda solo, con deshacer/rehacer por usuario.
- **Inspector** a la derecha: estado de cada sistema, íconos, capacidades, etiquetas, prioridad,
  responsable, link, votos 👍 y comentarios.
- **Presentación** zona por zona, **seguir** a otra persona, **historial de versiones** con
  restauración, **buscador/comandos** (Ctrl+K), **auto-ordenar**, exportar **PNG** y **JSON**.
- **Plantillas** listas: *Ecosistema Walden* (hoy → mañana), *Roadmap del proyecto* e
  *Ideas y preguntas*. La primera vez que arranca el servidor se crean las tres como ejemplo.
- Tema oscuro (por defecto) y claro, responsive y accesible por teclado.

## Requisitos

- **Node.js 22.13 o superior** (recomendado 24). Usa el SQLite nativo de Node (`node:sqlite`),
  así que no hace falta instalar ninguna base de datos.
- En Windows, si `node` no está en el PATH: `scripts\dev.cmd` levanta el entorno de desarrollo igual.

## Cómo correrlo

### Desarrollo

```bash
npm install
npm run dev
```

Eso levanta dos procesos:

| Proceso | Puerto | Qué hace |
|---|---|---|
| API + WebSocket (`tsx watch server/index.ts`) | `8787` (`API_PORT`) | Auth, pizarras, versiones y tiempo real |
| Vite | `5173` | La web con recarga en caliente. Redirige `/api` y `/ws` al puerto de la API |

Abrí <http://localhost:5173>. Si cambiás `API_PORT`, Vite apunta solo a ese puerto de la API.

### Producción

```bash
npm install
npm run build      # typecheck + build de la web (dist/) + build del servidor (dist-server/)
npm start          # node dist-server/index.js → todo en http://localhost:8787
```

En producción (`NODE_ENV=production`) un solo proceso sirve la web, la API y el WebSocket en el
mismo puerto, con headers de seguridad (CSP, `X-Frame-Options`, etc.) y caché larga para los assets.

### Tests

```bash
npm test           # vitest: servidor (auth, pizarras, tiempo real, semilla), plantillas y helpers del cliente (src/**/*.test.ts)
npm run typecheck
```

## Usuarios y contraseñas

Los tres usuarios se crean solos en el primer arranque:

| Usuario | Nombre | Rol |
|---|---|---|
| `ezequiel` | Ezequiel | Sebigus · Proyecto |
| `brian` | Brian | Director de Operaciones |
| `valentin` | Valentin | Operación Walden |

**Contraseña inicial**: si están definidas, se usan `WALDEN_PASSWORD_EZEQUIEL`,
`WALDEN_PASSWORD_BRIAN` y `WALDEN_PASSWORD_VALENTIN`. Si no, se genera una legible al azar
(tipo `walden-lima-4821-sol`) que:

- se muestra **una sola vez** en la consola del servidor, y
- queda guardada en **`DATA_DIR/credenciales-iniciales.txt`** (por defecto `data/credenciales-iniciales.txt`).

Pasale a cada uno su contraseña, pediles que la cambien desde la app
(menú de usuario → **Cambiar contraseña**) y **después borrá ese archivo**.
Las contraseñas de usuarios existentes nunca se pisan al reiniciar.

### Administrar usuarios por consola

```bash
npm run users -- list
npm run users -- set-password brian                 # genera una nueva y la muestra
npm run users -- set-password brian --stdin         # la lee de la entrada estándar (una línea)
npm run users -- add martina "Martina" "Depósito" "#ec4899"
npm run users -- disable martina
npm run users -- enable martina
```

Con `--stdin` la contraseña no queda en el historial de la terminal; sin `--stdin` se genera una
al azar y se muestra. (Pasarla como argumento todavía funciona, pero avisa que queda en el historial.)

El CLI trabaja sobre `DATA_DIR/walden.db` e **imprime siempre la ruta de la base que usa**. Corrélo
desde la carpeta del proyecto o definí `DATA_DIR` (por ejemplo `DATA_DIR=/data`). Si en ese
`DATA_DIR` no hay una base, **se niega a crear una nueva** salvo que agregues `--init` (que crea la
base con los usuarios iniciales), así no terminás cambiando contraseñas en una base equivocada.

En producción (sin dependencias de desarrollo): `node dist-server/cli/users.js <comando>`.
Con Docker: `docker exec -it pizarra node dist-server/cli/users.js list`.
Cambiar la contraseña o deshabilitar un usuario cierra sus sesiones y corta sus pizarras abiertas
(WebSocket) en 30 segundos como mucho (en el próximo heartbeat).

## Plan (/plan): implementación y desarrollo

La sección **Plan** (`/plan`) tiene dos timelines:

- **Implementación** — la puesta en marcha en Walden (arranque el lunes 26/10/2026, todo listo en noviembre):
  cuenta regresiva, lo que necesitamos de Brian y Valentin, timeline por semana, fases, decisiones, riesgos y
  bitácora.
  Contenido: `plan/plan.json` (formato en `shared/plan.ts`). API: `GET /api/plan`.
- **Desarrollo** — lo que construimos nosotros (Ezequiel + Claude), día a día, semana a semana y feature a
  feature: semanas (sprints), módulos, features con sus tareas, partes diarios y decisiones técnicas. Cada
  feature dice qué tareas del plan de implementación hace posibles (`impl`).
  Contenido: `plan/desarrollo.json` (formato en `shared/dev.ts`). API: `GET /api/plan/desarrollo`.

Cada uno es una pestaña con su propia URL: `/plan/desarrollo` (también `/plan`) y `/plan/implementacion`. El
detalle abierto va en el link (`/plan/desarrollo?f=d-stock`, `/plan/implementacion?item=f1-stock`), así se puede
compartir; desde una feature se salta a las tareas de implementación que hace posibles y desde una tarea de
implementación, a las features que la construyen. El dashboard resume los dos.

La web **solo lee** los dos: viven versionados en git y se cargan por consola. Cada carga queda en un historial
(se guardan las últimas 100 versiones de cada uno).

```bash
# Plan de implementación
npm run plan -- validate plan/plan.json                  # revisa formato, fechas, ids y referencias (no toca la base)
npm run plan -- import plan/plan.json --por ezequiel     # lo carga en la base local (DATA_DIR)
npm run plan -- history                                  # últimas versiones cargadas
npm run plan -- export 3 > viejo.json                    # la versión #3, para volver atrás (import viejo.json)

# Timeline de desarrollo (npm run desarrollo -- <comando> es lo mismo que npm run plan -- dev <comando>)
npm run desarrollo -- validate plan/desarrollo.json      # formato, dependencias, y que cada "impl" exista en plan/plan.json
npm run desarrollo -- validate plan/desarrollo.json --plan otro-plan.json
npm run desarrollo -- import plan/desarrollo.json --por ezequiel   # se revisa contra el plan que ya está en la base
npm run desarrollo -- history                            # últimas versiones cargadas
npm run desarrollo -- export 3 > viejo.json              # la versión #3 (dev import viejo.json para volver atrás)

# Al servidor de Azure
bash scripts/plan-push.sh --validar                      # solo revisa los dos archivos, no sube nada
bash scripts/plan-push.sh                                # valida y sube los dos: primero el plan, después el timeline
bash scripts/plan-push.sh --solo-dev                     # solo el timeline (lo del día a día)
bash scripts/plan-push.sh --solo-plan                    # solo el plan de implementación
```

`validate` e `import` del timeline muestran un resumen: features hechas / en curso / pendientes, avance (ponderado
por la estimación en días), día N del desarrollo, semana actual con su objetivo, tareas de hoy y el último parte
diario; y avisan olvidos típicos (features vencidas sin marcar, tareas con fecha pasada sin tildar, features con todo
tildado que no están como hechas, `updatedAt` sin cambiar).

**Rutina diaria del timeline**: tildá las tareas (`done: true` + `doneOn`), sumá el parte del día en `days`
(qué se hizo, qué sigue, qué traba), cambiá `updatedAt` y corré `bash scripts/plan-push.sh --solo-dev`. Si una
feature nueva apunta a una tarea nueva del plan de implementación, subí los dos (`bash scripts/plan-push.sh`):
el plan se carga primero justamente para eso. Si al cargar un plan desaparece una tarea a la que apunta el
timeline, el CLI carga el plan igual y avisa.

Al actualizar el plan de implementación, cambiá también `updatedAt` (es el "Actualizado hace…" de la página) y
sumá una entrada a `log` (la bitácora). La página se refresca sola (cada minuto y al volver a la pestaña); no
hace falta reiniciar nada. La primera vez, el servidor tiene que tener una versión que conozca los dos timelines:
primero `bash scripts/deploy-azure.sh` (si no, `plan-push.sh` avisa antes de cargar nada).

## Variables de entorno

Se pueden poner en un archivo `.env` en la raíz (ver `.env.example`); las variables que ya estén
definidas en el entorno tienen prioridad.

| Variable | Default | Para qué |
|---|---|---|
| `PORT` | `8787` | Puerto del servidor en producción (API + WS + web) |
| `API_PORT` | `8787` | Puerto de la API en desarrollo (Vite hace de proxy hacia este puerto) |
| `HOST` | `0.0.0.0` | Interfaz donde escucha |
| `DATA_DIR` | `./data` | Carpeta de la base `walden.db` y de las credenciales iniciales |
| `NODE_ENV` | `development` | `production` sirve `dist/` y activa la CSP |
| `STATIC_DIR` | `./dist` | Carpeta de la web compilada |
| `COOKIE_SECURE` | *(vacío = auto)* | `true`/`false` para forzar la cookie `Secure`. En auto se activa si la request llega por HTTPS |
| `TRUST_PROXY` | `false` | `true` si corre detrás de un proxy (Caddy, Nginx, Railway, Fly…): confía en `X-Forwarded-*` |
| `TRUST_PROXY_HOPS` | `1` | Cuántos proxies confiables agregan su entrada a `X-Forwarded-For` (1–10). La IP del cliente se lee esa cantidad de entradas contando desde la derecha |
| `WALDEN_PASSWORD_EZEQUIEL` / `_BRIAN` / `_VALENTIN` | *(al azar)* | Contraseñas iniciales (solo al crear el usuario) |

## En el servidor de Azure (donde vive hoy)

Desde el 25/09/2026 la pizarra corre en **Servidor-Sebigus** (`191.239.245.105`, Debian 12), al lado
de Odoo, catalogo, preventa y tickets, con el mismo esquema que esas apps:

| Qué | Dónde |
|---|---|
| App (build de producción) | `/opt/pizarra/app` — usuario de sistema `pizarra` |
| Base de datos | `/opt/pizarra/data/walden.db` |
| Node 24 portable (el del sistema, 18, no se toca) | `/opt/pizarra/node` |
| Respaldos diarios (03:30 UTC, 30 días) | `/opt/pizarra/respaldos` |
| Servicio de la app (solo `127.0.0.1:8787`) | `pizarra.service` |
| Link público temporal (`*.trycloudflare.com`) | `pizarra-tunel.service` |
| Respaldo | `pizarra-respaldo.timer` → `/opt/pizarra/respaldo.sh` |

Las unidades de systemd y el script de respaldo están en [`infra/`](infra/README.md). Hasta el 15/12/2026 vivían en el
repo de Walden, con la pizarra entera. El bloque de nginx de `pizarra.waldentoys.com.ar` es compartido con el ERP y
sigue en `infra/nginx/walden.conf` de ezetarsi/walden-erp: ver [infra/README.md](infra/README.md).

Comandos útiles (desde Git Bash con la clave `~/.ssh/id_ed25519`):

```bash
ssh admin@191.239.245.105 /opt/pizarra/url-actual.sh          # link público actual
bash scripts/deploy-azure.sh                                   # subir una versión nueva (el link no cambia)
ssh admin@191.239.245.105 sudo journalctl -u pizarra -f       # logs en vivo
ssh admin@191.239.245.105 "cd /opt/pizarra/app && sudo -u pizarra DATA_DIR=/opt/pizarra/data /opt/pizarra/node/bin/node dist-server/cli/users.js list"
```

`deploy-azure.sh` compila, sube, hace un respaldo, instala en una carpeta nueva y cambia de versión;
si la nueva no arranca, vuelve sola a la anterior.

**El link cambia** si se reinicia `pizarra-tunel` o el servidor. Para un link fijo: crear en el DNS
de `sebigus.com.ar` (GoDNS) un registro **A** `pizarra` → `191.239.245.105`, sumar el bloque de nginx
y el certificado con certbot (igual que `catalogo` y `tickets`) y apagar `pizarra-tunel`.

## Publicar rápido desde esta PC (trycloudflare)

> Solo como plan B si el servidor no anda. La copia local de `data/` quedó vieja desde la
> migración a Azure (`data/MIGRADO-A-AZURE.txt` impide publicarla por error).

Para compartir la pizarra sin servidor propio: doble clic en **`scripts\publicar.cmd`**
(o `node scripts/publicar.mjs`). Se abre una ventana que:

1. Compila la versión de producción si hace falta.
2. Levanta el servidor en `127.0.0.1:8787` (no queda expuesto en la red local), con `TRUST_PROXY=true`
   y cookie `Secure`, usando la carpeta `data/` de siempre.
3. Abre un **Quick Tunnel de Cloudflare** y, cuando el link ya responde desde internet, lo muestra
   (`https://algo-algo-algo.trycloudflare.com`) y lo guarda en `data/url-publica.txt`.

Requiere `cloudflared` (`winget install Cloudflare.cloudflared`). Cosas a tener en cuenta:

- El link funciona **mientras la ventana esté abierta y la PC prendida** (sin suspender).
  Cerrar la ventana apaga todo (las pizarras se guardan antes de salir).
- **Cada vez que se vuelve a publicar, el link cambia.** Hay que mandarlo de nuevo.
- No abras el link antes de que la ventana lo muestre: si la red lo consulta antes de que exista,
  el router puede recordarlo como "inexistente" hasta 30 minutos.
- Mientras está publicada no se puede correr `npm run dev` con la misma carpeta `data/` (el servidor
  lo impide para que no se pisen los datos). Para desarrollar en paralelo usá otra carpeta, por ejemplo
  en PowerShell: `$env:DATA_DIR='./data-dev'; $env:API_PORT='8788'; npm run dev`.
- Es para compartir ya mismo. Para algo permanente (link fijo, sin depender de esta PC), ver **Deploy**.

## Deploy

La app es **un solo proceso Node con un archivo SQLite**. Lo único que hay que cuidar es que
`DATA_DIR` esté en un **disco persistente** y que haya **HTTPS** adelante.

### Docker

```bash
docker build -t walden-pizarra .
docker run -d --name pizarra --restart unless-stopped \
  -p 127.0.0.1:8787:8787 -v walden-data:/data \
  -e TRUST_PROXY=true \
  walden-pizarra
docker logs pizarra        # contraseñas iniciales (también en /data/credenciales-iniciales.txt)
```

Con `TRUST_PROXY=true` el puerto 8787 **no tiene que ser accesible salvo a través del proxy**: si
alguien llega directo, puede inventar `X-Forwarded-For` y esquivar los límites de intentos. Por eso
el ejemplo publica el puerto solo en `127.0.0.1` (Docker se saltea las reglas de `ufw`, así que no
alcanza con cerrar el puerto en el firewall).

La imagen (`node:24-alpine`, multi-stage) ya trae `NODE_ENV=production`, `DATA_DIR=/data`,
`VOLUME /data`, `EXPOSE 8787` y un healthcheck contra `/api/health`.

### Opción A — VPS con Docker + Caddy (HTTPS automático)

Un VPS chico (1 vCPU / 1 GB) sobra. Con un dominio apuntando al VPS, un `docker-compose.yml`:

```yaml
services:
  pizarra:
    build: .
    restart: unless-stopped
    environment:
      TRUST_PROXY: "true"
    volumes:
      - walden-data:/data
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy-data:/data
volumes:
  walden-data:
  caddy-data:
```

y un `Caddyfile`:

```
pizarra.midominio.com.ar {
  reverse_proxy pizarra:8787
}
```

Caddy saca el certificado solo y maneja los WebSockets sin configuración extra.

### Opción B — Railway / Fly.io / Render

Todas detectan el `Dockerfile`. Lo importante:

- **Montá un volumen persistente en `/data`** (Railway: *Volumes*; Fly.io: `fly volumes create` +
  `[mounts] destination = "/data"`; Render: *Disk* con mount path `/data`, requiere plan pago).
  Sin volumen, cada deploy borra las pizarras.
- Definí `TRUST_PROXY=true` (todas ponen un proxy HTTPS adelante).
- Usá **una sola instancia** (SQLite + salas en memoria: no escalar horizontalmente).
- El puerto interno es `8787` (o el que definas en `PORT`).

### Backups

Todo vive en `DATA_DIR/walden.db` (más `walden.db-wal` y `walden.db-shm` mientras corre).

- **Lo más simple**: parar el servidor y copiar `walden.db`.
- **En caliente** (sin parar), con el CLI de SQLite: `sqlite3 /data/walden.db ".backup '/backups/walden-$(date +%F).db'"`.
- Con Docker: `docker run --rm -v walden-data:/data -v "$PWD":/backup alpine cp /data/walden.db /backup/`
  (idealmente con el contenedor parado, o usando `.backup` como arriba).

Además, cada pizarra guarda su propio **historial de versiones** (automáticas cada ~20 minutos de
edición y manuales con "Guardar versión"), que se puede restaurar desde la app.
Exportar a JSON desde el menú "…" de la pizarra también sirve como copia puntual.

Si al apagar el servidor la base estaba fallando, el estado de las pizarras que no se pudo guardar
queda en **`DATA_DIR/rescate/`**. En el próximo arranque se mezcla solo con lo guardado y el archivo
se borra (si alguno no se puede aplicar, queda ahí y se avisa en el log).

## Notas de seguridad

- **Login**: se bloquea con `429` a los 8 fallos en 15 minutos para la misma IP + usuario, y a los
  40 fallos en 15 minutos para una misma IP (aunque pruebe con usuarios distintos). Los fallos de un
  usuario desde cualquier IP **nunca lo bloquean**: solo agregan una demora creciente (de 250 ms
  hasta 5 s), así nadie puede dejar afuera a un compañero a propósito.
- **Cambio de contraseña**: 8 intentos cada 15 minutos.
- **Versiones manuales**: hasta 30 por usuario cada 10 minutos, 500 por pizarra (después conviene
  duplicarla) y 5 MB como máximo cada una.
- **Headers**: en producción la CSP solo permite conectarse al mismo origen (`connect-src 'self'` más
  `ws`/`wss` al mismo host). Si la request llega por HTTPS se manda `Strict-Transport-Security`.
- **Proxy**: en producción, si `TRUST_PROXY=false`, el servidor avisa al arrancar (detrás de un proxy
  todas las requests parecerían venir de la misma IP). Ver `TRUST_PROXY_HOPS` y el ejemplo de Docker.

## Estructura del proyecto

```
pizarra/
├─ shared/              Código compartido cliente/servidor
│  ├─ types.ts          Modelo de datos (nodos, conexiones, presencia, DTOs de la API)
│  ├─ defaults.ts       Ids, tamaños, colores, makeNode/makeEdge
│  ├─ yboard.ts         Lectura/escritura del Y.Doc de una pizarra
│  ├─ templates.ts      Plantillas (Ecosistema, Roadmap, Ideas y preguntas)
│  ├─ plan.ts           Formato del plan de implementación (zod), validación cruzada y cálculos
│  └─ dev.ts            Formato del timeline de desarrollo (zod), validación cruzada, avance y burn-up
├─ server/              Node + Hono + ws + y-protocols + node:sqlite
│  ├─ index.ts          Arranque (lee .env, apagado prolijo)
│  ├─ app.ts            Rutas /api
│  ├─ realtime.ts       WebSocket /ws/:boardId (sync Yjs, presencia, guardado, versiones automáticas)
│  ├─ auth.ts, users.ts, passwords.ts   Sesiones por cookie, usuarios, scrypt
│  ├─ boards.ts, snapshots.ts, seed.ts  Pizarras, versiones, datos de ejemplo
│  ├─ security.ts, static.ts            Headers/CSRF y archivos estáticos
│  ├─ plan.ts           Plan de implementación: guardado, historial, GET /api/plan
│  ├─ dev.ts            Timeline de desarrollo: guardado, historial, GET /api/plan/desarrollo
│  ├─ docstore.ts       Guardado "fila vigente + historial" que comparten los dos
│  └─ cli/users.ts, cli/plan.ts   Usuarios, plan y timeline (plan dev …) por consola
├─ src/                 React 19 + Vite + Tailwind 4
│  ├─ App.tsx, main.tsx Rutas (/login, /, /plan/:tab?, /b/:id) y proveedores
│  ├─ pages/            Login, tablero de pizarras y los dos timelines (pages/plan/, pages/plan/dev/)
│  ├─ components/       Tarjetas, diálogos, menú de usuario, ilustración del login…
│  ├─ board/            La pizarra: lienzo React Flow, binding Yjs, barra, dock, paleta, presentación…
│  │  ├─ nodes/, edges/ Nodos (sistema, nota, módulo, persona, zona, texto) y conexiones
│  │  ├─ inspector/     Panel de propiedades
│  │  └─ presence/      Cursores remotos, avatares, "seguir"
│  ├─ lib/              API tipada, auth, tema, formatos, colores de acento
│  └─ ui/               Kit de componentes (botones, diálogos, menús, tooltips…)
├─ plan/plan.json      Contenido del plan de implementación (fuente de verdad)
├─ plan/desarrollo.json  Contenido del timeline de desarrollo (fuente de verdad)
├─ scripts/            deploy-azure.sh, plan-push.sh, publicar
├─ Dockerfile, .dockerignore
└─ SPEC.md              Especificación técnica completa
```

## Atajos de teclado (en la pizarra)

`Ctrl` = `⌘` en Mac. Apretá `?` dentro de la pizarra para verlos en pantalla.

| Crear | | Editar | |
|---|---|---|---|
| `S` | Sistema | `Enter` / `F2` | Editar texto |
| `N` | Nota (idea) | `Supr` / `Backspace` | Eliminar selección |
| `M` | Módulo | `Ctrl+D` | Duplicar |
| `P` | Persona | `Ctrl+C` / `Ctrl+V` | Copiar / pegar |
| `Z` | Zona | `Ctrl+Z` | Deshacer |
| `T` | Texto | `Ctrl+Shift+Z` / `Ctrl+Y` | Rehacer |
| Doble clic | Idea en ese lugar | Flechas (`Shift` = 10 px) | Mover 1 px |

| Navegar | | General | |
|---|---|---|---|
| `V` / `H` | Selección / mano | `Ctrl+K` | Buscar y comandos |
| `Espacio` + arrastrar | Mover la vista | `?` | Ayuda de atajos |
| `Shift` + arrastrar | Selección con recuadro | `←` `→` `Espacio` | Presentación: anterior / siguiente |
| `Ctrl+A` | Seleccionar todo | `Esc` | Deseleccionar / dejar de seguir / salir |
| `Shift+1` / `Shift+2` | Ajustar todo / la selección | | |
| `+` / `-` | Acercar / alejar | `F6` / `⇧F6` | Saltar entre barra, dock, lienzo y panel |

Además: arrastrá desde el borde de un nodo para conectarlo; si soltás la conexión en el vacío,
aparece un menú para crear el nodo destino ahí mismo. Clic derecho abre el menú contextual.
