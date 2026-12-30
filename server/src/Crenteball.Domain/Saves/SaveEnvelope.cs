using System.Text;
using System.Text.Json;

namespace Crenteball.Domain.Saves;

public enum EnvelopeProblem
{
    None,
    TooLarge,
    Malformed,
}

/// <summary>
/// A save exactly as the game exported it. The server checks the wrapper and
/// never looks inside <c>state</c>: that shape belongs to the TypeScript engine
/// and changes with it, without a database migration.
/// </summary>
public sealed record SaveEnvelope
{
    /// <summary>Twice the size at which the game itself starts to worry.</summary>
    public const int MaxBytes = 4 * 1024 * 1024;

    private static readonly UTF8Encoding StrictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    private SaveEnvelope(string content, int schemaVersion, DateTimeOffset savedAt)
    {
        Content = content;
        SchemaVersion = schemaVersion;
        SavedAt = savedAt;
    }

    public string Content { get; }
    public int SchemaVersion { get; }
    public DateTimeOffset SavedAt { get; }

    public static (SaveEnvelope? Envelope, EnvelopeProblem Problem) Parse(ReadOnlySpan<byte> utf8)
    {
        if (utf8.Length > MaxBytes) return (null, EnvelopeProblem.TooLarge);

        try
        {
            var content = StrictUtf8.GetString(utf8);
            using var document = JsonDocument.Parse(content);
            var root = document.RootElement;

            if (root.ValueKind == JsonValueKind.Object
                && root.TryGetProperty("schemaVersion", out var version)
                && version.ValueKind == JsonValueKind.Number
                && version.TryGetInt32(out var schemaVersion)
                && schemaVersion > 0
                && root.TryGetProperty("savedAt", out var date)
                && date.ValueKind == JsonValueKind.String
                && date.TryGetDateTimeOffset(out var savedAt)
                && root.TryGetProperty("state", out var state)
                && state.ValueKind == JsonValueKind.Object)
            {
                return (new SaveEnvelope(content, schemaVersion, savedAt.ToUniversalTime()), EnvelopeProblem.None);
            }
        }
        catch (Exception error) when (error is JsonException or DecoderFallbackException)
        {
            // Falls through: whatever it was, it is not a save.
        }

        return (null, EnvelopeProblem.Malformed);
    }
}
