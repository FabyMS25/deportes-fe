import { Injectable } from "@angular/core";
import {
  CanActivate,
  CanActivateChild,
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  Router,
  UrlTree
} from "@angular/router";

import { normalizeRoute } from "../helpers/menu-permissions";
import { AuthenticationService } from "../services/auth.service";

@Injectable({ providedIn: "root" })
export class AuthGuard implements CanActivate, CanActivateChild {
   private static readonly AUTHENTICATED_ONLY = ["/profile", "/pages"];

  constructor(
    private router: Router,
    private authenticationService: AuthenticationService
  ) {}

  canActivate(
    route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): boolean | UrlTree {
    if (!this.authenticationService.currentUser()) {
      this.authenticationService.logout();
      return false;
    }

    const url = normalizeRoute(state.url);
    if (!url || url === "/") {
      return this.router.parseUrl(this.authenticationService.getDashboardRoute());
    }

    if (this.canAccess(url)) {
      return true;
    }

    const dashboard = normalizeRoute(this.authenticationService.getDashboardRoute());
    return dashboard === url ? false : this.router.parseUrl(dashboard);
  }

  canActivateChild(
    childRoute: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): boolean | UrlTree {
    return this.canActivate(childRoute, state);
  }

  private canAccess(url: string): boolean {
    if (AuthGuard.AUTHENTICATED_ONLY.some(prefix => url === prefix || url.startsWith(`${prefix}/`))) {
      return true;
    }
    return this.authenticationService.canAccessRoute(url);
  }
}
