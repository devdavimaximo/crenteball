namespace Crenteball.Domain.Accounts;

/// <summary>
/// One signed-in device. Only the hash of its token is kept, so a leaked
/// database does not hand anyone a working session.
/// </summary>
public sealed class Session(string tokenHash, Guid accountId, DateTimeOffset expiresAt)
{
    /// <summary>Long, because a career is played over months.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(90);

    /// <summary>Renewing on every request would be a database write per request.</summary>
    private static readonly TimeSpan RenewalInterval = TimeSpan.FromDays(1);

    public string TokenHash { get; } = tokenHash;
    public Guid AccountId { get; } = accountId;
    public DateTimeOffset ExpiresAt { get; private set; } = expiresAt;

    public static Session Start(string tokenHash, Guid accountId, DateTimeOffset now) =>
        new(tokenHash, accountId, now + Lifetime);

    public bool IsExpired(DateTimeOffset now) => now >= ExpiresAt;

    /// <summary>Pushes the expiry forward. Returns whether there is something to save.</summary>
    public bool Renew(DateTimeOffset now)
    {
        var renewed = now + Lifetime;
        if (renewed - ExpiresAt < RenewalInterval) return false;
        ExpiresAt = renewed;
        return true;
    }
}
