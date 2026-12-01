using ParkShare.Shared.Results;

namespace ParkShare.Shared.Requests.Availability;

/// <summary>Owner request for an atomic recurring schedule mutation.</summary>
public class ScheduleMutationRequest : IApiRequest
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

