import { ListingSchedulesComponent } from './listing-schedules.component';
import { ParkingPeriodPipe } from '../shared/parking-date.pipe';
import { BookingPeriodComponent, BookingPeriodEdit } from '../shared/booking-period.component';
import { ListingPhotosComponent } from './listing-photos.component';
import { ListingReviewsComponent } from './listing-reviews.component';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Params, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';

import { AuthService } from '../api/auth/auth.service';
import { AvailabilityWindow } from '../api/availability/availability.models';
import { AvailabilityService } from '../api/availability/availability.service';
import { BookingResult } from '../api/bookings/booking.models';
import { BookingService } from '../api/bookings/booking.service';
import { ListingDetails } from '../api/listings/listing.models';
import { ListingService } from '../api/listings/listing.service';

import { bookingTimeError, nextAthensMinute } from '../services/booking-time';

interface BookingForm {
  startDateTime: FormControl<string>;
  endDateTime: FormControl<string>;
}

@Component({
  selector: 'app-listing-detail',
  standalone: true,
  imports: [ParkingPeriodPipe, BookingPeriodComponent, DecimalPipe, ReactiveFormsModule, RouterLink, ListingReviewsComponent, ListingPhotosComponent, ListingSchedulesComponent],
  templateUrl: './listing-detail.component.html',
  styleUrl: './listing-detail.component.scss'
})
export class ListingDetailComponent implements OnInit {
  /** External marker link for finite, valid listing coordinates. */
  get locationUrl(): string | null {
    const listing = this.listing;
    if (!listing || !Number.isFinite(listing.latitude) || !Number.isFinite(listing.longitude)
      || Math.abs(listing.latitude) > 90 || Math.abs(listing.longitude) > 180) return null;
    return `https://www.openstreetmap.org/?mlat=${listing.latitude}&mlon=${listing.longitude}#map=18/${listing.latitude}/${listing.longitude}`;
  }

  private readonly route = inject(ActivatedRoute);
  private readonly listingService = inject(ListingService);
  private readonly availabilityService = inject(AvailabilityService);
  private readonly bookingService = inject(BookingService);
  readonly authService = inject(AuthService);

  /** Earliest selectable Athens minute, refreshed on selection and submission. */
  minimumDateTime = nextAthensMinute();
  readonly bookingForm = new FormGroup<BookingForm>({
    startDateTime: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    endDateTime: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });

  /** Whether the current period edit needs an arrival or valid duration. */
  private incompletePeriod = false;
  /** Updates the renter draft while retaining the start/end API contract. */
  editPeriod(period: BookingPeriodEdit): void {
    this.incompletePeriod = period.incomplete;
    this.bookingForm.setValue({ startDateTime: period.startDateTime, endDateTime: period.endDateTime });
    this.bookingErrorMessages = [];
  }
  /** Whether the route identifies a listing that can be retried. */
  canRetryListing = false;
  listing?: ListingDetails;
  /** Recurring open rules supplement one-off schedule previews. */
  hasOpenSchedules = false;
  availabilityWindows: AvailabilityWindow[] = [];
  selectedWindowId?: number;
  bookingResult?: BookingResult;
  /** Immutable interval captured when the successful request was submitted. */
  submittedPeriod?: { startDateTime: string; endDateTime: string };
  /** Whether the complete open and blocked schedule is expanded. */
  showAllAvailability = false;
  /** Maximum windows initially displayed in each availability group. */
  readonly availabilityPreviewLimit = 3;
  isLoading = false;
  isSubmitting = false;
  errorMessages: string[] = [];
  bookingErrorMessages: string[] = [];

  get openWindows(): AvailabilityWindow[] {
    return this.availabilityWindows.filter((window) => !window.isBlocked);
  }

  get blockedWindows(): AvailabilityWindow[] {
    return this.availabilityWindows.filter((window) => window.isBlocked);
  }

  /** Open windows in the current schedule preview. */
  get visibleOpenWindows(): AvailabilityWindow[] {
    return this.showAllAvailability ? this.openWindows : this.openWindows.slice(0, this.availabilityPreviewLimit);
  }

  /** Blocked periods in the current schedule preview. */
  get visibleBlockedWindows(): AvailabilityWindow[] {
    return this.showAllAvailability ? this.blockedWindows : this.blockedWindows.slice(0, this.availabilityPreviewLimit);
  }

  /** Whether either schedule group needs an expansion control. */
  get hasMoreAvailability(): boolean {
    return this.openWindows.length > this.availabilityPreviewLimit || this.blockedWindows.length > this.availabilityPreviewLimit;
  }

  /** Explicitly opens a fresh request after the previous request succeeded. */
  makeAnotherRequest(): void {
    this.bookingResult = undefined;
    this.submittedPeriod = undefined;
    this.selectedWindowId = undefined;
    this.incompletePeriod = false;
    this.bookingErrorMessages = [];
    this.minimumDateTime = nextAthensMinute();
    this.bookingForm.reset();
  }

  get isOwnListing(): boolean {
    return !!this.listing && this.authService.session?.userId === this.listing.ownerId;
  }

  get hasInvalidRange(): boolean {
    const { startDateTime, endDateTime } = this.bookingForm.getRawValue();
    return !!startDateTime && !!endDateTime && startDateTime >= endDateTime;
  }

  /** Applied discovery criteria and presentation state for the return link. */
  get searchParams(): Params { return this.route.snapshot.queryParams; }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const start = params?.get('startDateTime');
    const end = params?.get('endDateTime');
    if (start && end) {
      this.bookingForm.setValue({ startDateTime: start, endDateTime: end });
      const error = bookingTimeError(start, end);
      if (error) this.bookingErrorMessages = [error];
    }
    const rawId = this.route.snapshot.paramMap.get('id');
    const listingId = rawId ? Number(rawId) : Number.NaN;
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
      this.errorMessages = ['This listing address is invalid.'];
      return;
    }

    this.canRetryListing = true;
    this.loadListing(listingId);
  }

  selectWindow(window: AvailabilityWindow): void {
    if (!this.canSelectWindow(window)) {
      return;
    }

    this.minimumDateTime = nextAthensMinute();
    this.incompletePeriod = false;
    this.selectedWindowId = window.availabilityWindowId;
    this.bookingResult = undefined;
    this.bookingErrorMessages = [];
    this.bookingForm.setValue({
      startDateTime: this.windowStart(window),
      endDateTime: window.endDateTime.slice(0, 16)
    });
  }

  submitBooking(): void {
    if (!this.listing || this.isOwnListing || this.isSubmitting || this.bookingResult) {
      return;
    }

    if (this.incompletePeriod || this.bookingForm.invalid || this.hasInvalidRange) {
      this.bookingErrorMessages = [this.hasInvalidRange ? 'End time must be after start time.' : 'Choose an arrival and a valid length of stay.'];
      this.bookingForm.markAllAsTouched();
      return;
    }

    this.minimumDateTime = nextAthensMinute();
    const period = this.bookingForm.getRawValue();
    const timeError = bookingTimeError(period.startDateTime, period.endDateTime);
    if (timeError) {
      this.bookingErrorMessages = [timeError];
      return;
    }
    this.isSubmitting = true;
    this.bookingResult = undefined;
    this.bookingErrorMessages = [];

    this.bookingService.create({
      listingId: this.listing.id,
      ...period
    })
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: (result) => {
          this.submittedPeriod = { ...period };
          this.bookingResult = result;
        },
        error: (error) => {
          this.bookingErrorMessages = this.getErrorMessages(error, 'Booking request failed. Please review the selected time.');
        }
      });
  }

  /** Retries a valid listing route without replacing the current booking draft. */
  retryListing(): void {
    const listingId = Number(this.route.snapshot.paramMap.get('id'));
    if (Number.isSafeInteger(listingId) && listingId > 0) this.loadListing(listingId);
  }

  private loadListing(listingId: number): void {
    this.isLoading = true;
    this.errorMessages = [];

    forkJoin({
      listing: this.listingService.getById(listingId),
      availability: this.availabilityService.getForListing(listingId, this.minimumDateTime)
    })
      .pipe(finalize(() => (this.isLoading = false)))
      .subscribe({
        next: ({ listing, availability }) => {
          this.listing = listing;
          this.availabilityWindows = availability.items;
        },
        error: (error) => {
          this.errorMessages = this.getErrorMessages(error, 'Listing details could not be loaded. Please try again.');
        }
      });
  }

  /** Whether an open window has a valid future minute available for booking. */
  canSelectWindow(window: AvailabilityWindow): boolean {
    return !this.isSubmitting && !this.bookingResult && !window.isBlocked && bookingTimeError(this.windowStart(window), window.endDateTime.slice(0, 16)) === null;
  }

  /** Clips an ongoing window to the next Athens minute. */
  private windowStart(window: AvailabilityWindow): string {
    const minimum = nextAthensMinute();
    const start = window.startDateTime.slice(0, 16);
    return start > minimum ? start : minimum;
  }

  private getErrorMessages(error: unknown, fallback: string): string[] {
    if (error instanceof HttpErrorResponse) {
      if (Array.isArray(error.error) && error.error.length > 0 && error.error.every((item) => typeof item === 'string')) {
        return error.error;
      }

      if (typeof error.error === 'string' && error.error.trim()) {
        return [error.error];
      }

      if (error.message) {
        return [error.message];
      }
    }

    return [fallback];
  }
}
