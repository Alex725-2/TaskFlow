using Microsoft.EntityFrameworkCore;

namespace TaskFlow.Api.Data;

public sealed class TaskFlowDbContext(DbContextOptions<TaskFlowDbContext> options) : DbContext(options)
{
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    internal DbSet<InitializationMarker> InitializationMarkers => Set<InitializationMarker>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var task = modelBuilder.Entity<TaskItem>();
        task.ToTable("Tasks");
        task.HasKey(item => item.Id);
        task.Property(item => item.Id).ValueGeneratedNever();
        task.Property(item => item.Title).HasMaxLength(150).IsRequired();
        task.Property(item => item.Description).HasMaxLength(4000).IsRequired();
        // UTC ticks preserve chronological ordering in SQLite and round-trip to UTC.
        task.Property(item => item.CreatedAt)
            .HasConversion(value => value.UtcTicks, value => new DateTimeOffset(value, TimeSpan.Zero));
        task.Property(item => item.UpdatedAt)
            .HasConversion(value => value.UtcTicks, value => new DateTimeOffset(value, TimeSpan.Zero));
        task.Property(item => item.Version).IsConcurrencyToken();

        var marker = modelBuilder.Entity<InitializationMarker>();
        marker.ToTable("InitializationMarkers");
        marker.HasKey(item => item.Id);
        marker.Property(item => item.Id).ValueGeneratedNever();
    }
}

internal sealed class InitializationMarker
{
    public string Id { get; set; } = string.Empty;
}
