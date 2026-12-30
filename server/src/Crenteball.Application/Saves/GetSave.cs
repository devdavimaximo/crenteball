using Crenteball.Domain.Saves;

namespace Crenteball.Application.Saves;

public sealed class GetSaveHandler(ISaveRepository saves)
{
    public async Task<Result<CloudSave>> HandleAsync(Guid accountId, string slot, CancellationToken cancellationToken)
    {
        var name = SaveSlot.TryCreate(slot);
        var save = name is null ? null : await saves.FindAsync(accountId, name, cancellationToken);
        return save is null ? new Failure(FailureKind.NotFound, "save.not-found") : save;
    }
}
