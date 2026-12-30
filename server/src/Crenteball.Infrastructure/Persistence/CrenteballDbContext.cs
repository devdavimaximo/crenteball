using Crenteball.Application;
using Crenteball.Domain.Accounts;
using Crenteball.Domain.Saves;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Crenteball.Infrastructure.Persistence;

public sealed class CrenteballDbContext(DbContextOptions<CrenteballDbContext> options) : DbContext(options), IUnitOfWork
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<CloudSave> Saves => Set<CloudSave>();

    public async Task CommitAsync(CancellationToken cancellationToken)
    {
        try
        {
            await SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (IsConcurrentWrite(error))
        {
            throw new ConcurrentWriteException(error);
        }
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Account>(account =>
        {
            account.ToTable("accounts");
            account.HasKey(a => a.Id);
            account.Property(a => a.Email)
                .HasConversion(email => email.Value, value => EmailAddress.FromStorage(value))
                .HasMaxLength(EmailAddress.MaxLength);
            account.HasIndex(a => a.Email).IsUnique();
            account.Property(a => a.PasswordHash);
            account.Property(a => a.CreatedAt);
        });

        modelBuilder.Entity<Session>(session =>
        {
            session.ToTable("sessions");
            session.HasKey(s => s.TokenHash);
            session.Property(s => s.TokenHash).HasMaxLength(64);
            session.Property(s => s.ExpiresAt);
            session.HasOne<Account>().WithMany().HasForeignKey(s => s.AccountId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CloudSave>(save =>
        {
            save.ToTable("saves");
            save.HasKey(s => new { s.AccountId, s.Slot });
            save.Property(s => s.Slot)
                .HasConversion(slot => slot.Value, value => SaveSlot.FromStorage(value))
                .HasMaxLength(SaveSlot.MaxLength);
            save.Property(s => s.Revision).IsConcurrencyToken();
            save.Property(s => s.SchemaVersion);
            save.Property(s => s.SavedAt);
            save.Property(s => s.UpdatedAt);
            // text and not jsonb: jsonb reorders keys, and this document is not ours to touch.
            save.Property(s => s.Content).HasColumnType("text");
            save.HasOne<Account>().WithMany().HasForeignKey(s => s.AccountId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    private static bool IsConcurrentWrite(DbUpdateException error) =>
        error is DbUpdateConcurrencyException
        || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
