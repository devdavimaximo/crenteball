using Crenteball.Domain.Accounts;

namespace Crenteball.Application.Accounts;

public sealed record RegisterAccountCommand(string? Email, string? Password);

/// <summary>What a device keeps after signing in. The token is never readable again.</summary>
public sealed record SignedIn(Guid AccountId, string Token, DateTimeOffset ExpiresAt);

public sealed class RegisterAccountHandler(
    IAccountRepository accounts,
    ISessionRepository sessions,
    IPasswordHasher passwords,
    ISessionTokens tokens,
    IUnitOfWork unitOfWork,
    TimeProvider clock)
{
    public const int MinPasswordLength = 8;

    /// <summary>Hashing is slow on purpose; an endless password would be a cheap attack.</summary>
    public const int MaxPasswordLength = 128;

    private static readonly Failure EmailTaken = new(FailureKind.Conflict, "account.email-taken");

    public async Task<Result<SignedIn>> HandleAsync(RegisterAccountCommand command, CancellationToken cancellationToken)
    {
        if (EmailAddress.TryCreate(command.Email) is not { } email)
            return new Failure(FailureKind.Invalid, "account.invalid-email");
        if (command.Password is not { Length: >= MinPasswordLength and <= MaxPasswordLength } password)
            return new Failure(FailureKind.Invalid, "account.invalid-password");
        if (await accounts.FindByEmailAsync(email, cancellationToken) is not null)
            return EmailTaken;

        var now = clock.GetUtcNow();
        var account = new Account(Guid.CreateVersion7(now), email, passwords.Hash(password), now);
        var token = tokens.Create();
        var session = Session.Start(tokens.Hash(token), account.Id, now);
        accounts.Add(account);
        sessions.Add(session);

        try
        {
            await unitOfWork.CommitAsync(cancellationToken);
        }
        catch (ConcurrentWriteException)
        {
            return EmailTaken;
        }
        return new SignedIn(account.Id, token, session.ExpiresAt);
    }
}
