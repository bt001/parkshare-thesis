using ParkShare.Application.Dto;
using ParkShare.Application.Dto.Application;

namespace ParkShare.Application.Interfaces;

/// <summary>Coordinates recurring schedule mutations and privacy-safe calendar reads.</summary>
public interface IAvailabilityScheduleService
{
    /// <summary>Mutates a series atomically after acquiring the listing lock and validating confirmed bookings.</summary>
    Task<ServiceResult<ScheduleMutationResponse>> ChangeAsync(long ownerId, ScheduleChange change, CancellationToken ct);
    /// <summary>Returns bounded calendar data; an owner identity requests private schedule notes.</summary>
    Task<ServiceResult<AvailabilityCalendarResponse>> CalendarAsync(long listingId, DateTime start, DateTime end, long? ownerId, CancellationToken ct);
}
