using ParkShare.Application.Dto.Application;
using ParkShare.Application.Interfaces;
using ParkShare.Application.Interfaces.Repositories;
using ParkShare.Common.Enums;

namespace ParkShare.Application.Services;

/// <inheritdoc/>
public class AvailabilityIntegrityService(IBookingRepository bookings, IAvailabilityWindowRepository windows) : IAvailabilityIntegrityService
{
    /// <inheritdoc/>
    public async Task<string?> ValidateAsync(long ownerId, long listingId, bool alwaysAvailable, CancellationToken ct)
    {
        for (var page = 1; ; page++)
        {
            var data = await bookings.GetOwnerByStatusesAsync(ownerId, listingId, [BookingStatus.Confirmed], page, 100, ct);
            foreach (var booking in data.Items)
            {
                var open = await windows.GetOpenOverlappingWindowsAsync(listingId, booking.StartDateTime, booking.EndDateTime, ct);
                if (await windows.HasBlockedOverlapAsync(listingId, booking.StartDateTime, booking.EndDateTime, ct)
                    || (!alwaysAvailable && !AvailabilityScheduleService.Covers(open.Select(x => new AvailabilitySegment { StartDateTime = x.StartDateTime, EndDateTime = x.EndDateTime }), booking.StartDateTime, booking.EndDateTime)))
                    return $"Availability conflicts with a confirmed booking: {booking.StartDateTime:yyyy-MM-dd HH:mm} – {booking.EndDateTime:yyyy-MM-dd HH:mm} (Athens time).";
            }
            if (page * 100 >= data.TotalCount || data.Items.Count == 0) return null;
        }
    }
}
