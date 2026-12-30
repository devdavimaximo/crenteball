using System.Net;
using System.Net.Http.Json;

namespace Crenteball.Api.Tests;

public class AccountTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task Signs_in_whatever_the_case_of_the_address()
    {
        var (_, email) = await api.SignUpAsync();
        var client = api.App.CreateClient();
        var response = await client.PostAsJsonAsync("/sessions", new { email = email.ToUpperInvariant(), password = ApiFixture.Password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        await ApiFixture.UseTokenOfAsync(client, response);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/saves")).StatusCode);
    }

    [Fact]
    public async Task A_wrong_password_and_an_unknown_address_look_the_same()
    {
        var (client, email) = await api.SignUpAsync();
        var wrong = await client.PostAsJsonAsync("/sessions", new { email, password = "outra senha" });
        var unknown = await client.PostAsJsonAsync("/sessions", new { email = "ninguem@example.com", password = "outra senha" });

        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(await wrong.CodeAsync(), await unknown.CodeAsync());
    }

    [Theory]
    [InlineData("not an address", "uma senha qualquer", "account.invalid-email")]
    [InlineData("curta@example.com", "1234567", "account.invalid-password")]
    [InlineData("nula@example.com", null, "account.invalid-password")]
    public async Task Refuses_a_bad_registration(string email, string? password, string code)
    {
        var response = await api.App.CreateClient().PostAsJsonAsync("/accounts", new { email, password });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(code, await response.CodeAsync());
    }

    [Fact]
    public async Task One_address_opens_one_account_even_in_a_race()
    {
        var client = api.App.CreateClient();
        var body = new { email = $"{Guid.NewGuid():N}@example.com", password = ApiFixture.Password };
        var responses = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => client.PostAsJsonAsync("/accounts", body)));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Equal(7, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Signing_out_kills_the_token()
    {
        var (client, _) = await api.SignUpAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/sessions/current")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/saves")).StatusCode);
    }

    [Fact]
    public async Task Deleting_the_account_asks_for_the_password_and_takes_everything()
    {
        var (client, email) = await api.SignUpAsync();
        await client.PutSaveAsync("auto", SaveRequests.Envelope(1), basedOn: 0);

        var refused = await client.PostAsJsonAsync("/accounts/current/deletion", new { password = "outra senha" });
        Assert.Equal(HttpStatusCode.Unauthorized, refused.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/saves/auto")).StatusCode);

        var deleted = await client.PostAsJsonAsync("/accounts/current/deletion", new { password = ApiFixture.Password });
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/saves/auto")).StatusCode);

        // The address is free again, and the new account starts empty.
        var again = await client.PostAsJsonAsync("/accounts", new { email, password = ApiFixture.Password });
        await ApiFixture.UseTokenOfAsync(client, again);
        Assert.Equal("[]", await client.GetStringAsync("/saves"));
    }

    [Fact]
    public async Task Guessing_passwords_is_slowed_down()
    {
        await using var strict = api.Start(credentialsPerMinute: 3);
        var client = strict.CreateClient();
        var codes = new List<HttpStatusCode>();
        for (var i = 0; i < 4; i++)
            codes.Add((await client.PostAsJsonAsync("/sessions", new { email = "alvo@example.com", password = $"tentativa {i}" })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, codes[2]);
        Assert.Equal(HttpStatusCode.TooManyRequests, codes[3]);
    }

    [Fact]
    public async Task Reports_its_health() =>
        Assert.Equal("Healthy", await api.App.CreateClient().GetStringAsync("/health"));
}
