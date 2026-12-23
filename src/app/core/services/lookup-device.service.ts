import { Injectable, computed, inject } from '@angular/core';
import { SCREEN_PERMISSIONS } from '../models/rbac.model';
import { APP_NAV, permissionsOf } from '../navigation/app-nav';
import { AuthService } from './auth.service';

/** The menu key and the address of the price look-up (the screen of a look-up-only device). */
export const LOOKUP_NAV_KEY = 'pos.pricelookup';
export const LOOKUP_ROUTE = '/app/pos/price-lookup';

/** `/app/pos/price-lookup`, with or without `?query` or `#fragment`; not another screen whose address merely starts with the same letters. */
const LOOKUP_ADDRESS = /^\/app\/pos\/price-lookup(?:[/?#]|$)/;
export const isLookupAddress = (url: string): boolean => LOOKUP_ADDRESS.test(url);

/**
 * Is this device a price-check device? Yes when the signed-in person holds the look-up and no other right that opens a screen of the menu (the two ready-made Price Checker roles, owner's
 * decisions 2026-12-23). Such a device opens straight on the look-up, shows no menu, search or other navigation, is refused every other address under /app, and never locks when idle: the
 * screen belongs to whoever walks up to it, and nothing else is reachable with its sign-in.
 *
 * It reads the signed-in person's rights only (never the plan), so a company that loses the module does not turn the device into a full application. UX only: the server refuses every other call
 * to this person regardless (constitution Article 2). Holds no state of its own, so there is nothing for SessionScope to empty.
 */
@Injectable({ providedIn: 'root' })
export class LookupDeviceService {
  private readonly auth = inject(AuthService);

  readonly lookupOnly = computed(() =>
    this.auth.isAuthenticated()
    && this.auth.hasPermission(SCREEN_PERMISSIONS.PRICE_LOOKUP_USE)
    && !APP_NAV.some((n) => n.key !== LOOKUP_NAV_KEY && this.auth.hasAnyPermission(permissionsOf(n))));
}
