using ParkShare.Application.Dto.Application;
using ParkShare.Domain.Entities;

namespace ParkShare.Application.Interfaces.Repositories;

/// <summary>Persists recurring rules and queries bounded effective intervals.</summary>
public interface IAvailabilityScheduleRepository
{
    /// <summary>Returns tracked rules with exceptions for one listing.</summary>
    Task<List<AvailabilitySchedule>> GetAsync(long listingId, CancellationToken ct);
    /// <summary>Adds a new series to the unit of work.</summary>
    void Add(AvailabilitySchedule schedule);
    /// <summary>Removes a series and its exceptions from the unit of work.</summary>
    void Remove(AvailabilitySchedule schedule);
    /// <summary>Saves changes within the application-owned transaction.</summary>
    Task SaveAsync(CancellationToken ct);
    /// <summary>Returns one-off and generated intervals overlapping a finite range.</summary>
    Task<List<AvailabilitySegment>> GetSegmentsAsync(long listingId, DateTime start, DateTime end, CancellationToken ct);
}
