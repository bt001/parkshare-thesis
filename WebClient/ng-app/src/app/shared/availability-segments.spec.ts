import { AvailabilityCalendar } from '../api/availability/availability.models';
import { daySegments, segmentTime, scheduleSummary } from './availability-segments';

describe('Effective calendar intervals',()=>{
  const base:AvailabilityCalendar={listingId:1,startDateTime:'2030-01-01T00:00:00',endDateTime:'2030-02-01T00:00:00',isAlwaysAvailable:true,segments:[],schedules:[]};
  it('clips overnight blocks at midnight and excludes fractional midnight endings',()=>{
    const data={...base,segments:[{startDateTime:'2030-01-14T21:00:00',endDateTime:'2030-01-15T08:00:00',kind:'blocked' as const}]};
    expect(daySegments(data,'2030-01-14').map(segmentTime)).toEqual(['00:00–21:00','21:00–24:00']);
    expect(daySegments(data,'2030-01-15').map(segmentTime)).toEqual(['00:00–08:00','08:00–24:00']);
    data.segments[0].endDateTime='2030-01-15T00:00:00.000';expect(daySegments(data,'2030-01-15').map(x=>x.kind)).toEqual(['available']);
  });
  it('merges adjacent open coverage and applies booked priority',()=>{
    const data={...base,isAlwaysAvailable:false,segments:[{startDateTime:'2030-01-15T08:00:00',endDateTime:'2030-01-15T12:00:00',kind:'open' as const},{startDateTime:'2030-01-15T12:00:00',endDateTime:'2030-01-15T22:00:00',kind:'open' as const},{startDateTime:'2030-01-15T09:00:00',endDateTime:'2030-01-15T10:00:00',kind:'booked' as const}]};
    const slices=daySegments(data,'2030-01-15');expect(slices.map(x=>x.kind)).toEqual(['closed','available','booked','available','closed']);expect(slices.reduce((sum,x)=>sum+x.width,0)).toBeCloseTo(100);expect(slices[3].end).toContain('22:00');
  });
  it('does not classify unknown dates as unavailable and retains short free gaps',()=>{
    expect(daySegments(undefined,'2030-01-15')).toEqual([]);expect(daySegments(base,'2031-01-15')).toEqual([]);
    const data={...base,segments:[{startDateTime:'2030-01-15T00:00:00',endDateTime:'2030-01-15T12:00:00',kind:'blocked' as const},{startDateTime:'2030-01-15T12:30:00',endDateTime:'2030-01-16T00:00:00',kind:'blocked' as const}]};
    expect(daySegments(data,'2030-01-15').filter(x=>x.kind==='available').map(segmentTime)).toEqual(['12:00–12:30']);
    data.segments[0].endDateTime='2030-01-15T12:00:00.250';data.segments[1].startDateTime='2030-01-15T12:00:00.750';expect(daySegments(data,'2030-01-15').some(x=>x.kind==='available')).toBeTrue();
  });
  it('summarizes ongoing custom frequencies without expanding occurrences',()=>{expect(scheduleSummary({listingId:1,startDateTime:'2030-01-15T21:00:00',endDateTime:'2030-01-16T08:00:00',frequency:'daily',interval:2,weekdayMask:127,isBlocked:true})).toContain('Every 2 days · 21:00–08:00 next day · No end date');});
});
