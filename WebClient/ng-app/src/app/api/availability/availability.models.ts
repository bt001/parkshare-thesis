export interface AvailabilityWindow {
  availabilityWindowId: number;
  listingId: number;
  listingTitle: string;
  startDateTime: string;
  endDateTime: string;
  isBlocked: boolean;
  note?: string | null;
  createdAt: string;
}

export interface GetAvailabilityWindowsResult {
  listingId?: number | null;
  totalCount: number;
  items: AvailabilityWindow[];
}

export interface GetOwnerAvailabilityRequest {
  listingId?: number;
  startDateTime?: string;
  endDateTime?: string;
}

export interface AvailabilityWindowRequest {
  startDateTime: string;
  endDateTime: string;
  isBlocked: boolean;
  note?: string | null;
}

export interface CreateAvailabilityWindowRequest extends AvailabilityWindowRequest {
  listingId: number;
}

export interface DeleteAvailabilityWindowResult {
  availabilityWindowId: number;
}

/** A public calendar source interval; booked intervals contain no booking identity. */
export interface AvailabilitySegment {
  startDateTime: string;
  endDateTime: string;
  kind: 'open' | 'blocked' | 'booked';
  scheduleId?: number | null;
  occurrenceDate?: string | null;
}

/** Persisted recurring availability rule and mutation fields. */
export interface AvailabilitySchedule {
  listingId: number;
  scheduleId?: number | null;
  startDateTime: string;
  endDateTime: string;
  frequency: 'daily' | 'weekly';
  interval: number;
  weekdayMask: number;
  until?: string | null;
  isBlocked: boolean;
  note?: string | null;
  exceptionCount?: number;
}

/** A finite range with effective source intervals and compact series metadata. */
export interface AvailabilityCalendar {
  listingId: number;
  startDateTime: string;
  endDateTime: string;
  isAlwaysAvailable: boolean;
  segments: AvailabilitySegment[];
  schedules: AvailabilitySchedule[];
}

/** Atomic owner series operation. */
export interface ScheduleChange extends AvailabilitySchedule {
  scope?: 'one' | 'following' | 'all';
  occurrenceDate?: string | null;
  delete?: boolean;
  resetException?: boolean;
}
