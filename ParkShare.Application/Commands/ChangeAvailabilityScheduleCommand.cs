using MediatR;
using ParkShare.Application.Dto;
using ParkShare.Application.Dto.Application;
using ParkShare.Application.Interfaces;

namespace ParkShare.Application.Commands;

/// <summary>Changes recurring availability using the authenticated owner identity.</summary>
public class ChangeAvailabilityScheduleCommand : IRequest<ServiceResult<ScheduleMutationResponse>>
{
    /// <summary>Authenticated owner.</summary>
    public long OwnerId { get; set; }
    /// <summary>Requested schedule mutation.</summary>
    public ScheduleChange Change { get; set; } = new();
}

/// <summary>Delegates locked schedule mutation and preserves error classification.</summary>
public class ChangeAvailabilityScheduleHandler(IAvailabilityScheduleService service) : IRequestHandler<ChangeAvailabilityScheduleCommand, ServiceResult<ScheduleMutationResponse>>
{
    /// <inheritdoc/>
    public async Task<ServiceResult<ScheduleMutationResponse>> Handle(ChangeAvailabilityScheduleCommand request, CancellationToken ct)
    {
        var result = await service.ChangeAsync(request.OwnerId, request.Change, ct);
        if (!result.IsSuccessful) return ServiceResult<ScheduleMutationResponse>.WithErrors(result);
        return ServiceResult<ScheduleMutationResponse>.Success(result.Payload);
    }
}
