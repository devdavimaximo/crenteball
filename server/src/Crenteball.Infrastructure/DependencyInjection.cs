using Crenteball.Application;
using Crenteball.Application.Accounts;
using Crenteball.Application.Saves;
using Crenteball.Infrastructure.Persistence;
using Crenteball.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Crenteball.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, string connectionString)
    {
        services.AddDbContext<CrenteballDbContext>(options =>
            options.UseNpgsql(connectionString).UseSnakeCaseNamingConvention());
        services.AddScoped<IUnitOfWork>(provider => provider.GetRequiredService<CrenteballDbContext>());
        services.AddScoped<IAccountRepository, AccountRepository>();
        services.AddScoped<ISessionRepository, SessionRepository>();
        services.AddScoped<ISaveRepository, SaveRepository>();
        services.AddSingleton<IPasswordHasher, PasswordHasher>();
        services.AddSingleton<ISessionTokens, SessionTokens>();
        services.AddSingleton(TimeProvider.System);
        return services;
    }
}
