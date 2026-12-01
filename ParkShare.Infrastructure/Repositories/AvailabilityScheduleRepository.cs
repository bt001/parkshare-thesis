using Microsoft.EntityFrameworkCore;
using ParkShare.Application.Dto.Application;
using ParkShare.Application.Interfaces.Repositories;
using ParkShare.Domain.Entities;
using ParkShare.Infrastructure.Persistence;

namespace ParkShare.Infrastructure.Repositories;

/// <inheritdoc/>
public class AvailabilityScheduleRepository(ParkShareDbContext db) : IAvailabilityScheduleRepository
{
    /// <inheritdoc/>
    public Task<List<AvailabilitySchedule>> GetAsync(long listingId, CancellationToken ct)
        => db.AvailabilitySchedules.Include(x => x.Exceptions).Where(x => x.ListingId == listingId).OrderBy(x => x.StartDateTime).ToListAsync(ct);
    /// <inheritdoc/>
    public void Add(AvailabilitySchedule schedule) => db.AvailabilitySchedules.Add(schedule);
    /// <inheritdoc/>
    public void Remove(AvailabilitySchedule schedule) => db.AvailabilitySchedules.Remove(schedule);
    /// <inheritdoc/>
    public Task SaveAsync(CancellationToken ct) => db.SaveChangesAsync(ct);
    /// <inheritdoc/>
    public Task<List<AvailabilitySegment>> GetSegmentsAsync(long listingId, DateTime start, DateTime end, CancellationToken ct)
        => db.EffectiveAvailability(listingId, start, end).Select(x => new AvailabilitySegment
        {
            StartDateTime = x.StartDateTime, EndDateTime = x.EndDateTime, Kind = x.IsBlocked ? "blocked" : "open",
            ScheduleId = x.ScheduleId, OccurrenceDate = x.OccurrenceDate
        }).ToListAsync(ct);
}
