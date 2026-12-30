using System.Security.Claims;
using Crenteball.Application.Accounts;

namespace Crenteball.Api;

internal static class AccountEndpoints
{
    public sealed record Credentials(string? Email, string? Password);

    public sealed record Confirmation(string? Password);

    public static void MapAccounts(this IEndpointRouteBuilder routes)
    {
        routes.MapPost("/accounts", async (Credentials body, RegisterAccountHandler handler, CancellationToken cancellation) =>
        {
            var result = await handler.HandleAsync(new(body.Email, body.Password), cancellation);
            return result.Failure is { } failure
                ? Problems.Of(failure)
                : Results.Json(result.Value, statusCode: StatusCodes.Status201Created);
        }).RequireRateLimiting(RateLimits.Credentials);

        routes.MapPost("/sessions", async (Credentials body, SignInHandler handler, CancellationToken cancellation) =>
        {
            var result = await handler.HandleAsync(new(body.Email, body.Password), cancellation);
            return result.Failure is { } failure ? Problems.Of(failure) : Results.Ok(result.Value);
        }).RequireRateLimiting(RateLimits.Credentials);

        routes.MapDelete("/sessions/current", async (HttpRequest request, SignOutHandler handler, CancellationToken cancellation) =>
        {
            await handler.HandleAsync(SessionAuthentication.TokenOf(request)!, cancellation);
            return Results.NoContent();
        }).RequireAuthorization();

        // POST and not DELETE: it carries a password, and bodies on DELETE get dropped by proxies.
        routes.MapPost("/accounts/current/deletion", async (
            Confirmation body, ClaimsPrincipal user, DeleteAccountHandler handler, CancellationToken cancellation) =>
        {
            var result = await handler.HandleAsync(new(user.AccountId(), body.Password), cancellation);
            return result.Failure is { } failure ? Problems.Of(failure) : Results.NoContent();
        }).RequireAuthorization().RequireRateLimiting(RateLimits.Credentials);
    }
}
