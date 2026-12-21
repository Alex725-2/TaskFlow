using System.ComponentModel.DataAnnotations;
using TaskFlow.Api.Data;
using TaskStatus = TaskFlow.Api.Data.TaskStatus;

namespace TaskFlow.Api;

public record TaskFields
{
    [Required]
    public string? Title { get; init; }

    [MaxLength(4000)]
    public string? Description { get; init; }

    [Required]
    public TaskStatus? Status { get; init; }

    [Required]
    public TaskPriority? Priority { get; init; }

    public DateOnly? DueDate { get; init; }
}

public sealed record UpdateTaskRequest : TaskFields
{
    [Required]
    public Guid? Version { get; init; }
}

public sealed record MoveTaskRequest
{
    [Required]
    public TaskStatus? Status { get; init; }

    [Required]
    public Guid? Version { get; init; }
}

public sealed record TaskResponse(
    Guid Id,
    string Title,
    string Description,
    TaskStatus Status,
    TaskPriority Priority,
    DateOnly? DueDate,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    Guid Version,
    bool IsOverdue)
{
    internal static TaskResponse FromItem(TaskItem item, DateOnly today) => new(
        item.Id,
        item.Title,
        item.Description,
        item.Status,
        item.Priority,
        item.DueDate,
        item.CreatedAt.ToUniversalTime(),
        item.UpdatedAt.ToUniversalTime(),
        item.Version,
        item.Status != TaskStatus.Done && item.DueDate < today);
}
