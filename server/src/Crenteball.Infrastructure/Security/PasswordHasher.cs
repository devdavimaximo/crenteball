using Crenteball.Application.Accounts;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Crenteball.Infrastructure.Security;

/// <summary>PBKDF2-SHA512 from ASP.NET Identity, at the iteration count OWASP recommends for it.</summary>
internal sealed class PasswordHasher : IPasswordHasher
{
    private static readonly object NoUser = new();

    private readonly PasswordHasher<object> hasher =
        new(Options.Create(new PasswordHasherOptions { IterationCount = 210_000 }));

    private readonly string decoy;

    public PasswordHasher() => decoy = Hash(Guid.NewGuid().ToString());

    public string Hash(string password) => hasher.HashPassword(NoUser, password);

    public bool Verify(string? hash, string password)
    {
        var matches = hasher.VerifyHashedPassword(NoUser, hash ?? decoy, password) != PasswordVerificationResult.Failed;
        return hash is not null && matches;
    }
}
