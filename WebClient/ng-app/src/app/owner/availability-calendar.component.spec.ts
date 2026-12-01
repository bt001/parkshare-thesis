import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AvailabilityService } from '../api/availability/availability.service';
import { AvailabilityCalendar } from '../api/availability/availability.models';
import { AvailabilityCalendarComponent } from './availability-calendar.component';

describe('AvailabilityCalendarComponent', () => {
  let fixture: ComponentFixture<AvailabilityCalendarComponent>;
  let component: AvailabilityCalendarComponent;
  let service: jasmine.SpyObj<AvailabilityService>;
  const snapshot = (): AvailabilityCalendar => ({listingId:3,startDateTime:'2030-01-01T00:00:00',endDateTime:'2030-02-01T00:00:00',isAlwaysAvailable:true,segments:[{startDateTime:'2030-01-14T21:00:00',endDateTime:'2030-01-15T08:00:00',kind:'blocked',scheduleId:1,occurrenceDate:'2030-01-14'}],schedules:[]});
  beforeEach(() => {
    service=jasmine.createSpyObj('AvailabilityService',['getCalendar']);service.getCalendar.and.returnValue(of(snapshot()));
    TestBed.configureTestingModule({imports:[AvailabilityCalendarComponent],providers:[{provide:AvailabilityService,useValue:service}]});
    fixture=TestBed.createComponent(AvailabilityCalendarComponent);component=fixture.componentInstance;component.month='2030-01-01';component.selected='2030-01-15';fixture.componentRef.setInput('listingId',3);fixture.detectChanges();
  });
  it('uses Monday alignment, leap years and year boundaries',()=>{component.month='2024-02-01';expect(component.days.filter(Boolean).length).toBe(29);expect(component.days[3]).toBe('2024-02-01');component.month='2030-12-01';component.moveMonth(1);expect(component.month).toBe('2031-01-01');});
  it('requests a bounded owner month and clips overnight time to the selected day',()=>{expect(service.getCalendar).toHaveBeenCalledWith(3,'2030-01-01T00:00:00','2030-02-01T00:00:00',true);expect(component.label('2030-01-15')).toContain('blocked 00:00–08:00');expect(fixture.nativeElement.querySelector('aside').textContent).toContain('08:00');});
  it('keeps fully unavailable days inspectable by the owner',()=>{component.calendar={...snapshot(),isAlwaysAvailable:false,segments:[]};fixture.detectChanges();const button=fixture.nativeElement.querySelector('.day');expect(button.disabled).toBeFalse();button.click();fixture.detectChanges();expect(button.getAttribute('aria-pressed')).toBe('true');expect(fixture.nativeElement.querySelector('aside').textContent).toContain('Closed');});
  it('clears stale snapshots on failure and supports retry',()=>{service.getCalendar.and.returnValue(throwError(()=>new Error('offline')));component.load();expect(component.calendar).toBeUndefined();expect(component.error).toContain('unknown');service.getCalendar.and.returnValue(of(snapshot()));component.load();expect(component.error).toBe('');expect(component.calendar).toBeDefined();});
  it('cancels stale requests and destruction without replacing selected dates',()=>{const pending=new Subject<AvailabilityCalendar>();service.getCalendar.and.returnValue(pending);fixture.componentRef.setInput('revision',1);fixture.detectChanges();expect(component.selected).toBe('2030-01-15');expect(pending.observed).toBeTrue();component.load();expect(component.calendar).toBeUndefined();fixture.destroy();expect(pending.observed).toBeFalse();});
  it('emits the original recurring occurrence for scope-aware editing',()=>{const emit=spyOn(component.editOccurrence,'emit');fixture.nativeElement.querySelector('.edit-occurrence').click();expect(emit).toHaveBeenCalledWith(jasmine.objectContaining({scheduleId:1,occurrenceDate:'2030-01-14'}));});
});
