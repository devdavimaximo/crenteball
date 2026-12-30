using Crenteball.Domain.Accounts;

namespace Crenteball.Application.Accounts;

public interface IAccountRepository
{
    Task<Account?> FindAsync(Guid id, CancellationToken cancellationToken);
    Task<Account?> FindByEmailAsync(EmailAddress email, CancellationToken cancellationToken);
    void Add(Account account);

    /// <summary>Removes the account with everything it owns.</summary>
    void Remove(Account account);
}

public interface ISessionRepository
{
    Task<Session?> FindAsync(string tokenHash, CancellationToken cancellationToken);
    void Add(Session session);
    void Remove(Session session);
    Task RemoveExpiredAsync(Guid accountId, DateTimeOffset now, CancellationToken cancellationToken);
}

public interface IPasswordHasher
{
    string Hash(string password);

    /// <summary>
    /// With no hash to compare against it still does the work and answers no,
    /// so response time does not reveal which addresses have an account.
    /// </summary>
    bool Verify(string? hash, string password);
}

public interface ISessionTokens
{
    string Create();
    string Hash(string token);
}
