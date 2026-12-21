using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace TaskFlow.Api.Tests;

public sealed class TasksTests : IDisposable
{
    private const string Tasks = "/api/tasks";
    private readonly string database = Path.Combine(Path.GetTempPath(), $"taskflow-{Guid.NewGuid():N}.sqlite");

    private WebApplicationFactory<Program> CreateHost() => new WebApplicationFactory<Program>()
        .WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:TaskFlow", $"Data Source={database};Pooling=False");
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FixedTime()));
        });

    private static object Fields(string title = " Test task ", object? status = null, string? dueDate = "2026-03-19", Guid? version = null) =>
        new { title, description = "Details", status = status ?? "planned", priority = "high", dueDate, version };

    private static async Task<JsonElement> Create(HttpClient client)
    {
        using var response = await client.PostAsJsonAsync(Tasks, Fields());
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task CrudAndStatusRoundTrip()
    {
        using var host = CreateHost();
        using var client = host.CreateClient();
        using var created = await client.PostAsJsonAsync(Tasks, Fields());
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.NotNull(created.Headers.Location);
        var task = await created.Content.ReadFromJsonAsync<JsonElement>();
        var path = $"{Tasks}/{task.GetProperty("id").GetGuid()}";
        Assert.EndsWith(path, created.Headers.Location.ToString());
        Assert.Equal("Test task", task.GetProperty("title").GetString());
        Assert.True(task.GetProperty("isOverdue").GetBoolean());

        using var edited = await client.PutAsJsonAsync(path, Fields("Changed", version: task.GetProperty("version").GetGuid()));
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        var changed = await edited.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(task.GetProperty("createdAt").GetDateTimeOffset(), changed.GetProperty("createdAt").GetDateTimeOffset());
        Assert.NotEqual(task.GetProperty("version").GetGuid(), changed.GetProperty("version").GetGuid());

        using var moved = await client.PatchAsJsonAsync(path + "/status", new { status = "done", version = changed.GetProperty("version").GetGuid() });
        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
        var done = await client.GetFromJsonAsync<JsonElement>(path);
        Assert.Equal("Changed", done.GetProperty("title").GetString());
        Assert.Equal("done", done.GetProperty("status").GetString());
        Assert.False(done.GetProperty("isOverdue").GetBoolean());
        using var deleted = await client.DeleteAsync($"{path}?version={done.GetProperty("version").GetGuid()}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        using var missing = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Theory]
    [InlineData(" ", "planned")]
    [InlineData("Title", "0")]
    [InlineData("Title", 0)]
    public async Task RejectsInvalidInput(string title, object status)
    {
        using var host = CreateHost();
        using var client = host.CreateClient();
        using var response = await client.PostAsJsonAsync(Tasks, Fields(title, status));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True((await response.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("errors", out _));
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("2026-03-19", true)]
    [InlineData("2026-03-20", false)]
    [InlineData("2026-03-21", false)]
    public async Task OverdueUsesCalendarBoundary(string? dueDate, bool overdue)
    {
        using var host = CreateHost();
        using var client = host.CreateClient();
        using var response = await client.PostAsJsonAsync(Tasks, Fields(dueDate: dueDate));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(overdue, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("isOverdue").GetBoolean());
    }

    [Fact]
    public async Task StaleMutationsNeverOverwriteOrDeleteCurrentVersion()
    {
        using var host = CreateHost();
        using var client = host.CreateClient();
        var task = await Create(client);
        var path = $"{Tasks}/{task.GetProperty("id").GetGuid()}";
        var version = task.GetProperty("version").GetGuid();
        using var accepted = await client.PutAsJsonAsync(path, Fields("Accepted", version: version));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);

        using var staleEdit = await client.PutAsJsonAsync(path, Fields("Stale", version: version));
        using var staleMove = await client.PatchAsJsonAsync(path + "/status", new { status = "done", version });
        using var staleDelete = await client.DeleteAsync($"{path}?version={version}");
        foreach (var response in new[] { staleEdit, staleMove, staleDelete })
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal("version_conflict", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        }

        var current = await client.GetFromJsonAsync<JsonElement>(path);
        Assert.Equal("Accepted", current.GetProperty("title").GetString());
        Assert.Equal("planned", current.GetProperty("status").GetString());
    }

    [Fact]
    public async Task ConcurrentMovesAcceptExactlyOneVersion()
    {
        using var host = CreateHost();
        using var first = host.CreateClient();
        using var second = host.CreateClient();
        var task = await Create(first);
        var path = $"{Tasks}/{task.GetProperty("id").GetGuid()}";
        var version = task.GetProperty("version").GetGuid();
        var responses = await Task.WhenAll(
            first.PatchAsJsonAsync(path + "/status", new { status = "done", version }),
            second.PatchAsJsonAsync(path + "/status", new { status = "inReview", version }));
        using var accepted = Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
        using var conflict = Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict);
        var outcome = await accepted.Content.ReadFromJsonAsync<JsonElement>();
        var stored = await first.GetFromJsonAsync<JsonElement>(path);
        Assert.Equal(outcome.GetProperty("status").GetString(), stored.GetProperty("status").GetString());
        Assert.Equal(outcome.GetProperty("version").GetGuid(), stored.GetProperty("version").GetGuid());
    }

    [Fact]
    public async Task SeedDoesNotReturnAfterEmptyingAndRestart()
    {
        using (var host = CreateHost())
        using (var client = host.CreateClient())
        {
            var tasks = await client.GetFromJsonAsync<JsonElement[]>(Tasks);
            Assert.NotNull(tasks);
            Assert.InRange(tasks.Length, 15, 20);
            Assert.Equal(4, tasks.Select(task => task.GetProperty("status").GetString()).Distinct().Count());
            foreach (var task in tasks)
            {
                using var delete = await client.DeleteAsync($"{Tasks}/{task.GetProperty("id").GetGuid()}?version={task.GetProperty("version").GetGuid()}");
                Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
            }
        }

        using var restarted = CreateHost();
        using var freshClient = restarted.CreateClient();
        Assert.Empty((await freshClient.GetFromJsonAsync<JsonElement[]>(Tasks))!);
    }

    [Fact]
    public async Task MutationsOfDeletedTaskReportMissing()
    {
        using var host = CreateHost();
        using var first = host.CreateClient();
        using var second = host.CreateClient();
        var task = await Create(first);
        var path = $"{Tasks}/{task.GetProperty("id").GetGuid()}";
        var version = task.GetProperty("version").GetGuid();

        using var deleted = await first.DeleteAsync($"{path}?version={version}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        using var update = await second.PutAsJsonAsync(path, Fields("Changed", version: version));
        using var move = await second.PatchAsJsonAsync(path + "/status", new { status = "done", version });
        using var delete = await second.DeleteAsync($"{path}?version={version}");
        Assert.All(new[] { update, move, delete }, response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
    }

    public void Dispose()
    {
        File.Delete(database);
        File.Delete(database + "-shm");
        File.Delete(database + "-wal");
    }

    private sealed class FixedTime : TimeProvider
    {
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
        public override DateTimeOffset GetUtcNow() => new(2026, 3, 20, 12, 0, 0, TimeSpan.Zero);
    }
}
