namespace Crenteball.Domain.Saves;

/// <summary>
/// A career kept in the cloud. The revision is what stops an old phone from
/// silently overwriting a season played on the computer.
/// </summary>
public sealed class CloudSave
{
    public const int MaxSlotsPerAccount = 5;

    private CloudSave(
        Guid accountId, SaveSlot slot, int revision, int schemaVersion, DateTimeOffset savedAt, DateTimeOffset updatedAt, string content)
    {
        AccountId = accountId;
        Slot = slot;
        Revision = revision;
        SchemaVersion = schemaVersion;
        SavedAt = savedAt;
        UpdatedAt = updatedAt;
        Content = content;
    }

    public Guid AccountId { get; }
    public SaveSlot Slot { get; }
    public int Revision { get; private set; }
    public int SchemaVersion { get; private set; }

    /// <summary>When the device saved, by its own clock. Shown to the player, never compared.</summary>
    public DateTimeOffset SavedAt { get; private set; }

    public DateTimeOffset UpdatedAt { get; private set; }
    public string Content { get; private set; }

    public static CloudSave Create(Guid accountId, SaveSlot slot, SaveEnvelope envelope, DateTimeOffset now) =>
        new(accountId, slot, 1, envelope.SchemaVersion, envelope.SavedAt, now, envelope.Content);

    /// <summary>Replaces the content, unless someone else has written since <paramref name="basedOn"/>.</summary>
    public bool TryReplace(SaveEnvelope envelope, int basedOn, DateTimeOffset now)
    {
        if (basedOn != Revision) return false;

        Revision += 1;
        SchemaVersion = envelope.SchemaVersion;
        SavedAt = envelope.SavedAt;
        UpdatedAt = now;
        Content = envelope.Content;
        return true;
    }
}
