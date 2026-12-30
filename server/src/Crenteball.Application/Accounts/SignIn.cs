using Crenteball.Domain.Accounts;

namespace Crenteball.Application.Accounts;

public sealed record SignInCommand(string? Email, string? Password);

public sealed class SignInHandler(
    IAccountRepository accounts,
    ISessionRepository sessions,
    IPasswordHasher passwords,
    ISessionTokens tokens,
    IUnitOfWork unitOfWork,
    TimeProvider clock)
{
    /// <summary>One answer for a wrong address and a wrong password alike.</summary>
    private static readonly Failure WrongCredentials = new(FailureKind.Unauthenticated, "account.wrong-credentials");

    public async Task<Result<SignedIn>> HandleAsync(SignInCommand command, CancellationToken cancellationToken)
    {
        if (command.Password is not { Length: > 0 and <= RegisterAccountHandler.MaxPasswordLength } password)
            return WrongCredentials;

        var email = EmailAddress.TryCreate(command.Email);
        var account = email is null ? null : await accounts.FindByEmailAsync(email, cancellationToken);
        if (!passwords.Verify(account?.PasswordHash, password) || account is null) return WrongCredentials;

        var now = clock.GetUtcNow();
        await sessions.RemoveExpiredAsync(account.Id, now, cancellationToken);
        var token = tokens.Create();
        var session = Session.Start(tokens.Hash(token), account.Id, now);
        sessions.Add(session);
        await unitOfWork.CommitAsync(cancellationToken);
        return new SignedIn(account.Id, token, session.ExpiresAt);
    }
}
