using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Crenteball.Domain.Saves;

namespace Crenteball.Api.Tests;

public class SaveTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task Gives_back_exactly_what_was_sent()
    {
        var (client, _) = await api.SignUpAsync();
        var created = await client.PutSaveAsync("auto", SaveRequests.Envelope(7), basedOn: 0);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal("\"1\"", created.Headers.ETag!.Tag);

        var loaded = await client.GetAsync("/saves/auto");
        Assert.Equal("\"1\"", loaded.Headers.ETag!.Tag);
        Assert.True(loaded.Headers.CacheControl!.NoStore);
        Assert.Equal(SaveRequests.Envelope(7), await loaded.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task An_outdated_device_gets_a_conflict_and_what_the_cloud_holds()
    {
        var (client, _) = await api.SignUpAsync();
        await client.PutSaveAsync("auto", SaveRequests.Envelope(1), basedOn: 0);
        Assert.Equal(HttpStatusCode.OK, (await client.PutSaveAsync("auto", SaveRequests.Envelope(2), basedOn: 1)).StatusCode);

        foreach (var stale in new[] { 0, 1, 9 })
        {
            var refused = await client.PutSaveAsync("auto", SaveRequests.Envelope(3), stale);
            Assert.Equal(HttpStatusCode.PreconditionFailed, refused.StatusCode);
            var problem = await refused.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("save.conflict", problem.GetProperty("code").GetString());
            Assert.Equal(2, problem.GetProperty("current").GetProperty("revision").GetInt32());
        }
        Assert.Equal(SaveRequests.Envelope(2), await client.GetStringAsync("/saves/auto"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public async Task Only_one_of_many_simultaneous_writes_wins(int basedOn)
    {
        var (client, _) = await api.SignUpAsync();
        if (basedOn > 0) await client.PutSaveAsync("auto", SaveRequests.Envelope(99), basedOn: 0);

        var responses = await Task.WhenAll(
            Enumerable.Range(0, 8).Select(seed => client.PutSaveAsync("auto", SaveRequests.Envelope(seed), basedOn)));

        var winner = Assert.Single(responses, r => r.IsSuccessStatusCode);
        Assert.Equal(7, responses.Count(r => r.StatusCode == HttpStatusCode.PreconditionFailed));
        var stored = await client.GetStringAsync("/saves/auto");
        Assert.Equal(SaveRequests.Envelope(Array.IndexOf(responses, winner)), stored);
    }

    [Fact]
    public async Task Refuses_to_write_or_delete_blindly()
    {
        var (client, _) = await api.SignUpAsync();
        Assert.Equal(HttpStatusCode.PreconditionRequired, (await client.PutSaveAsync("auto", SaveRequests.Envelope(1), null)).StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionRequired, (await client.DeleteSaveAsync("auto", null)).StatusCode);
    }

    [Fact]
    public async Task Deletes_only_the_revision_that_was_seen()
    {
        var (client, _) = await api.SignUpAsync();
        await client.PutSaveAsync("auto", SaveRequests.Envelope(1), basedOn: 0);
        await client.PutSaveAsync("auto", SaveRequests.Envelope(2), basedOn: 1);

        Assert.Equal(HttpStatusCode.PreconditionFailed, (await client.DeleteSaveAsync("auto", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteSaveAsync("auto", 2)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/saves/auto")).StatusCode);
    }

    [Fact]
    public async Task Nobody_sees_the_career_of_someone_else()
    {
        var (ana, _) = await api.SignUpAsync();
        var (bia, _) = await api.SignUpAsync();
        await ana.PutSaveAsync("auto", SaveRequests.Envelope(1), basedOn: 0);

        Assert.Equal(HttpStatusCode.NotFound, (await bia.GetAsync("/saves/auto")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.DeleteSaveAsync("auto", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await bia.PutSaveAsync("auto", SaveRequests.Envelope(2), basedOn: 0)).StatusCode);
        Assert.Equal(SaveRequests.Envelope(1), await ana.GetStringAsync("/saves/auto"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.App.CreateClient().GetAsync("/saves")).StatusCode);
    }

    [Fact]
    public async Task Refuses_what_is_not_a_save()
    {
        var (client, _) = await api.SignUpAsync();
        var malformed = await client.PutSaveAsync("auto", "{}", basedOn: 0);
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
        Assert.Equal("save.malformed", await malformed.CodeAsync());

        var huge = await client.PutSaveAsync("auto", new string(' ', SaveEnvelope.MaxBytes + 1), basedOn: 0);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, huge.StatusCode);
        Assert.Equal("save.invalid-slot", await (await client.PutSaveAsync("NOPE", SaveRequests.Envelope(1), 0)).CodeAsync());
    }

    [Fact]
    public async Task Lists_slots_up_to_the_limit()
    {
        var (client, _) = await api.SignUpAsync();
        for (var i = 1; i <= CloudSave.MaxSlotsPerAccount; i++)
            await client.PutSaveAsync($"slot-{i}", SaveRequests.Envelope(i), basedOn: 0);

        var refused = await client.PutSaveAsync("one-more", SaveRequests.Envelope(0), basedOn: 0);
        Assert.Equal("save.no-free-slot", await refused.CodeAsync());

        var list = await client.GetFromJsonAsync<JsonElement>("/saves");
        Assert.Equal(CloudSave.MaxSlotsPerAccount, list.GetArrayLength());
        Assert.Equal("slot-1", list[0].GetProperty("slot").GetString());
    }
}
