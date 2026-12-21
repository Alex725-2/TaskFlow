using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace TaskFlow.Api.Data.Migrations;

[DbContext(typeof(TaskFlowDbContext))]
public sealed class TaskFlowDbContextModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder) => InitialMigrationModel.Build(modelBuilder);
}

// This model describes the initial migration and should be kept frozen when the current snapshot changes.
internal static class InitialMigrationModel
{
    public static void Build(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation("ProductVersion", "8.0.34");

        modelBuilder.Entity("TaskFlow.Api.Data.InitializationMarker", marker =>
        {
            marker.Property<string>("Id").HasColumnType("TEXT");
            marker.HasKey("Id");
            marker.ToTable("InitializationMarkers");
        });

        modelBuilder.Entity("TaskFlow.Api.Data.TaskItem", task =>
        {
            task.Property<Guid>("Id").HasColumnType("TEXT");
            task.Property<string>("Title").IsRequired().HasMaxLength(150).HasColumnType("TEXT");
            task.Property<string>("Description").IsRequired().HasMaxLength(4000).HasColumnType("TEXT");
            task.Property<int>("Status").HasColumnType("INTEGER");
            task.Property<int>("Priority").HasColumnType("INTEGER");
            task.Property<DateOnly?>("DueDate").HasColumnType("TEXT");
            task.Property<long>("CreatedAt").HasColumnType("INTEGER");
            task.Property<long>("UpdatedAt").HasColumnType("INTEGER");
            task.Property<Guid>("Version").IsConcurrencyToken().HasColumnType("TEXT");
            task.HasKey("Id");
            task.ToTable("Tasks");
        });
    }
}
