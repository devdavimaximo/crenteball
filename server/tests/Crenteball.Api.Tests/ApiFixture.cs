using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;

namespace Crenteball.Api.Tests;

/// <summary>The real API on a real PostgreSQL: concurrency is the point, and fakes do not race.</summary>
public sealed class ApiFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:18-alpine").Build();

    public WebApplicationFactory<Program> App { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        await database.StartAsync();
        App = Start(credentialsPerMinute: 10_000);
        _ = App.Server;
    }

    public async Task DisposeAsync()
    {
        await App.DisposeAsync();
        await database.DisposeAsync();
    }

    public WebApplicationFactory<Program> Start(int credentialsPerMinute) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Testing");
            host.UseSetting("ConnectionStrings:Crenteball", database.GetConnectionString());
            host.UseSetting("Database:MigrateOnStartup", "true");
            host.UseSetting("RateLimits:CredentialsPerMinute", $"{credentialsPerMinute}");
            host.UseSetting("RateLimits:SavesPerMinute", "10000");
        });

    /// <summary>A new account, already signed in.</summary>
    public async Task<(HttpClient Client, string Email)> SignUpAsync()
    {
        var client = App.CreateClient();
        var email = $"{Guid.NewGuid():N}@example.com";
        var response = await client.PostAsJsonAsync("/accounts", new { email, password = Password });
        response.EnsureSuccessStatusCode();
        await UseTokenOfAsync(client, response);
        return (client, email);
    }

    public const string Password = "uma senha qualquer";

    public static async Task UseTokenOfAsync(HttpClient client, HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.GetProperty("token").GetString());
    }
}

internal static class SaveRequests
{
    public static string Envelope(int seed) =>
        $$$"""{ "schemaVersion": 3, "savedAt": "2026-07-21T10:00:00.000Z", "state": { "seed": {{{seed}}} } }""";

    /// <param name="basedOn">Zero to create, a revision to replace, null to send no precondition.</param>
    public static Task<HttpResponseMessage> PutSaveAsync(this HttpClient client, string slot, string content, int? basedOn) =>
        client.SendSaveAsync(HttpMethod.Put, slot, content, basedOn);

    public static Task<HttpResponseMessage> DeleteSaveAsync(this HttpClient client, string slot, int? basedOn) =>
        client.SendSaveAsync(HttpMethod.Delete, slot, null, basedOn);

    public static async Task<string?> CodeAsync(this HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();

    private static async Task<HttpResponseMessage> SendSaveAsync(
        this HttpClient client, HttpMethod method, string slot, string? content, int? basedOn)
    {
        using var request = new HttpRequestMessage(method, $"/saves/{slot}");
        if (content is not null) request.Content = new StringContent(content, Encoding.UTF8, "application/json");
        if (basedOn == 0) request.Headers.TryAddWithoutValidation("If-None-Match", "*");
        if (basedOn > 0) request.Headers.TryAddWithoutValidation("If-Match", $"\"{basedOn}\"");
        return await client.SendAsync(request);
    }
}
