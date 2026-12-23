import { Component, HostListener, OnInit } from '@angular/core';
import { NgbModalConfig } from '@ng-bootstrap/ng-bootstrap';

interface DeferredInstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
  title = 'deportes-gamq';
  installBannerVisible = false;
  isIosInstall = false;
  iosInstallInstructionsVisible = false;
  installError = '';
  private deferredInstallPrompt?: DeferredInstallPrompt;
  private readonly installDismissedKey = 'deportes-gamq-install-dismissed';

  constructor(modalConfig: NgbModalConfig) {
    modalConfig.scrollable = true;
  }

  ngOnInit(): void {
    const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
    const isInstalled = window.matchMedia('(display-mode: standalone)').matches
      || navigatorWithStandalone.standalone === true;
    if (isInstalled) { return; }

    this.isIosInstall = /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    this.installBannerVisible = this.isIosInstall && !this.isInstallBannerDismissed();
  }

  @HostListener('window:beforeinstallprompt', ['$event'])
  onBeforeInstallPrompt(event: Event): void {
    event.preventDefault();
    if (this.isInstallBannerDismissed()) { return; }

    this.deferredInstallPrompt = event as DeferredInstallPrompt;
    this.installBannerVisible = true;
  }

  @HostListener('window:appinstalled')
  onAppInstalled(): void {
    this.installBannerVisible = false;
    this.deferredInstallPrompt = undefined;
  }

  async installOrShowInstructions(): Promise<void> {
    if (this.isIosInstall) {
      this.iosInstallInstructionsVisible = !this.iosInstallInstructionsVisible;
      return;
    }

    if (!this.deferredInstallPrompt) { return; }
    this.installError = '';

    try {
      await this.deferredInstallPrompt.prompt();
      const choice = await this.deferredInstallPrompt.userChoice;
      this.deferredInstallPrompt = undefined;
      this.installBannerVisible = false;
      if (choice.outcome === 'dismissed') { this.dismissInstallBanner(); }
    } catch (error) {
      console.error('Could not open the app installation prompt.', error);
      this.installError = 'No se pudo abrir la opción de instalación. Intenta desde el menú del navegador.';
    }
  }

  dismissInstallBanner(): void {
    this.installBannerVisible = false;
    this.iosInstallInstructionsVisible = false;
    try {
      localStorage.setItem(this.installDismissedKey, 'true');
    } catch (error) {
      console.warn('Could not remember the app installation prompt dismissal.', error);
    }
  }

  private isInstallBannerDismissed(): boolean {
    try {
      return localStorage.getItem(this.installDismissedKey) === 'true';
    } catch (error) {
      console.warn('Could not read the app installation prompt preference.', error);
      return false;
    }
  }
}
