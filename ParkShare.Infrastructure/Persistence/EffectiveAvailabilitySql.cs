namespace ParkShare.Infrastructure.Persistence;

/// <summary>Defines the shared, range-bounded SQL source for recurring and one-off windows.</summary>
public static class EffectiveAvailabilitySql
{
    /// <summary>Creates the effective-window function without a materialization horizon.</summary>
    public const string Create = """
CREATE OR ALTER FUNCTION dbo.EffectiveAvailability
(@listingId bigint, @start datetime2, @end datetime2)
RETURNS TABLE AS RETURN
WITH Digits AS (SELECT n FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9)) d(n)),
Bounds AS (SELECT CAST(CASE WHEN @start >= '0001-01-08' THEN DATEADD(day,-7,@start) ELSE CAST('0001-01-01' AS datetime2) END AS date) AS FirstDay),
Numbers AS (
 SELECT TOP (CASE WHEN @end > @start THEN DATEDIFF(day,(SELECT FirstDay FROM Bounds),@end)+1 ELSE 0 END)
 ROW_NUMBER() OVER(ORDER BY (SELECT NULL))-1 AS n
 FROM Digits a CROSS JOIN Digits b CROSS JOIN Digits c CROSS JOIN Digits d
 CROSS JOIN Digits e CROSS JOIN Digits f CROSS JOIN Digits g
),
Dates AS (SELECT DATEADD(day,CAST(n AS int),FirstDay) AS Day FROM Numbers CROSS JOIN Bounds),
Occurrences AS (
 SELECT s.ListingId,s.Id AS ScheduleId,d.Day AS OccurrenceDate,s.IsBlocked,
 DATEADD(second,DATEDIFF(second,CAST(s.StartDateTime AS date),s.StartDateTime),CAST(d.Day AS datetime2)) AS StartDateTime,
 DATEADD(second,DATEDIFF(second,CAST(s.StartDateTime AS date),s.EndDateTime),CAST(d.Day AS datetime2)) AS EndDateTime
 FROM AvailabilitySchedules s CROSS JOIN Dates d
 WHERE (@listingId=0 OR s.ListingId=@listingId)
 AND d.Day >= CAST(s.StartDateTime AS date) AND (s.Until IS NULL OR d.Day <= CAST(s.Until AS date))
 AND ((s.Frequency='daily' AND DATEDIFF(day,CAST(s.StartDateTime AS date),d.Day)%s.Interval=0)
 OR (s.Frequency='weekly' AND
 (DATEDIFF(day,DATEADD(day,-(DATEDIFF(day,CAST('0001-01-01' AS date),CAST(s.StartDateTime AS date))%7),CAST(s.StartDateTime AS date)),d.Day)/7)%s.Interval=0
 AND (s.WeekdayMask & CAST(POWER(2,DATEDIFF(day,CAST('0001-01-01' AS date),d.Day)%7) AS int))<>0))
 AND NOT EXISTS(SELECT 1 FROM AvailabilityException x WHERE x.ScheduleId=s.Id AND x.OccurrenceDate=d.Day)
),
Windows AS (
 SELECT ListingId,StartDateTime,EndDateTime,IsBlocked,CAST(NULL AS bigint) AS ScheduleId,CAST(NULL AS date) AS OccurrenceDate FROM AvailabilityWindows
 WHERE (@listingId=0 OR ListingId=@listingId) AND StartDateTime<@end AND EndDateTime>@start
 UNION ALL
 SELECT ListingId,StartDateTime,EndDateTime,IsBlocked,ScheduleId,OccurrenceDate FROM Occurrences
 WHERE StartDateTime<@end AND EndDateTime>@start
 UNION ALL
 SELECT s.ListingId,x.StartDateTime,x.EndDateTime,x.IsBlocked,s.Id,x.OccurrenceDate
 FROM AvailabilityException x JOIN AvailabilitySchedules s ON s.Id=x.ScheduleId
 WHERE (@listingId=0 OR s.ListingId=@listingId) AND x.IsDeleted=0
 AND x.StartDateTime<@end AND x.EndDateTime>@start
 AND x.OccurrenceDate>=CAST(s.StartDateTime AS date) AND (s.Until IS NULL OR x.OccurrenceDate<=CAST(s.Until AS date))
)
SELECT ListingId,StartDateTime,EndDateTime,IsBlocked,ScheduleId,OccurrenceDate FROM Windows
""";
}
