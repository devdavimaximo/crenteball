namespace Crenteball.Application;

public interface IUnitOfWork
{
    /// <exception cref="ConcurrentWriteException">Another request wrote the same row first.</exception>
    Task CommitAsync(CancellationToken cancellationToken);
}

public sealed class ConcurrentWriteException(Exception inner)
    : Exception("Another request wrote the same row first.", inner);
