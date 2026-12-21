# Архитектура TaskFlow

React-клиент обращается по относительному пути /api. Vite на 127.0.0.1:5173 проксирует запросы к ASP.NET Core API на 127.0.0.1:5080. Swagger доступен по /swagger. SQLite хранит данные локально. Интеграционные тесты используют WebApplicationFactory и отдельные файлы базы.

| Область | Владелец |
|---|---|
| src/TaskFlow.Api/Data/** | Database Engineer |
| Остальные файлы src/TaskFlow.Api/** | Backend Developer |
| frontend/** при реализации | Frontend Developer |
| tests/TaskFlow.Api.Tests/** и клиентские тесты на этапе QA | QA Engineer |
| TaskFlow.sln, global.json, межпроектная интеграция | Team Lead |

## Граница данных

Все типы находятся в пространстве имён TaskFlow.Api.Data.

- Публичные перечисления TaskStatus (Planned, InProgress, InReview, Done) и TaskPriority (Low, Normal, High, Critical).
- Публичный sealed TaskItem с изменяемыми свойствами Guid Id, string Title, string Description, TaskStatus Status, TaskPriority Priority, DateOnly? DueDate, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, Guid Version.
- Публичный sealed TaskFlowDbContext(DbContextOptions<TaskFlowDbContext> options) с DbSet<TaskItem> Tasks.
- Публичный static DatabaseInitializer.InitializeAsync(TaskFlowDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken = default).
- Backend регистрирует TimeProvider.System и EF SQLite, читает ConnectionStrings:TaskFlow и вызывает инициализатор до приёма запросов. Штатный файл расположен в каталоге API, тесты переопределяют строку подключения.

SQLite хранит Version как прикладной токен EF IsConcurrencyToken(). Backend сверяет версию запроса с прочитанной, а EF проверяет исходную версию в UPDATE или DELETE. Каждое успешное редактирование и перемещение, включая повторную отправку тех же полей с актуальной версией, записывает новый Guid и обновляет UpdatedAt. Гонка после чтения приводит к DbUpdateConcurrencyException и ответу 409. Отсутствие при первоначальном чтении даёт 404.

Срок — календарная дата в локальной зоне сервера, вычисляемая через TimeProvider.GetLocalNow(). Даты создания и изменения выдаются в UTC. Признак isOverdue истинен только при сроке до сегодняшнего дня и статусе, отличном от Done. Одна загрузка списка использует одно значение «сегодня».

Миграция создаёт таблицы задач и маркеров инициализации. При первом запуске постоянный маркер и 15–20 задач сохраняются атомарно. Если задачи уже есть, инициализация сохраняет их и ставит маркер. При наличии маркера новый набор не добавляется даже в пустую таблицу. Поддерживаемый режим запуска — один локальный процесс API.

Клиент фильтрует один снимок списка и рассчитывает статистику по всему массиву. После 409 или 404 при изменении клиент сообщает о результате и перечитывает список. Повторное изменение требует действия пользователя. После полуночи новая загрузка пересчитывает просрочку.
