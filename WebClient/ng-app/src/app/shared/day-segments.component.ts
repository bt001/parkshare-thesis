import { Component, Input } from '@angular/core';
import { DaySegment, segmentTime } from './availability-segments';
/** Compact day bar with a textual alternative for each interval. */
@Component({
  selector: 'app-day-segments', standalone: true,
  template: `<span class="bar" aria-hidden="true">@for (slice of slices; track $index) { <span [class]="slice.kind" [style.width.%]="slice.width"></span> }</span>
  @if (labels) { <span class="hours" aria-hidden="true">@for (slice of slices; track $index) { @if (slice.kind === 'blocked') { <span class="full">{{ time(slice) }}</span><span class="compact">{{ compactTime(slice) }}</span> } }</span> }`,
  styles: [`:host {display:block;width:100%;min-width:0;container-type:inline-size}.bar{display:flex;height:7px;overflow:hidden;border-radius:2px;background:var(--line)}.bar span{height:100%;flex-shrink:0}.available{background:#b4dfcf}.blocked{background:repeating-linear-gradient(45deg,#b84b56,#b84b56 3px,#f9e3e5 3px,#f9e3e5 5px)}.booked{background:#50679b}.closed{background:#c9cfd4}.hours{display:grid;margin-top:4px;font-size:11px;line-height:1.35;overflow-wrap:anywhere}.compact{display:none}@container(max-width:65px){.full{display:none}.compact{display:block}}`]
})
export class DaySegmentsComponent {
  /** Disjoint day intervals. */
  @Input()
  slices: DaySegment[] = [];
  /** Shows blocked ranges under the bar where space permits. */
  @Input()
  labels = true;
  /** Local interval label. */
  readonly time = segmentTime;
  /** Shortens exact-hour labels in narrow day cells; details retain exact minutes. */
  compactTime(slice: DaySegment): string {
    return segmentTime(slice).replace(/:00/g, '');
  }
}
