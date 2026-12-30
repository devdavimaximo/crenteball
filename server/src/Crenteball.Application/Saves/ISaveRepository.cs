using Crenteball.Domain.Saves;

namespace Crenteball.Application.Saves;

/// <summary>A save without its content, for lists and conflict screens.</summary>
public sealed record SaveSummary(string Slot, int Revision, int SchemaVersion, DateTimeOffset SavedAt, DateTimeOffset UpdatedAt)
{
    public static SaveSummary Of(CloudSave save) =>
        new(save.Slot.Value, save.Revision, save.SchemaVersion, save.SavedAt, save.UpdatedAt);
}

public interface ISaveRepository
{
    Task<CloudSave?> FindAsync(Guid accountId, SaveSlot slot, CancellationToken cancellationToken);
    Task<SaveSummary?> FindSummaryAsync(Guid accountId, SaveSlot slot, CancellationToken cancellationToken);
    Task<IReadOnlyList<SaveSummary>> ListAsync(Guid accountId, CancellationToken cancellationToken);
    void Add(CloudSave save);
    void Remove(CloudSave save);
}
