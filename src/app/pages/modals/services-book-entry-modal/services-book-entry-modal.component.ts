import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';

import { ReservaServicesBook } from 'src/app/core/models/reservaServices.model';
import { ReservaServicesService } from 'src/app/core/services/api/reserva-services.service';

@Component({
  selector: 'app-services-book-entry-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './services-book-entry-modal.component.html',
  styleUrls: ['./services-book-entry-modal.component.scss']
})
export class ServicesBookEntryModalComponent {
  @Input() entry!: ReservaServicesBook;
  @Input() action: 'show' | 'delete' = 'show';
  @Input() canActivate: string[] = [];

  isDeleting = false;

  constructor(
    public readonly activeModal: NgbActiveModal,
    private readonly servicesService: ReservaServicesService,
    private readonly translate: TranslateService
  ) {}

  close(): void {
    if (!this.isDeleting) this.activeModal.dismiss();
  }

  async deleteEntry(): Promise<void> {
    if (
      this.action !== 'delete'
      || !this.canActivate.includes('ANULAR-LIBRO')
      || !this.entry?.uuid
      || this.entry.reservaServicesUuid
      || this.isDeleting
    ) {
      return;
    }

    this.isDeleting = true;
    try {
      await firstValueFrom(this.servicesService.deleteBookEntry(this.entry.uuid));
      await Swal.fire({
        icon: 'success',
        text: this.translate.instant('Detalle eliminado del libro.')
      });
      this.activeModal.close(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      await Swal.fire({
        icon: 'error',
        text: this.translate.instant(message || 'No fue posible eliminar el detalle del libro.')
      });
    } finally {
      this.isDeleting = false;
    }
  }
}
