using Crenteball.Domain.Accounts;

namespace Crenteball.Application.Accounts;

public sealed record DeleteAccountCommand(Guid AccountId, string? Password);

/// <summary>Asks for the password again: a borrowed phone must not be able to erase a career.</summary>
public sealed class DeleteAccountHandler(IAccountRepository accounts, IPasswordHasher passwords, IUnitOfWork unitOfWork)
{
    public async Task<Result<Account>> HandleAsync(DeleteAccountCommand command, CancellationToken cancellationToken)
    {
        var account = await accounts.FindAsync(command.AccountId, cancellationToken);
        if (account is null
            || command.Password is not { Length: > 0 and <= RegisterAccountHandler.MaxPasswordLength } password
            || !passwords.Verify(account.PasswordHash, password))
        {
            return new Failure(FailureKind.Unauthenticated, "account.wrong-credentials");
        }

        accounts.Remove(account);
        await unitOfWork.CommitAsync(cancellationToken);
        return account;
    }
}
