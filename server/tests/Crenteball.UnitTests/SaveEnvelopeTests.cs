using System.Text;
using Crenteball.Domain.Saves;

namespace Crenteball.UnitTests;

public class SaveEnvelopeTests
{
    private const string Valid = """{"schemaVersion":3,"savedAt":"2026-07-21T10:00:00.000Z","state":{"seed":7}}""";

    [Fact]
    public void Keeps_the_content_byte_for_byte()
    {
        // Odd spacing and key order must survive: the server does not own this document.
        const string odd = "{ \"state\" : {\"b\":1, \"a\":\"ção\"},\n\"savedAt\":\"2026-07-21T10:00:00Z\", \"schemaVersion\": 3 }";
        var (envelope, _) = SaveEnvelope.Parse(Encoding.UTF8.GetBytes(odd));

        Assert.Equal(odd, envelope!.Content);
        Assert.Equal(3, envelope.SchemaVersion);
        Assert.Equal(new DateTimeOffset(2026, 7, 21, 10, 0, 0, TimeSpan.Zero), envelope.SavedAt);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("[]")]
    [InlineData("{}")]
    [InlineData("""{"schemaVersion":0,"savedAt":"2026-07-21T10:00:00Z","state":{}}""")]
    [InlineData("""{"schemaVersion":"3","savedAt":"2026-07-21T10:00:00Z","state":{}}""")]
    [InlineData("""{"schemaVersion":1.5,"savedAt":"2026-07-21T10:00:00Z","state":{}}""")]
    [InlineData("""{"schemaVersion":3,"savedAt":"yesterday","state":{}}""")]
    [InlineData("""{"schemaVersion":3,"savedAt":"2026-07-21T10:00:00Z","state":null}""")]
    [InlineData("""{"schemaVersion":3,"savedAt":"2026-07-21T10:00:00Z","state":{}""")]
    public void Refuses_what_is_not_a_save(string content)
    {
        var (envelope, problem) = SaveEnvelope.Parse(Encoding.UTF8.GetBytes(content));
        Assert.Null(envelope);
        Assert.Equal(EnvelopeProblem.Malformed, problem);
    }

    [Fact]
    public void Refuses_broken_text_instead_of_repairing_it()
    {
        var bytes = Encoding.UTF8.GetBytes(Valid.Replace("seed", "se\u00e9d", StringComparison.Ordinal));
        bytes[Array.IndexOf(bytes, (byte)0xC3)] = 0xFF;
        Assert.Equal(EnvelopeProblem.Malformed, SaveEnvelope.Parse(bytes).Problem);
    }

    [Fact]
    public void Refuses_a_save_over_the_limit() =>
        Assert.Equal(EnvelopeProblem.TooLarge, SaveEnvelope.Parse(new byte[SaveEnvelope.MaxBytes + 1]).Problem);
}
