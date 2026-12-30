using System.Globalization;
using System.Security.Claims;
using Crenteball.Application.Saves;
using Crenteball.Domain.Saves;
using Microsoft.Net.Http.Headers;

namespace Crenteball.Api;

/// <summary>
/// Saves are guarded by plain HTTP preconditions: <c>If-None-Match: *</c> to
/// create, <c>If-Match: "revision"</c> to replace or delete. Sending neither is
/// refused, so no client can overwrite a career by forgetting to ask.
/// </summary>
internal static class SaveEndpoints
{
    public static void MapSaves(this IEndpointRouteBuilder routes)
    {
        var saves = routes.MapGroup("/saves").RequireAuthorization().RequireRateLimiting(RateLimits.Saves);

        saves.MapGet("/", async (ClaimsPrincipal user, ListSavesHandler handler, CancellationToken cancellation) =>
            Results.Ok(await handler.HandleAsync(user.AccountId(), cancellation)));

        saves.MapGet("/{slot}", async (
            string slot, ClaimsPrincipal user, GetSaveHandler handler, HttpResponse response, CancellationToken cancellation) =>
        {
            var result = await handler.HandleAsync(user.AccountId(), slot, cancellation);
            if (result.Value is not { } save) return Problems.Of(result.Failure!);
            response.Headers.ETag = Tag(save.Revision);
            return Results.Text(save.Content, "application/json");
        });

        saves.MapPut("/{slot}", async (
            string slot, ClaimsPrincipal user, HttpContext http, PutSaveHandler handler, CancellationToken cancellation) =>
        {
            if (BasedOn(http.Request) is not { } basedOn) return Problems.Precondition();

            if (http.Request.ContentLength > SaveEnvelope.MaxBytes) return Problems.Of(PutSaveHandler.TooLarge);

            using var body = new MemoryStream();
            await http.Request.Body.CopyToAsync(body, cancellation);
            var content = body.GetBuffer().AsMemory(0, (int)body.Length);

            var outcome = await handler.HandleAsync(new(user.AccountId(), slot, basedOn, content), cancellation);
            if (outcome.Saved is not { } saved) return Problems.Of(outcome.Failure!, outcome.Current);
            http.Response.Headers.ETag = Tag(saved.Revision);
            return saved.Revision == 1 ? Results.Json(saved, statusCode: StatusCodes.Status201Created) : Results.Ok(saved);
        });

        saves.MapDelete("/{slot}", async (
            string slot, ClaimsPrincipal user, HttpRequest request, DeleteSaveHandler handler, CancellationToken cancellation) =>
        {
            if (BasedOn(request) is not { } basedOn) return Problems.Precondition();
            var result = await handler.HandleAsync(user.AccountId(), slot, basedOn, cancellation);
            return result.Failure is { } failure ? Problems.Of(failure) : Results.NoContent();
        });
    }

    private static string Tag(int revision) => string.Create(CultureInfo.InvariantCulture, $"\"{revision}\"");

    /// <summary>The revision the client says it saw, zero for "none", or null when it did not say.</summary>
    private static int? BasedOn(HttpRequest request)
    {
        var headers = request.GetTypedHeaders();
        if (headers.IfMatch is [{ IsWeak: false } match]
            && int.TryParse(match.Tag.AsSpan().Trim('"'), NumberStyles.None, CultureInfo.InvariantCulture, out var revision)
            && revision > 0)
        {
            return revision;
        }
        return headers.IfNoneMatch is [var none] && none.Equals(EntityTagHeaderValue.Any) ? 0 : null;
    }
}
