namespace ParkShare.Application.Dto.Application;

/// <summary>Application input for an atomic recurring schedule mutation.</summary>
public class ScheduleChange
{
    /// <summary>Listing being changed.</summary>
    public long ListingId { get; set; }
    /// <summary>Existing series, or null when creating.</summary>
    public long? ScheduleId { get; set; }
    /// <summary>Whether to remove the selected scope.</summary>
    public bool Delete { get; set; }
    /// <summary>Restores an original occurrence by removing its deliberate exception.</summary>
    public bool ResetException { get; set; }
    /// <summary>One, following or all occurrences.</summary>
    public string Scope { get; set; } = "all";
    /// <summary>Original selected occurrence date for one/following operations.</summary>
    public DateTime? OccurrenceDate { get; set; }
    /// <summary>New first occurrence start.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>New first occurrence end.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Daily or weekly frequency.</summary>
    public string Frequency { get; set; } = "daily";
    /// <summary>Repetition interval.</summary>
    public int Interval { get; set; } = 1;
    /// <summary>Monday-first weekday mask.</summary>
    public int WeekdayMask { get; set; } = 127;
    /// <summary>Inclusive final occurrence start date.</summary>
    public DateTime? Until { get; set; }
    /// <summary>Whether occurrences block bookings.</summary>
    public bool IsBlocked { get; set; }
    /// <summary>Owner note.</summary>
    public string? Note { get; set; }
    /// <summary>Exact existing windows replaced atomically when converting a finite series.</summary>
    public List<long> ReplaceWindowIds { get; set; } = [];
}

/// <summary>Result of an atomic series mutation.</summary>
public class ScheduleMutationResponse
{
    /// <summary>Created or changed series identity.</summary>
    public long ScheduleId { get; set; }
}

/// <summary>A bounded, privacy-safe calendar response.</summary>
public class AvailabilityCalendarResponse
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
    public List<AvailabilitySegment> Segments { get; set; } = [];
    /// <summary>Recurring rule metadata, without private booking data.</summary>
    public List<ScheduleResponse> Schedules { get; set; } = [];
}

/// <summary>A calendar interval, with optional owner schedule occurrence identity.</summary>
public class AvailabilitySegment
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
public class ScheduleResponse : ScheduleChange
{
    /// <summary>Whether this rule has deliberate one-date exceptions.</summary>
    public int ExceptionCount { get; set; }
}
