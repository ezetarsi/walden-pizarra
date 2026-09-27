/**
 * Cliente HTTP tipado para /api. Contrato con el servidor (ver SPEC.md §Servidor).
 * Convención: respuestas 204 → undefined; errores → ApiError con el mensaje del servidor.
 */
import type {
  BoardResponse,
  BoardsResponse,
  CreateBoardRequest,
  MeResponse,
  SessionResponse,
  SnapshotMeta,
  SnapshotResponse,
  SnapshotsResponse,
  TemplatesResponse,
  UpdateBoardRequest,
  UsersResponse,
} from '@shared/types'
import type { PlanResponse } from '@shared/plan'
import type { DevResponse } from '@shared/dev'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

/**
 * Mensajes para respuestas sin cuerpo JSON (proxy caído durante un deploy, timeout del
 * gateway…). Nunca mostramos `statusText`: viene en inglés ("Bad Gateway") o vacío en HTTP/2.
 */
const STATUS_FALLBACK: Record<number, string> = {
  400: 'La solicitud no es válida.',
  401: 'Tu sesión venció. Volvé a iniciar sesión.',
  403: 'No tenés permiso para hacer esto.',
  404: 'No encontramos lo que buscabas.',
  408: 'La solicitud tardó demasiado. Probá de nuevo.',
  413: 'El contenido es demasiado grande.',
  429: 'Demasiados intentos. Esperá unos minutos.',
  500: 'Algo falló en el servidor. Probá de nuevo.',
  502: 'El servidor no responde. Probá de nuevo en unos segundos.',
  503: 'El servidor no está disponible. Probá de nuevo en unos segundos.',
  504: 'El servidor tardó demasiado en responder.',
}

/** Mensaje en castellano para un status HTTP de error sin mensaje del servidor. */
export function httpErrorMessage(status: number): string {
  return STATUS_FALLBACK[status] ?? `Error del servidor (${status}).`
}

let unauthorizedHandler: (() => void) | null = null

/** Se llama cuando una request autenticada devuelve 401 (sesión vencida). */
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor')
  }
  if (!res.ok) {
    let message = httpErrorMessage(res.status)
    try {
      const j = (await res.json()) as { error?: string }
      if (j?.error) message = j.error
    } catch {
      /* sin cuerpo JSON */
    }
    if (res.status === 401 && path !== '/auth/me' && path !== '/auth/login') unauthorizedHandler?.()
    throw new ApiError(res.status, message)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

const enc = encodeURIComponent

export const api = {
  // Auth
  me: () => request<MeResponse>('GET', '/auth/me'),
  /** Sesión actual sin 401: `{ user: null }` si no hay sesión. */
  session: () => request<SessionResponse>('GET', '/auth/session'),
  login: (username: string, password: string) => request<MeResponse>('POST', '/auth/login', { username, password }),
  logout: () => request<void>('POST', '/auth/logout'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>('POST', '/auth/password', { currentPassword, newPassword }),

  // Usuarios
  users: () => request<UsersResponse>('GET', '/users'),

  // Pizarras
  listBoards: () => request<BoardsResponse>('GET', '/boards'),
  getBoard: (id: string) => request<BoardResponse>('GET', `/boards/${enc(id)}`),
  createBoard: (req: CreateBoardRequest) => request<BoardResponse>('POST', '/boards', req),
  updateBoard: (id: string, req: UpdateBoardRequest) => request<BoardResponse>('PATCH', `/boards/${enc(id)}`, req),
  deleteBoard: (id: string) => request<void>('DELETE', `/boards/${enc(id)}`),
  duplicateBoard: (id: string) => request<BoardResponse>('POST', `/boards/${enc(id)}/duplicate`),
  templates: () => request<TemplatesResponse>('GET', '/templates'),

  // Versiones (snapshots)
  listSnapshots: (boardId: string) => request<SnapshotsResponse>('GET', `/boards/${enc(boardId)}/snapshots`),
  createSnapshot: (boardId: string, label?: string) =>
    request<{ snapshot: SnapshotMeta }>('POST', `/boards/${enc(boardId)}/snapshots`, { label }),
  getSnapshot: (boardId: string, snapshotId: string) =>
    request<SnapshotResponse>('GET', `/boards/${enc(boardId)}/snapshots/${enc(snapshotId)}`),

  // Plan de implementación (solo lectura; se sube con scripts/plan-push.sh)
  plan: () => request<PlanResponse>('GET', '/plan'),
  /** Timeline de desarrollo (solo lectura; plan/desarrollo.json subido con el mismo script). */
  dev: () => request<DevResponse>('GET', '/plan/desarrollo'),
}

/** URL base del WebSocket de Yjs. El room es el id de la pizarra: `${wsBaseUrl()}/${boardId}`. */
export function wsBaseUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${location.host}/ws`
}
