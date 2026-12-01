import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { AvailabilityService } from '../api/availability/availability.service';
import { AvailabilitySchedule } from '../api/availability/availability.models';
import { calendarDayOffset, scheduleSummary } from '../shared/availability-segments';
import { athensDateTime } from '../services/booking-time';
/** Public recurrence summaries without expanding an ongoing series into a list of dates. */
@Component({ selector: 'app-listing-schedules', standalone: true, template: `
 @if (rules.length) {<h3>Repeating hours</h3>@for (rule of rules; track rule.scheduleId) {<p>{{ summary(rule) }}</p>}}
 @if (error) {<p role="status">Repeating hours could not be loaded. <button type="button" (click)="load()">Retry schedule</button></p>}
`, styles: [`:host{display:block}h3{font-size:1rem}p{font-size:.85rem;line-height:1.6}button{color:var(--accent);background:var(--surface);border:1px solid var(--line);border-radius:.5rem;padding:.4rem}`] })
export class ListingSchedulesComponent implements OnChanges {
  /** Current listing. */
  @Input({ required: true })
  listingId!: number;
  /** Lets the parent distinguish recurring open coverage from missing one-off rows. */
  @Output()
  hasOpenSchedules = new EventEmitter<boolean>();
  /** Series metadata. */
  rules: AvailabilitySchedule[] = [];
  /** Safe failure state. */
  error = false;
  /** Human-readable rule text. */
  readonly summary = scheduleSummary;
  private readonly service = inject(AvailabilityService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  /** Cancels stale listing reads. */
  ngOnChanges(): void {
    this.load();
  }
  /** Loads only finite calendar data plus recurring metadata. */
  load(): void {
    this.request?.unsubscribe();
    this.rules = [];
    this.error = false;
    this.hasOpenSchedules.emit(false);
    const day = athensDateTime().slice(0, 10);
    this.request = this.service.getCalendar(this.listingId, day + 'T00:00:00', calendarDayOffset(day, 1) + 'T00:00:00').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: x => {
        this.rules = x.schedules;
        this.hasOpenSchedules.emit(this.rules.some(r => !r.isBlocked));
      }, error: () => this.error = true });
  }
}
