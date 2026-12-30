using System.Security.Claims;
using System.Threading.RateLimiting;

namespace Crenteball.Api;

internal static class RateLimits
{
    /// <summary>Anything that checks a password, by address.</summary>
    public const string Credentials = "credentials";

    /// <summary>Uploads and downloads, by account.</summary>
    public const string Saves = "saves";

    public static IServiceCollection AddRateLimits(this IServiceCollection services, IConfiguration configuration)
    {
        var credentials = configuration.GetValue("RateLimits:CredentialsPerMinute", 10);
        var saves = configuration.GetValue("RateLimits:SavesPerMinute", 60);

        return services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(Credentials, http =>
                PerMinute(http.Connection.RemoteIpAddress?.ToString() ?? "unknown", credentials));
            options.AddPolicy(Saves, http =>
                PerMinute(http.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "anonymous", saves));
        });
    }

    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permits,
            Window = TimeSpan.FromMinutes(1),
        });
}
