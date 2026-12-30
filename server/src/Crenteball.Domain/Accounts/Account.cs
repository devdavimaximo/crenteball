namespace Crenteball.Domain.Accounts;

public sealed class Account(Guid id, EmailAddress email, string passwordHash, DateTimeOffset createdAt)
{
    public Guid Id { get; } = id;
    public EmailAddress Email { get; } = email;
    public string PasswordHash { get; } = passwordHash;
    public DateTimeOffset CreatedAt { get; } = createdAt;
}
