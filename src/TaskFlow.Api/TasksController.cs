using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Api.Data;

namespace TaskFlow.Api;

[ApiController]
[Route("api/tasks")]
[ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
public sealed class TasksController(TaskFlowDbContext db, TimeProvider timeProvider) : ControllerBase
{
    private DateOnly Today => DateOnly.FromDateTime(timeProvider.GetLocalNow().DateTime);

    [HttpGet]
    public async Task<ActionResult<TaskResponse[]>> GetAll(CancellationToken cancellationToken)
    {
        var items = await db.Tasks.AsNoTracking().ToListAsync(cancellationToken);
        var today = Today;
        return items.OrderByDescending(item => item.CreatedAt)
            .ThenBy(item => item.Id)
            .Select(item => TaskResponse.FromItem(item, today))
            .ToArray();
    }

    [HttpGet("{id}")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskResponse>> GetById(Guid id, CancellationToken cancellationToken)
    {
        var item = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(
            task => task.Id == id, cancellationToken);
        return item is null ? MissingTask() : TaskResponse.FromItem(item, Today);
    }

    [HttpPost]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status201Created)]
    public async Task<ActionResult<TaskResponse>> Create(
        TaskFields request, CancellationToken cancellationToken)
    {
        if (!ValidateTitle(request.Title))
        {
            return ValidationProblem(ModelState);
        }

        var now = timeProvider.GetUtcNow();
        var item = new TaskItem
        {
            Id = Guid.NewGuid(),
            CreatedAt = now,
            UpdatedAt = now,
            Version = Guid.NewGuid()
        };
        ApplyFields(item, request);
        db.Tasks.Add(item);
        await db.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = item.Id }, TaskResponse.FromItem(item, Today));
    }

    [HttpPut("{id}")]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public Task<IActionResult> Update(
        Guid id, UpdateTaskRequest request, CancellationToken cancellationToken)
    {
        if (!ValidateTitle(request.Title))
        {
            return Task.FromResult<IActionResult>(ValidationProblem(ModelState));
        }

        return MutateAsync(id, request.Version, item => ApplyFields(item, request), cancellationToken);
    }

    [HttpPatch("{id}/status")]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public Task<IActionResult> Move(
        Guid id, MoveTaskRequest request, CancellationToken cancellationToken) =>
        MutateAsync(id, request.Version, item => item.Status = request.Status!.Value, cancellationToken);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public Task<IActionResult> Delete(Guid id, [FromQuery] Guid? version, CancellationToken cancellationToken) =>
        MutateAsync(id, version, null, cancellationToken);

    private async Task<IActionResult> MutateAsync(
        Guid id, Guid? version, Action<TaskItem>? update, CancellationToken cancellationToken)
    {
        if (version is null || version == Guid.Empty)
        {
            ModelState.AddModelError("version", "Укажите непустую версию задачи.");
            return ValidationProblem(ModelState);
        }

        var item = await db.Tasks.SingleOrDefaultAsync(task => task.Id == id, cancellationToken);
        if (item is null)
        {
            return MissingTask();
        }

        if (item.Version != version)
        {
            return VersionConflict();
        }

        if (update is null)
        {
            db.Tasks.Remove(item);
        }
        else
        {
            update(item);
            item.UpdatedAt = timeProvider.GetUtcNow();
            item.Version = Guid.NewGuid();
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return VersionConflict();
        }

        return update is null ? NoContent() : Ok(TaskResponse.FromItem(item, Today));
    }

    private bool ValidateTitle(string? title)
    {
        if (title?.Trim().Length is >= 1 and <= 150)
        {
            return true;
        }

        ModelState.AddModelError("title", "Название должно содержать от 1 до 150 символов.");
        return false;
    }

    private static void ApplyFields(TaskItem item, TaskFields fields)
    {
        item.Title = fields.Title!.Trim();
        item.Description = fields.Description ?? string.Empty;
        item.Status = fields.Status!.Value;
        item.Priority = fields.Priority!.Value;
        item.DueDate = fields.DueDate;
    }

    private ObjectResult MissingTask() =>
        Problem(statusCode: StatusCodes.Status404NotFound, title: "Задача не найдена.");

    private ObjectResult VersionConflict()
    {
        var result = Problem(
            statusCode: StatusCodes.Status409Conflict,
            title: "Задача уже была изменена. Обновите данные и повторите действие.");
        if (result.Value is ProblemDetails details)
        {
            details.Extensions["code"] = "version_conflict";
        }

        return result;
    }
}
