import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.initialize().then(() => auth.isLoggedIn() ||
    router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }));
};
