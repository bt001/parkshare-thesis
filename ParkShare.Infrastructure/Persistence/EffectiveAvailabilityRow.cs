namespace ParkShare.Infrastructure.Persistence;

/// <summary>Read-only projection from the effective availability SQL function.</summary>
public class EffectiveAvailabilityRow
{
    /// <summary>Target listing.</summary>
    public long ListingId { get; set; }
    /// <summary>Interval start.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>Exclusive interval end.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Whether the interval blocks availability.</summary>
    public bool IsBlocked { get; set; }
    /// <summary>Parent recurrence identity, if generated.</summary>
    public long? ScheduleId { get; set; }
    /// <summary>Stable original occurrence start date.</summary>
    public DateTime? OccurrenceDate { get; set; }
}
