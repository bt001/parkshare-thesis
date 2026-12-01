import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, Input, OnChanges, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { EMPTY, Subscription, concatMap, defer, distinctUntilChanged, from, map, skip, tap } from 'rxjs';
import { AuthService } from '../api/auth/auth.service';
import { resolveApiUrl } from '../api/api-request';
import { ListingPhoto } from '../api/listings/listing.models';
import { ListingPhotoService } from '../api/listings/listing-photo.service';

/** Independent owner photo manager and public listing gallery. */
@Component({
  selector: 'app-listing-photos', standalone: true,
  templateUrl: './listing-photos.component.html', styleUrl: './listing-photos.component.scss'
})
export class ListingPhotosComponent implements OnChanges, OnInit, OnDestroy {
  /** Scrollable public photo strip. */
  @ViewChild('photoStrip') private photoStrip?: ElementRef<HTMLElement>;
  /** Nearest visible public photo, zero based. */
  activePhoto = 0;
  /** Keeps the visible count aligned with manual scrolling and resizing. */
  updatePhotoPosition(): void {
    const strip = this.photoStrip?.nativeElement;
    if (!strip || !this.photos.length) { this.activePhoto = 0; return; }
    const figures = Array.from(strip.querySelectorAll('figure'));
    const left = strip.getBoundingClientRect().left;
    this.activePhoto = figures.reduce((nearest, figure, index) =>
      Math.abs(figure.getBoundingClientRect().left - left) < Math.abs(figures[nearest].getBoundingClientRect().left - left) ? index : nearest, 0);
  }
  /** Moves to an adjacent image while keeping keyboard focus on the control. */
  movePhoto(direction: number): void {
    const strip = this.photoStrip?.nativeElement;
    if (!strip || this.editable || !this.ready || this.loading) return;
    const index = Math.max(0, Math.min(this.photos.length - 1, this.activePhoto + direction));
    const figure = strip.querySelectorAll('figure')[index];
    if (!figure) return;
    const left = strip.scrollLeft + figure.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollTo({ left, behavior: 'auto' });
    this.activePhoto = index;
  }
  /** Parent listing identity. */ @Input({ required: true }) listingId = 0;
  /** Enables owner upload and removal controls. */ @Input() editable = false;
  private readonly api = inject(ListingPhotoService);
  private readonly auth = inject(AuthService);
  private read?: Subscription;
  private mutation?: Subscription;
  private session?: Subscription;
  /** Saved photos only; unsaved listing fields are independent. */ photos: ListingPhoto[] = [];
  /** Failed images with a readable fallback. */ broken = new Set<number>();
  /** Whether fresh metadata has been obtained. */ ready = false;
  /** Pending metadata read. */ loading = false;
  /** Pending mutation feedback. */ busy = '';
  /** Retrieval error with retry. */ error = '';
  /** Operation or selection feedback. */ message = '';
  /** Prevents stale owner work after an account change. */ sessionChanged = false;
  /** Resolves image sources using the same configured origin as HTTP requests. */ readonly imageUrl = resolveApiUrl;

  /** Cancels previous listing work and loads the new photo collection. */
  ngOnChanges(): void {
    this.cancel(); this.photos = []; this.broken.clear(); this.message = ''; this.load();
  }
  /** Invalidates pending work on logout or account replacement, but not token refresh. */
  ngOnInit(): void {
    this.session = this.auth.session$.pipe(map(s => s?.userId), distinctUntilChanged(), skip(1)).subscribe(() => {
      this.cancel(); this.photos = []; this.broken.clear(); this.message = '';
      if (this.editable) { this.sessionChanged = true; this.error = 'Your account changed. Reopen this listing to manage photos.'; }
      else this.load();
    });
  }
  /** Refreshes saved state before allowing another mutation. */
  load(): void {
    if (this.sessionChanged || this.busy) return;
    this.read?.unsubscribe(); this.ready = false; this.loading = true; this.error = ''; this.broken.clear();
    this.read = this.api.get(this.listingId).subscribe({
      next: result => { this.photos = result.items; this.ready = true; this.loading = false; },
      error: () => { this.loading = false; this.error = 'Photos could not be loaded. Retry before making changes.'; }
    });
  }
  /** Uploads eligible selected files immediately, in order, within the remaining capacity. */
  select(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []); input.value = '';
    if (!this.editable || !this.ready || this.busy || this.sessionChanged || !files.length) return;
    const eligible: File[] = [];
    const skipped: string[] = [];
    for (const file of files) {
      if (!['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
        skipped.push(`${file.name}: select a nonempty JPEG or PNG image up to 5 MiB.`);
      } else if (eligible.length >= Math.max(0, 8 - this.photos.length)) {
        skipped.push(`${file.name}: maximum 8 photos per listing.`);
      } else eligible.push(file);
    }
    this.message = skipped.join(' ');
    if (!eligible.length) return;
    this.upload(eligible, skipped);
  }
  /** Serializes uploads with fresh metadata reads and never repeats an uncertain request. */
  private upload(files: File[], skipped: string[]): void {
    let uploaded = 0;
    let current = 0;
    let refreshing = false;
    const summary = (): string => `${uploaded} photo${uploaded === 1 ? '' : 's'} uploaded. ${skipped.join(' ')}`.trim();
    this.ready = false; this.error = ''; this.busy = `Uploading photo 1 of ${files.length}…`;
    this.mutation = from(files).pipe(concatMap((file, index) => defer(() => {
      current = index;
      if (this.photos.length >= 8) {
        skipped.push(`${file.name}: maximum 8 photos per listing.`);
        return EMPTY;
      }
      refreshing = false;
      this.busy = `Uploading photo ${index + 1} of ${files.length}…`;
      return this.api.upload(this.listingId, file).pipe(
        tap(() => { uploaded++; refreshing = true; }),
        concatMap(() => this.api.get(this.listingId)),
        tap(result => { this.photos = result.items; this.broken.clear(); })
      );
    }))).subscribe({
      complete: () => { this.busy = ''; this.ready = true; this.message = summary(); },
      error: error => {
        const remaining = files.slice(current + 1).map(file => file.name);
        this.message = `${summary()} ${refreshing
          ? `Photos could not be refreshed after ${files[current].name}.`
          : `${files[current].name}: ${this.failure(error, 'Upload could not be confirmed. Check the refreshed photos before selecting the file again.')}`}${remaining.length
          ? ` Not attempted: ${remaining.join(', ')}. Select these files again to upload them.` : ''}`;
        this.busy = '';
        if (refreshing) this.error = 'Photos could not be loaded. Retry before making changes.';
        else this.load();
      }
    });
  }
  /** Removes a saved photo without submitting the listing form. */
  remove(photo: ListingPhoto): void {
    if (!this.editable || !this.ready || this.busy || this.sessionChanged) return;
    this.busy = 'Removing photo…'; this.message = ''; this.ready = false;
    this.mutation = this.api.remove(this.listingId, photo.id).subscribe({
      next: () => this.reconcile('Photo removed.'),
      error: error => this.reconcile(this.failure(error, 'Removal could not be confirmed. Check the refreshed photos before retrying.'))
    });
  }
  /** Re-reads persisted state; uncertain uploads are never automatically repeated. */
  private reconcile(message: string): void {
    this.busy = ''; this.message = message; this.load();
  }
  /** Displays safe API validation messages when available. */
  private failure(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && Array.isArray(error.error) && error.error.every(value => typeof value === 'string')
      ? error.error.join(' ') : fallback;
  }
  /** Cancels work and clears mutation eligibility. */
  private cancel(): void {
    this.activePhoto = 0;
    if (this.photoStrip) this.photoStrip.nativeElement.scrollLeft = 0;
    this.read?.unsubscribe(); this.mutation?.unsubscribe(); this.ready = false; this.loading = false; this.busy = '';
  }
  /** Releases subscriptions and selected file references on navigation. */
  ngOnDestroy(): void { this.cancel(); this.session?.unsubscribe(); }
}
