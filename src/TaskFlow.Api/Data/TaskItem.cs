namespace TaskFlow.Api.Data;

public enum TaskStatus
{
    Planned,
    InProgress,
    InReview,
    Done
}

public enum TaskPriority
{
    Low,
    Normal,
    High,
    Critical
}

public sealed class TaskItem
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public TaskStatus Status { get; set; }
    public TaskPriority Priority { get; set; }
    public DateOnly? DueDate { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid Version { get; set; }
}
