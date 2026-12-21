import { api } from './tasks'
import { LocalStorageTaskRepository } from './localStorageTaskRepository'
import type { Draft, Status, Task } from './tasks'

export interface TaskRepository {
  list(): Promise<Task[]>
  create(draft: Draft): Promise<Task>
  edit(task: Task, draft: Draft): Promise<Task>
  move(task: Task, status: Status): Promise<Task>
  remove(task: Task): Promise<void>
}

export const isDemoMode = import.meta.env.MODE === 'demo'
export const demoRepository = isDemoMode ? new LocalStorageTaskRepository() : null
export const taskRepository: TaskRepository = demoRepository ?? api
