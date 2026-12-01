import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthService } from '../api/auth/auth.service';
import { AuthSession } from '../api/auth/auth.models';
import { ListingPhotoService } from '../api/listings/listing-photo.service';
import { ListingPhoto } from '../api/listings/listing.models';
import { ListingPhotosComponent } from './listing-photos.component';

/** Photo manager reconciliation, lifecycle and gallery regressions. */
describe('ListingPhotosComponent', () => {
  let fixture: ComponentFixture<ListingPhotosComponent>;
  let component: ListingPhotosComponent;
  let sessions: BehaviorSubject<AuthSession | null>;
  let api: jasmine.SpyObj<ListingPhotoService>;
  const photo: ListingPhoto = { id: 4, url: 'api/listing/7/photos/4/content', uploadedAt: '2026-10-12T12:00:00Z' };
  const file = new File(['image'], 'parking.png', { type: 'image/png' });
  /** Simulates a native multi-file selection, including resetting the input. */
  function select(...files: File[]): void {
    const input = { files, value: 'selected' };
    component.select({ target: input } as unknown as Event);
    expect(input.value).toBe('');
  }
  beforeEach(async () => {
    sessions = new BehaviorSubject<AuthSession | null>({ userId: 1 } as AuthSession);
    api = jasmine.createSpyObj<ListingPhotoService>('photos', ['get', 'upload', 'remove']);
    api.get.and.returnValue(of({ items: [] }));
    api.upload.and.returnValue(of(photo)); api.remove.and.returnValue(of({ id: 4 }));
    await TestBed.configureTestingModule({ imports: [ListingPhotosComponent], providers: [
      { provide: ListingPhotoService, useValue: api }, { provide: AuthService, useValue: { session$: sessions } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(ListingPhotosComponent); component = fixture.componentInstance;
    fixture.componentRef.setInput('listingId', 7); fixture.componentRef.setInput('editable', true); fixture.detectChanges();
  });
  it('blocks mutations while metadata is unavailable and supports retry', () => {
    api.get.and.returnValue(throwError(() => new Error('offline'))); component.load();
    select(file); expect(api.upload).not.toHaveBeenCalled();
    expect(component.error).toContain('Retry');
    api.get.and.returnValue(of({ items: [] })); component.load(); expect(component.ready).toBeTrue();
  });
  it('navigates public photos, follows scrolling and resets on listing changes', () => {
    fixture.componentRef.setInput('editable', false);
    api.get.and.returnValue(of({ items: [photo, { ...photo, id: 5 }] }));
    component.load(); fixture.detectChanges();
    const strip = fixture.nativeElement.querySelector('.photo-grid') as HTMLElement;
    const figures = strip.querySelectorAll('figure');
    spyOn(strip, 'getBoundingClientRect').and.returnValue({ left: 0 } as DOMRect);
    spyOn(figures[0], 'getBoundingClientRect').and.returnValue({ left: -200 } as DOMRect);
    spyOn(figures[1], 'getBoundingClientRect').and.returnValue({ left: 0 } as DOMRect);
    component.updatePhotoPosition(); fixture.detectChanges();
    expect(component.activePhoto).toBe(1);
    expect(fixture.nativeElement.querySelector('[aria-label="Next photo"]').disabled).toBeTrue();
    spyOn(strip, 'scrollTo'); component.movePhoto(-1); fixture.detectChanges();
    expect(strip.scrollTo).toHaveBeenCalled(); expect(component.activePhoto).toBe(0);
    fixture.componentRef.setInput('listingId', 8); fixture.detectChanges(); expect(component.activePhoto).toBe(0);
    api.get.and.returnValue(of({ items: [photo] })); component.load(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.gallery-controls')).toBeNull();
  });
  it('reconciles an uncertain upload and requires explicit file reselection', () => {
    const refresh = new Subject<{ items: ListingPhoto[] }>();
    api.upload.and.returnValue(throwError(() => new Error('lost response'))); api.get.and.returnValue(refresh);
    select(file);
    expect(component.ready).toBeFalse();
    select(file); expect(api.upload).toHaveBeenCalledTimes(1);
    refresh.next({ items: [photo] }); expect(component.photos).toEqual([photo]); expect(component.ready).toBeTrue();
  });
  it('clears photos and cancels pending upload on account change', () => {
    const pending = new Subject<ListingPhoto>(); api.upload.and.returnValue(pending);
    select(file, file); sessions.next({ userId: 2 } as AuthSession);
    expect(pending.observed).toBeFalse(); expect(component.sessionChanged).toBeTrue();
    pending.next(photo); expect(component.photos).toEqual([]); expect(component.ready).toBeFalse();
  });
  it('retains work during same-account token refresh', () => {
    const pending = new Subject<ListingPhoto>(); api.upload.and.returnValue(pending);
    select(file); sessions.next({ userId: 1, accessToken: 'new' } as AuthSession);
    expect(pending.observed).toBeTrue(); expect(component.sessionChanged).toBeFalse();
  });
  it('cancels work and resets file selection when the listing changes or the view is destroyed', () => {
    const pending = new Subject<ListingPhoto>(); api.upload.and.returnValue(pending);
    select(file, file); fixture.componentRef.setInput('listingId', 8); fixture.detectChanges();
    expect(pending.observed).toBeFalse(); expect(api.upload).toHaveBeenCalledTimes(1); expect(api.get).toHaveBeenCalledWith(8);
    const read = new Subject<{ items: ListingPhoto[] }>(); api.get.and.returnValue(read); component.load(); fixture.destroy();
    expect(read.observed).toBeFalse();
  });
  it('refreshes after failed deletion without discarding saved photos', () => {
    api.get.and.returnValue(of({ items: [photo] })); component.load();
    api.remove.and.returnValue(throwError(() => new Error('offline'))); component.remove(photo);
    expect(component.photos).toEqual([photo]); expect(component.message).toContain('could not be confirmed');
  });
  it('rejects unsupported and oversized local files and enforces the count limit', () => {
    component.select({ target: { files: [new File(['x'], 'x.svg', { type: 'image/svg+xml' })], value: 'x' } } as unknown as Event);
    expect(api.upload).not.toHaveBeenCalled(); expect(component.message).toContain('JPEG');
    component.select({ target: { files: [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' })], value: 'x' } } as unknown as Event);
    expect(api.upload).not.toHaveBeenCalled();
    component.photos = Array.from({ length: 8 }, (_, i) => ({ ...photo, id: i })); select(file);
    expect(api.upload).not.toHaveBeenCalled();
  });
  it('renders public images, empty and broken states without owner controls', () => {
    fixture.componentRef.setInput('editable', false); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No photos yet.');
    api.get.and.returnValue(of({ items: [photo] })); component.load(); fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.src).toContain('/api/listing/7/photos/4/content'); expect(image.loading).toBe('lazy');
    image.dispatchEvent(new Event('error')); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Photo unavailable'); expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });

  it('hides routine public refresh but recovers from metadata and image errors', () => {
    fixture.componentRef.setInput('editable', false); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    api.get.and.returnValue(throwError(() => new Error('offline'))); component.load(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').textContent).toContain('Retry photos');
    api.get.and.returnValue(of({ items: [photo] }));
    fixture.nativeElement.querySelector('button').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    fixture.nativeElement.querySelector('img').dispatchEvent(new Event('error')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').textContent).toContain('Retry photos');
    fixture.nativeElement.querySelector('button').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).not.toBeNull();
    expect(component.broken.size).toBe(0);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('retains owner refresh, upload and removal controls', () => {
    expect(fixture.nativeElement.textContent).toContain('Refresh photos');
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.multiple).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('Upload photo');
    select(file);
    expect(api.upload).toHaveBeenCalledWith(7, file);
    api.get.and.returnValue(of({ items: [photo] })); component.load(); fixture.detectChanges();
    const remove = fixture.nativeElement.querySelector('[aria-label="Remove photo 1"]');
    expect(remove.classList.contains('remove-photo')).toBeTrue();
    expect(remove.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    remove.click();
    expect(api.remove).toHaveBeenCalledWith(7, 4);
  });

  it('uploads sequentially only after each metadata refresh and blocks competing actions', () => {
    const second = new File(['image'], 'second.png', { type: 'image/png' });
    const upload = new Subject<ListingPhoto>(); const refresh = new Subject<{ items: ListingPhoto[] }>();
    api.upload.and.returnValue(upload); api.get.and.returnValue(refresh);
    select(file, second);
    expect(component.busy).toBe('Uploading photo 1 of 2…');
    expect(api.upload).toHaveBeenCalledTimes(1);
    const reads = api.get.calls.count(); component.load(); component.remove(photo); select(file);
    expect(api.get.calls.count()).toBe(reads); expect(api.remove).not.toHaveBeenCalled();
    upload.next(photo); upload.complete(); expect(api.upload).toHaveBeenCalledTimes(1);
    api.upload.and.returnValue(new Subject<ListingPhoto>());
    refresh.next({ items: [photo] }); refresh.complete();
    expect(api.upload).toHaveBeenCalledTimes(2); expect(api.upload.calls.mostRecent().args).toEqual([7, second]);
    expect(component.busy).toBe('Uploading photo 2 of 2…'); expect(component.ready).toBeFalse();
  });

  it('skips invalid and excess files while uploading eligible files in order', () => {
    component.photos = Array.from({ length: 6 }, (_, i) => ({ ...photo, id: i }));
    const invalid = new File(['x'], 'wrong.svg', { type: 'image/svg+xml' });
    const empty = new File([], 'empty.png', { type: 'image/png' });
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
    const second = new File(['x'], 'second.png', { type: 'image/png' });
    const excess = new File(['x'], 'excess.png', { type: 'image/png' });
    select(invalid, empty, file, oversized, second, excess);
    expect(api.upload.calls.allArgs()).toEqual([[7, file], [7, second]]);
    expect(component.message).toContain('2 photos uploaded');
    for (const name of ['wrong.svg', 'empty.png', 'large.png', 'excess.png']) expect(component.message).toContain(name);
    expect(component.message).toContain('maximum 8'); expect(component.ready).toBeTrue();
  });

  it('rechecks capacity from refreshed metadata before starting the next file', () => {
    api.get.and.returnValue(of({ items: Array.from({ length: 8 }, (_, id) => ({ ...photo, id })) }));
    select(file, new File(['x'], 'last.png', { type: 'image/png' }));
    expect(api.upload).toHaveBeenCalledTimes(1); expect(component.message).toContain('last.png: maximum 8');
  });

  it('stops after partial success, reconciles uncertainty and requires reselection', () => {
    const second = new File(['x'], 'failed.png', { type: 'image/png' });
    const third = new File(['x'], 'unattempted.png', { type: 'image/png' });
    api.upload.and.returnValues(of(photo), throwError(() => new Error('lost response')));
    api.get.and.returnValue(of({ items: [photo] }));
    select(file, second, third);
    expect(api.upload).toHaveBeenCalledTimes(2); expect(component.photos).toEqual([photo]);
    expect(component.message).toContain('1 photo uploaded'); expect(component.message).toContain('failed.png');
    expect(component.message).toContain('Not attempted: unattempted.png'); expect(component.ready).toBeTrue();
    component.load(); expect(api.upload).toHaveBeenCalledTimes(2);
    api.upload.and.returnValue(of(photo)); select(third); expect(api.upload).toHaveBeenCalledTimes(3);
  });

  it('blocks further mutations after failed batch reconciliation and never resumes on retry', () => {
    api.get.and.returnValue(throwError(() => new Error('offline')));
    select(file, file);
    expect(api.upload).toHaveBeenCalledTimes(1); expect(component.ready).toBeFalse();
    expect(component.error).toContain('Retry'); expect(component.message).toContain('Not attempted');
    component.remove(photo); select(file); expect(api.upload).toHaveBeenCalledTimes(1);
    api.get.and.returnValue(of({ items: [photo] })); component.load();
    expect(component.ready).toBeTrue(); expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it('cancels the queue when destroyed during reconciliation', () => {
    const refresh = new Subject<{ items: ListingPhoto[] }>(); api.get.and.returnValue(refresh);
    select(file, file); expect(refresh.observed).toBeTrue(); fixture.destroy();
    expect(refresh.observed).toBeFalse(); refresh.next({ items: [photo] });
    expect(api.upload).toHaveBeenCalledTimes(1);
  });
});
