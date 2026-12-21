# Быстрый старт в Visual Studio 2022

## API Mode

Нужны Visual Studio 2022 с рабочей нагрузкой «ASP.NET и разработка веб-приложений», .NET SDK 8, Node.js 22 LTS (от 22.12) с npm и браузер.

1. В Visual Studio выберите **Файл → Открыть → Проект или решение** и откройте `TaskFlow.sln`.
2. В обозревателе решений щёлкните правой кнопкой по `src → TaskFlow.Api` и выберите **Назначить запускаемым проектом**.
3. В списке рядом с кнопкой запуска выберите профиль **TaskFlow.Api** с запуском проекта. Если локальный профиль ещё не создан, откройте свойства проекта → **Отладка → Открыть пользовательский интерфейс профилей запуска отладки** и добавьте профиль типа «Проект» с URL `http://127.0.0.1:5080`. Профили Visual Studio хранятся локально в `src/TaskFlow.Api/Properties/launchSettings.json`.
4. Нажмите **F5**. В журнале Backend проверьте `Now listening on: http://127.0.0.1:5080`. Frontend проксирует запросы именно на этот адрес.
5. Откройте **Вид → Терминал**, выберите **PowerShell**. Команды ниже выполняйте из папки с `TaskFlow.sln`.

Первый запуск и запуск после изменения lock-файла:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Последующие запуски:

```powershell
npm.cmd --prefix frontend run dev
```

- Frontend — [http://127.0.0.1:5173/](http://127.0.0.1:5173/)
- Swagger — [http://127.0.0.1:5080/swagger/](http://127.0.0.1:5080/swagger/)
- Список задач — [http://127.0.0.1:5080/api/tasks](http://127.0.0.1:5080/api/tasks)

```powershell
Invoke-RestMethod -Method Get -Uri 'http://127.0.0.1:5080/api/tasks'
```

Чтобы остановить Frontend, нажмите **Ctrl+C** в его терминале. Чтобы остановить Backend, нажмите **Shift+F5** в Visual Studio.

## Demo Mode

Откройте [демо на GitHub Pages](https://alex725-2.github.io/TaskFlow/) или запустите его локально. Для локального демо нужны Node.js с npm и браузер. Команды выполняются из корня проекта.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev -- --mode demo
```

Откройте [http://127.0.0.1:5173/TaskFlow/](http://127.0.0.1:5173/TaskFlow/). Для проверки production-сборки выполните:

```powershell
npm.cmd --prefix frontend run build:demo
npm.cmd --prefix frontend run preview -- --mode demo
```

Откройте [http://127.0.0.1:4173/TaskFlow/](http://127.0.0.1:4173/TaskFlow/). Данные сохраняются отдельно для каждого профиля браузера и адреса. Кнопка «Восстановить демоданные» после подтверждения заменяет текущую доску стартовым набором.

## SQLite

Штатный файл — `src/TaskFlow.Api/taskflow.db`. Его полный путь из корня можно получить командой `(Resolve-Path .\src\TaskFlow.Api\taskflow.db).Path` после запуска Backend. `Program.cs` соединяет каталог содержимого API (`ContentRootPath`) и имя `taskflow.db`. Настройка `ConnectionStrings:TaskFlow` переопределяет этот путь. Её можно задать в локальном `src/TaskFlow.Api/appsettings.Development.json` для окружения Development или переменной `ConnectionStrings__TaskFlow` в профиле. Убедитесь, что локальная конфигурация с данными подключения остаётся вне коммита. Для относительного `Data Source` SQLite использует рабочий каталог процесса.

На старте API применяет миграции EF Core. Инициализатор сохраняет 18 демозадач и постоянный маркер в одной транзакции. Повторный запуск сохраняет пользовательские изменения и удалённые задачи остаются удалёнными.

Для просмотра откройте файл в клиенте SQLite, например DB Browser for SQLite, и выберите таблицу `Tasks` на вкладке просмотра данных. Если установлена SQLite CLI, выполните из корня проекта запрос в режиме чтения:

```powershell
sqlite3 -readonly .\src\TaskFlow.Api\taskflow.db "SELECT Title, Status FROM Tasks LIMIT 10;"
```

## Тесты

В Visual Studio откройте **Тест → Обозреватель тестов** и выберите **Запустить все тесты** для xUnit. Из PowerShell в корне решения:

```powershell
dotnet test TaskFlow.sln -c Release
npm.cmd --prefix frontend test
```

Для Vitest сначала установите зависимости через `npm.cmd --prefix frontend ci`, если это ещё не сделано. Тесты API создают собственные временные SQLite-базы.

## Диагностика

| Симптом | Что проверить |
|---|---|
| Проект не загружается или не восстанавливает пакеты | Выполните `dotnet --list-sdks` и `dotnet restore TaskFlow.sln`. Проверьте SDK 8, рабочую нагрузку Visual Studio и сообщения NuGet. |
| Доска открывается с ошибкой загрузки | Выполните GET из примера выше. Сверьте адрес в журнале API и URL профиля запуска с портом 5080. |
| Порт 5080 или 5173 занят | Выполните `Get-NetTCPConnection -LocalPort 5080,5173 -State Listen` и проверьте `OwningProcess`. Остановите свой предыдущий экземпляр. |
| npm не запускается или не находит зависимости | Проверьте `node --version` и `npm.cmd --version`, затем запустите `npm.cmd --prefix frontend ci` из корня решения. |
| SQLite недоступен или выбран другой файл | Проверьте журнал API, `ConnectionStrings:TaskFlow` и наличие прав на запись в целевой каталог. После устранения причины перезапустите API. |

## Навигация по исходному коду

| Область | Файл | Назначение |
|---|---|---|
| Backend | `src/TaskFlow.Api/Program.cs` | Настройка API, Swagger, SQLite и инициализация при старте |
| Backend | `src/TaskFlow.Api/TasksController.cs` | CRUD, смена статуса, ответы при конфликте версий |
| Backend | `src/TaskFlow.Api/TaskContracts.cs` | Форматы запросов и ответов API |
| Backend | `src/TaskFlow.Api/appsettings.json` | Штатный адрес прослушивания и логирование |
| Frontend | `frontend/src/App.tsx` | Доска, фильтры, статистика и форма задачи |
| Frontend | `frontend/src/tasks.ts` | Типы задач и клиент HTTP API |
| Frontend | `frontend/src/taskRepository.ts` | Общий интерфейс доступа к задачам и выбор режима |
| Frontend | `frontend/src/localStorageTaskRepository.ts` | Хранение задач демо в браузере |
| Frontend | `frontend/src/styles.css` | Внешний вид и адаптивность |
| Frontend | `frontend/vite.config.ts` | Локальный сервер, прокси и настройка Vitest |
| Database | `src/TaskFlow.Api/Data/TaskFlowDbContext.cs` | Отображение модели на SQLite и настройка токена версии |
| Database | `src/TaskFlow.Api/Data/DatabaseInitializer.cs` | Применение миграций и однократное заполнение |
| Database | `src/TaskFlow.Api/Data/DemoTasks.cs` | Данные для первого запуска |
| Database | `src/TaskFlow.Api/Data/Migrations/Initial.cs` | Начальная схема SQLite |
| Tests | `tests/TaskFlow.Api.Tests/TasksTests.cs` | Интеграционные тесты HTTP API на SQLite |
| Tests | `frontend/src/App.test.tsx` | Компонентные тесты React |
