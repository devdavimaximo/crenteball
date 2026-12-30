namespace Crenteball.Application.Saves;

public sealed class ListSavesHandler(ISaveRepository saves)
{
    public Task<IReadOnlyList<SaveSummary>> HandleAsync(Guid accountId, CancellationToken cancellationToken) =>
        saves.ListAsync(accountId, cancellationToken);
}
