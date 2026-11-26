import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { BranchDto, LimitedStaffDto, SaveBranchRequest } from '../../core/models/staff.model';
import { BranchRoundingDto, STANDARD_BRANCH_ROUNDING } from '../../core/models/tax.model';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchesApiService } from '../../core/services/staff.services';
import { BASES, BASIS_LABELS, MODES, MODE_LABELS, TOTAL_UNITS, roundingExamples, roundingSummary, unitLabel } from '../../core/tax-rates';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';
import { BranchPeopleComponent } from './branch-people.component';

/** Settings -> Branches and outlets. Staff access is granted per branch, so branches exist before staff are assigned. */
@Component({
    selector: 'zp-branches',
    imports: [FormsModule, DialogComponent, StatusBadgeComponent, BranchPeopleComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-4 flex items-center justify-between gap-2">
      <div><h1 class="text-2xl font-bold">Branches &amp; outlets</h1><p class="mt-1 text-sm text-ink/80">Each branch can have its own staff access and stock.</p></div>
      @if (canManage()) { <button type="button" class="btn-primary" (click)="openNew()" data-testid="add-branch">Add branch</button> }
    </div>
    @if (error()) { <p class="sys-alert sys-alert-danger mb-3" role="alert">{{ error() }}</p> }
    <div class="app-card overflow-x-auto p-0">
      <table class="app-table">
        <caption class="sr-only">Branches</caption>
        <thead><tr><th>Name</th><th>Code</th><th>Address</th><th>Rounding</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (b of branches(); track b.id) {
            <tr [attr.data-testid]="'branch-' + b.code">
              <td class="font-medium">{{ b.name }} @if (b.isHeadOffice) { <zp-status-badge tone="primary">Head office</zp-status-badge> }</td>
              <td class="font-mono text-xs">{{ b.code }}</td><td>{{ b.address }}</td>
              <td class="text-sm" [attr.data-testid]="'branch-rounding-' + b.code">{{ summary(b) }}</td>
              <td><zp-status-badge [tone]="b.isActive ? 'success' : 'danger'">{{ b.isActive ? 'Active' : 'Inactive' }}</zp-status-badge></td>
              <td class="whitespace-nowrap text-right">
                @if (b.isActive) { <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'branch-staff-' + b.code" (click)="openPeople(b, [])">Staff of this branch</button> }
                @if (canManage()) { <button type="button" class="btn-outline px-2 py-1 text-sm" (click)="openEdit(b)">Edit</button> }
              </td>
            </tr>
          } @empty { <tr><td colspan="6" class="py-8 text-center text-ink/70">{{ loading() ? 'Loading...' : 'No branches yet.' }}</td></tr> }
        </tbody>
      </table>
    </div>

    <zp-dialog [open]="open()" [title]="editingId() ? 'Edit branch' : 'Add a branch'" (closed)="open.set(false)">
      <form class="space-y-3" (ngSubmit)="save()" novalidate>
        <div><label class="app-label" for="br-name">Name</label>
          <input id="br-name" name="name" class="app-input" [ngModel]="f().name" (ngModelChange)="patch({ name: $event })" data-testid="branch-name" />
          @if (fe()['name']) { <p class="app-error" role="alert">{{ fe()['name'] }}</p> }</div>
        <div><label class="app-label" for="br-code">Code</label>
          <input id="br-code" name="code" class="app-input w-40 uppercase" maxlength="20" [ngModel]="f().code" (ngModelChange)="patch({ code: $event })" data-testid="branch-code" />
          @if (fe()['code']) { <p class="app-error" role="alert">{{ fe()['code'] }}</p> }</div>
        <div><label class="app-label" for="br-addr">Address</label>
          <input id="br-addr" name="address" class="app-input" [ngModel]="f().address" (ngModelChange)="patch({ address: $event })" /></div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="active" [ngModel]="f().isActive" (ngModelChange)="patch({ isActive: $event })" /> Active</label>
        <fieldset class="space-y-3 rounded-lg border border-ink/10 p-3" data-testid="rounding-section">
          <legend class="app-label px-1">Rounding</legend>
          <p class="text-xs text-ink/70">How this branch rounds tax and the bill's total. Most branches keep the standard rule: tax once for each rate on the whole bill, to the nearest cent, half up, and a total that is not rounded.</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="app-label" for="rd-basis">Tax is worked out</label>
              <select id="rd-basis" class="app-input" data-testid="round-basis" [ngModel]="f().rounding.taxBasis" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setRounding({ taxBasis: $event })">
                @for (b of bases; track b) { <option [value]="b">{{ basisLabels[b] }}</option> }
              </select></div>
            <div><label class="app-label" for="rd-taxmode">Tax is rounded</label>
              <select id="rd-taxmode" class="app-input" data-testid="round-tax-mode" [ngModel]="f().rounding.taxMode" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setRounding({ taxMode: $event })">
                @for (m of modes; track m) { <option [value]="m">{{ modeLabels[m] }}</option> }
              </select></div>
            <div><label class="app-label" for="rd-unit">The bill's total</label>
              <select id="rd-unit" class="app-input" data-testid="round-unit" [ngModel]="unitText()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setRounding({ totalUnit: +$event })">
                @for (u of units; track u) { <option [value]="u.toFixed(2)">{{ unitLabel(u) }}</option> }
              </select></div>
            <div><label class="app-label" for="rd-totalmode">The total is rounded</label>
              <select id="rd-totalmode" class="app-input" data-testid="round-total-mode" [ngModel]="f().rounding.totalMode" [ngModelOptions]="{ standalone: true }" [disabled]="f().rounding.totalUnit === 0.01" (ngModelChange)="setRounding({ totalMode: $event })">
                @for (m of modes; track m) { <option [value]="m">{{ modeLabels[m] }}</option> }
              </select></div>
          </div>
          <ul class="space-y-1 rounded-lg bg-ink/5 p-2 text-sm" data-testid="round-examples" aria-label="What this rule does, by example">
            <li data-testid="round-example-total">For example, with this rule: {{ examples().total }}</li>
            @if (examples().halfWay; as h) { <li data-testid="round-example-half">{{ h }}</li> }
            <li data-testid="round-example-basis">{{ examples().taxBasis }}</li>
            <li data-testid="round-example-mode">{{ examples().taxMode }}</li>
          </ul>
        </fieldset>
        @if (formError()) { <p class="app-error" role="alert">{{ formError() }}</p> }
        <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="open.set(false)">Cancel</button>
          <button type="submit" class="btn-primary" [disabled]="saving()" data-testid="save-branch">{{ saving() ? 'Saving...' : 'Save' }}</button></div>
      </form>
    </zp-dialog>

    <zp-branch-people [open]="peopleOpen()" [branchId]="peopleBranch()?.id ?? null" [branchName]="peopleBranch()?.name ?? ''" [limited]="peopleLimited()" (closed)="peopleOpen.set(false)" (changed)="load()" />
  `
})
export class BranchesComponent {
  private readonly api = inject(BranchesApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly canManage = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.BRANCHES_MANAGE));
  protected readonly branches = signal<readonly BranchDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly open = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly f = signal<{ name: string; code: string; address: string; isActive: boolean; rounding: BranchRoundingDto }>({ name: '', code: '', address: '', isActive: true, rounding: STANDARD_BRANCH_ROUNDING });
  protected readonly bases = BASES;
  protected readonly modes = MODES;
  protected readonly units = TOTAL_UNITS;
  protected readonly basisLabels = BASIS_LABELS;
  protected readonly modeLabels = MODE_LABELS;
  protected readonly unitLabel = unitLabel;
  protected readonly unitText = computed(() => this.f().rounding.totalUnit.toFixed(2));
  protected readonly examples = computed(() => roundingExamples(this.f().rounding));
  /** The branch being edited as it was loaded, to send the rounding only when the person changed it (changing it needs the person to work at the branch, which the list already guarantees: it names only those). */
  private loadedRounding: BranchRoundingDto | null = null;
  protected summary(b: BranchDto): string { return roundingSummary(b.rounding); }
  protected readonly fe = signal<Record<string, string>>({});
  protected readonly formError = signal<string | null>(null);
  protected readonly saving = signal(false);

  /** The "Who works at this branch?" window: right after a branch is created, and from a branch's own row. */
  protected readonly peopleOpen = signal(false);
  protected readonly peopleBranch = signal<BranchDto | null>(null);
  protected readonly peopleLimited = signal<readonly LimitedStaffDto[]>([]);

  constructor() { this.load(); }

  protected openPeople(b: BranchDto, limited: readonly LimitedStaffDto[]): void {
    this.peopleBranch.set(b);
    this.peopleLimited.set(limited);
    this.peopleOpen.set(true);
  }

  protected load(): void {
    this.api.list().subscribe({
      next: (b) => { this.branches.set(b); this.loading.set(false); },
      error: (e: unknown) => { this.error.set(toApiError(e).message); this.loading.set(false); }
    });
  }

  protected patch(change: Partial<ReturnType<typeof this.f>>): void { this.f.update((cur) => ({ ...cur, ...change })); }
  protected setRounding(change: Partial<BranchRoundingDto>): void { this.f.update((cur) => ({ ...cur, rounding: { ...cur.rounding, ...change } })); }

  protected openNew(): void {
    this.editingId.set(null);
    this.f.set({ name: '', code: '', address: '', isActive: true, rounding: STANDARD_BRANCH_ROUNDING });
    this.loadedRounding = null;
    this.fe.set({});
    this.formError.set(null);
    this.open.set(true);
  }

  protected openEdit(b: BranchDto): void {
    this.editingId.set(b.id);
    this.loadedRounding = b.rounding ?? STANDARD_BRANCH_ROUNDING;
    this.f.set({ name: b.name, code: b.code, address: b.address ?? '', isActive: b.isActive, rounding: this.loadedRounding });
    this.fe.set({});
    this.formError.set(null);
    this.open.set(true);
  }

  protected async save(): Promise<void> {
    const v = this.f();
    this.saving.set(true);
    this.fe.set({});
    this.formError.set(null);
    const base = { name: v.name.trim(), code: v.code.trim(), address: v.address.trim() || null, timeZoneId: null, isActive: v.isActive };
    // A new branch is sent its rule; an old one only when the person changed it (the rest of the form does not need the person to work at the branch, the rounding does).
    const changed = !this.loadedRounding || JSON.stringify(v.rounding) !== JSON.stringify(this.loadedRounding);
    const body: SaveBranchRequest = changed ? { ...base, rounding: v.rounding } : base;
    try {
      const id = this.editingId();
      const saved = await firstValueFrom(id ? this.api.update(id, body) : this.api.create(body));
      this.toast.success('Branch saved.');
      this.open.set(false);
      this.load();
      // A new branch is not visible to anyone it was not given to: ask who works there right away (owner's decision, 2026-11-22).
      if (!id && saved.isActive) this.openPeople(saved, saved.limitedStaff ?? []);
    } catch (err) {
      const e = toApiError(err);
      const map: Record<string, string> = {};
      for (const [k, m] of Object.entries(e.fieldErrors)) map[k] = m[0] ?? '';
      this.fe.set(map);
      this.formError.set(Object.keys(map).length ? null : e.message);
    } finally {
      this.saving.set(false);
    }
  }
}
