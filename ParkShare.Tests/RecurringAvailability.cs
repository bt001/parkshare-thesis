using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using ParkShare.Application.Dto.Application;
using ParkShare.Application.Services;
using ParkShare.Domain.Entities;
using ParkShare.Infrastructure.Persistence;
using ParkShare.Infrastructure.Repositories;
using ParkShare.Infrastructure.Services;

internal static partial class Program
{
    /// <summary>Creates the recurring availability service with real transaction and SQL behavior.</summary>
    private static AvailabilityScheduleService Schedules(ParkShareDbContext db)
        => new(new ListingRepository(db), new AvailabilityScheduleRepository(db), new AvailabilityWindowRepository(db),
            new BookingRepository(db), new RepositoryTransactionCoordinator(db), NullLogger<AvailabilityScheduleService>.Instance);

    /// <summary>Verifies ongoing rules, exceptions, search integration and privacy.</summary>
    private static async Task RecurringCalendar()
    {
        var (listing, _, _) = await Fixture();
        long id;
        await using (var db = Context())
        {
            var result = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, StartDateTime = Future.Date.AddHours(21), EndDateTime = Future.Date.AddDays(1).AddHours(8), Frequency = "weekly", WeekdayMask = 31, IsBlocked = true, Note = "owner-only note" }, Ct);
            Check(result.IsSuccessful, "ongoing weekly rule saved"); id = result.Payload.ScheduleId;
            var calendar = await Schedules(db).CalendarAsync(listing, new(2050, 1, 1), new(2050, 2, 1), null, Ct);
            Check(calendar.IsSuccessful && calendar.Payload.Segments.Count > 10, "distant ongoing occurrences have no cutoff");
            Check(calendar.Payload.Schedules.Single().Note is null, "anonymous series hides owner notes");
            Check(calendar.Payload.Segments.All(x => x.Kind == "blocked" && x.EndDateTime.Hour == 8), "overnight wall times preserved");
            var found = await new ListingRepository(db).SearchAsync(null, null, null, null, null, true, null, null, null, 1, 100, Ct, Future.Date.AddHours(22), Future.Date.AddDays(1).AddHours(7));
            Check(found.Items.All(x => x.Id != listing), "SQL search excludes recurring blocks before paging");
        }
        await using (var db = Context())
        {
            var deleted = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, ScheduleId = id, Delete = true, Scope = "one", OccurrenceDate = Future.Date }, Ct);
            Check(deleted.IsSuccessful, "one occurrence removed");
            Check(!await new AvailabilityWindowRepository(db).HasBlockedOverlapAsync(listing, Future.Date.AddHours(22), Future.Date.AddHours(23), Ct), "exception affects authoritative booking source");
            Check(await new AvailabilityWindowRepository(db).HasBlockedOverlapAsync(listing, Future.Date.AddDays(1).AddHours(22), Future.Date.AddDays(1).AddHours(23), Ct), "next occurrence preserved");
        }
        await using (var db = Context())
        {
            var edited = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, ScheduleId = id, StartDateTime = Future.Date.AddHours(20), EndDateTime = Future.Date.AddDays(1).AddHours(8), Frequency = "weekly", WeekdayMask = 31, IsBlocked = true }, Ct);
            Check(edited.IsSuccessful, "whole series update retains exception");
            Check((await db.AvailabilitySchedules.Include(x => x.Exceptions).SingleAsync(x => x.Id == id)).Exceptions.Count == 1, "exception remains linked");
        }
        await using (var db = Context())
        {
            var restored = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, ScheduleId = id, Scope = "one", OccurrenceDate = Future.Date, StartDateTime = Future.Date.AddHours(20), EndDateTime = Future.Date.AddDays(1).AddHours(8), IsBlocked = true, ResetException = true }, Ct);
            Check(restored.IsSuccessful && (await db.AvailabilitySchedules.Include(x => x.Exceptions).SingleAsync(x => x.Id == id)).Exceptions.Count == 0, "restoring an occurrence removes its exception");
        }
        await using (var db = Context())
        {
            var split = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, ScheduleId = id, Scope = "following", OccurrenceDate = Future.Date.AddDays(1), StartDateTime = Future.Date.AddDays(1).AddHours(19), EndDateTime = Future.Date.AddDays(2).AddHours(8), Frequency = "weekly", WeekdayMask = 31, IsBlocked = true }, Ct);
            Check(split.IsSuccessful && split.Payload.ScheduleId != id, "future edits split series");
            Check((await db.AvailabilitySchedules.FindAsync(id))!.Until == Future.Date, "prior portion preserved");
        }
    }

    /// <summary>Verifies custom intervals, distant dates, clock transitions and recurring listing locks.</summary>
    private static async Task RecurringPatterns()
    {
        var (listing, _, _) = await Fixture();
        await using (var db = Context())
        {
            var result = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, StartDateTime = Future.Date.AddHours(21), EndDateTime = Future.Date.AddDays(1).AddHours(8), Frequency = "daily", Interval = 2, IsBlocked = true }, Ct);
            Check(result.IsSuccessful, "every two days saved");
            var repo = new AvailabilityWindowRepository(db);
            Check(await repo.HasBlockedOverlapAsync(listing, Future.Date.AddHours(22), Future.Date.AddHours(23), Ct), "daily anchor included");
            Check(!await repo.HasBlockedOverlapAsync(listing, Future.Date.AddDays(1).AddHours(22), Future.Date.AddDays(1).AddHours(23), Ct), "alternate day clear");
            Check(await repo.HasBlockedOverlapAsync(listing, Future.Date.AddDays(2).AddHours(22), Future.Date.AddDays(2).AddHours(23), Ct), "every two days repeats");
            var calendar = await Schedules(db).CalendarAsync(listing, new(2030, 3, 29), new(2030, 4, 3), _owner, Ct);
            Check(calendar.Payload.Segments.Where(x => x.ScheduleId.HasValue).All(x => x.StartDateTime.Hour == 21 && x.EndDateTime.Hour == 8), "seasonal change preserves Athens wall-clock recurrence");
        }
        var (weekly, _, _) = await Fixture();
        await Race(weekly, async db => Check((await Schedules(db).ChangeAsync(_owner, new() { ListingId = weekly, StartDateTime = Future, EndDateTime = Future.AddHours(1), Frequency = "weekly", Interval = 2, WeekdayMask = 2, IsBlocked = true }, Ct)).IsSuccessful, "recurrence waits on listing lock"),
            async db => Check((await Availability(db).CreateAsync(weekly, _owner, Future.AddHours(4), Future.AddHours(5), true, null, Ct)).IsSuccessful, "one-off shares lock"));
        await using (var db = Context())
        {
            var repo = new AvailabilityWindowRepository(db);
            Check(!await repo.HasBlockedOverlapAsync(weekly, Future.AddDays(7), Future.AddDays(7).AddMinutes(30), Ct), "alternate week clear");
            Check(await repo.HasBlockedOverlapAsync(weekly, Future.AddDays(14), Future.AddDays(14).AddMinutes(30), Ct), "Monday-anchored alternate week repeats");
        }
    }

    /// <summary>Checks atomic booking protection, conversion equivalence, interval unions and calendar range limits.</summary>
    private static async Task RecurringTransactions()
    {
        var (listing, first, _) = await Fixture();
        await using (var db = Context()) Check((await BookingService(db).ApproveAndRejectOverlappingPendingAsync(first, _owner, Ct)).IsSuccessful, "fixture confirmed");
        await using (var db = Context())
        {
            var conflict = await Schedules(db).ChangeAsync(_owner, new() { ListingId = listing, StartDateTime = Future, EndDateTime = Future.AddHours(1), IsBlocked = true }, Ct);
            Check(conflict.IsConflict && conflict.ErrorsSummary.Contains(Future.ToString("yyyy-MM-dd")), "conflict identifies date");
        }
        await using (var db = Context()) Check(!await db.AvailabilitySchedules.AnyAsync(x => x.ListingId == listing), "failed rule fully rolled back");
        await using (var db = Context())
        {
            var invalid = await Schedules(db).ChangeAsync(_renter, new() { ListingId = listing, StartDateTime = Future.AddHours(5), EndDateTime = Future.AddHours(6), IsBlocked = true }, Ct);
            Check(!invalid.IsSuccessful, "non-owner denied");
            Check(!(await Schedules(db).CalendarAsync(listing, Future, Future.AddYears(2), null, Ct)).IsSuccessful, "calendar payload stays bounded");
            var open = new Listing { OwnerId = _owner, Title = "Recurring open", Description = "Test", IsAlwaysAvailable = false };
            db.Listings.Add(open); await db.SaveChangesAsync();
            var rows = Enumerable.Range(0, 3).Select(i => new AvailabilityWindow { ListingId = open.Id, StartDateTime = Future.Date.AddDays(i).AddHours(8), EndDateTime = Future.Date.AddDays(i).AddHours(22) }).ToList();
            db.AvailabilityWindows.AddRange(rows); await db.SaveChangesAsync();
            var result = await Schedules(db).ChangeAsync(_owner, new() { ListingId = open.Id, StartDateTime = rows[0].StartDateTime, EndDateTime = rows[0].EndDateTime, Until = Future.Date.AddDays(2), ReplaceWindowIds = rows.Select(x => x.Id).ToList() }, Ct);
            Check(result.IsSuccessful && !await db.AvailabilityWindows.AnyAsync(x => x.ListingId == open.Id), "finite conversion replaces exact rows atomically");
            Check((await new AvailabilityWindowRepository(db).GetOpenOverlappingWindowsAsync(open.Id, Future.Date, Future.Date.AddDays(3), Ct)).Count == 3, "converted coverage equivalent");
            var search = await new ListingRepository(db).SearchAsync(null, null, null, null, null, true, null, "Recurring open", null, 1, 1, Ct, Future.Date.AddHours(8), Future.Date.AddHours(22));
            Check(search.TotalCount == 1 && search.Items.Count == 1 && search.Items[0].Id == open.Id, "recurring open coverage participates in count and page selection");
            var closed = await new ListingRepository(db).SearchAsync(null, null, null, null, null, true, null, "Recurring open", null, 1, 1, Ct, Future.Date.AddHours(22), Future.Date.AddHours(23));
            Check(closed.TotalCount == 0 && closed.Items.Count == 0, "closed recurring hours excluded before count/paging");
        }
    }
}
