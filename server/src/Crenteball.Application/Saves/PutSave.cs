using Crenteball.Domain.Saves;

namespace Crenteball.Application.Saves;

/// <param name="BasedOn">The revision the device last saw; zero when it believes the slot is empty.</param>
public sealed record PutSaveCommand(Guid AccountId, string Slot, int BasedOn, ReadOnlyMemory<byte> Content);

/// <summary>On a conflict, <paramref name="Current"/> is what the cloud holds, so the player can choose.</summary>
public sealed record PutSaveOutcome(SaveSummary? Saved, Failure? Failure, SaveSummary? Current = null);

public sealed class PutSaveHandler(ISaveRepository saves, IUnitOfWork unitOfWork, TimeProvider clock)
{
    public static readonly Failure TooLarge = new(FailureKind.TooLarge, "save.too-large");
    private static readonly Failure Conflict = new(FailureKind.Conflict, "save.conflict");

    public async Task<PutSaveOutcome> HandleAsync(PutSaveCommand command, CancellationToken cancellationToken)
    {
        if (SaveSlot.TryCreate(command.Slot) is not { } slot)
            return Failed(FailureKind.Invalid, "save.invalid-slot");

        var (envelope, problem) = SaveEnvelope.Parse(command.Content.Span);
        if (problem == EnvelopeProblem.TooLarge) return new PutSaveOutcome(null, TooLarge);
        if (envelope is null) return Failed(FailureKind.Invalid, "save.malformed");

        var now = clock.GetUtcNow();
        var save = await saves.FindAsync(command.AccountId, slot, cancellationToken);
        if (save is null)
        {
            if (command.BasedOn != 0) return new PutSaveOutcome(null, Conflict);
            var existing = await saves.ListAsync(command.AccountId, cancellationToken);
            if (existing.Count >= CloudSave.MaxSlotsPerAccount) return Failed(FailureKind.Invalid, "save.no-free-slot");

            save = CloudSave.Create(command.AccountId, slot, envelope, now);
            saves.Add(save);
        }
        else if (!save.TryReplace(envelope, command.BasedOn, now))
        {
            return new PutSaveOutcome(null, Conflict, SaveSummary.Of(save));
        }

        try
        {
            await unitOfWork.CommitAsync(cancellationToken);
        }
        catch (ConcurrentWriteException)
        {
            // Lost a race that started after the read above: report the winner.
            var winner = await saves.FindSummaryAsync(command.AccountId, slot, cancellationToken);
            return new PutSaveOutcome(null, Conflict, winner);
        }
        return new PutSaveOutcome(SaveSummary.Of(save), null);
    }

    private static PutSaveOutcome Failed(FailureKind kind, string code) => new(null, new Failure(kind, code));
}
