using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Api;
using TaskFlow.Api.Data;
using BoardStatus = TaskFlow.Api.Data.TaskStatus;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddControllers().AddJsonOptions(options =>
{
    options.JsonSerializerOptions.Converters.Add(new TaskEnumConverter<BoardStatus>());
    options.JsonSerializerOptions.Converters.Add(new TaskEnumConverter<TaskPriority>());
});
builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddDbContext<TaskFlowDbContext>((services, options) =>
{
    var environment = services.GetRequiredService<IWebHostEnvironment>();
    var configuration = services.GetRequiredService<IConfiguration>();
    var connectionString = configuration.GetConnectionString("TaskFlow") ??
        new SqliteConnectionStringBuilder
        {
            DataSource = Path.Combine(environment.ContentRootPath, "taskflow.db")
        }.ToString();
    options.UseSqlite(connectionString);
});

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSwagger();
app.UseSwaggerUI();
app.MapControllers();

await using (var scope = app.Services.CreateAsyncScope())
{
    await DatabaseInitializer.InitializeAsync(
        scope.ServiceProvider.GetRequiredService<TaskFlowDbContext>(),
        scope.ServiceProvider.GetRequiredService<TimeProvider>());
}

await app.RunAsync();

public partial class Program { }
