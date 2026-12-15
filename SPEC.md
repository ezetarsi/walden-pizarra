# Walden · Pizarra — Especificación técnica

Pizarra colaborativa en tiempo real para diseñar el nuevo ecosistema de Walden (ERP que reemplaza a
ECOMAP + sincronización con Mercado Libre y Tienda Nube + WMS + Catálogo Mayorista B2B).
La usan 3 personas: **Ezequiel** (Sebigus, arma el proyecto), **Brian** (Director de Operaciones)
y **Valentin** (lleva adelante la operación de Walden). Tiene que ser **moderna, fachera, rápida y
editable en vivo**: mapas conceptuales con "globos" de sistemas, ideas, conexiones, zonas, etc.

Toda la UI está en **español rioplatense** con voseo ("Creá", "Arrastrá", "Soltá acá", "¿Querés…?").
Tono cálido y claro, sin tecnicismos innecesarios (Brian y Valentin no son técnicos).

---

## 0. Entorno y reglas para agentes

- Windows. Node 24 está en `C:\Program Files\nodejs` pero **no** en el PATH heredado. En cada comando:
  - Bash: `export PATH="/c/Program Files/nodejs:$PATH"; cd /c/walden-pizarra && ...`
  - PowerShell: `$env:PATH = "C:\Program Files\nodejs;" + $env:PATH; Set-Location C:\walden-pizarra; ...`
- **No correr `npm install` ni agregar dependencias.** Todo lo necesario ya está instalado (ver package.json).
  Si algo falta de verdad, dejalo anotado en tu respuesta final.
- **Solo editá los archivos que te asignaron** (§2). Los archivos de contrato (§3) son de solo lectura:
  si necesitás un cambio, explicalo en tu respuesta final (el integrador lo resuelve).
- Typecheck: `npx tsc -p tsconfig.app.json --noEmit` (cliente) / `npx tsc -p tsconfig.server.json --noEmit` (servidor).
  Otros agentes trabajan en paralelo: errores en archivos que no son tuyos pueden aparecer; ignoralos
  pero dejá **tus** archivos sin errores.
- No levantes servidores en puertos fijos durante la fase de construcción (otros agentes podrían estar usando
  el mismo). Si necesitás probar el servidor, usá `PORT` aleatorio alto y `DATA_DIR` temporal.
- TypeScript estricto. Evitá `any` (si es inevitable, comentá por qué). Imports de tipos con `import type`
  (`verbatimModuleSyntax`). Alias del cliente: `@/…` → `src/…`, `@shared/…` → `shared/…`.
  El servidor importa `shared/` con rutas relativas (`../shared/types`).
- Versiones nuevas (verificá APIs leyendo los `.d.ts` en `node_modules` si dudás):
  React 19.3 (ref es prop, no hace falta forwardRef), Vite 8, TypeScript 7 (nativo), Tailwind 4.3 (config en CSS),
  `@xyflow/react` 12.11, `yjs` 13.6, `y-websocket` 3.1 (**solo cliente**; el servidor lo implementamos con
  `y-protocols`), `lucide-react` 1.x, `motion` 13 (`import { motion, AnimatePresence } from 'motion/react'`),
  `wouter` 3, `zod` 4, `hono` 4.13 + `@hono/node-server` 2, `@dagrejs/dagre` 3, `cmdk` 1, `sonner` 2,
  `html-to-image` 1.11, Radix (dialog, dropdown-menu, popover, tooltip).
- SQLite: usar el módulo nativo **`node:sqlite`** (`DatabaseSync`). No hay better-sqlite3.

## 1. Arquitectura

```
Navegador (React SPA)                         Servidor Node (un solo proceso, un puerto)
┌─────────────────────────────┐   HTTP /api   ┌──────────────────────────────────────┐
│ Login · Dashboard · Pizarra │ ────────────▶ │ Hono: auth (cookies), pizarras,       │
│ React Flow + Yjs            │               │ versiones, plantillas, usuarios       │
│ y-websocket (cliente)       │ ◀──WS /ws/:id─▶ Yjs sync + awareness (y-protocols)   │
└─────────────────────────────┘               │ SQLite (node:sqlite) en DATA_DIR      │
                                              │ Sirve dist/ en producción             │
                                              └──────────────────────────────────────┘
```
- Dev: `npm run dev` → Vite en :5173 (proxy `/api` y `/ws` → :8787) + servidor con `tsx watch` en :8787.
- Prod: `npm run build && npm start` → todo en `PORT` (8787 por defecto).
- Contenido de cada pizarra = un `Y.Doc` (ver `shared/yboard.ts`). El servidor lo persiste como blob en SQLite.

## 2. Estructura y dueños de archivos

```
pizarra/
  shared/            CONTRATO (types.ts, defaults.ts, yboard.ts) + templates.ts (agente CONTENIDO)
  server/            agente SERVIDOR (todo lo de adentro) + Dockerfile, .dockerignore en la raíz
  src/
    main.tsx, App.tsx, pages/**, components/**         agente SHELL
    lib/ (api.ts, auth.tsx, theme.ts, cn.ts, format.ts)  CONTRATO (shell puede AGREGAR archivos nuevos en lib/)
    ui/**                                               CONTRATO (cualquiera puede AGREGAR componentes nuevos en
                                                        archivos nuevos; no cambiar las APIs existentes)
    styles.css                                          CONTRATO (tokens)
    board/
      catalog.ts, BoardContext.tsx, flowTypes.ts        CONTRATO
      nodes/**, edges/**                                agente NODOS
      inspector/**                                      agente INSPECTOR
      (todo lo demás en board/)                         agente LIENZO
```

## 3. Contratos (leer antes de empezar)

- `shared/types.ts` — modelo de datos: tipos de nodo (system, note, module, actor, zone, text), `StoredNode`,
  `StoredEdge`, `EdgeData` (kinds: datos, sync, reemplaza, depende, relacion), `AwarenessState`, DTOs de la API.
- `shared/defaults.ts` — `newId`, `DEFAULT_NODE_SIZE`, `resolveAccent`, `makeNode`, `makeEdge`, `nodeSize`.
- `shared/yboard.ts` — lectura/escritura del Y.Doc: `readContent`, `addNodes`, `patchNode(s)`, `patchNodeData`,
  `removeNodes` (borra también aristas conectadas), `addEdges`, `patchEdge`, `patchEdgeData`, `removeEdges`,
  `replaceContent`, `observeContent`, `computePreview`, `LOCAL_ORIGIN`.
  Nodos = `Y.Map` anidado por nodo (claves id,type,position,width,height,zIndex,data). Valores inmutables.
  Además, el `Y.Map` de cada nodo guarda votos y comentarios como claves propias (así no compiten con
  las ediciones de `data`): `vote:<userId>` (`true` = votó, `false` = anula un voto viejo) y
  `comment:<id>` (`NodeComment`, o `null` = borrado). `readNode`/`readContent` (y `yToNode`) los
  mezclan en `data.votes`/`data.comments`; los `data.votes`/`data.comments` viejos se siguen leyendo.
  Helpers: `toggleNodeVote`, `addNodeComment`, `removeNodeComment`; `patchNodeData` con
  `votes`/`comments` los convierte en diffs por clave y no reescribe `data`.
  Aristas = un `Y.Map` por arista (claves id, source, target, sourceHandle, targetHandle, data), así
  `patchEdge` (extremos) y `patchEdgeData` (datos) tocan claves distintas. Las aristas viejas guardadas
  como objeto plano se siguen leyendo y se convierten a `Y.Map` en su primera escritura.
  La lectura es defensiva: se descartan nodos de tipo desconocido, ids inválidos y geometría
  no finita o absurda (se acota).
- `shared/templates.ts` — `TEMPLATES`, `getTemplate(id)`, `templateMetas()` (hoy stub con 'blank').
- `src/board/catalog.ts` — etiquetas, íconos (`ICONS`), colores (`ACCENT_HEX`), `KIND_META`, `STATUS_META`,
  `VARIANT_META`, `EDGE_KIND_META`, `PRIORITY_META`, `TEXT_SIZE_META`.
- `src/board/BoardContext.tsx` — `BoardContextValue`, `BoardActions`, `useBoard()`.
- `src/board/flowTypes.ts` — `WFlowNode`, `WNodeProps<K>`, `WFlowEdge`, `WEdgeProps`, `EDGE_TYPE = 'flow'`.
- `src/lib/api.ts` — cliente tipado de la API + `wsBaseUrl()`. `src/lib/auth.tsx` — `AuthProvider`, `useAuth()`
  (status, user, users, usersById, login, logout, refresh), `getLastUsername()`.
- `src/lib/theme.ts` — `useTheme()`, `toggleTheme()`. `src/lib/format.ts` — `timeAgo`, `formatDateTime`, `plural`.
- `src/ui/*` — kit: `Button`, `IconButton` (label obligatorio → tooltip), `Tooltip`/`TooltipProvider`, `Kbd`,
  `Spinner`, `Input`/`Textarea`/`Field`, `Dropdown*`, `Dialog`/`ConfirmDialog`, `Popover*`, `Avatar`/`AvatarStack`,
  `Badge`, `Segmented`, `Switch`, `Logo`/`LogoMark`. Importar desde `@/ui`.
- `src/styles.css` — tokens (tema oscuro por defecto; claro con `html[data-theme=light]`). Clases Tailwind
  semánticas: `bg-bg bg-elev bg-surface bg-surface-solid bg-surface-2 bg-surface-3 text-fg text-muted text-subtle
  border-line border-line-strong text-brand bg-brand text-danger…`, utilidades `.glass`, `.text-gradient-brand`,
  `.bg-gradient-brand`, `.bg-aurora`, `.bg-dots`. Reglas de zonas `.wz-zone-node` / `.wz-drag-handle`.

### 3.1 Contrato entre LIENZO y NODOS/ARISTAS/INSPECTOR

- `src/board/nodes/index.ts` (NODOS) exporta:
  - `nodeTypes: NodeTypes` con claves exactamente `system | note | module | actor | zone | text`.
  - `toRFNodeExtras(node: StoredNode): Partial<WFlowNode>` — props específicas de React Flow por tipo.
    Para zonas DEBE devolver `{ className: 'wz-zone-node', dragHandle: '.wz-drag-handle', zIndex: -1 (o menor
    que el resto, respetando node.zIndex si existe) }`. Para el resto puede devolver `{}` o `className`.
- `src/board/edges/index.ts` (NODOS) exporta:
  - `edgeTypes: EdgeTypes` con la clave `flow`.
  - `toRFEdgeExtras(edge: StoredEdge): Partial<WFlowEdge>` — markers (`markerEnd`/`markerStart` con
    `MarkerType.ArrowClosed` y color del acento), `zIndex`, etc., según `EDGE_KIND_META`.
  - `ConnectionLine` (componente para `connectionLineComponent`).
  - `defaultEdgeOptions` opcional.
- `src/board/inspector/Inspector.tsx` (INSPECTOR) exporta `Inspector()`: panel flotante a la derecha que se
  posiciona solo (`absolute right-3 top-[72px] bottom-3 w-[340px]`, se oculta/anima cuando no hay selección).
  Lee la selección con hooks de React Flow (`useStore`/`useNodes`/`useEdges`) y edita SOLO vía `useBoard().actions`.
- LIENZO construye los nodos de React Flow así (`useFlowBinding`):
  `{ id, type: stored.type, position, data: stored.data, width?, height?, zIndex?, selected (local), measured (local),
  ...toRFNodeExtras(stored) }` y las aristas `{ id, type: 'flow', source, target, sourceHandle, targetHandle,
  data, selected (local), ...toRFEdgeExtras(stored) }`.
- Handles: cada nodo (menos zona y texto, que pueden no tener) renderiza 4 handles `type="source"` con ids
  `t`, `r`, `b`, `l` (Position.Top/Right/Bottom/Left). El lienzo usa `connectionMode={ConnectionMode.Loose}`.
- Redimensionar: los nodos usan `NodeResizer`/`NodeResizeControl`. El lienzo persiste en Yjs el `width`
  (todos los tipos) y el `height` **solo para zonas**; el resto crece en alto según su contenido.
- Edición inline: doble clic en el título del nodo → edición (textarea/input con clases `nodrag nopan nowheel`),
  llamando `setEditingNodeId(id)` al entrar y `null` al salir; Enter confirma (Shift+Enter = salto en
  descripción), Esc cancela. Guardar con `actions.updateNodeData`. Si `editingNodeId === id` (por ejemplo, el
  lienzo lo pone al crear un nodo nuevo o al presionar Enter/F2 con un nodo seleccionado), el nodo entra en edición.
- Presencia en nodos: `remoteSelections[nodeId]` → anillo del color del otro usuario + mini avatar;
  `remoteEditing[nodeId]` → anillo punteado animado + "Brian está escribiendo…".
- Performance: los componentes de nodo van con `memo`. Los cursores remotos **no** pasan por BoardContext
  (se mueven 30 veces por segundo): viven en un store aparte del LIENZO.

## 4. Servidor (agente SERVIDOR)

Archivos sugeridos: `server/index.ts` (arranque), `server/app.ts` (`createApp(deps)` → Hono app, testeable
con `app.request()`), `server/config.ts`, `server/db.ts`, `server/auth.ts`, `server/users.ts`, `server/boards.ts`,
`server/snapshots.ts`, `server/realtime.ts` (Yjs WS), `server/seed.ts`, `server/security.ts`, `server/static.ts`,
`server/plan.ts` (plan de implementación), `server/dev.ts` (timeline de desarrollo), `server/docstore.ts` (guardado
"fila vigente + historial" que comparten los dos), `server/cli/users.ts`, `server/cli/plan.ts`, tests `server/*.test.ts` (vitest, con DATA_DIR temporal). También `Dockerfile` y
`.dockerignore` en la raíz del proyecto.

### 4.1 Config (env)
`PORT` (8787, producción), `API_PORT` (8787, desarrollo), `HOST` (0.0.0.0), `DATA_DIR` (./data), `NODE_ENV`, `COOKIE_SECURE` (true/false; vacío = auto:
secure si la request llega por https o `X-Forwarded-Proto: https` con TRUST_PROXY), `TRUST_PROXY` (false), `TRUST_PROXY_HOPS` (1),
`WALDEN_PASSWORD_EZEQUIEL|BRIAN|VALENTIN`, `STATIC_DIR` (./dist).

### 4.2 Base de datos (`DATA_DIR/walden.db`, WAL, foreign_keys ON, busy_timeout)
```sql
users(id TEXT PK, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL, password_hash TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)
sessions(token_hash TEXT PK, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER, expires_at INTEGER, last_seen_at INTEGER, user_agent TEXT, ip TEXT)
boards(id TEXT PK, name TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '🗺️', description TEXT NOT NULL DEFAULT '',
      created_by TEXT, created_at INTEGER NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL,
      node_count INTEGER NOT NULL DEFAULT 0, edge_count INTEGER NOT NULL DEFAULT 0,
      preview_json TEXT NOT NULL DEFAULT '[]', deleted_at INTEGER)
board_docs(board_id TEXT PK REFERENCES boards(id) ON DELETE CASCADE, state BLOB NOT NULL, updated_at INTEGER NOT NULL)
snapshots(id TEXT PK, board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, label TEXT NOT NULL,
      auto INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at INTEGER NOT NULL, content_json TEXT NOT NULL,
      node_count INTEGER NOT NULL, edge_count INTEGER NOT NULL)
meta(key TEXT PK, value TEXT NOT NULL)   -- schema_version, seed_version
-- v3: plan de implementación (/plan). Una sola fila vigente + historial (últimas 100 cargas).
plan(id INTEGER PK CHECK (id = 1), json TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT)
plan_history(id INTEGER PK AUTOINCREMENT, json TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT)
-- v4: timeline de desarrollo (/plan, pestaña Desarrollo). Mismo esquema: vigente + últimas 100 cargas.
dev_plan(id INTEGER PK CHECK (id = 1), json TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT)
dev_plan_history(id INTEGER PK AUTOINCREMENT, json TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT)
```
Migraciones idempotentes al arrancar (versionadas con `meta.schema_version`). Un servidor se niega a arrancar con
una base de un esquema más nuevo que el suyo (volver a una versión vieja de la app después de migrar requiere
restaurar el respaldo).

`plan` y `dev_plan` se manejan con `DocStore` (`server/docstore.ts`): escribir = transacción que no hace nada si el
JSON es idéntico al vigente; si no, pisa la fila `id = 1`, agrega al historial y borra lo que pase de 100.
`savePlan` valida `planDoc` + `planProblems`; `saveDev` valida `devDoc` + `devProblems(doc, planVigente)` (las `impl`
de cada feature tienen que existir en el plan cargado; si no hay plan cargado, no se revisan) y se niega si hay
problemas. `savePlan` **no** se niega si deja `impl` del timeline sin su tarea (el CLI avisa): el orden normal es
cargar el plan y después el timeline.

### 4.3 Usuarios y auth
- Usuarios semilla (se crean si no existen; nunca se pisa la contraseña de uno existente):
  | id/username | displayName | role | color |
  |---|---|---|---|
  | `ezequiel` | Ezequiel | Sebigus · Proyecto | `#8b5cf6` |
  | `brian` | Brian | Director de Operaciones | `#f59e0b` |
  | `valentin` | Valentin | Operación Walden | `#10b981` |
  Contraseña inicial: `WALDEN_PASSWORD_<USER>` o, si falta, una aleatoria legible (ej. `walden-lima-4821-sol`)
  que se escribe en `DATA_DIR/credenciales-iniciales.txt` y se loguea UNA vez en consola al crearla.
  `initials` = primera letra del displayName (en mayúscula), o 2 letras si hay dos palabras.
- Hash: `node:crypto` scrypt (N=2^15 o 2^14, r=8, p=1, keylen 64, salt 16 bytes), formato
  `scrypt$N$r$p$salt_b64$hash_b64`, verificación con `timingSafeEqual`. Usuario inexistente → hashear igual
  (tiempo constante aproximado).
- Sesión: token aleatorio 32 bytes (base64url) en cookie `walden_sid` (HttpOnly, SameSite=Lax, Path=/,
  Max-Age 30 días, Secure según §4.1). En DB se guarda `sha256(token)`. Renovación deslizante (si faltan
  < 15 días, extender y reemitir cookie). `last_seen_at` se actualiza como mucho cada 5 min.
- Rate limit de login en memoria (IP según `TRUST_PROXY` / `TRUST_PROXY_HOPS`):
  - por IP + username: máx. 8 fallos / 15 min → 429
    `{ error: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.' }` (con `Retry-After`);
  - por IP sola: máx. 40 fallos / 15 min → 429 (frena probar muchos usernames);
  - por username desde cualquier IP: **nunca** 429 (no se puede bloquear a otro a propósito), solo una
    demora progresiva (250 ms, se duplica, tope 5 s).
  - `POST /api/auth/password`: 8 intentos / 15 min por usuario y por IP → 429.
- Anti-CSRF: en POST/PATCH/PUT/DELETE, si viene header `Origin`, su host debe coincidir con `Host`
  (o `X-Forwarded-Host` con TRUST_PROXY) → si no, 403. Además exigir `Content-Type: application/json` cuando hay body.
- Mensajes de error en español y genéricos para login: `'Usuario o contraseña incorrectos'`.

### 4.4 API (JSON; errores `{ error: string }`; todo bajo `/api`; salvo login/health requiere sesión → 401 `{error:'Necesitás iniciar sesión'}`)
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| GET | `/api/health` | – | `{ ok: true }` |
| POST | `/api/auth/login` | `LoginRequest` | `MeResponse` + Set-Cookie |
| POST | `/api/auth/logout` | – | 204 (borra sesión y cookie) |
| GET | `/api/auth/me` | – | `MeResponse` / 401 |
| GET | `/api/auth/session` | – | `SessionResponse` (`{ user: null }` sin sesión, nunca 401; el cliente lo usa al arrancar) |
| POST | `/api/auth/password` | `ChangePasswordRequest` (nueva ≥ 8 caracteres) | 204 (invalida las otras sesiones del usuario) / 400 si la actual no coincide |
| GET | `/api/users` | – | `UsersResponse` (solo no deshabilitados) |
| GET | `/api/templates` | – | `TemplatesResponse` |
| GET | `/api/plan` | – | `PlanResponse` (`shared/plan.ts`; `plan: null` si no se cargó ninguno o si lo guardado no pasa `planDoc`). Solo lectura: no hay endpoint de escritura, se carga con el CLI |
| GET | `/api/plan/desarrollo` | – | `DevResponse` (`shared/dev.ts`; `dev: null` si no se cargó ninguno o si lo guardado no pasa `devDoc`, con aviso en el log una vez por versión). Solo lectura, se carga con `plan dev import`. Las `impl` pueden apuntar a tareas que un plan cargado después ya no tiene: el cliente las tiene que tolerar |
| GET | `/api/boards` | – | `BoardsResponse` (no borradas, orden `updated_at` desc) |
| POST | `/api/boards` | `CreateBoardRequest` (name 1–80, emoji ≤ 16, description ≤ 280, template opcional → default 'blank') | 201 `BoardResponse` |
| GET | `/api/boards/:id` | – | `BoardResponse` / 404 |
| PATCH | `/api/boards/:id` | `UpdateBoardRequest` | `BoardResponse` |
| DELETE | `/api/boards/:id` | – | 204 (soft delete: `deleted_at`; cierra sockets de esa pizarra con código 4404) |
| POST | `/api/boards/:id/duplicate` | – | 201 `BoardResponse` (nombre "X (copia)", copia el estado Yjs) |
| GET | `/api/boards/:id/snapshots` | – | `SnapshotsResponse` (desc por fecha, máx. 100) |
| POST | `/api/boards/:id/snapshots` | `CreateSnapshotRequest` (label ≤ 80, default "Versión guardada") | 201 `{ snapshot }` (del estado actual: en memoria si la sala está abierta, si no desde DB) |
| GET | `/api/boards/:id/snapshots/:sid` | – | `SnapshotResponse` |
Validar bodies con zod. `BoardSummary.activeUsers` sale de las conexiones WS abiertas (ids únicos).
Restaurar una versión lo hace el CLIENTE (lee el snapshot y aplica `replaceContent` en su Y.Doc → se sincroniza
a todos y se puede deshacer).

### 4.5 Tiempo real (`/ws/:boardId`) — protocolo y-websocket estándar
- Upgrade manejado con `ws` (`WebSocketServer({ noServer: true, maxPayload: 4MB })`) en el evento `upgrade`
  del http.Server. Antes de aceptar: validar cookie de sesión (→ 401), `Origin` (si viene, mismo host → si no 403),
  que la pizarra exista y no esté borrada (→ 404). Rechazo = escribir respuesta HTTP en el socket y `destroy()`.
- Mensajes: `0 = sync` (y-protocols/sync `readSyncMessage`, usando la conexión como `transactionOrigin`),
  `1 = awareness` (`applyAwarenessUpdate`), `3 = query awareness` (responder con todos los estados). Ignorar otros.
  Al conectar: enviar sync step 1 y, si hay, el estado de awareness completo.
- `doc.on('update')` → reenviar a las demás conexiones; marcar sucio; `lastEditor` = usuario de la conexión origen.
- Persistencia con debounce (~1 s, máx. 5 s): `Y.encodeStateAsUpdate` → `board_docs`; actualizar
  `boards.updated_at/updated_by/node_count/edge_count/preview_json` (vía `readContent` + `computePreview`) solo si
  hubo cambios de usuarios. Snapshot automático ("Guardado automático") si pasaron ≥ 20 min del último snapshot
  automático y el contenido cambió; conservar los últimos 60 automáticos por pizarra.
- Al cerrar la última conexión: flush y liberar la sala de memoria. Heartbeat ping/pong cada 30 s.
  Al cerrar una conexión, quitar sus estados de awareness (`removeAwarenessStates`).
- Límites: ~32 MB de documento por pizarra (si una actualización lo supera se cierra con 1009), ritmo máximo de
  mensajes por conexión (token bucket; si se supera, cierre 1008), awareness acotado (≤ 16 estados por mensaje,
  ≤ 64 KB por estado, ≤ 4 clientIDs por conexión) y ligado a la sesión (`state.user` lo pone el servidor).
  El heartbeat revalida las sesiones: usuario deshabilitado o sesión vencida → cierre 4401.
- Apagado prolijo (SIGINT/SIGTERM): flush de todas las salas y cerrar DB.
  Si el guardado falla al apagar, el estado se vuelca a `DATA_DIR/rescate/<boardId>-<ts>.yjs` y se mezcla solo en el
  próximo arranque.

### 4.6 Plantillas y semilla
- Crear pizarra con plantilla: `getTemplate(id).build()` → `new Y.Doc()` + `replaceContent(doc, content, SERVER_ORIGIN)`
  → guardar estado + preview. Plantilla inexistente → 400.
- Primer arranque (`meta.seed_version` ausente): crear pizarras de ejemplo con las plantillas que existan:
  `ecosistema` → "Ecosistema Walden" 🌐, `roadmap` → "Roadmap del proyecto" 🗺️, `brainstorm` → "Ideas y preguntas" 💡
  (en ese orden, `created_by = 'ezequiel'`). Si ninguna existe, una "Primera pizarra" en blanco. Luego `seed_version = 1`.

### 4.7 Estáticos, headers, CLI, Docker
- Producción: servir `STATIC_DIR` (assets con hash → `Cache-Control: public, max-age=31536000, immutable`;
  `index.html` → `no-cache`) + fallback SPA para GET que no sean `/api` ni `/ws`.
- Headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Frame-Options: DENY`, y en producción CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' <ws|wss>://<mismo host>; frame-ancestors 'none';
  base-uri 'self'; form-action 'self'` (la CSP se arma por request con el host validado; nada de `ws: wss:` a secas).
  `Strict-Transport-Security: max-age=31536000` cuando la request llegó por HTTPS.
- CLI `npm run users -- <cmd>`: `list`, `set-password <user> [--stdin]` (con `--stdin` lee la nueva de la
  entrada estándar; si falta, genera y muestra una; una contraseña posicional sigue andando pero avisa que queda
  en el historial), `add <username> "<Nombre>" ["<Rol>"] [#color]`, `disable <user>`, `enable <user>`.
  Imprime la ruta de la base que usa (`DATA_DIR/walden.db`) y se niega a crear una base nueva salvo con `--init`.
  Rechaza opciones desconocidas. Mensajes en español.
- CLI `npm run plan -- <cmd>` (build: `node dist-server/cli/plan.js`): `validate <archivo>` (sin base; `planDoc` +
  `planProblems` + avisos de tareas atrasadas), `import <archivo> [--por <usuario>]` (valida antes de abrir la base;
  contenido idéntico → "Sin cambios"), `export [n]` (JSON a stdout, la ruta de la base a stderr), `history [cantidad]`.
  Misma resolución de `DATA_DIR` y mismo `--init` que el de usuarios.
  Grupo `dev` para el timeline de desarrollo (alias `npm run desarrollo -- <cmd>`): `dev validate <archivo> [--plan <plan.json>]`
  (sin base; `devDoc` + `devProblems` contra el plan de `--plan` o, por defecto, `plan/plan.json` de la carpeta actual o
  del proyecto; si no encuentra ninguno, valida sin las `impl` y avisa), `dev import <archivo> [--por <usuario>]` (valida
  el archivo antes de abrir la base y después `saveDev` lo revisa contra el plan cargado; sin plan cargado, carga y
  avisa), `dev export [n]`, `dev history [cantidad]`. `validate`/`import` del timeline imprimen un resumen (features
  hechas/en curso/pendientes/trabadas, avance ponderado, día N, semana actual y su objetivo, tareas de hoy, último
  parte) y avisos (features vencidas, pendientes que ya tendrían que haber arrancado, tareas con fecha pasada sin
  tildar, todo tildado pero no hecha, hechas sin `doneOn`, `updatedAt` en el futuro o sin cambiar). `import` del plan
  avisa si el timeline cargado queda con `impl` rotas. `--plan` solo va con `dev validate`; `--por` solo con los `import`.
  `scripts/plan-push.sh [--validar] [--solo-plan | --solo-dev] [archivo]`: por defecto valida localmente los dos
  archivos (el timeline contra el plan que se sube), sube los dos a `/tmp` del servidor y, en `/opt/pizarra/app` con
  `sudo -n -u pizarra`, carga primero el plan y después el timeline; antes de cargar nada revisa que el CLI del
  servidor conozca `dev`. Un archivo explícito exige `--solo-plan` o `--solo-dev`. Las copias temporales se borran
  siempre (también si falla la subida).
- `Dockerfile` multi-stage (node:24-alpine): build con `npm ci` + `npm run build`; runtime con `npm ci --omit=dev`,
  `dist/`, `dist-server/`, `ENV NODE_ENV=production DATA_DIR=/data`, `VOLUME /data`, `EXPOSE 8787`,
  `CMD ["node","dist-server/index.js"]`. `.dockerignore` con node_modules, dist, dist-server, data, .env.

## 5. Cliente

### 5.1 Shell (agente SHELL): `src/main.tsx`, `src/App.tsx`, `src/pages/**`, `src/components/**`
- `main.tsx`: importa `@xyflow/react/dist/style.css`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`
  y luego `./styles.css`; monta `<App/>` en StrictMode.
- `App.tsx`: `<AuthProvider>` + `<TooltipProvider>` + `<Toaster/>` de sonner (tema según `useTheme`, posición
  bottom-center, estilo acorde) + router **wouter**:
  - `/login` → `LoginPage` (si ya hay sesión, redirige a `/`).
  - `/` → `DashboardPage` (protegida).
  - `/plan/:tab?` → `PlanPage` (protegida, lazy: zod y los timelines no viajan con login/dashboard). Dos pestañas
    de solo lectura con la URL: `/plan` y `/plan/desarrollo` → Desarrollo (GET `/api/plan/desarrollo`, `DevView`);
    `/plan/implementacion` → Implementación (GET `/api/plan`, `ImplView`); cualquier otra pestaña redirige a
    `/plan`. El detalle abierto va en la query (`?f=<feature>` en desarrollo, `?item=<tarea>` en implementación):
    abrir/cerrar dentro de una pestaña reemplaza la entrada del historial, saltar de un timeline al otro (chips
    "Para la implementación" ↔ bloque "En desarrollo") agrega una. El dashboard muestra un resumen de los dos
    (`PlanSummaryCard`, mismo chunk; cada mitad lleva a su pestaña).
  - `/b/:boardId` → `<BoardPage boardId=… />` importado de `@/board/BoardPage` (protegida). Cargar con
    `React.lazy` + Suspense (fallback bonito) para que el login/dashboard no carguen React Flow.
  - Cualquier otra → 404 amigable.
  - Protegida: `status==='loading'` → splash con LogoMark animado; `anon` → redirigir a `/login?next=…`.
- **LoginPage**: pantalla de alto impacto. Split: a la izquierda (≥ lg) una ilustración animada tipo mini-mapa
  (SVG/HTML: globos ECOMAP, Mercado Libre, Tienda Nube conectados a "Walden ERP", WMS y "Catálogo Mayorista" con
  líneas animadas de partículas, sobre `.bg-aurora` + `.bg-dots`, con leve parallax/float) y el claim
  "El mapa vivo del nuevo ecosistema Walden". A la derecha tarjeta `.glass` con Logo, "Iniciá sesión",
  campos usuario + contraseña (mostrar/ocultar), botón primario, errores claros. Si `getLastUsername()` existe:
  "¡Hola de nuevo!" y el usuario precargado (foco en contraseña). Tras login → `next` o `/`.
  **No** listar los usuarios existentes en la pantalla pública.
- **DashboardPage**: header con Logo, AvatarStack de los 3 usuarios, menú de usuario (Dropdown: cambiar
  contraseña → `ChangePasswordDialog`; tema claro/oscuro; cerrar sesión). Hero "Hola, {nombre} 👋" +
  subtítulo del proyecto. Grilla de `BoardCard`: miniatura SVG (`BoardPreview` que escala `preview` al rectángulo,
  zonas como rectángulos redondeados translúcidos, nodos con su acento), emoji + nombre, descripción, "Editado
  {timeAgo} por {nombre}", contadores, avatares de `activeUsers` con puntito verde "en vivo". Menú de la tarjeta:
  renombrar (dialog con nombre/emoji/descripción), duplicar, eliminar (ConfirmDialog). Tarjeta "Nueva pizarra" →
  `NewBoardDialog` (nombre, emoji con grilla curada ~24 emojis, descripción, elección de plantilla desde
  `api.templates()` como tarjetas). Tras crear → navegar a `/b/:id`. Estados vacío/cargando (skeletons)/error.
  Refrescar la lista al volver a la pestaña (visibilitychange) y cada 30 s.
  Animaciones sutiles con `motion` (entrada escalonada de tarjetas, hover lift).
- `ChangePasswordDialog`: actual, nueva, repetir; validación; toast de éxito.

### 5.2 Lienzo (agente LIENZO): todo `src/board/**` salvo nodes/, edges/, inspector/ y los contratos
- `BoardPage.tsx` (`export function BoardPage({ boardId }: { boardId: string })` + `export default`): carga
  `api.getBoard` (404 → pantalla "No encontramos esta pizarra" con volver), crea Y.Doc + `WebsocketProvider(wsBaseUrl(), boardId, doc)`,
  arma `BoardProvider` + `ReactFlowProvider` y el layout:
  - `TopBar` flotante arriba (`absolute top-3 left-3 right-3`, `.glass`, h-14, rounded-2xl): volver al dashboard
    (Logo chico), emoji + nombre editable inline (PATCH + `doc.getMap('meta').set('name', …)` para que los demás lo
    vean en vivo; mostrar `meta.name` si existe), estado de sync (punto verde "En vivo" / ámbar "Reconectando…"),
    AvatarStack de presentes (clic → seguir a esa persona), deshacer/rehacer, Buscar (⌘K), Presentar, Historial,
    menú "…" (exportar PNG / JSON, importar JSON, auto-ordenar, ajustar a la pantalla, mostrar minimapa,
    ajustar a grilla, atajos de teclado, tema).
  - `Toolbar` dock abajo al centro (`.glass`, rounded-2xl): herramientas Mano (H) / Selección (V); crear
    Sistema (S), Nota (N) con sub-variantes, Módulo (M), Persona (P), Zona (Z), Texto (T) — clic crea en el centro
    de la vista y entra en edición; también se pueden **arrastrar** al lienzo. Selector de "tipo de conexión"
    para las nuevas (popover con los 5 `EDGE_KIND_META`, con preview de la línea). Tooltips con atajo.
  - `<Inspector/>` (del agente INSPECTOR) a la derecha. MiniMap + controles de zoom abajo a la izquierda.
- `BoardProvider.tsx`: implementa `BoardContextValue` (acciones vía `shared/yboard.ts` con `LOCAL_ORIGIN` y `userId`),
  `Y.UndoManager([nodesMap, edgesMap], { trackedOrigins: new Set([LOCAL_ORIGIN]), captureTimeout: 400 })`,
  `canUndo/canRedo`, presencia (awareness: `user`, `selection`, `editing`, `viewport`, `presenting`, `cursor`),
  `remoteSelections`/`remoteEditing` (sin incluirme), `edgeKindForNew` (default 'datos').
- `useFlowBinding`: estado local de nodos/aristas derivado del Y.Doc (`observeContent`), preservando localmente
  `selected`, `measured`, `dragging`. `onNodesChange`: position → `patchNode` (throttle ~30 fps, y
  `undoManager.stopCapturing()` al empezar/terminar un drag para que cada arrastre sea 1 paso de deshacer);
  dimensions con `resizing` → `width` (y `height` solo zonas); select → local; remove → `removeNodes`.
  `onEdgesChange` análogo. `onConnect` → `addEdge`. `onReconnect` → `patchEdge`.
  **Zonas**: al arrastrar una zona, mover con ella los nodos cuyo centro está dentro de la zona al empezar el drag.
- Interacciones: doble clic en lienzo vacío → nota "idea" ahí y edición; soltar una conexión en el vacío →
  `QuickAddMenu` en ese punto (elegir tipo → crea nodo + conexión); menú contextual (clic derecho) en nodo /
  arista / lienzo; `CommandPalette` (cmdk, Ctrl/⌘+K): crear, ir a un nodo por título, vista, exportar,
  presentar, historial, volver; atajos (`useShortcuts`, ignorar si el foco está en input/textarea/contenteditable):
  V, H, S, N, M, P, Z, T, Supr/Backspace, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+D, Ctrl+C / Ctrl+V (JSON en el
  portapapeles + fallback interno; pegar desplaza +40), Ctrl+A, Enter/F2 editar, Esc, flechas (1px / Shift 10px),
  Shift+1 ajustar todo, Shift+2 ajustar selección, `?` ayuda de atajos.
- Presencia: cursores remotos (flecha SVG del color + etiqueta con nombre, suavizado con transición) en capa
  superpuesta en coordenadas de pantalla (`flow → screen` con el transform del store); cursor publicado con
  throttle ~30 Hz; ocultar cursores inactivos > 20 s. Anillos en nodos vía contexto (ver §3.1).
- Seguir: clic en avatar → mi viewport sigue el `viewport` de esa persona (animado); cualquier pan/zoom manual
  deja de seguir. Banner "Siguiendo a Brian · Dejar de seguir".
- Presentación: zonas ordenadas por `order` y luego por posición (y, x). Oculta dock/inspector, barra inferior
  con ← → (y teclado ←/→/espacio/Esc), título de la zona, n/total. `fitBounds` animado (~700 ms, padding).
  Publica `presenting` en awareness; los demás ven "Ezequiel está presentando · Seguir". Sin zonas → aviso.
- Historial (`HistoryPanel`, drawer derecho): "Guardar versión" (con nombre), lista de versiones (auto/manual,
  quién, cuándo, cantidad de nodos) con miniatura (`computePreview`), "Restaurar" → ConfirmDialog → crea antes una
  versión "Antes de restaurar" y aplica `replaceContent` (deshacible).
- Exportar PNG (html-to-image sobre `.react-flow__viewport`, `getNodesBounds` + `getViewportForBounds`, fondo
  del tema, pixelRatio 2), exportar/importar JSON (`BoardContent` validado; importar = agregar desplazado o
  reemplazar, a elección). Auto-ordenar con dagre (LR; solo selección si hay ≥ 2; zonas y textos excluidos; un solo
  paso de deshacer vía `updateNodes`; luego fitView).
- Pizarra vacía: tarjeta central con sugerencias (doble clic para crear, botones rápidos, "Usar una plantilla" →
  `getTemplate(id).build()` + `replaceContent`). Primera visita: tip de bienvenida descartable (localStorage).
- React Flow: atribución visible pero discreta (sin Pro no se oculta), `minZoom 0.1`, `maxZoom 2.5`, `zoomOnDoubleClick={false}`,
  `deleteKeyCode` manejado por nosotros o por RF pero siempre terminando en `removeNodes/removeEdges`, `snapToGrid`
  opcional (grid 20), `Background` de puntos con `--grid-dot`, `elevateNodesOnSelect` sin que las zonas tapen nodos,
  `onlyRenderVisibleElements` no (pocos nodos), `fitView` inicial al primer sync.
- `board.css`: estilos del lienzo, controles, minimap, cursores, dock, top bar, etc.

### 5.3 Nodos y aristas (agente NODOS): `src/board/nodes/**`, `src/board/edges/**`
Diseño: tarjetas oscuras (`--node-bg`) con borde sutil del acento (`color-mix`), sombra `--node-shadow`, glow
del acento al seleccionar (`box-shadow 0 0 0 2px accent, 0 0 32px -6px accent`), esquinas generosas, tipografía
Geist, micro-animaciones (hover, aparición `pop-in`). Todo funciona en tema claro y oscuro.
- `NodeShell`: wrapper común (handles t/r/b/l que aparecen al hover o al conectar, anillos de selección y de
  presencia remota, badges de votos 👍 N y comentarios 💬 N, resizer cuando está seleccionado).
- **Sistema** ("globo" principal, ~260 px): ícono grande en círculo con degradé del acento, título en negrita,
  badge de estado (`STATUS_META`, punteado si `dashed`), descripción corta (2–3 líneas, clamp), chips de
  `capabilities` (máx. ~6 + "+N"). Estado "a reemplazar" con tratamiento visual distintivo (borde punteado rosa,
  leve desaturado); "externo" con borde ámbar; "nuevo/propuesto" con borde punteado violeta y brillo.
- **Nota**: post-it con tinte del acento de la variante, ícono de variante, título + descripción con viñetas
  ("- " → •), prioridad si hay, dueño (avatar) si hay.
- **Módulo**: píldora compacta con ícono, título y barra de progreso opcional.
- **Persona**: avatar circular grande (si `userId` → color/iniciales del usuario real) + nombre + rol.
- **Zona**: rectángulo grande translúcido (tinte muy suave del acento, borde punteado), encabezado `.wz-drag-handle`
  con título grande editable + número de orden para presentación; resizer en las esquinas.
- **Texto**: texto libre sin caja (tamaños `TEXT_SIZE_META`), editable inline.
- **Arista `flow`**: path según `data.path` (curva = bezier, recta = straight, escalón = smoothstep con radio),
  trazo según `EDGE_KIND_META` (dash, color del acento), partículas animadas (`<circle>` + `animateMotion` sobre el
  path; en `sync` en ambos sentidos), halo/grosor mayor al seleccionar o hover, etiqueta en `EdgeLabelRenderer`
  (píldora `.glass` chica, doble clic → editar inline con clases `nodrag nopan`). Sin etiqueta + seleccionada →
  mostrar "+ etiqueta" para agregar.
- `ConnectionLine`: línea con el color del tipo de conexión activo (`useBoard().edgeKindForNew`).

### 5.4 Inspector (agente INSPECTOR): `src/board/inspector/**`
Panel `.glass` derecho con animación de entrada (motion), scroll interno, secciones plegables.
- **Nodo**: encabezado (ícono del tipo + tipo), título (input), descripción (textarea auto-resize, admite viñetas),
  campos por tipo (Sistema: estado con los 6 estados como opciones visuales, ícono con `IconPicker` en grilla con
  búsqueda, capacidades con `TagInput`; Nota: variante con `Segmented`/chips; Módulo: ícono, progreso (slider 0–100);
  Persona: rol, vincular usuario real; Zona: orden de presentación; Texto: tamaño), acento (`AccentPicker` con los
  16 `ACCENT_HEX` + "automático"), etiquetas, prioridad, responsable (select de usuarios con avatar), link
  (abrir en pestaña nueva), votos (botón 👍 con avatares de quienes votaron), **comentarios** (lista con avatar,
  nombre, `timeAgo`, borrar los propios; caja para escribir con Enter para enviar), metadatos (creado/editado por y
  cuándo), acciones (duplicar, traer al frente, enviar atrás, eliminar).
- **Arista**: tipo de conexión (5 opciones con preview del trazo), etiqueta, trazado (curva/recta/escalonada),
  acento, nota, invertir sentido (swap source/target y handles con `actions.updateEdge`), eliminar. Mostrar "Origen → Destino" con títulos de nodos.
- **Selección múltiple**: cantidad, alinear (izq/centro/der/arriba/medio/abajo) y distribuir (h/v) usando
  `measured` de los nodos y `actions.updateNodes` (un paso de deshacer), cambiar acento a todos, eliminar todos.
- Todas las ediciones de texto se guardan con debounce corto (~250 ms) o al perder foco, sin perder el cursor si
  llega un cambio remoto del mismo campo mientras se escribe.

## 6. Plantillas (agente CONTENIDO): `shared/templates.ts` (+ `shared/templates.test.ts`)
Reemplaza el stub manteniendo el contrato. Plantillas: `blank`, `ecosistema`, `roadmap`, `brainstorm`.
Contenido en español rioplatense, sin inventar hechos sobre Walden: lo que no sabemos se plantea como **pregunta**
o como **hipótesis a validar**. Posiciones cuidadas (sin superposiciones, zonas que contienen a sus nodos con
padding, legible al hacer fitView). Ver el brief detallado en el prompt del agente.

## 7. Calidad
- Accesible: botones con `aria-label`, foco visible, contraste AA en ambos temas, `prefers-reduced-motion` respeta
  animaciones (partículas y floats se desactivan).
- Sin errores de consola. Sin warnings de React Flow (nodeTypes/edgeTypes definidos fuera de componentes).
- Performance: 300 nodos fluidos. Memo en nodos/aristas. Evitar re-render global en cada movimiento de cursor.
