using Crenteball.Domain.Saves;

namespace Crenteball.Application.Saves;

public sealed class DeleteSaveHandler(ISaveRepository saves, IUnitOfWork unitOfWork)
{
    private static readonly Failure Conflict = new(FailureKind.Conflict, "save.conflict");

    /// <summary>Deletes only the revision the player was looking at, never a newer one.</summary>
    public async Task<Result<SaveSummary>> HandleAsync(
        Guid accountId, string slot, int basedOn, CancellationToken cancellationToken)
    {
        var name = SaveSlot.TryCreate(slot);
        var save = name is null ? null : await saves.FindAsync(accountId, name, cancellationToken);
        if (save is null) return new Failure(FailureKind.NotFound, "save.not-found");
        if (save.Revision != basedOn) return Conflict;

        saves.Remove(save);
        try
        {
            await unitOfWork.CommitAsync(cancellationToken);
        }
        catch (ConcurrentWriteException)
        {
            return Conflict;
        }
        return SaveSummary.Of(save);
    }
}
