import { demoDrafts, localDate } from './demoTasks'
import type { TaskRepository } from './taskRepository'
import { ApiError, priorityKeys, statusKeys } from './tasks'
import type { Draft, Status, Task } from './tasks'

export const DEMO_STORAGE_KEY = 'taskflow.demo.tasks.v1'

const messages = {
  corrupt: 'Данные в браузере повреждены. Чтобы начать заново, восстановите демоданные.',
  unavailable: 'Хранилище браузера недоступно. Проверьте настройки браузера и повторите попытку.',
  quota: 'В хранилище браузера закончилось место. Освободите место и повторите попытку.',
}

export class DemoStorageError extends Error {
  constructor(public readonly code: keyof typeof messages) {
    super(messages[code])
  }
}

export class DemoDueDateError extends Error {
  constructor() {
    super('Укажите допустимую дату с четырёхзначным годом.')
  }
}

type StoredTask = Omit<Task, 'isOverdue'>

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  if (value.startsWith('0000-')) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function checkDueDate(value: Draft['dueDate']) {
  if (value !== null && !validDate(value)) throw new DemoDueDateError()
}

function validTask(value: unknown): value is StoredTask {
  if (!value || typeof value !== 'object') return false
  const task = value as StoredTask
  return typeof task.id === 'string' && Boolean(task.id)
    && typeof task.version === 'string' && Boolean(task.version)
    && typeof task.title === 'string' && Boolean(task.title.trim())
    && typeof task.description === 'string'
    && statusKeys.includes(task.status) && priorityKeys.includes(task.priority)
    && (task.dueDate === null || validDate(task.dueDate))
    && typeof task.createdAt === 'string' && Number.isFinite(Date.parse(task.createdAt))
    && typeof task.updatedAt === 'string' && Number.isFinite(Date.parse(task.updatedAt))
}

function read(): StoredTask[] | null {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(DEMO_STORAGE_KEY)
  } catch {
    throw new DemoStorageError('unavailable')
  }
  if (raw === null) return null
  try {
    const tasks: unknown = JSON.parse(raw)
    if (Array.isArray(tasks) && tasks.every(validTask) && new Set(tasks.map(task => task.id)).size === tasks.length) {
      return tasks
    }
  } catch {
    throw new DemoStorageError('corrupt')
  }
  throw new DemoStorageError('corrupt')
}

function write(tasks: StoredTask[]) {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(tasks))
  } catch (error) {
    throw new DemoStorageError(error instanceof DOMException && error.name === 'QuotaExceededError' ? 'quota' : 'unavailable')
  }
}

async function synchronized<T>(action: () => T): Promise<T> {
  const locks = navigator.locks
  return locks ? locks.request(DEMO_STORAGE_KEY, action) : action()
}

function newTask(draft: Draft, now: Date): StoredTask {
  const { title, description, status, priority, dueDate } = draft
  return {
    title: title.trim(), description, status, priority, dueDate,
    id: crypto.randomUUID(), version: crypto.randomUUID(),
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  }
}

function present(task: StoredTask, today: string): Task {
  return { ...task, isOverdue: task.status !== 'done' && task.dueDate !== null && task.dueDate < today }
}

function seed(now: Date) {
  return demoDrafts(now).map((draft, index) => {
    const created = new Date(now)
    created.setDate(created.getDate() - index - 1)
    const task = newTask(draft, created)
    if (draft.status !== 'planned') task.updatedAt = new Date(created.getTime() + 7200000).toISOString()
    return task
  })
}

export class LocalStorageTaskRepository implements TaskRepository {
  async list() {
    return synchronized(() => {
      const now = new Date()
      let tasks = read()
      if (tasks === null) {
        tasks = seed(now)
        write(tasks)
      }
      return tasks.map(task => present(task, localDate(now)))
    })
  }

  async reset() {
    await synchronized(() => write(seed(new Date())))
  }

  subscribe(listener: () => void) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === DEMO_STORAGE_KEY || event.key === null) listener()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }

  async create(draft: Draft) {
    checkDueDate(draft.dueDate)
    return synchronized(() => {
      const now = new Date()
      const task = newTask(draft, now)
      write([task, ...(read() ?? seed(now))])
      return present(task, localDate(now))
    })
  }

  async edit(task: Task, draft: Draft) {
    checkDueDate(draft.dueDate)
    return this.update(task, current => ({
      ...current, title: draft.title.trim(), description: draft.description,
      status: draft.status, priority: draft.priority, dueDate: draft.dueDate,
    }))
  }

  async move(task: Task, status: Status) {
    return this.update(task, current => ({ ...current, status }))
  }

  async remove(task: Task) {
    await synchronized(() => {
      const tasks = read() ?? []
      const index = this.find(tasks, task)
      write(tasks.filter((_, position) => position !== index))
    })
  }

  private find(tasks: StoredTask[], task: Task) {
    const index = tasks.findIndex(item => item.id === task.id)
    if (index < 0) throw new ApiError(404)
    if (tasks[index].version !== task.version) throw new ApiError(409)
    return index
  }

  private update(task: Task, change: (current: StoredTask) => StoredTask) {
    return synchronized(() => {
      const tasks = read() ?? []
      const index = this.find(tasks, task)
      const now = new Date()
      const updated = { ...change(tasks[index]), version: crypto.randomUUID(), updatedAt: now.toISOString() }
      tasks[index] = updated
      write(tasks)
      return present(updated, localDate(now))
    })
  }
}
