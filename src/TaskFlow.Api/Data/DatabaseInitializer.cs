using Microsoft.EntityFrameworkCore;

namespace TaskFlow.Api.Data;

public static class DatabaseInitializer
{
    private const string DemoSeedMarker = "demo-data";

    public static async Task InitializeAsync(
        TaskFlowDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken = default)
    {
        await db.Database.MigrateAsync(cancellationToken);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (!await db.InitializationMarkers.AnyAsync(marker => marker.Id == DemoSeedMarker, cancellationToken))
        {
            if (!await db.Tasks.AnyAsync(cancellationToken))
            {
                db.Tasks.AddRange(DemoTasks.Create(timeProvider));
            }

            db.InitializationMarkers.Add(new InitializationMarker { Id = DemoSeedMarker });
            await db.SaveChangesAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
    }
}
