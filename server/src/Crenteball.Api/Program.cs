using Crenteball.Api;
using Crenteball.Application.Accounts;
using Crenteball.Application.Saves;
using Crenteball.Domain.Saves;
using Crenteball.Infrastructure;
using Crenteball.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Crenteball")
    ?? throw new InvalidOperationException("ConnectionStrings:Crenteball is not configured.");

// A little over the save limit, so a save just past it gets the game's own error code.
builder.WebHost.ConfigureKestrel(kestrel => kestrel.Limits.MaxRequestBodySize = SaveEnvelope.MaxBytes + 64 * 1024);

builder.Services.AddInfrastructure(connectionString);
builder.Services.AddScoped<RegisterAccountHandler>();
builder.Services.AddScoped<SignInHandler>();
builder.Services.AddScoped<SignOutHandler>();
builder.Services.AddScoped<AuthenticateSessionHandler>();
builder.Services.AddScoped<DeleteAccountHandler>();
builder.Services.AddScoped<PutSaveHandler>();
builder.Services.AddScoped<GetSaveHandler>();
builder.Services.AddScoped<ListSavesHandler>();
builder.Services.AddScoped<DeleteSaveHandler>();

builder.Services.AddProblemDetails();
// Development throws on a bad body by default; the game should meet the same API everywhere.
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);
builder.Services.AddRateLimits(builder.Configuration);
builder.Services.AddHealthChecks().AddDbContextCheck<CrenteballDbContext>();
builder.Services.AddAuthorization();
builder.Services.AddAuthentication(SessionAuthentication.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthentication>(SessionAuthentication.SchemeName, null);
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [])
    .WithMethods("GET", "PUT", "POST", "DELETE")
    .WithHeaders(HeaderNames.Authorization, HeaderNames.ContentType, HeaderNames.IfMatch, HeaderNames.IfNoneMatch)
    .WithExposedHeaders(HeaderNames.ETag)));

var app = builder.Build();

if (app.Configuration.GetValue("Database:MigrateOnStartup", false))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<CrenteballDbContext>().Database.MigrateAsync();
}

app.UseExceptionHandler(new ExceptionHandlerOptions
{
    // Kestrel reports an oversized or broken request by throwing; that is the client's fault, not a 500.
    StatusCodeSelector = error => error is BadHttpRequestException bad ? bad.StatusCode : StatusCodes.Status500InternalServerError,
    SuppressDiagnosticsCallback = context => context.Exception is BadHttpRequestException,
});
app.UseStatusCodePages();
app.Use((http, next) =>
{
    // Tokens and careers pass through here; nothing in between should keep a copy.
    http.Response.Headers.CacheControl = "no-store";
    http.Response.Headers.XContentTypeOptions = "nosniff";
    return next(http);
});
app.UseCors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapAccounts();
app.MapSaves();

await app.RunAsync();
