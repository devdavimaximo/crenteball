namespace Crenteball.Application.Accounts;

/// <summary>Turns the token a device sends into the account it belongs to.</summary>
public sealed class AuthenticateSessionHandler(
    ISessionRepository sessions, ISessionTokens tokens, IUnitOfWork unitOfWork, TimeProvider clock)
{
    public async Task<Guid?> HandleAsync(string token, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var session = await sessions.FindAsync(tokens.Hash(token), cancellationToken);
        if (session is null || session.IsExpired(now)) return null;

        try
        {
            if (session.Renew(now)) await unitOfWork.CommitAsync(cancellationToken);
        }
        catch (ConcurrentWriteException)
        {
            // Signed out by another request while this one was being let in.
            return null;
        }
        return session.AccountId;
    }
}
