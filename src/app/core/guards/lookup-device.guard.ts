import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { LOOKUP_ROUTE, LookupDeviceService, isLookupAddress } from '../services/lookup-device.service';

/**
 * A price-check device (it holds the look-up and nothing else that opens a screen) can be at one address under /app: the look-up. Any other address, typed or followed from a stale link, is sent back to it.
 * Every other account passes untouched. UX only: the server would refuse such a device every other call anyway.
 */
export const lookupDeviceGuard: CanActivateChildFn = async (_route, state) => {
  const auth = inject(AuthService);
  const device = inject(LookupDeviceService);
  const router = inject(Router);

  await auth.ready();
  if (!device.lookupOnly()) return true;
  return isLookupAddress(state.url) ? true : router.createUrlTree([LOOKUP_ROUTE]);
};
