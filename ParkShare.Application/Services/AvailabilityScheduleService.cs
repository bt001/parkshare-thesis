using Microsoft.Extensions.Logging;
using ParkShare.Application.Dto;
using ParkShare.Application.Dto.Application;
using ParkShare.Application.Interfaces;
using ParkShare.Application.Interfaces.Repositories;
using ParkShare.Common.Enums;
using ParkShare.Domain.Entities;

namespace ParkShare.Application.Services;

/// <inheritdoc/>
public class AvailabilityScheduleService(
    IListingRepository listings, IAvailabilityScheduleRepository schedules,
    IAvailabilityWindowRepository windows, IBookingRepository bookings,
    IRepositoryTransactionCoordinator transactions, ILogger<AvailabilityScheduleService> logger) : IAvailabilityScheduleService
{
    /// <inheritdoc/>
    public async Task<ServiceResult<ScheduleMutationResponse>> ChangeAsync(long ownerId, ScheduleChange change, CancellationToken ct)
    {
        try
        {
            var validation = Validate(change);
            if (validation is not null) return ServiceResult<ScheduleMutationResponse>.WithError(validation);
            await using var transaction = await transactions.BeginTransactionAsync(ct);
            await listings.LockAsync(change.ListingId, ct);
            var listing = await listings.GetByIdAsNoTrackingAsync(change.ListingId, ct);
            if (listing is null) return ServiceResult<ScheduleMutationResponse>.WithError("Listing not found.");
            if (listing.OwnerId != ownerId) return ServiceResult<ScheduleMutationResponse>.WithError("Not authorized to change this schedule.");
            if (!change.Delete && !change.IsBlocked && listing.IsAlwaysAvailable)
                return ServiceResult<ScheduleMutationResponse>.WithError("Always-available listings cannot add open schedules.");
            var rules = await schedules.GetAsync(change.ListingId, ct);
            var target = rules.FirstOrDefault(x => x.Id == change.ScheduleId);
            if (change.ScheduleId.HasValue && target is null) return ServiceResult<ScheduleMutationResponse>.WithError("Schedule not found.");
            if (change.Delete && target is null) return ServiceResult<ScheduleMutationResponse>.WithError("Schedule not found.");
            AvailabilitySchedule result;
            if (target is null)
            {
                result = Rule(change);
                schedules.Add(result);
            }
            else if (change.Scope == "one")
            {
                var date = change.OccurrenceDate!.Value.Date;
                if (!Occurs(target, date)) return ServiceResult<ScheduleMutationResponse>.WithError("Choose an original occurrence date in this series.");
                var exception = target.Exceptions.FirstOrDefault(x => x.OccurrenceDate == date);
                if (change.ResetException)
                {
                    if (exception is not null) target.Exceptions.Remove(exception);
                }
                else
                {
                    if (exception is null) { exception = new() { OccurrenceDate = date }; target.Exceptions.Add(exception); }
                    exception.IsDeleted = change.Delete;
                    exception.StartDateTime = change.StartDateTime;
                    exception.EndDateTime = change.EndDateTime;
                    exception.IsBlocked = change.IsBlocked;
                    exception.Note = change.Note?.Trim();
                }
                result = target;
            }
            else if (change.Scope == "following")
            {
                var date = change.OccurrenceDate!.Value.Date;
                if (!Occurs(target, date)) return ServiceResult<ScheduleMutationResponse>.WithError("Choose an original occurrence date in this series.");
                var moved = target.Exceptions.Where(x => x.OccurrenceDate >= date).ToList();
                target.Until = date.AddDays(-1);
                result = target;
                if (!change.Delete)
                {
                    result = Rule(change);
                    if (result.StartDateTime.Date < date) return ServiceResult<ScheduleMutationResponse>.WithError("The revised schedule cannot start before the selected occurrence.");
                    var orphan = moved.FirstOrDefault(x => !Occurs(result, x.OccurrenceDate));
                    if (orphan is not null) return ExceptionConflict(orphan.OccurrenceDate);
                    foreach (var exception in moved) { target.Exceptions.Remove(exception); result.Exceptions.Add(exception); }
                    schedules.Add(result);
                }
            }
            else
            {
                result = target;
                if (change.Delete) schedules.Remove(target);
                else
                {
                    var updated = Rule(change);
                    var orphan = target.Exceptions.FirstOrDefault(x => !Occurs(updated, x.OccurrenceDate));
                    if (orphan is not null) return ExceptionConflict(orphan.OccurrenceDate);
                    Copy(updated, target);
                }
            }
            if (change.ReplaceWindowIds.Count > 0)
            {
                if (change.ScheduleId.HasValue || change.Delete || !change.Until.HasValue)
                    return ServiceResult<ScheduleMutationResponse>.WithError("Window conversion requires a new finite schedule.");
                var candidates = await windows.GetByListingAsync(change.ListingId, null, null, ct);
                var selected = candidates.Where(x => change.ReplaceWindowIds.Contains(x.Id)).ToList();
                if (selected.Count != change.ReplaceWindowIds.Count || !Equivalent(result, selected))
                    return ServiceResult<ScheduleMutationResponse>.Conflict("The selected windows no longer exactly match this schedule. Refresh before converting.");
                foreach (var window in selected)
                {
                    var tracked = await windows.GetByIdAsync(window.Id, ct);
                    await windows.DeleteAsync(tracked!, ct);
                }
            }
            await schedules.SaveAsync(ct);
            var conflicts = await ConflictsAsync(listing, ct);
            if (conflicts.Count > 0)
                return ServiceResult<ScheduleMutationResponse>.Conflict("Schedule conflicts with confirmed bookings (Athens time): " + string.Join("; ", conflicts));
            await transaction.CommitAsync(ct);
            return ServiceResult<ScheduleMutationResponse>.Success(new() { ScheduleId = result.Id });
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception ex)
        {
            logger.LogError(ex, "Recurring availability mutation failed for listing {ListingId}.", change.ListingId);
            return ServiceResult<ScheduleMutationResponse>.WithError("The schedule could not be saved. Please try again.");
        }
    }

    /// <inheritdoc/>
    public async Task<ServiceResult<AvailabilityCalendarResponse>> CalendarAsync(long listingId, DateTime start, DateTime end, long? ownerId, CancellationToken ct)
    {
        try
        {
            if (start.Kind != DateTimeKind.Unspecified || end.Kind != DateTimeKind.Unspecified || start >= end || (end - start).TotalDays > 366)
                return ServiceResult<AvailabilityCalendarResponse>.WithError("Choose an Athens calendar range of at most 366 days.");
            var listing = await listings.GetByIdAsNoTrackingAsync(listingId, ct);
            if (listing is null) return ServiceResult<AvailabilityCalendarResponse>.WithError("Listing not found.");
            if (ownerId.HasValue && ownerId != listing.OwnerId) return ServiceResult<AvailabilityCalendarResponse>.WithError("Not authorized to view this owner calendar.");
            var segments = await schedules.GetSegmentsAsync(listingId, start, end, ct);
            foreach (var booking in await ConfirmedAsync(listing.OwnerId, listingId, ct))
                if (booking.StartDateTime < end && booking.EndDateTime > start)
                    segments.Add(new() { StartDateTime = booking.StartDateTime, EndDateTime = booking.EndDateTime, Kind = "booked" });
            var rules = await schedules.GetAsync(listingId, ct);
            return ServiceResult<AvailabilityCalendarResponse>.Success(new()
            {
                ListingId = listingId, StartDateTime = start, EndDateTime = end, IsAlwaysAvailable = listing.IsAlwaysAvailable,
                Segments = segments.OrderBy(x => x.StartDateTime).ToList(),
                Schedules = rules.Select(x => new ScheduleResponse
                {
                    ListingId = x.ListingId, ScheduleId = x.Id, StartDateTime = x.StartDateTime, EndDateTime = x.EndDateTime,
                    Frequency = x.Frequency, Interval = x.Interval, WeekdayMask = x.WeekdayMask, Until = x.Until,
                    IsBlocked = x.IsBlocked, Note = ownerId.HasValue ? x.Note : null, ExceptionCount = ownerId.HasValue ? x.Exceptions.Count : 0
                }).ToList()
            });
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception ex)
        {
            logger.LogError(ex, "Availability calendar read failed for listing {ListingId}.", listingId);
            return ServiceResult<AvailabilityCalendarResponse>.WithError("Availability is temporarily unknown. Please try again.");
        }
    }

    /// <summary>Returns all confirmed bookings without losing later pages.</summary>
    private async Task<List<Booking>> ConfirmedAsync(long ownerId, long listingId, CancellationToken ct)
    {
        var result = new List<Booking>();
        for (var page = 1; ; page++)
        {
            var data = await bookings.GetOwnerByStatusesAsync(ownerId, listingId, [BookingStatus.Confirmed], page, 100, ct);
            result.AddRange(data.Items);
            if (result.Count >= data.TotalCount || data.Items.Count == 0) return result;
        }
    }

    /// <summary>Checks every affected confirmed booking against the post-mutation effective calendar.</summary>
    private async Task<List<string>> ConflictsAsync(Listing listing, CancellationToken ct)
    {
        var conflicts = new List<string>();
        foreach (var booking in await ConfirmedAsync(listing.OwnerId, listing.Id, ct))
        {
            var intervals = await schedules.GetSegmentsAsync(listing.Id, booking.StartDateTime, booking.EndDateTime, ct);
            if (intervals.Any(x => x.Kind == "blocked") || (!listing.IsAlwaysAvailable && !Covers(intervals, booking.StartDateTime, booking.EndDateTime)))
                conflicts.Add($"{booking.StartDateTime:yyyy-MM-dd HH:mm} – {booking.EndDateTime:yyyy-MM-dd HH:mm}");
        }
        return conflicts;
    }

    /// <summary>Checks union coverage without treating adjacent open intervals as a gap.</summary>
    public static bool Covers(IEnumerable<AvailabilitySegment> intervals, DateTime start, DateTime end)
    {
        var covered = start;
        foreach (var window in intervals.Where(x => x.Kind == "open").OrderBy(x => x.StartDateTime))
        {
            if (window.EndDateTime <= covered) continue;
            if (window.StartDateTime > covered) return false;
            covered = window.EndDateTime;
            if (covered >= end) return true;
        }
        return false;
    }

    /// <summary>Checks whether a date is an original occurrence using a Monday week anchor.</summary>
    public static bool Occurs(AvailabilitySchedule rule, DateTime date)
    {
        date = date.Date;
        if (date < rule.StartDateTime.Date || (rule.Until.HasValue && date > rule.Until.Value.Date)) return false;
        if (rule.Frequency == "daily") return (date - rule.StartDateTime.Date).Days % rule.Interval == 0;
        var anchor = rule.StartDateTime.Date.AddDays(-((int)rule.StartDateTime.DayOfWeek + 6) % 7);
        return ((date - anchor).Days / 7) % rule.Interval == 0 && (rule.WeekdayMask & (1 << (((int)date.DayOfWeek + 6) % 7))) != 0;
    }

    /// <summary>Validates an entire mutation before any writes.</summary>
    private static string? Validate(ScheduleChange x)
    {
        if (x.ListingId <= 0 || x.Scope is not ("one" or "following" or "all")) return "Choose a valid listing and editing scope.";
        if (x.Scope != "all" && (!x.ScheduleId.HasValue || !x.OccurrenceDate.HasValue || x.OccurrenceDate.Value.Kind != DateTimeKind.Unspecified)) return "Choose the original occurrence date.";
        if (x.Delete) return null;
        if (x.StartDateTime.Kind != DateTimeKind.Unspecified || x.EndDateTime.Kind != DateTimeKind.Unspecified || x.StartDateTime >= x.EndDateTime || (x.EndDateTime - x.StartDateTime).TotalDays > 7)
            return "Choose an Athens period ending after its start, within seven days.";
        if (x.Frequency is not ("daily" or "weekly") || x.Interval < 1 || x.Interval > 365 || x.WeekdayMask < 1 || x.WeekdayMask > 127) return "Choose a valid daily or weekly repeat pattern.";
        if (x.Until.HasValue && (x.Until.Value.Kind != DateTimeKind.Unspecified || x.Until.Value.Date < x.StartDateTime.Date)) return "The final date cannot precede the first occurrence.";
        if (x.Note?.Length > 500 || x.ReplaceWindowIds.Distinct().Count() != x.ReplaceWindowIds.Count) return "Check the note and selected windows.";
        return null;
    }

    /// <summary>Builds a rule from validated application data.</summary>
    private static AvailabilitySchedule Rule(ScheduleChange x) => new()
    {
        ListingId = x.ListingId, StartDateTime = x.StartDateTime, EndDateTime = x.EndDateTime, Frequency = x.Frequency,
        Interval = x.Interval, WeekdayMask = x.WeekdayMask, Until = x.Until?.Date, IsBlocked = x.IsBlocked, Note = x.Note?.Trim()
    };

    /// <summary>Copies scalar rule values while preserving identity and deliberate exceptions.</summary>
    private static void Copy(AvailabilitySchedule source, AvailabilitySchedule target)
    {
        target.StartDateTime = source.StartDateTime; target.EndDateTime = source.EndDateTime; target.Frequency = source.Frequency;
        target.Interval = source.Interval; target.WeekdayMask = source.WeekdayMask; target.Until = source.Until;
        target.IsBlocked = source.IsBlocked; target.Note = source.Note;
    }

    /// <summary>Requires owner review when an edit would detach an existing exception.</summary>
    private static ServiceResult<ScheduleMutationResponse> ExceptionConflict(DateTime date)
        => ServiceResult<ScheduleMutationResponse>.Conflict($"Review the exception on {date:yyyy-MM-dd} before changing this repeat pattern. Choose This occurrence and that original date to edit it or restore the original occurrence.");

    /// <summary>Verifies finite demo conversion has exactly the original occurrence coverage.</summary>
    private static bool Equivalent(AvailabilitySchedule rule, List<AvailabilityWindow> selected)
    {
        if (!rule.Until.HasValue || (rule.Until.Value - rule.StartDateTime.Date).TotalDays > 366) return false;
        var count = 0;
        for (var day = rule.StartDateTime.Date; day <= rule.Until.Value; day = day.AddDays(1))
        {
            if (!Occurs(rule, day)) continue;
            var start = day + rule.StartDateTime.TimeOfDay;
            var end = start + (rule.EndDateTime - rule.StartDateTime);
            if (selected.Count(x => x.StartDateTime == start && x.EndDateTime == end && x.IsBlocked == rule.IsBlocked) != 1) return false;
            count++;
        }
        return selected.Count == count;
    }
}
