namespace ParkShare.Domain.Entities;

/// <summary>A recurring Athens wall-clock availability rule with stable occurrence exceptions.</summary>
public class AvailabilitySchedule
{
    /// <summary>Series identity.</summary>
    public long Id { get; set; }
    /// <summary>Target listing identity.</summary>
    public long ListingId { get; set; }
    /// <summary>Listing owning this rule.</summary>
    public Listing Listing { get; set; } = null!;
    /// <summary>First occurrence start and recurrence anchor.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>First occurrence end, including any next-day offset.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Daily or weekly frequency.</summary>
    public string Frequency { get; set; } = "daily";
    /// <summary>Number of days or weeks between repetitions.</summary>
    public int Interval { get; set; } = 1;
    /// <summary>Monday-first weekday bit mask for weekly rules.</summary>
    public int WeekdayMask { get; set; } = 127;
    /// <summary>Inclusive final occurrence start date, or null for ongoing rules.</summary>
    public DateTime? Until { get; set; }
    /// <summary>Whether this rule blocks availability.</summary>
    public bool IsBlocked { get; set; }
    /// <summary>Optional owner note.</summary>
    public string? Note { get; set; }
    /// <summary>Individual occurrence changes retained during series edits.</summary>
    public List<AvailabilityException> Exceptions { get; set; } = [];
}

/// <summary>Suppresses or replaces one occurrence identified by its original start date.</summary>
public class AvailabilityException
{
    /// <summary>Exception identity.</summary>
    public long Id { get; set; }
    /// <summary>Parent series identity.</summary>
    public long ScheduleId { get; set; }
    /// <summary>Original occurrence start date.</summary>
    public DateTime OccurrenceDate { get; set; }
    /// <summary>Whether this occurrence is removed rather than replaced.</summary>
    public bool IsDeleted { get; set; }
    /// <summary>Replacement start.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>Replacement end.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Replacement blocked state.</summary>
    public bool IsBlocked { get; set; }
    /// <summary>Replacement owner note.</summary>
    public string? Note { get; set; }
}
