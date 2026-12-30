using System.Net.Mail;

namespace Crenteball.Domain.Accounts;

/// <summary>An address normalised so the same mailbox can never open two accounts.</summary>
public sealed record EmailAddress
{
    public const int MaxLength = 254;

    private EmailAddress(string value) => Value = value;

    public string Value { get; }

    public static EmailAddress? TryCreate(string? input)
    {
        var candidate = input?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(candidate) || candidate.Length > MaxLength) return null;

        // MailAddress also accepts "Name <a@b>", so the parsed address must be the whole input.
        return MailAddress.TryCreate(candidate, out var parsed) && parsed.Address == candidate
            ? new EmailAddress(candidate)
            : null;
    }

    /// <summary>For values that were validated before being stored.</summary>
    public static EmailAddress FromStorage(string value) => new(value);

    public override string ToString() => Value;
}
