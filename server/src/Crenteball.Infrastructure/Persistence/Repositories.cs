using Crenteball.Application.Accounts;
using Crenteball.Application.Saves;
using Crenteball.Domain.Accounts;
using Crenteball.Domain.Saves;
using Microsoft.EntityFrameworkCore;

namespace Crenteball.Infrastructure.Persistence;

internal sealed class AccountRepository(CrenteballDbContext db) : IAccountRepository
{
    public Task<Account?> FindAsync(Guid id, CancellationToken cancellationToken) =>
        db.Accounts.SingleOrDefaultAsync(a => a.Id == id, cancellationToken);

    public Task<Account?> FindByEmailAsync(EmailAddress email, CancellationToken cancellationToken) =>
        db.Accounts.SingleOrDefaultAsync(a => a.Email == email, cancellationToken);

    public void Add(Account account) => db.Accounts.Add(account);

    public void Remove(Account account) => db.Accounts.Remove(account);
}

internal sealed class SessionRepository(CrenteballDbContext db) : ISessionRepository
{
    public Task<Session?> FindAsync(string tokenHash, CancellationToken cancellationToken) =>
        db.Sessions.SingleOrDefaultAsync(s => s.TokenHash == tokenHash, cancellationToken);

    public void Add(Session session) => db.Sessions.Add(session);

    public void Remove(Session session) => db.Sessions.Remove(session);

    public Task RemoveExpiredAsync(Guid accountId, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.Sessions.Where(s => s.AccountId == accountId && s.ExpiresAt <= now).ExecuteDeleteAsync(cancellationToken);
}

internal sealed class SaveRepository(CrenteballDbContext db) : ISaveRepository
{
    public Task<CloudSave?> FindAsync(Guid accountId, SaveSlot slot, CancellationToken cancellationToken) =>
        db.Saves.SingleOrDefaultAsync(s => s.AccountId == accountId && s.Slot == slot, cancellationToken);

    public Task<SaveSummary?> FindSummaryAsync(Guid accountId, SaveSlot slot, CancellationToken cancellationToken) =>
        Summaries(db.Saves.Where(s => s.AccountId == accountId && s.Slot == slot)).SingleOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyList<SaveSummary>> ListAsync(Guid accountId, CancellationToken cancellationToken) =>
        await Summaries(db.Saves.Where(s => s.AccountId == accountId).OrderBy(s => s.Slot)).ToListAsync(cancellationToken);

    public void Add(CloudSave save) => db.Saves.Add(save);

    public void Remove(CloudSave save) => db.Saves.Remove(save);

    /// <summary>Leaves the content in the database: it can be megabytes nobody asked for.</summary>
    private static IQueryable<SaveSummary> Summaries(IQueryable<CloudSave> saves) =>
        saves.Select(s => new SaveSummary(s.Slot.Value, s.Revision, s.SchemaVersion, s.SavedAt, s.UpdatedAt));
}
