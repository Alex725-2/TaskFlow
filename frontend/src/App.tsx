import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { AlertCircle, CalendarDays, CheckCheck, CircleCheck, Layers3, LayoutGrid, Plus, Search, Target, Trash2, X } from 'lucide-react'
import { ApiError, date, emptyDraft, priorities, priorityKeys, statuses, statusKeys, timestamp } from './tasks'
import { demoRepository, isDemoMode, taskRepository } from './taskRepository'
import { DemoDueDateError, DemoStorageError } from './localStorageTaskRepository'
import type { Draft, Priority, Status, Task } from './tasks'

interface Editor {
  task?: Task
  draft: Draft
  deleting?: boolean
  stale?: boolean
  error?: string
}

function rebaseDraft(base: Task, draft: Draft, latest: Task): Draft {
  return {
    title: draft.title.trim() === base.title ? latest.title : draft.title,
    description: draft.description === base.description ? latest.description : draft.description,
    status: draft.status === base.status ? latest.status : draft.status,
    priority: draft.priority === base.priority ? latest.priority : draft.priority,
    dueDate: draft.dueDate === base.dueDate ? latest.dueDate : draft.dueDate,
  }
}

const statusOptions = statusKeys.map(key => <option key={key} value={key}>{statuses[key]}</option>)
const priorityOptions = priorityKeys.map(key => <option key={key} value={key}>{priorities[key]}</option>)

const messages = {
  conflict: 'Задача изменилась в другой вкладке.',
  missing: 'Задача больше недоступна. Возможно, её удалили.',
  failure: 'Не удалось сохранить изменение. Попробуйте ещё раз.',
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [overdue, setOverdue] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [pending, setPending] = useState(false)
  const drag = useRef<Task | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<Status | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const requestId = useRef(0)
  const statusFilter = useRef<HTMLSelectElement>(null)
  const moveFocus = useRef<{ id: string; source: HTMLSelectElement } | null>(null)

  useLayoutEffect(() => {
    const target = moveFocus.current
    if (!target || loading || pending) return
    moveFocus.current = null
    if (target.source.isConnected || document.activeElement !== document.body) return
    const next = document.getElementById('move-' + target.id) ?? statusFilter.current
    next?.focus()
  }, [tasks, loading, pending])

  useEffect(() => {
    function stopFocusRestore(event: FocusEvent) {
      if (moveFocus.current && event.target !== moveFocus.current.source && event.target !== document.body) {
        moveFocus.current = null
      }
    }
    document.addEventListener('focusin', stopFocusRestore)
    return () => document.removeEventListener('focusin', stopFocusRestore)
  }, [])

  async function load(background = false) {
    const id = ++requestId.current
    if (!background) {
      setLoading(true)
      setLoadError('')
    }
    try {
      const result = await taskRepository.list()
      if (id === requestId.current) {
        setTasks(result)
        setLoadError('')
      }
    } catch (error) {
      if (id === requestId.current) {
        setLoadError(error instanceof DemoStorageError ? error.message : 'Не удалось загрузить задачи.')
      }
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    const unsubscribe = demoRepository?.subscribe(() => { void load(true) })
    return () => {
      requestId.current += 1
      unsubscribe?.()
    }
  }, [])

  const dialogOpen = Boolean(editor)
  useEffect(() => {
    const element = dialog.current
    if (dialogOpen && element && !element.open) element.showModal()
  }, [dialogOpen])

  function openEditor(next: Editor) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditor(next)
  }

  function closeEditor() {
    dialog.current?.close()
    setEditor(null)
    if (opener.current?.isConnected) opener.current.focus()
    else addButton.current?.focus()
  }

  function setDraft(update: Partial<Draft>) {
    setEditor(current => current && { ...current, draft: { ...current.draft, ...update } })
  }

  async function change(action: () => Promise<void>, inEditor = false) {
    if (pending || loading) return
    setPending(true)
    setNotice('')
    try {
      await action()
      if (demoRepository) await load(true)
    } catch (error) {
      const conflict = error instanceof ApiError && error.status === 409
      const missing = error instanceof ApiError && error.status === 404
      const message = conflict ? messages.conflict : missing ? messages.missing
        : error instanceof DemoStorageError || error instanceof DemoDueDateError ? error.message : messages.failure
      if (inEditor) {
        setEditor(current => current && { ...current, stale: conflict || missing, error: message })
      } else {
        setNotice(conflict ? message + ' Доска обновляется.' : message)
      }
      if (conflict || missing) await load()
    } finally {
      setPending(false)
    }
  }

  function move(task: Task, next: Status, source?: HTMLSelectElement) {
    if (task.status === next || pending || loading) return
    moveFocus.current = source && document.activeElement === source ? { id: task.id, source } : null
    void change(async () => {
      const saved = await taskRepository.move(task, next)
      setTasks(previous => previous.map(item => item.id === saved.id ? saved : item))
      setNotice('Статус задачи обновлён.')
    })
  }

  function stopDrag() {
    drag.current = null
    setDragging(null)
    setDropTarget(null)
  }

  function startDrag(event: DragEvent, task: Task) {
    if (pending || loading) {
      event.preventDefault()
      return
    }
    drag.current = task
    setDragging(task.id)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', task.id)
  }

  function drop(event: DragEvent, next: Status) {
    if (!drag.current) return
    event.preventDefault()
    const task = drag.current
    stopDrag()
    move(task, next)
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!editor || editor.stale) return
    const { task, draft, deleting } = editor
    if (!deleting && !draft.title.trim()) {
      setEditor({ ...editor, error: 'Введите название задачи.' })
      return
    }
    void change(async () => {
      if (task && deleting) {
        await taskRepository.remove(task)
        setTasks(previous => previous.filter(item => item.id !== task.id))
        setNotice('Задача удалена.')
      } else {
        const saved = task ? await taskRepository.edit(task, draft) : await taskRepository.create(draft)
        setTasks(previous => task
          ? previous.map(item => item.id === saved.id ? saved : item)
          : [saved, ...previous])
        setNotice(task ? 'Изменения сохранены.' : 'Задача создана.')
      }
      closeEditor()
    }, true)
  }

  function restoreDemo() {
    const repository = demoRepository
    if (!repository || pending || loading) return
    if (!window.confirm('Восстановить демоданные? Все ваши изменения на демодоске будут удалены.')) return
    void change(async () => {
      await repository.reset()
      reset()
      setNotice('Демоданные восстановлены.')
    })
  }

  function reset() {
    setQuery('')
    setStatus('')
    setPriority('')
    setOverdue(false)
  }

  const search = query.trim().toLocaleLowerCase('ru')
  const filtered = tasks.filter(task =>
    (!search || task.title.toLocaleLowerCase('ru').includes(search) || task.description.toLocaleLowerCase('ru').includes(search))
    && (!status || task.status === status)
    && (!priority || task.priority === priority)
    && (!overdue || task.isOverdue),
  )
  const done = tasks.filter(task => task.status === 'done').length
  const late = tasks.filter(task => task.isOverdue).length
  const progress = tasks.length ? Math.round(done / tasks.length * 100) : 0
  const filterActive = Boolean(query || status || priority || overdue)
  const liveTask = editor?.task && tasks.find(task => task.id === editor.task?.id)

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><span className="brand-icon"><Layers3 size={21} /></span>TaskFlow</div>
          <a className="nav-current" href="#board"><LayoutGrid size={16} /> Доска задач</a>
          <button ref={addButton} className="button primary top-action" onClick={() => openEditor({ draft: emptyDraft })}>
            <Plus size={18} /> Новая задача
          </button>
        </div>
      </header>

      <main>
        <div className="page-title">
          <h1>Моя доска</h1>
        </div>

        {isDemoMode && <div className="demo-controls">
          <strong>Демо-режим</strong>
          <span>Данные сохраняются только в вашем браузере.</span>
          <button type="button" className="button secondary" onClick={restoreDemo} disabled={loading || pending}>Восстановить демоданные</button>
          <a href="https://github.com/Alex725-2/TaskFlow">Исходный код на GitHub</a>
        </div>}

        <section className="metrics" aria-label="Статистика">
          <div className="metric"><span className="metric-icon purple"><Layers3 size={19} /></span><div><span>Всего задач</span><strong>{tasks.length}</strong></div></div>
          <div className="metric"><span className="metric-icon green"><CircleCheck size={19} /></span><div><span>Выполнено</span><strong>{done}</strong></div></div>
          <div className="metric"><span className="metric-icon red"><AlertCircle size={19} /></span><div><span>Просрочено</span><strong>{late}</strong></div></div>
          <div className="metric"><span className="metric-icon blue"><Target size={19} /></span><div><span>Процент выполнения</span><strong>{progress}%</strong></div><progress aria-label="Процент выполнения" value={progress} max={100} /></div>
        </section>

        <section className="workspace" id="board" aria-label="Доска задач">
          <div className="workspace-heading"><h2>Задачи</h2><span>{filtered.length} из {tasks.length}</span></div>
          <div className="filters" role="group" aria-label="Фильтры задач">
            <label className="search"><Search size={18} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="Поиск задач" placeholder="Поиск по задачам" /></label>
            <select ref={statusFilter} aria-label="Фильтр по статусу" value={status} onChange={event => setStatus(event.target.value as Status | '')}>
              <option value="">Все статусы</option>{statusOptions}
            </select>
            <select aria-label="Фильтр по приоритету" value={priority} onChange={event => setPriority(event.target.value as Priority | '')}>
              <option value="">Все приоритеты</option>{priorityOptions}
            </select>
            <label className="checkbox"><input type="checkbox" checked={overdue} onChange={event => setOverdue(event.target.checked)} /> Только просроченные</label>
            <button type="button" className="button reset" onClick={reset} disabled={!filterActive}>Сбросить фильтры</button>
          </div>

          {notice && <div className="feedback" role="status">{notice}</div>}
          {loading && <div className="feedback" role="status">Загрузка задач…</div>}
          {loadError && <div className="feedback error" role="alert">{loadError} <button className="button secondary" onClick={() => void load()}>Повторить</button></div>}
          {!loading && !loadError && !filtered.length && (
            <p className="empty-board">{filterActive ? 'Задачи по заданным фильтрам не найдены.' : 'Доска пуста. Создайте первую задачу.'}</p>
          )}

          <div className="board" aria-busy={loading}>
            {statusKeys.map(key => {
              const items = filtered.filter(task => task.status === key)
              return (
                <section key={key} className={`column ${key}${dropTarget === key ? ' drop-target' : ''}`}
                  aria-label={statuses[key]}
                  onDragOver={event => {
                    if (!drag.current || drag.current.status === key) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    setDropTarget(key)
                  }}
                  onDragLeave={event => {
                    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                      setDropTarget(current => current === key ? null : current)
                    }
                  }}
                  onDrop={event => drop(event, key)}
                >
                  <header className="column-heading"><span className="status-dot" /><h3>{statuses[key]}</h3><span className="count">{items.length}</span></header>
                  {items.map(task => (
                    <article key={task.id} className={`card${dragging === task.id ? ' dragging' : ''}`}
                      draggable={!pending && !loading}
                      onDragStart={event => startDrag(event, task)} onDragEnd={stopDrag}>
                      <div className="card-top">
                        <span className={`badge ${task.priority}`} title="Приоритет">{priorities[task.priority]}</span>
                        {task.status === 'done' && <CheckCheck size={17} className="completed-icon" aria-hidden="true" />}
                      </div>
                      <h4><button className="card-title" onClick={() => openEditor({ task, draft: task })}>{task.title}</button></h4>
                      {task.description && <p className="description">{task.description}</p>}
                      <div className="card-footer">
                        {task.dueDate && <span className={`due${task.isOverdue ? ' late' : ''}`}>
                          <CalendarDays size={15} aria-hidden="true" /><time dateTime={task.dueDate}>{date.format(new Date(task.dueDate))}</time>
                          {task.isOverdue && <span>Просрочено</span>}
                        </span>}
                        <select id={'move-' + task.id} className="move" aria-label={'Изменить статус — ' + task.title} value="" aria-disabled={pending || loading}
                          onChange={event => move(task, event.target.value as Status, event.currentTarget)}>
                          <option value="" disabled>Перенести…</option>
                          {statusOptions.filter(option => option.key !== task.status)}
                        </select>
                      </div>
                    </article>
                  ))}
                  {!items.length && !loading && <p className="empty-column">Нет задач</p>}
                </section>
              )
            })}
          </div>
        </section>
      </main>

      <dialog ref={dialog} aria-labelledby="editor-heading" onCancel={event => {
        event.preventDefault()
        if (!pending) closeEditor()
      }}>
        {editor && (
          <form onSubmit={save} key={editor.deleting ? 'delete' : 'edit'}>
            <div className="dialog-heading">
              <h2 id="editor-heading">{editor.deleting ? 'Удалить задачу?' : editor.task ? 'Детали задачи' : 'Новая задача'}</h2>
              <button type="button" className="icon-button" aria-label="Закрыть" onClick={closeEditor} disabled={pending}><X size={21} /></button>
            </div>
            {editor.deleting ? <p>Задача «{editor.task?.title}» будет удалена.</p> : (
              <>
                <fieldset disabled={pending}>
                  <label>Название<input autoFocus required maxLength={150} value={editor.draft.title} onChange={event => setDraft({ title: event.target.value })} /></label>
                  <label>Описание<textarea rows={4} maxLength={4000} value={editor.draft.description} onChange={event => setDraft({ description: event.target.value })} /></label>
                  <div className="form-grid">
                    <label>Статус<select value={editor.draft.status} onChange={event => setDraft({ status: event.target.value as Status })}>{statusOptions}</select></label>
                    <label>Приоритет<select value={editor.draft.priority} onChange={event => setDraft({ priority: event.target.value as Priority })}>{priorityOptions}</select></label>
                    <label>Срок выполнения<input type="date" value={editor.draft.dueDate || ''} onChange={event => setDraft({ dueDate: event.target.value || null })} /></label>
                  </div>
                </fieldset>
                {editor.task && <details className="metadata"><summary>Сведения о задаче</summary>
                  <dl><dt>Идентификатор</dt><dd>{editor.task.id}</dd><dt>Создана</dt><dd>{timestamp.format(new Date(editor.task.createdAt))}</dd>
                    <dt>Изменена</dt><dd>{timestamp.format(new Date(editor.task.updatedAt))}</dd><dt>Версия</dt><dd>{editor.task.version}</dd></dl>
                </details>}
              </>
            )}
            {editor.error && <p className="feedback error" role="alert">{editor.error}</p>}
            {editor.stale && loadError && <button type="button" className="button secondary" onClick={() => void load()} disabled={loading || pending}>Обновить доску</button>}
            {editor.stale && liveTask && liveTask.version !== editor.task?.version && !loadError && (
              <div className="conflict">
                <p>Актуальная задача — «{liveTask.title}». Статус: {statuses[liveTask.status]}. Приоритет: {priorities[liveTask.priority]}.{liveTask.dueDate ? ' Срок: ' + date.format(new Date(liveTask.dueDate)) + '.' : ''}</p>
                {liveTask.description && <p>{liveTask.description}</p>}
                <button type="button" className="button secondary" disabled={pending || loading} onClick={() => setEditor({
                  ...editor, task: liveTask, stale: false, error: undefined,
                  draft: editor.deleting || !editor.task ? liveTask : rebaseDraft(editor.task, editor.draft, liveTask),
                })}>{editor.deleting ? 'Проверить актуальную версию' : 'Сохранить черновик для повторной попытки'}</button>
              </div>
            )}
            <div className="dialog-actions">
              {editor.task && !editor.deleting && <button type="button" className="button text-danger" onClick={() => setEditor({ ...editor, deleting: true, error: undefined })} disabled={pending || editor.stale}><Trash2 size={16} /> Удалить</button>}
              <button type="button" className="button secondary" onClick={() => editor.deleting ? setEditor({ ...editor, deleting: false, error: editor.stale ? editor.error : undefined }) : closeEditor()} disabled={pending}>Отмена</button>
              <button className={`button ${editor.deleting ? 'danger' : 'primary'}`} type="submit" disabled={pending || loading || editor.stale}>{pending ? 'Подождите…' : editor.deleting ? 'Подтвердить удаление' : 'Сохранить'}</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  )
}
