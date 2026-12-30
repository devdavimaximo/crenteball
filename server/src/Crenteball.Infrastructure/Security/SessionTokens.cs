using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using Crenteball.Application.Accounts;

namespace Crenteball.Infrastructure.Security;

/// <summary>
/// 256 random bits. A plain SHA-256 is enough to store them: unlike a password,
/// there is nothing to guess.
/// </summary>
internal sealed class SessionTokens : ISessionTokens
{
    public string Create() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    public string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
