import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Task } from './tasks'

const task: Task = {
  id: '00b2a1fb-7760-4b9c-9a7d-13b8a396beca',
  title: 'Проверить план',
  description: 'Подготовить СМЕТУ',
  status: 'planned',
  priority: 'normal',
  dueDate: '2026-03-19',
  createdAt: '2026-03-19T00:00:00Z',
  updatedAt: '2026-03-19T00:00:00Z',
  version: 'a0b2a1fb-7760-4b9c-9a7d-13b8a396beca',
  isOverdue: true,
}

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function mount(...tasks: Task[]) {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(json(tasks))
  vi.stubGlobal('fetch', request)
  const user = userEvent.setup()
  render(<App />)
  return { request, user }
}

afterEach(() => vi.unstubAllGlobals())

describe('Доска задач', () => {
  it('сочетает фильтры, ищет по описанию и сохраняет статистику всей доски', async () => {
    const { user } = mount(task, {
      ...task, id: 'another', title: 'Обновить отчёт', description: 'Смету согласовали',
      status: 'done', priority: 'low', isOverdue: false,
    })
    await screen.findByRole('button', { name: task.title })
    await user.type(screen.getByRole('searchbox'), 'смету')
    await user.selectOptions(screen.getByLabelText('Фильтр по статусу'), 'planned')
    await user.selectOptions(screen.getByLabelText('Фильтр по приоритету'), 'normal')
    await user.click(screen.getByRole('checkbox', { name: 'Только просроченные' }))
    expect(screen.getByRole('button', { name: task.title })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Обновить отчёт' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Статистика' })).getByText('50%')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
    expect(screen.getByRole('button', { name: 'Обновить отчёт' })).toBeVisible()
  })

  it('создаёт задачу через форму и показывает её в нужной колонке', async () => {
    const { request, user } = mount()
    await screen.findByText(/Доска пуста/)
    request.mockResolvedValueOnce(json(task, 201))
    await user.click(screen.getByRole('button', { name: 'Новая задача' }))
    const form = await screen.findByRole('dialog')
    await user.type(within(form).getByLabelText('Название'), task.title)
    await user.click(within(form).getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByRole('button', { name: task.title })).toBeVisible()
    const [url, options] = request.mock.calls[1]
    expect(url).toBe('/api/tasks')
    expect(options?.method).toBe('POST')
    expect(JSON.parse(String(options?.body))).toMatchObject({ title: task.title, status: 'planned', priority: 'normal' })
  })

  it('при конфликте сохраняет черновик, а повтор учитывает актуальные нетронутые поля', async () => {
    const current: Task = { ...task, priority: 'critical', version: 'b0b2a1fb-7760-4b9c-9a7d-13b8a396beca' }
    const { request, user } = mount(task)
    request.mockResolvedValueOnce(json({ code: 'version_conflict' }, 409))
      .mockResolvedValueOnce(json([current]))
      .mockResolvedValueOnce(json({ ...current, title: 'Черновик' }))
    await user.click(await screen.findByRole('button', { name: task.title }))
    const dialog = within(await screen.findByRole('dialog'))
    const title = dialog.getByLabelText('Название')
    await user.clear(title)
    await user.type(title, 'Черновик')
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent(/изменилась в другой вкладке/)
    expect(title).toHaveValue('Черновик')
    const retry = await dialog.findByRole('button', { name: /черновик.*повтор/i })
    await waitFor(() => expect(retry).toBeEnabled())
    await user.click(retry)
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))
    expect(await screen.findByRole('button', { name: 'Черновик' })).toBeVisible()
    const writes = request.mock.calls.filter(([, options]) => options?.method === 'PUT')
    expect(writes).toHaveLength(2)
    expect(JSON.parse(String(writes[1][1]?.body))).toMatchObject({
      title: 'Черновик', priority: 'critical', version: current.version,
    })
  })

  it.each([false, true])('восстанавливает фокус после переноса, активный фильтр %s', async filtered => {
    const { request, user } = mount(task)
    await screen.findByRole('button', { name: task.title })
    const filter = screen.getByLabelText('Фильтр по статусу')
    if (filtered) await user.selectOptions(filter, 'planned')
    const move = screen.getByLabelText('Изменить статус — ' + task.title)
    move.focus()
    request.mockResolvedValueOnce(json({ ...task, status: 'inProgress' }))
    fireEvent.change(move, { target: { value: 'inProgress' } })
    if (filtered) {
      await screen.findByText(/Задачи по заданным фильтрам не найдены/)
      await waitFor(() => expect(filter).toHaveFocus())
    } else {
      const column = screen.getByRole('region', { name: 'В работе' })
      const moved = await within(column).findByLabelText('Изменить статус — ' + task.title)
      await waitFor(() => expect(moved).toHaveFocus())
    }
    const [url, options] = request.mock.calls[1]
    expect(url).toBe('/api/tasks/' + task.id + '/status')
    expect(options?.method).toBe('PATCH')
    expect(JSON.parse(String(options?.body))).toEqual({ status: 'inProgress', version: task.version })
  })
})
