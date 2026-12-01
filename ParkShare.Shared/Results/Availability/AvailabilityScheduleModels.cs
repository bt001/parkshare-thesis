using ParkShare.Shared.Requests.Availability;
using ParkShare.Shared.Results;

namespace ParkShare.Shared.Results.Availability;

/// <summary>Result of an atomic series mutation.</summary>
public class ScheduleMutationResult : IApiResult
{
    /// <summary>Created or changed series identity.</summary>
    public long ScheduleId { get; set; }
}

/// <summary>A bounded, privacy-safe calendar response.</summary>
public class AvailabilityCalendarResult : IApiResult
{
    /// <summary>Target listing.</summary>
    public long ListingId { get; set; }
    /// <summary>Requested range start.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>Requested exclusive range end.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Whether open hours default to all day.</summary>
    public bool IsAlwaysAvailable { get; set; }
    /// <summary>Effective open/blocked/booked source intervals, without booking identities.</summary>
    public List<AvailabilitySegmentResult> Segments { get; set; } = [];
    /// <summary>Recurring rule metadata, without private booking data.</summary>
    public List<AvailabilityScheduleResult> Schedules { get; set; } = [];
}

/// <summary>A calendar interval, with optional owner schedule occurrence identity.</summary>
public class AvailabilitySegmentResult
{
    /// <summary>Interval start in Athens wall time.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>Exclusive end in Athens wall time.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Open, blocked or booked.</summary>
    public string Kind { get; set; } = "open";
    /// <summary>Recurring rule identity when applicable.</summary>
    public long? ScheduleId { get; set; }
    /// <summary>Stable original occurrence date when applicable.</summary>
    public DateTime? OccurrenceDate { get; set; }
}

/// <summary>Recurring rule metadata for display and owner editing.</summary>
public class AvailabilityScheduleResult : ScheduleMutationRequest
{
    /// <summary>Whether this rule has deliberate one-date exceptions.</summary>
    public int ExceptionCount { get; set; }
}
