export const statuses = {
  planned: 'Запланировано',
  inProgress: 'В работе',
  inReview: 'На проверке',
  done: 'Выполнено',
} as const

export const priorities = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
  critical: 'Критический',
} as const

export type Status = keyof typeof statuses
export type Priority = keyof typeof priorities
export const statusKeys = Object.keys(statuses) as Status[]
export const priorityKeys = Object.keys(priorities) as Priority[]

export interface Draft {
  title: string
  description: string
  status: Status
  priority: Priority
  dueDate: string | null
}

export interface Task extends Draft {
  id: string
  createdAt: string
  updatedAt: string
  version: string
  isOverdue: boolean
}

export const emptyDraft: Draft = {
  title: '', description: '', status: 'planned', priority: 'normal', dueDate: null,
}

export const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const timestamp = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

export class ApiError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`)
  }
}

async function request<T>(path = '', method = 'GET', body?: object): Promise<T> {
  const response = await fetch('/api/tasks' + path, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new ApiError(response.status)
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const api = {
  list: () => request<Task[]>(),
  create: (draft: Draft) => request<Task>('', 'POST', draft),
  edit: ({ id, version }: Task, draft: Draft) => request<Task>('/' + id, 'PUT', { ...draft, version }),
  move: ({ id, version }: Task, status: Status) => request<Task>('/' + id + '/status', 'PATCH', { status, version }),
  remove: ({ id, version }: Task) => request<void>('/' + id + '?version=' + encodeURIComponent(version), 'DELETE'),
}
