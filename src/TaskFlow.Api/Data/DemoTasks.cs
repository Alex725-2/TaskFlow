using static TaskFlow.Api.Data.TaskPriority;
using static TaskFlow.Api.Data.TaskStatus;

namespace TaskFlow.Api.Data;

internal static class DemoTasks
{
    public static IEnumerable<TaskItem> Create(TimeProvider timeProvider)
    {
        var now = timeProvider.GetUtcNow();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, timeProvider.LocalTimeZone).DateTime);

        (string Title, string Description, TaskStatus Status, TaskPriority Priority, int? DueOffset)[] entries =
        [
            ("Собрать портфолио проектов", "Выбрать три кейса и кратко описать свою роль и результаты.", Planned, High, 7),
            ("Подготовить план на неделю", "Сверить встречи и запланировать время на задачи, требующие сосредоточенности.", Planned, Normal, 2),
            ("Систематизировать заметки", "Разобрать черновики и перенести полезные ссылки в базу знаний.", Planned, Low, null),
            ("Обновить список учебных целей", "Сопоставить цели с ближайшими проектами и выделить две приоритетные темы.", Planned, Normal, 12),
            ("Опубликовать заметку о проекте", "Подобрать иллюстрации и написать краткий обзор технических решений.", Planned, Low, 16),
            ("Согласовать программу воркшопа", "Разослать участникам темы и собрать вопросы к практической части.", InProgress, Critical, -2),
            ("Подготовить демонстрацию прототипа", "Составить короткий сценарий и проверить данные для показа.", InProgress, High, 0),
            ("Сверить расходы за месяц", "Проверить выписки и распределить оплаты по категориям.", InProgress, Normal, 4),
            ("Пройти модуль по доступности", "Прочитать материал и применить примеры навигации с клавиатуры.", InProgress, Low, null),
            ("Отправить смету редактору", "Перепроверить ставки и уточнить объём работ до отправки.", InProgress, High, -4),
            ("Проверить резюме перед отправкой", "Вычитать формулировки и проверить ссылки на завершённые проекты.", InReview, High, 1),
            ("Проверить структуру отчёта", "Сверить диаграммы с исходными измерениями и выровнять подписи.", InReview, Normal, 3),
            ("Вычитать письмо о запуске", "Проверить даты, ссылки и контакты в черновике рассылки.", InReview, Critical, -1),
            ("Сверить материалы для встречи", "Проверить, что повестка и приложения доступны на одном экране.", InReview, Normal, 5),
            ("Подготовить заметки по встрече", "Зафиксировать решения и добавить следующие действия в календарь.", Done, Normal, -5),
            ("Настроить резервное копирование", "Проверить расписание и открыть один файл из резервной копии.", Done, Critical, -6),
            ("Упорядочить файлы проекта", "Перенести завершённые материалы в архив, выделить рабочую папку.", Done, Low, null),
            ("Собрать обратную связь по демо", "Сгруппировать замечания и выделить задачи для следующего обновления.", Done, High, -3)
        ];

        return entries.Select((entry, index) =>
        {
            var createdAt = now.AddDays(-index - 1);
            return new TaskItem
            {
                Id = Guid.NewGuid(),
                Title = entry.Title,
                Description = entry.Description,
                Status = entry.Status,
                Priority = entry.Priority,
                DueDate = entry.DueOffset is int offset ? today.AddDays(offset) : null,
                CreatedAt = createdAt,
                UpdatedAt = entry.Status == TaskStatus.Planned ? createdAt : createdAt.AddHours(2),
                Version = Guid.NewGuid()
            };
        });
    }
}
