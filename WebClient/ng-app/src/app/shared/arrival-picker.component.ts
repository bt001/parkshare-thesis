import { AvailabilityCalendar } from '../api/availability/availability.models';
import { AvailabilityService } from '../api/availability/availability.service';
import { DaySegmentsComponent } from './day-segments.component';
import { calendarDayOffset, daySegments, segmentTime } from './availability-segments';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClockTimeComponent } from './clock-time.component';
import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, EventEmitter, Injector, OnChanges, Output, ElementRef, forwardRef, HostListener, inject, Input, ViewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { departureForStay, nextAthensMinute } from '../services/booking-time';

/** Shared Athens date/time picker with immediate selection and arrival defaults. */
@Component({
  selector: 'app-arrival-picker', standalone: true, host: { '[class.compact]': 'compact' }, imports: [DatePipe, ClockTimeComponent, DaySegmentsComponent],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ArrivalPickerComponent), multi: true }],
  templateUrl: './arrival-picker.component.html', styleUrl: './arrival-picker.component.scss'
})
export class ArrivalPickerComponent implements ControlValueAccessor, OnChanges {
  /** Optional listing context; general discovery and owner date fields stay unrestricted. */
  @Input() listingId: number | null = null;
  /** Publishes the complete current calendar to the booking-period summary. */
  @Output() calendarLoaded = new EventEmitter<AvailabilityCalendar>();
  /** Current bounded listing snapshot. */
  calendar?: AvailabilityCalendar;
  /** Loading and unknown feedback are separate from unavailable dates. */
  calendarLoading = false;
  calendarError = '';
  /** Shared disjoint interval helpers. */
  readonly slices = daySegments;
  readonly sliceTime = segmentTime;
  private readonly injector = inject(Injector);
  private readonly lifetime = inject(DestroyRef);
  private calendarRequest?: Subscription;
  /** Invalidates listing-specific data when identity changes. */
  ngOnChanges(changes: import('@angular/core').SimpleChanges): void {
    if (changes['listingId']) { this.calendarRequest?.unsubscribe(); this.calendar=undefined; this.calendarError=''; if(this.dialog?.nativeElement.open)this.loadAvailability(); }
  }
  /** Loads all source intervals for the displayed grid, cancelling stale months. */
  loadAvailability(): void {
    if (!this.listingId) return;
    this.calendarRequest?.unsubscribe(); this.calendar=undefined; this.calendarLoading=true; this.calendarError='';
    const dates=this.days;
    this.calendarRequest=this.injector.get(AvailabilityService).getCalendar(this.listingId,dates[0]+'T00:00:00',calendarDayOffset(dates.at(-1)!,1)+'T00:00:00').pipe(takeUntilDestroyed(this.lifetime)).subscribe({
      next:data=>{this.calendar=data;this.calendarLoading=false;this.calendarLoaded.emit(data);this.changeDetector.detectChanges();this.position();},
      error:()=>{this.calendarLoading=false;this.calendarError='Availability is temporarily unknown. Retry or check the selected period when booking.';this.changeDetector.detectChanges();this.position();}
    });
  }
  /** A known day is disabled only when its entire day has no free interval. */
  isUnavailable(day:string):boolean {const intervals=daySegments(this.calendar,day);return intervals.length>0&&!intervals.some(x=>x.kind==='available');}
  /** Keeps one usable calendar cell in the tab order even when a restored arrival is unavailable. */
  get focusDay(): string {
    const usable = (date: string) => (!this.restrictPastDates || date >= this.minimumDay) && !this.isUnavailable(date);
    return this.days.includes(this.day) && usable(this.day) ? this.day : this.days.find(usable) ?? this.day;
  }
  /** Complete accessible label for the date bar. */
  availabilityLabel(day:string):string {return daySegments(this.calendar,day).map(x=>x.kind+' '+segmentTime(x)).join(', ');}

  /** Renders the selected month before modal focus is assigned. */
  private readonly changeDetector = inject(ChangeDetectorRef);
  /** Describes the date/time purpose in the dialog and empty trigger. */
  @Input() pickerLabel = 'Choose arrival';
  /** Restricts renter arrival dates while permitting historical owner-window editing. */
  @Input() restrictPastDates = true;
  /** Additional busy-state boundary supplied by a containing workflow. */
  @Input() interactionDisabled = false;
  /** Error/help elements associated with the trigger. */
  @Input() describedBy: string | null = null;
  /** Whether the containing form reports a validation error for this value. */
  @Input() invalid = false;
  /** Combined reactive-form and workflow disabled state. */
  get isDisabled(): boolean { return this.disabled || this.interactionDisabled; }
  /** Removes the separate input border inside a segmented discovery bar. */
  @Input() compact = false;
  /** Unique control identifier supplied by the containing form. */
  @Input() inputId = 'arrival';
  /** Calendar dialog rendered in the browser top layer. */
  @ViewChild('dialog') dialog!: ElementRef<HTMLDialogElement>;
  /** Trigger receiving focus when the dialog closes. */
  @ViewChild('trigger') trigger!: ElementRef<HTMLButtonElement>;
  /** Committed offset-free Athens value. */
  value = '';
  /** Selected calendar day. */
  day = '';
  /** Selected hour. */
  hour = '00';
  /** Selected minute. */
  minute = '00';
  /** First day of the visible calendar month. */
  month = new Date();
  /** Current Athens date used to identify dates before today. */
  minimumDay = nextAthensMinute().slice(0, 10);
  /** Whether the containing form disables this control. */
  disabled = false;
  /** Only one calendar/clock view is visible at a time. */
  view: 'date' | 'time' = 'date';
  /** Switches views and refits the measured dialog without committing another value. */
  switchView(view: 'date' | 'time'): void {
    this.view = view;
    this.changeDetector.detectChanges();
    this.position();
  }
  /** Adapts a complete clock value to the existing arrival date/time contract. */
  selectClockTime(value: string): void {
    if (this.isDisabled) return;
    this.hour = value.slice(0, 2); this.minute = value.slice(3, 5); this.saveSelection();
  }
  /** Monday-first calendar headings. */
  readonly weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  /** Propagates committed form values. */
  private change: (value: string) => void = () => {};
  /** Reports form interaction. */
  private touched: () => void = () => {};
  /** Receives external form values without rewriting invalid saved input. */
  writeValue(value: string | null): void { this.value = value ?? ''; }
  /** Registers the forms value callback. */
  registerOnChange(fn: (value: string) => void): void { this.change = fn; }
  /** Registers the forms touched callback. */
  registerOnTouched(fn: () => void): void { this.touched = fn; }
  /** Reflects disabled form state. */
  setDisabledState(disabled: boolean): void { this.disabled = disabled; }
  /** Formats the selected arrival without native input placeholders. */
  get label(): string {
    const date = new Date(`${this.value}:00Z`);
    return departureForStay(this.value, 1)
      ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
      : this.value || this.pickerLabel;
  }
  /** Builds only the weeks needed for the visible month without browser-timezone conversions. */
  get days(): string[] {
    const first = new Date(this.month);
    first.setUTCDate(1 - (first.getUTCDay() + 6) % 7);
    const last = new Date(this.month); last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const count = Math.ceil(((this.month.getUTCDay() + 6) % 7 + last.getUTCDate()) / 7) * 7;
    return Array.from({ length: count }, (_, i) => new Date(first.getTime() + i * 86400000).toISOString().slice(0, 10));
  }
  /** Groups calendar cells into accessible Monday-first rows. */
  get weeks(): string[][] { const days = this.days; return Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7)); }
  /** Opens at the existing selection, defaulting an empty arrival to the next Athens minute. */
  open(): void {
    if (this.isDisabled) return;
    this.view = 'date';
    this.minimumDay = nextAthensMinute().slice(0, 10);
    this.setDraft(departureForStay(this.value, 1) ? this.value : nextAthensMinute());
    if (!this.value) this.saveSelection();
    this.changeDetector.detectChanges();
    const panel = this.dialog.nativeElement;
    panel.showModal();
    this.loadAvailability();
    this.position();
    (panel.querySelector<HTMLButtonElement>('[aria-selected="true"]:not(:disabled)') ?? panel.querySelector<HTMLButtonElement>('button'))?.focus();
  }
  /** Fits the measured picker above or below its trigger within the visual viewport. */
  @HostListener('window:resize')
  @HostListener('window:scroll')
  position(): void {
    const panel = this.dialog?.nativeElement;
    if (!panel?.open) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const left = viewport?.offsetLeft ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const margin = 12;
    panel.style.maxHeight = `${Math.max(0, height - margin * 2)}px`;
    panel.style.maxWidth = `${Math.max(0, width - margin * 2)}px`;
    const bounds = this.trigger.nativeElement.getBoundingClientRect();
    const size = panel.getBoundingClientRect();
    const below = bounds.bottom + 8;
    const above = bounds.top - size.height - 8;
    const preferred = below + size.height <= top + height - margin ? below : above;
    panel.style.setProperty('--picker-left', `${Math.max(left + margin, Math.min(bounds.left, left + width - size.width - margin))}px`);
    panel.style.setProperty('--picker-top', `${Math.max(top + margin, Math.min(preferred, top + height - size.height - margin))}px`);
  }
  /** Positions the calendar and time together. */
  private setDraft(value: string): void {
    this.day = value.slice(0, 10); this.hour = value.slice(11, 13); this.minute = value.slice(14, 16);
    this.month = new Date(`${this.day.slice(0, 7)}-01T00:00:00Z`);
  }
  /** Selects today's next future Athens minute immediately. */
  today(): void { if (this.isDisabled) return; const value=nextAthensMinute(), blocked=this.isUnavailable(value.slice(0,10)); this.setDraft(value); this.loadAvailability(); if(!blocked)this.saveSelection(); }
  /** Selects a calendar day immediately while leaving time controls available. */
  chooseDay(day: string): void { if (this.isDisabled || this.isUnavailable(day)) return; this.day = day; this.saveSelection(); }
  /** Changes the displayed calendar month. */
  moveMonth(delta: number): void {
    const next = new Date(this.month); next.setUTCMonth(next.getUTCMonth() + delta);
    if (next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999) { this.month = next; this.loadAvailability(); }
  }
  /** Publishes each date/time selection without closing the picker. */
  private saveSelection(): void { this.value = `${this.day}T${this.hour}:${this.minute}`; this.change(this.value); this.touched(); }
  /** Clears arrival and closes the picker. */
  clear(): void { if (this.isDisabled) return; this.value = ''; this.change(''); this.close(); }
  /** Closes the picker and restores focus; selections are already saved. */
  close(): void { this.dialog.nativeElement.close(); this.touched(); this.trigger.nativeElement.focus(); }
  /** Supports arrow, Home and End navigation within calendar days. */
  navigate(event: KeyboardEvent, day: string): void {
    if (this.isDisabled) return;
    const offset: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const date = new Date(`${day}T00:00:00Z`);
    const weekday = (date.getUTCDay() + 6) % 7;
    const delta = event.key === 'Home' ? -weekday : event.key === 'End' ? 6 - weekday : offset[event.key];
    if (delta === undefined) return;
    event.preventDefault(); date.setUTCDate(date.getUTCDate() + delta);
    this.day = date.toISOString().slice(0, 10);
    if (this.restrictPastDates && this.day < this.minimumDay) this.day = this.minimumDay;
    for (let n=0; this.isUnavailable(this.day) && n<42; n++) this.day=calendarDayOffset(this.day, delta<0?-1:1);
    this.saveSelection();
    const oldMonth=this.month.toISOString().slice(0,7);
    this.month = new Date(`${this.day.slice(0, 7)}-01T00:00:00Z`);
    if(oldMonth!==this.month.toISOString().slice(0,7))this.loadAvailability();
    setTimeout(() => this.dialog.nativeElement.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus());
  }
  /** Dismisses only pointer clicks outside the dialog, preserving interior whitespace. */
  dismissBackdrop(event: MouseEvent): void {
    if (event.target !== this.dialog.nativeElement) return;
    const bounds = this.dialog.nativeElement.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) this.close();
  }
  /** Contains keyboard focus inside the modal calendar. */
  containFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const controls = Array.from(this.dialog.nativeElement.querySelectorAll<HTMLElement>('button, [tabindex]')).filter(el => el.tabIndex >= 0 && !el.matches(':disabled'));
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
}
