import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { AvailabilitySchedule, AvailabilitySegment, ScheduleChange } from '../api/availability/availability.models';
import { AvailabilityService } from '../api/availability/availability.service';
import { ArrivalPickerComponent } from '../shared/arrival-picker.component';
import { calendarDayOffset, scheduleSummary } from '../shared/availability-segments';
import { athensDateTime } from '../services/booking-time';
/** Owner recurring schedule list and editor with explicit occurrence scopes. */
@Component({
  selector: 'app-schedule-editor', standalone: true, imports: [FormsModule, ArrivalPickerComponent],
  template: `<section class="schedule-panel"><header><div><h2>Repeating schedules</h2><p>Athens local time. Overnight hours continue into the next day.</p></div><button type="button" (click)="create()" [disabled]="busy || loading || disabled">Add repeating schedule</button></header>
  @if (error) {<div class="message error" role="alert">{{ error }} <button type="button" (click)="load()" [disabled]="busy">Refresh schedules</button></div>}
  @if (loading) {<p role="status">Loading schedules…</p>}
  @for (rule of rules; track rule.scheduleId) {<article><strong>{{ summary(rule) }}</strong><p>From {{ rule.startDateTime.slice(0,10) }} @if (rule.exceptionCount) { · {{ rule.exceptionCount }} date exceptions }</p><button type="button" (click)="edit(rule)" [disabled]="busy || disabled">Edit schedule</button></article>}
  @if (!loading && !rules.length && !error) {<p>No repeating schedules yet. One-off windows remain below.</p>}
  @if (draft) {<form #editorForm="ngForm" (ngSubmit)="save(false)"><h3>{{ draft.scheduleId ? 'Edit repeating schedule' : 'Add repeating schedule' }}</h3><fieldset [disabled]="busy || disabled"><legend class="visually-hidden">Recurring hours</legend>
   @if (draft.scheduleId) {<label>Apply changes to<select name="scope" [(ngModel)]="draft.scope" (ngModelChange)="scopeChanged()"><option value="one">This occurrence</option><option value="following">This and following</option><option value="all">Entire series</option></select></label>
    @if (draft.scope !== 'all') {<label>Original occurrence date<input name="occurrence" type="date" [(ngModel)]="originalDay" (ngModelChange)="occurrenceChanged()" required /></label><p class="hint">Use the original start date of the occurrence, including an overnight period.</p>}}
   <div class="schedule-fields"><label>Start<app-arrival-picker name="start" inputId="repeat-start" pickerLabel="Choose schedule start" [restrictPastDates]="false" [(ngModel)]="draft.startDateTime" required /></label><label>End<app-arrival-picker name="end" inputId="repeat-end" pickerLabel="Choose schedule end" [restrictPastDates]="false" [(ngModel)]="draft.endDateTime" required /></label></div>
   @if (draft.endDateTime.slice(0,10) > draft.startDateTime.slice(0,10)) {<p class="hint">Ends on a later day.</p>}
   <label class="check-row"><input name="blocked" type="checkbox" [(ngModel)]="draft.isBlocked" [disabled]="alwaysAvailable || busy || disabled" /> Block bookings during these hours</label>
   @if (draft.scope !== 'one') {
    <label>Repeat<select name="preset" [(ngModel)]="preset" (ngModelChange)="presetChanged()"><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option><option value="custom">Custom</option></select></label>
    @if (preset === 'custom') {<div class="schedule-fields"><label>Repeat every<input name="interval" type="number" min="1" max="365" [(ngModel)]="draft.interval" required /></label><label>Frequency<select name="frequency" [(ngModel)]="draft.frequency"><option value="daily">days</option><option value="weekly">weeks</option></select></label></div>}
    @if (draft.frequency === 'weekly') {<div class="weekday-options" role="group" aria-label="Repeat on">@for (day of weekdays; track $index) {<button type="button" [attr.aria-pressed]="hasDay($index)" (click)="toggleDay($index)">{{ day }}</button>}</div>}
    <label>Ends<select name="ends" [(ngModel)]="ends"><option value="never">No end date</option><option value="date">On a date</option></select></label>@if (ends === 'date') {<label>Last occurrence starts<input name="until" type="date" [(ngModel)]="untilDay" required /></label>}
   }
   <label>Note<textarea name="note" [(ngModel)]="draft.note" maxlength="500" rows="2"></textarea></label>
   <p class="hint">{{ summary(draft) }}</p><div class="action-row"><button type="submit" [disabled]="editorForm.invalid || busy || disabled">{{ busy ? 'Saving…' : 'Save schedule' }}</button><button type="button" (click)="draft = undefined" [disabled]="busy">Cancel</button>@if (draft.scheduleId) {<button type="button" (click)="confirmDelete = true" [disabled]="busy">Delete…</button>}</div>
   @if (confirmDelete) {<p role="alert">Delete {{ draft.scope === 'one' ? 'this occurrence' : draft.scope === 'following' ? 'this and following occurrences' : 'the entire series and its exceptions' }}?</p><button type="button" (click)="save(true)" [disabled]="busy">Confirm delete</button><button type="button" (click)="confirmDelete = false">Keep schedule</button>}
   @if (draft.scope === 'one' && source?.exceptionCount) {<button type="button" (click)="save(false, true)" [disabled]="busy">Restore original occurrence</button>}
  </fieldset></form>}
 </section>`,
  styleUrl: './owner-workspace.scss',
  styles: [`.schedule-panel{border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:1rem;margin-bottom:1rem}.schedule-panel header{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap}.schedule-panel article{border-top:1px solid var(--line);padding:.8rem 0}.schedule-panel h2{font-size:1.15rem}.schedule-panel p{font-size:.85rem;color:var(--muted)}.schedule-panel form{border-top:1px solid var(--line);margin-top:1rem;padding-top:1rem}.schedule-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.8rem}.weekday-options{display:flex;gap:.3rem;flex-wrap:wrap;margin:.8rem 0}.weekday-options button[aria-pressed=true]{background:var(--accent);color:white}`]
})
export class ScheduleEditorComponent implements OnChanges {
  /** Listing to manage. */
  @Input({ required: true })
  listingId!: number;
  /** Prevents open rules on always-available listings. */
  @Input()
  alwaysAvailable = false;
  /** Prevents changing schedules while related listing data is unavailable. */
  @Input()
  disabled = false;
  /** Refreshes the outer calendar after successful changes. */
  @Output()
  changed = new EventEmitter<void>();
  /** Current rule list. */
  rules: AvailabilitySchedule[] = [];
  /** Isolated editable draft. */
  draft?: ScheduleChange;
  /** Original source rule for scope changes. */
  source?: AvailabilitySchedule;
  /** Stable selected occurrence date. */
  originalDay = '';
  /** Inclusive final start date. */
  untilDay = '';
  /** End control choice. */
  ends = 'never';
  /** Repeat preset. */
  preset = 'weekdays';
  /** Destructive action confirmation. */
  confirmDelete = false;
  /** HTTP operation state. */
  busy = false;
  /** List retrieval state. */
  loading = false;
  /** Safe failure feedback. */
  error = '';
  /** Monday-first labels. */
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  /** Human-readable recurrence. */
  readonly summary = scheduleSummary;
  private readonly service = inject(AvailabilityService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  /** Refreshes when the listing identity changes. */
  ngOnChanges(changes: import('@angular/core').SimpleChanges): void {
    if (changes['listingId']) {
      this.draft = undefined;
      this.load();
    }
  }
  /** Loads series metadata using a bounded calendar request. */
  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = '';
    const day = athensDateTime().slice(0, 10);
    this.request = this.service.getCalendar(this.listingId, day + 'T00:00:00', calendarDayOffset(day, 1) + 'T00:00:00', true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: x => {
        this.rules = x.schedules;
        this.loading = false;
      }, error: () => {
        this.rules = [];
        this.loading = false;
        this.error = 'Schedules could not be loaded. Please retry.';
      } });
  }
  /** Starts a new ongoing weekday schedule. */
  create(): void {
    if (this.busy || this.disabled)
      return;
    this.source = undefined;
    this.draft = { listingId: this.listingId, startDateTime: '', endDateTime: '', frequency: 'weekly', interval: 1, weekdayMask: 31, isBlocked: this.alwaysAvailable, scope: 'all', note: '' };
    this.ends = 'never';
    this.preset = 'weekdays';
    this.confirmDelete = false;
  }
  /** Opens a series or a specific original occurrence without changing live data. */
  edit(rule: AvailabilitySchedule, occurrence?: AvailabilitySegment): void {
    if (this.busy || this.disabled)
      return;
    this.source = { ...rule };
    this.draft = { ...rule, scope: occurrence ? 'one' : 'all', startDateTime: (occurrence?.startDateTime ?? rule.startDateTime).slice(0, 16), endDateTime: (occurrence?.endDateTime ?? rule.endDateTime).slice(0, 16) };
    this.originalDay = (occurrence?.occurrenceDate ?? rule.startDateTime).slice(0, 10);
    this.untilDay = rule.until?.slice(0, 10) ?? '';
    this.ends = rule.until ? 'date' : 'never';
    this.preset = 'custom';
    this.confirmDelete = false;
  }
  /** Finds the rule for an occurrence selected in the calendar. */
  editOccurrence(occurrence: AvailabilitySegment): void {
    const rule = this.rules.find(x => x.scheduleId === occurrence.scheduleId);
    if (rule)
      this.edit(rule, occurrence);
  }
  /** Restores the original anchor when switching to the entire series. */
  scopeChanged(): void {
    if (this.draft?.scope === 'all' && this.source) {
      this.draft.startDateTime = this.source.startDateTime.slice(0, 16);
      this.draft.endDateTime = this.source.endDateTime.slice(0, 16);
    }
    this.confirmDelete = false;
  }
  /** Reanchors the selected occurrence while retaining its normal clock time and duration. */
  occurrenceChanged(): void {
    if (!this.draft || !this.source || !this.originalDay)
      return;
    const start = this.originalDay + 'T' + this.source.startDateTime.slice(11, 16);
    const length = Date.parse(this.source.endDateTime + 'Z') - Date.parse(this.source.startDateTime + 'Z');
    this.draft.startDateTime = start;
    this.draft.endDateTime = new Date(Date.parse(start + ':00Z') + length).toISOString().slice(0, 16);
  }
  /** Applies a repeat preset while retaining the date/time draft. */
  presetChanged(): void {
    if (!this.draft)
      return;
    if (this.preset === 'daily') {
      this.draft.frequency = 'daily';
      this.draft.interval = 1;
    }
    if (this.preset === 'weekdays') {
      this.draft.frequency = 'weekly';
      this.draft.interval = 1;
      this.draft.weekdayMask = 31;
    }
    if (this.preset === 'weekly') {
      this.draft.frequency = 'weekly';
      this.draft.interval = 1;
      this.draft.weekdayMask = 1 << ((new Date(this.draft.startDateTime.slice(0, 10) + 'T00:00:00Z').getUTCDay() + 6) % 7);
    }
  }
  /** Whether a weekly day is selected. */
  hasDay(index: number): boolean {
    return !!(this.draft && (this.draft.weekdayMask & (1 << index)));
  }
  /** Toggles a weekly day. */
  toggleDay(index: number): void {
    if (this.draft)
      this.draft.weekdayMask ^= 1 << index;
  }
  /** Sends one atomic operation, retaining the draft on failure. */
  save(remove: boolean, resetException = false): void {
    if (!this.draft || this.busy || this.disabled)
      return;
    const request: ScheduleChange = { ...this.draft, delete: remove, resetException, occurrenceDate: this.draft.scope === 'all' ? null : this.originalDay, until: this.ends === 'date' ? this.untilDay : null };
    this.busy = true;
    this.error = '';
    this.service.changeSchedule(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => {
        this.busy = false;
        this.draft = undefined;
        this.load();
        this.changed.emit();
      }, error: e => {
        this.busy = false;
        this.error = Array.isArray(e.error) ? e.error.join(' ') : 'The schedule could not be saved. Please try again.';
      } });
  }
}
