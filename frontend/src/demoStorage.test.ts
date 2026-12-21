import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_STORAGE_KEY, DemoDueDateError, LocalStorageTaskRepository } from './localStorageTaskRepository'
import { emptyDraft, statusKeys } from './tasks'

const draft = { ...emptyDraft, title: 'Проверить публикацию' }

beforeEach(() => window.localStorage.removeItem(DEMO_STORAGE_KEY))
afterEach(() => vi.restoreAllMocks())

describe('Хранилище демодоски', () => {
  it('однократно создаёт 18 задач со всеми статусами и календарной просрочкой', async () => {
    const repository = new LocalStorageTaskRepository()
    const tasks = await repository.list()
    expect(tasks).toHaveLength(18)
    expect(new Set(tasks.map(task => task.id)).size).toBe(18)
    expect(new Set(tasks.map(task => task.status))).toEqual(new Set(statusKeys))
    expect(tasks.some(task => task.isOverdue)).toBe(true)
    expect(tasks.filter(task => task.status === 'done').some(task => task.isOverdue)).toBe(false)
    expect(await new LocalStorageTaskRepository().list()).toEqual(tasks)
  })

  it('сохраняет создание, редактирование, перемещение и удаление между экземплярами', async () => {
    const repository = new LocalStorageTaskRepository()
    const created = await repository.create(draft)
    const edited = await repository.edit(created, { ...draft, title: 'Обновлённая задача', priority: 'high' })
    const moved = await repository.move(edited, 'inReview')
    const reopened = new LocalStorageTaskRepository()
    expect(await reopened.list()).toContainEqual(moved)
    expect(moved).toMatchObject({ title: 'Обновлённая задача', priority: 'high', status: 'inReview' })
    await reopened.remove(moved)
    expect((await repository.list()).some(task => task.id === moved.id)).toBe(false)
  })

  it('сохраняет пустую доску и восстанавливает демоданные по явной команде', async () => {
    const repository = new LocalStorageTaskRepository()
    for (const task of await repository.list()) await repository.remove(task)
    const reopened = new LocalStorageTaskRepository()
    expect(await reopened.list()).toEqual([])
    window.localStorage.setItem('another-app', 'keep')
    try {
      await reopened.reset()
      expect(await reopened.list()).toHaveLength(18)
      expect(window.localStorage.getItem('another-app')).toBe('keep')
    } finally {
      window.localStorage.removeItem('another-app')
    }
  })

  it.each(['{invalid JSON', '[{"id":42}]'])('показывает повреждение без перезаписи: %s', async snapshot => {
    window.localStorage.setItem(DEMO_STORAGE_KEY, snapshot)
    const repository = new LocalStorageTaskRepository()
    await expect(repository.list()).rejects.toMatchObject({ code: 'corrupt' })
    expect(window.localStorage.getItem(DEMO_STORAGE_KEY)).toBe(snapshot)
    await repository.reset()
    expect(await repository.list()).toHaveLength(18)
  })

  it('обрабатывает блокировку браузерного хранилища', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError')
    })
    await expect(new LocalStorageTaskRepository().list()).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('сохраняет прежний снимок при превышении квоты', async () => {
    const repository = new LocalStorageTaskRepository()
    const before = await repository.list()
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    await expect(repository.create(draft)).rejects.toMatchObject({ code: 'quota' })
    write.mockRestore()
    expect(await repository.list()).toEqual(before)
  })

  it('отклоняет год из пяти цифр до создания или редактирования записи', async () => {
    const repository = new LocalStorageTaskRepository()
    const before = await repository.list()
    const invalid = { ...draft, dueDate: '10000-01-01' }
    await expect(repository.create(invalid)).rejects.toBeInstanceOf(DemoDueDateError)
    await expect(repository.edit(before[0], invalid)).rejects.toBeInstanceOf(DemoDueDateError)
    expect(await repository.list()).toEqual(before)
  })

  it('обнаруживает устаревшие версии и сохраняет независимые правки вкладок', async () => {
    const first = new LocalStorageTaskRepository()
    const second = new LocalStorageTaskRepository()
    const [one, two] = await first.list()
    const changed = await first.move(one, 'done')
    await expect(second.edit(one, draft)).rejects.toMatchObject({ status: 409 })
    const other = await second.edit(two, draft)
    expect(await first.list()).toEqual(expect.arrayContaining([changed, other]))
  })
})
