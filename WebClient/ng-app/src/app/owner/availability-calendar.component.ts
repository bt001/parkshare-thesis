import { DatePipe } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { AvailabilityCalendar, AvailabilitySegment, AvailabilityWindow } from '../api/availability/availability.models';
import { AvailabilityService } from '../api/availability/availability.service';
import { DaySegmentsComponent } from '../shared/day-segments.component';
import { daySegments, recurringOnDay, segmentTime } from '../shared/availability-segments';
import { athensDateTime } from '../services/booking-time';
/** Owner overview of effective available, blocked, booked and closed hours. */
@Component({ selector: 'app-availability-calendar', standalone: true, imports: [DatePipe, DaySegmentsComponent], templateUrl: './availability-calendar.component.html', styleUrl: './availability-calendar.component.scss' })
export class AvailabilityCalendarComponent implements OnChanges {
  /** Target listing. */
  @Input({ required: true })
  listingId!: number;
  /** Existing listing baseline. */
  @Input()
  alwaysAvailable = false;
  /** One-off snapshot replacement also refreshes effective intervals. */
  @Input()
  windows: AvailabilityWindow[] = [];
  /** Mutation revision for recurring schedules. */
  @Input()
  revision = 0;
  /** External retrieval/mutation state. */
  @Input()
  unavailable = false;
  /** Requests a fresh one-off snapshot. */
  @Output()
  refresh = new EventEmitter<void>();
  /** Opens a recurring occurrence in the owner's editor. */
  @Output()
  editOccurrence = new EventEmitter<AvailabilitySegment>();
  /** Selected Athens date. */
  selected = athensDateTime().slice(0, 10);
  /** Displayed month. */
  month = this.selected.slice(0, 7) + '-01';
  /** Monday-first labels. */
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  /** Current bounded snapshot, cleared on every request/failure. */
  calendar?: AvailabilityCalendar;
  /** Loading state. */
  loading = false;
  /** Unknown/incomplete feedback. */
  error = '';
  /** Shared interval algorithms. */
  readonly slices = daySegments;
  /** Exact local-time text. */
  readonly time = segmentTime;
  /** Authenticated calendar API. */
  private readonly service = inject(AvailabilityService);
  /** Component cancellation boundary. */
  private readonly destroyRef = inject(DestroyRef);
  /** Stale request cancellation. */
  private request?: Subscription;
  /** Refreshes after identity or snapshot changes. */
  ngOnChanges(): void {
    this.load();
  }
  /** Retrieves the entire displayed month before publishing it. */
  load(): void {
    if (!this.listingId || this.unavailable)
      return;
    this.request?.unsubscribe();
    this.calendar = undefined;
    this.loading = true;
    this.error = '';
    const next = new Date(this.month + 'T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth() + 1);
    this.request = this.service.getCalendar(this.listingId, this.month + 'T00:00:00', next.toISOString().slice(0, 10) + 'T00:00:00', true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        this.calendar = data;
        this.loading = false;
      },
      error: () => {
        this.error = 'Availability is temporarily unknown. Please retry.';
        this.loading = false;
      }
    });
  }
  /** Changes the month, preserving owner access to fully blocked days. */
  moveMonth(offset: number): void {
    const date = new Date(this.month + 'T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + offset);
    if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999)
      return;
    this.month = date.toISOString().slice(0, 10);
    this.selected = this.month;
    this.load();
  }
  /** Returns to Athens today. */
  today(): void {
    this.selected = athensDateTime().slice(0, 10);
    this.month = this.selected.slice(0, 7) + '-01';
    this.load();
  }
  /** Monday-aligned month cells. */
  get days(): string[] {
    const first = new Date(this.month + 'T00:00:00Z'), count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const cells = Array<string>((first.getUTCDay() + 6) % 7).fill('');
    for (let n = 1; n <= count; n++)
      cells.push(this.month.slice(0, 8) + String(n).padStart(2, '0'));
    return cells;
  }
  /** Complete accessible date and interval label. */
  label(day: string): string {
    return day + ': ' + daySegments(this.calendar, day).map(x => x.kind + ' ' + segmentTime(x)).join(', ');
  }
  /** Repeating occurrences touching the selected date. */
  get occurrences(): AvailabilitySegment[] {
    return this.calendar ? recurringOnDay(this.calendar, this.selected) : [];
  }
}
