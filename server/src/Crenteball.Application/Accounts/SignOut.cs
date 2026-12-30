namespace Crenteball.Application.Accounts;

public sealed class SignOutHandler(ISessionRepository sessions, ISessionTokens tokens, IUnitOfWork unitOfWork)
{
    public async Task HandleAsync(string token, CancellationToken cancellationToken)
    {
        if (await sessions.FindAsync(tokens.Hash(token), cancellationToken) is not { } session) return;
        sessions.Remove(session);
        try
        {
            await unitOfWork.CommitAsync(cancellationToken);
        }
        catch (ConcurrentWriteException)
        {
            // Already signed out by another request, which is what was asked.
        }
    }
}
