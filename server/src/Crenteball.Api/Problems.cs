using Crenteball.Application;
using Crenteball.Application.Saves;

namespace Crenteball.Api;

/// <summary>Failures as RFC 9457 problems, with a <c>code</c> the game translates.</summary>
internal static class Problems
{
    public static IResult Of(Failure failure, SaveSummary? current = null)
    {
        var extensions = new Dictionary<string, object?> { ["code"] = failure.Code };
        if (current is not null) extensions["current"] = current;
        return Results.Problem(statusCode: StatusOf(failure), extensions: extensions);
    }

    public static IResult Precondition() => Results.Problem(
        statusCode: StatusCodes.Status428PreconditionRequired,
        extensions: new Dictionary<string, object?> { ["code"] = "save.revision-required" });

    private static int StatusOf(Failure failure) => failure switch
    {
        // A lost save race is a failed If-Match, which HTTP already has a name for.
        { Code: "save.conflict" } => StatusCodes.Status412PreconditionFailed,
        { Kind: FailureKind.TooLarge } => StatusCodes.Status413PayloadTooLarge,
        { Kind: FailureKind.Unauthenticated } => StatusCodes.Status401Unauthorized,
        { Kind: FailureKind.NotFound } => StatusCodes.Status404NotFound,
        { Kind: FailureKind.Conflict } => StatusCodes.Status409Conflict,
        _ => StatusCodes.Status400BadRequest,
    };
}
