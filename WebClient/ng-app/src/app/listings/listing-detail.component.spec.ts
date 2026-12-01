import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { BookingResult } from '../api/bookings/booking.models';

import { AuthService } from '../api/auth/auth.service';
import { AvailabilityService } from '../api/availability/availability.service';
import { BookingService } from '../api/bookings/booking.service';
import { ListingService } from '../api/listings/listing.service';
import { ListingDetailComponent } from './listing-detail.component';

describe('ListingDetailComponent', () => {
  let component: ListingDetailComponent;
  let fixture: ComponentFixture<ListingDetailComponent>;
  const listingService = jasmine.createSpyObj<ListingService>('ListingService', ['getById']);
  const availabilityService = jasmine.createSpyObj<AvailabilityService>('AvailabilityService', ['getForListing', 'getCalendar']);
  const bookingService = jasmine.createSpyObj<BookingService>('BookingService', ['create']);
  const authService = jasmine.createSpyObj<AuthService>('AuthService', [], {
    session: {
      userId: 1,
      userName: 'renter',
      email: 'renter@example.com',
      role: 'Renter',
      name: 'Renter User',
      accessToken: 'token',
      accessTokenExpiresAt: '2099-01-01T00:00:00Z',
      tokenType: 'Bearer',
      refreshToken: 'refresh',
      refreshTokenExpiresAt: '2099-01-02T00:00:00Z'
    }
  });

  const listing = {
    amenities: [{ id: 1, name: 'Lighting' }],
    id: 10,
    ownerId: 2,
    title: 'Always-open city space',
    description: 'A secure space close to the center.',
    address: '1 Center Road',
    latitude: 44.43,
    longitude: 26.1,
    size: 'Medium',
    pricePerHour: 10,
    isActive: true,
    isAlwaysAvailable: true,
    createdAt: '2026-07-13T08:00:00'
  };

  const openWindow = {
    availabilityWindowId: 4,
    listingId: 10,
    listingTitle: listing.title,
    startDateTime: '2099-07-14T09:00:00',
    endDateTime: '2099-07-14T11:00:00',
    isBlocked: false,
    note: null,
    createdAt: '2026-07-13T08:00:00'
  };

  const blockedWindow = {
    ...openWindow,
    availabilityWindowId: 5,
    startDateTime: '2099-07-15T09:00:00',
    endDateTime: '2099-07-15T11:00:00',
    isBlocked: true,
    note: 'Owner use'
  };

  beforeEach(async () => {
    availabilityService.getCalendar.and.returnValue(of({listingId:3,startDateTime:'2030-01-01T00:00:00',endDateTime:'2030-02-01T00:00:00',isAlwaysAvailable:false,segments:[],schedules:[]}));
    listingService.getById.calls.reset();
    availabilityService.getForListing.calls.reset();
    bookingService.create.calls.reset();
    listingService.getById.and.returnValue(of(listing));
    availabilityService.getForListing.and.returnValue(of({
      listingId: 10,
      totalCount: 2,
      items: [openWindow, blockedWindow]
    }));
    bookingService.create.and.returnValue(of({
      bookingId: 99,
      listingId: 10,
      renterId: 1,
      ownerId: 2,
      startDateTime: openWindow.startDateTime,
      endDateTime: openWindow.endDateTime,
      status: 0,
      statusText: 'Pending',
      createdAt: '2026-07-13T09:00:00'
    }));

    await TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      imports: [ListingDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '10' }) } } },
        { provide: ListingService, useValue: listingService },
        { provide: AvailabilityService, useValue: availabilityService },
        { provide: BookingService, useValue: bookingService },
        { provide: AuthService, useValue: authService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ListingDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays saved amenities and an empty state', () => {
    expect(fixture.nativeElement.textContent).toContain('Lighting');
    component.listing = { ...listing, amenities: [] };
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No amenities listed.');
  });

  it('loads listing details and future availability together', () => {
    expect(listingService.getById).toHaveBeenCalledWith(10);
    expect(availabilityService.getForListing).toHaveBeenCalledWith(10, component.minimumDateTime);
    expect(component.openWindows).toEqual([openWindow]);
    expect(component.blockedWindows).toEqual([blockedWindow]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('generally available at any time');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Owner use');
  });

  it('prefills the form from an open window and submits a booking', () => {
    component.selectWindow(openWindow);
    component.submitBooking();
    fixture.detectChanges();

    expect(component.bookingForm.getRawValue()).toEqual({
      startDateTime: '2099-07-14T09:00',
      endDateTime: '2099-07-14T11:00'
    });
    expect(bookingService.create).toHaveBeenCalledWith({
      listingId: 10,
      startDateTime: '2099-07-14T09:00',
      endDateTime: '2099-07-14T11:00'
    });
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Request #99 sent');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Awaiting owner approval');
    expect(fixture.nativeElement.querySelector('[role="status"] a[href="/bookings"]')?.textContent).toContain('View my bookings');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('confirms the submitted interval despite edits during the request and prevents implicit resubmission', () => {
    const pending = new Subject<BookingResult>();
    bookingService.create.and.returnValue(pending);
    component.selectWindow(openWindow);
    component.submitBooking();
    expect(component.canSelectWindow(openWindow)).toBeFalse();
    component.selectWindow({ ...openWindow, endDateTime: '2099-07-14T12:00:00' });
    expect(component.bookingForm.controls.endDateTime.value).toBe('2099-07-14T11:00');
    component.bookingForm.setValue({ startDateTime: '2099-07-20T15:00', endDateTime: '2099-07-20T16:00' });
    pending.next({ bookingId: 99 } as BookingResult); pending.complete();
    fixture.detectChanges();
    expect(component.submittedPeriod).toEqual({ startDateTime: '2099-07-14T09:00', endDateTime: '2099-07-14T11:00' });
    expect(fixture.nativeElement.querySelector('.confirmation-period').textContent).toContain('14 Jul 2099');
    expect(fixture.nativeElement.querySelector('.confirmation-period').textContent).not.toContain('20 Jul');
    component.selectWindow(openWindow); component.submitBooking();
    expect(bookingService.create).toHaveBeenCalledTimes(1);
    fixture.nativeElement.querySelector('.another-request').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(component.bookingForm.getRawValue()).toEqual({ startDateTime: '', endDateTime: '' });
    expect(component.submittedPeriod).toBeUndefined();
    expect(component.selectedWindowId).toBeUndefined();
    expect(component.canSelectWindow(openWindow)).toBeTrue();
    component.selectWindow(openWindow); component.submitBooking();
    expect(bookingService.create).toHaveBeenCalledTimes(2);
  });

  it('bounds both schedule groups and keeps every interval reachable through expansion', () => {
    component.availabilityWindows = Array.from({ length: 8 }, (_, i) => ({
      ...(i < 4 ? openWindow : blockedWindow), availabilityWindowId: 100 + i
    }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.window-card').length).toBe(6);
    expect(fixture.nativeElement.textContent).toContain('shorten it to fit your visit');
    const toggle = fixture.nativeElement.querySelector('.schedule-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.window-card').length).toBe(8);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const lastOpen = fixture.nativeElement.querySelectorAll('.window-card.selectable')[3] as HTMLButtonElement;
    lastOpen.click(); fixture.detectChanges();
    expect(component.selectedWindowId).toBe(103);
    toggle.click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.window-card').length).toBe(6);
    expect(component.selectedWindowId).toBe(103);
    component.availabilityWindows = [blockedWindow]; fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.schedule-toggle')).toBeNull();
  });

  it('does not submit an invalid time range', () => {
    component.bookingForm.setValue({
      startDateTime: '2099-07-14T11:00',
      endDateTime: '2099-07-14T09:00'
    });

    component.submitBooking();
    fixture.detectChanges();

    expect(bookingService.create).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('End time must be after start time');
  });

  it('prevents the owner from booking their own listing', () => {
    component.listing = { ...listing, ownerId: 1 };
    component.bookingForm.setValue({
      startDateTime: '2099-07-14T09:00',
      endDateTime: '2099-07-14T11:00'
    });

    component.submitBooking();
    fixture.detectChanges();

    expect(bookingService.create).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('You own this listing');
  });

  it('clips an ongoing window to the next future Athens minute', () => {
    jasmine.clock().install(); jasmine.clock().mockDate(new Date('2026-09-12T12:00:30Z'));
    try {
      component.selectWindow({ ...openWindow, startDateTime: '2026-09-12T14:00:00', endDateTime: '2026-09-12T16:00:00' });
      expect(component.bookingForm.controls.startDateTime.value).toBe('2026-09-12T15:01');
      expect(component.canSelectWindow({ ...openWindow, endDateTime: '2026-09-12T15:00:50' })).toBeFalse();
    } finally { jasmine.clock().uninstall(); }
  });

  it('revalidates a period that expired while the form was open', () => {
    component.bookingForm.setValue({ startDateTime: '2020-01-01T10:00', endDateTime: '2020-01-01T11:00' });
    component.submitBooking();
    expect(bookingService.create).not.toHaveBeenCalled();
    expect(component.bookingErrorMessages[0]).toContain('future');
  });

  it('surfaces booking API validation errors', () => {
    bookingService.create.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: ['Requested time overlaps a blocked window.']
    })));
    component.selectWindow(openWindow);

    component.submitBooking();
    fixture.detectChanges();

    expect(component.bookingErrorMessages).toEqual(['Requested time overlaps a blocked window.']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Requested time overlaps a blocked window.');
  });

  it('surfaces listing or availability loading failures', () => {
    listingService.getById.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 404,
      error: ['Listing not found.']
    })));

    component.ngOnInit();
    fixture.detectChanges();

    expect(component.errorMessages).toEqual(['Listing not found.']);
  });
  it('keeps empty API errors visible and retries without replacing a booking draft', () => {
    listingService.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503, error: [] })));
    component.ngOnInit();
    component.bookingForm.setValue({ startDateTime: '2099-01-15T10:00', endDateTime: '2099-01-15T12:00' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    listingService.getById.and.returnValue(of(listing));
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    fixture.detectChanges();
    expect(component.errorMessages).toEqual([]);
    expect(component.bookingForm.controls.startDateTime.value).toBe('2099-01-15T10:00');
    expect(fixture.nativeElement.querySelector('#booking-arrival')).toBeTruthy();
  });

  it('prefills and submits the requested discovery period unchanged', () => {
    const period = { startDateTime: '2099-01-15T10:00', endDateTime: '2099-01-15T12:00' };
    const route = TestBed.inject(ActivatedRoute);
    Object.defineProperty(route.snapshot, 'queryParamMap', { value: convertToParamMap(period), configurable: true });
    component.ngOnInit();
    expect(component.bookingForm.getRawValue()).toEqual(period);
    component.submitBooking();
    expect(bookingService.create).toHaveBeenCalledWith({ listingId: 10, ...period });
  });
  it('offers an external location marker only for valid coordinates', () => {
    component.listing = { ...listing, latitude: 37.97, longitude: 23.75 }; fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('a.coordinates');
    expect(link.getAttribute('href')).toContain('mlat=37.97&mlon=23.75');
    expect(link.target).toBe('_blank'); expect(link.rel).toContain('noopener');
    component.listing = { ...listing, latitude: NaN }; fixture.detectChanges();
    expect(component.locationUrl).toBeNull(); expect(fixture.nativeElement.querySelector('a.coordinates')).toBeNull();
  });
});

describe('ListingDetailComponent with an invalid route id', () => {
  it('rejects the route without calling APIs', async () => {
    const listingService = jasmine.createSpyObj<ListingService>('ListingService', ['getById']);
    const availabilityService = jasmine.createSpyObj<AvailabilityService>('AvailabilityService', ['getForListing', 'getCalendar']);

    await TestBed.configureTestingModule({
      imports: [ListingDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'invalid' }) } } },
        { provide: ListingService, useValue: listingService },
        { provide: AvailabilityService, useValue: availabilityService },
        { provide: BookingService, useValue: jasmine.createSpyObj<BookingService>('BookingService', ['create']) },
        { provide: AuthService, useValue: { session: null } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ListingDetailComponent);
    fixture.detectChanges();

    expect(listingService.getById).not.toHaveBeenCalled();
    expect(availabilityService.getForListing).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('This listing address is invalid.');
  });


});
