import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AvailabilityService } from '../api/availability/availability.service';
import { AvailabilitySchedule } from '../api/availability/availability.models';
import { ScheduleEditorComponent } from './schedule-editor.component';

describe('ScheduleEditorComponent',()=>{
  const rule:AvailabilitySchedule={listingId:3,scheduleId:7,startDateTime:'2030-01-15T21:00:00',endDateTime:'2030-01-16T08:00:00',frequency:'weekly',interval:1,weekdayMask:31,isBlocked:true,exceptionCount:1};
  let service:jasmine.SpyObj<AvailabilityService>;
  beforeEach(()=>{service=jasmine.createSpyObj('AvailabilityService',['getCalendar','changeSchedule']);service.getCalendar.and.returnValue(of({listingId:3,startDateTime:'2030-01-01T00:00:00',endDateTime:'2030-02-01T00:00:00',isAlwaysAvailable:true,segments:[],schedules:[rule]}));service.changeSchedule.and.returnValue(of({scheduleId:7}));TestBed.configureTestingModule({providers:[{provide:AvailabilityService,useValue:service}]});});
  function fixture(){const f=TestBed.createComponent(ScheduleEditorComponent);f.componentRef.setInput('listingId',3);f.detectChanges();return f;}
  it('retains the draft and explains confirmed-booking conflicts without emitting success',()=>{const f=fixture(),c=f.componentInstance,changed=spyOn(c.changed,'emit');c.edit(rule);service.changeSchedule.and.returnValue(throwError(()=>new HttpErrorResponse({status:409,error:['Confirmed booking on 2030-01-15']})));c.save(false);expect(c.draft).toBeDefined();expect(c.error).toContain('2030-01-15');expect(changed).not.toHaveBeenCalled();});
  it('uses the original occurrence date when moving an overnight interval',()=>{const c=fixture().componentInstance;c.edit(rule);c.draft!.scope='following';c.originalDay='2030-02-01';c.occurrenceChanged();expect(c.draft!.startDateTime).toBe('2030-02-01T21:00');expect(c.draft!.endDateTime).toBe('2030-02-02T08:00');c.save(false);expect(service.changeSchedule).toHaveBeenCalledWith(jasmine.objectContaining({scope:'following',occurrenceDate:'2030-02-01',until:null}));});
  it('restores deliberate exceptions explicitly and returns all-series scope to its anchor',()=>{const c=fixture().componentInstance;c.edit(rule,{scheduleId:7,occurrenceDate:'2030-02-01',startDateTime:'2030-02-01T22:00:00',endDateTime:'2030-02-02T08:00:00',kind:'blocked'});c.save(false,true);expect(service.changeSchedule).toHaveBeenCalledWith(jasmine.objectContaining({scope:'one',resetException:true,occurrenceDate:'2030-02-01'}));c.edit(rule);c.draft!.scope='all';c.scopeChanged();expect(c.draft!.startDateTime).toBe('2030-01-15T21:00');});
});
