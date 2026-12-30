using System.Text;
using Crenteball.Domain.Accounts;
using Crenteball.Domain.Saves;

namespace Crenteball.UnitTests;

public class RulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(" Ana@Example.com ", "ana@example.com")]
    [InlineData("a.b+c@example.com", "a.b+c@example.com")]
    public void Normalises_an_email(string input, string expected) =>
        Assert.Equal(expected, EmailAddress.TryCreate(input)!.Value);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("ana")]
    [InlineData("Ana <ana@example.com>")]
    [InlineData("ana@example.com, bia@example.com")]
    public void Refuses_a_bad_email(string? input) => Assert.Null(EmailAddress.TryCreate(input));

    [Theory]
    [InlineData("auto", true)]
    [InlineData("slot-2", true)]
    [InlineData("", false)]
    [InlineData("../auto", false)]
    [InlineData("Auto", false)]
    [InlineData("auto\n", false)]
    [InlineData("a23456789012345678901234567890123", false)]
    public void Checks_a_slot_name(string name, bool accepted) =>
        Assert.Equal(accepted, SaveSlot.TryCreate(name) is not null);

    [Fact]
    public void A_session_lasts_while_it_is_used()
    {
        var session = Session.Start("hash", Guid.NewGuid(), Now);
        Assert.False(session.Renew(Now.AddHours(1)));
        Assert.True(session.Renew(Now.AddDays(80)));
        Assert.False(session.IsExpired(Now.AddDays(100)));
        Assert.True(session.IsExpired(Now.AddDays(80) + Session.Lifetime));
    }

    [Fact]
    public void An_outdated_device_cannot_replace_a_newer_save()
    {
        var save = CloudSave.Create(Guid.NewGuid(), SaveSlot.TryCreate("auto")!, Envelope(1), Now);
        Assert.True(save.TryReplace(Envelope(2), basedOn: 1, Now));
        Assert.False(save.TryReplace(Envelope(3), basedOn: 1, Now));
        Assert.Equal(2, save.Revision);
        Assert.Contains("\"seed\":2", save.Content, StringComparison.Ordinal);
    }

    private static SaveEnvelope Envelope(int seed) =>
        SaveEnvelope.Parse(Encoding.UTF8.GetBytes(
            $$$"""{"schemaVersion":3,"savedAt":"2026-07-21T10:00:00Z","state":{"seed":{{{seed}}}}}""")).Envelope!;
}
