using MediatR;
using ParkShare.Application.Dto;
using ParkShare.Application.Dto.Application;
using ParkShare.Application.Interfaces;

namespace ParkShare.Application.Queries;

/// <summary>Requests a finite listing calendar and recurrence metadata.</summary>
public class GetAvailabilityCalendarQuery : IRequest<ServiceResult<AvailabilityCalendarResponse>>
{
    /// <summary>Listing identity.</summary>
    public long ListingId { get; set; }
    /// <summary>Range start.</summary>
    public DateTime StartDateTime { get; set; }
    /// <summary>Exclusive range end.</summary>
    public DateTime EndDateTime { get; set; }
    /// <summary>Authenticated owner for private schedule editing, or null for public data.</summary>
    public long? OwnerId { get; set; }
}

/// <summary>Delegates calendar composition and preserves failures.</summary>
public class GetAvailabilityCalendarHandler(IAvailabilityScheduleService service) : IRequestHandler<GetAvailabilityCalendarQuery, ServiceResult<AvailabilityCalendarResponse>>
{
    /// <inheritdoc/>
    public async Task<ServiceResult<AvailabilityCalendarResponse>> Handle(GetAvailabilityCalendarQuery request, CancellationToken ct)
    {
        var result = await service.CalendarAsync(request.ListingId, request.StartDateTime, request.EndDateTime, request.OwnerId, ct);
        if (!result.IsSuccessful) return ServiceResult<AvailabilityCalendarResponse>.WithErrors(result);
        return ServiceResult<AvailabilityCalendarResponse>.Success(result.Payload);
    }
}
