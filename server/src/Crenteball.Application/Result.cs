namespace Crenteball.Application;

public enum FailureKind
{
    Invalid,
    TooLarge,
    Unauthenticated,
    NotFound,
    Conflict,
}

/// <summary>
/// An outcome the caller must handle. <paramref name="Code"/> is a stable key: the words the
/// player reads live in the game's i18n, not on the server.
/// </summary>
public sealed record Failure(FailureKind Kind, string Code);

public sealed record Result<T>(T? Value, Failure? Failure)
    where T : class
{
    public static implicit operator Result<T>(T value) => new(value, null);

    public static implicit operator Result<T>(Failure error) => new(null, error);
}
