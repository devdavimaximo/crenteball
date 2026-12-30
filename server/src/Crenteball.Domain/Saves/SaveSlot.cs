using System.Text.RegularExpressions;

namespace Crenteball.Domain.Saves;

/// <summary>The name of a slot, in the same shape the game uses on the device.</summary>
public sealed partial record SaveSlot
{
    public const int MaxLength = 32;

    private SaveSlot(string value) => Value = value;

    public string Value { get; }

    public static SaveSlot? TryCreate(string? input) =>
        input is not null && Shape().IsMatch(input) ? new SaveSlot(input) : null;

    public static SaveSlot FromStorage(string value) => new(value);

    public override string ToString() => Value;

    [GeneratedRegex(@"\A[a-z0-9-]{1,32}\z")]
    private static partial Regex Shape();
}
