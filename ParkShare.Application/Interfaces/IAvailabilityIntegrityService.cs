namespace ParkShare.Application.Interfaces;

/// <summary>Protects confirmed booking coverage during related listing and window mutations.</summary>
public interface IAvailabilityIntegrityService
{
    /// <summary>Returns a dated conflict or null after checking every confirmed booking.</summary>
    Task<string?> ValidateAsync(long ownerId, long listingId, bool alwaysAvailable, CancellationToken ct);
}
