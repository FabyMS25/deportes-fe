import { CommonModule } from '@angular/common';
import { Component, Input, Optional } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ReservaServicesBook } from 'src/app/core/models/reservaServices.model';

@Component({
  selector: 'app-services-book-view',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="modal-header">
      <h5 class="modal-title">{{ 'Detalle del libro' | translate }}</h5>
      <button type="button" class="btn-close" [attr.aria-label]="'Cerrar' | translate" (click)="close()"></button>
    </div>
    <div class="modal-body" *ngIf="entry">
      <div class="row g-3">
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Cliente' | translate }}</small><strong>{{ entry.clienteNombre }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Contribuyente asociado' | translate }}</small><strong>{{ entry.contribuyenteNombre || ('Persona no registrada' | translate) }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Complejo deportivo' | translate }}</small><strong>{{ entry.complejoNombre || '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Campo deportivo' | translate }}</small><strong>{{ entry.campoNombre || '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Código del campo' | translate }}</small><strong>{{ entry.campoCodigo || '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Tarifa' | translate }}</small><strong>{{ entry.tarifaDescripcion || '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Clasificador RUAT' | translate }}</small><strong>{{ entry.clasificadorRuatNombre || '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Tipo' | translate }}</small><strong>{{ entry.tipoEntrada === 'MEMBRESIA' ? ('Membresía' | translate) : ('Sesión' | translate) }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Tipo de cobro' | translate }}</small><strong>{{ (entry.tarifaTipoCobro || '—') | translate }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Vigencia de la tarifa' | translate }}</small><strong>{{ entry.tarifaFechaInicio | date:'dd/MM/yyyy' }}<span *ngIf="entry.tarifaFechaFin"> – {{ entry.tarifaFechaFin | date:'dd/MM/yyyy' }}</span></strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Frecuencia' | translate }}</small><strong>{{ (entry.tarifaFrecuencia || '—') | translate }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Sesiones incluidas' | translate }}</small><strong>{{ entry.tarifaSesionesIncluidas ?? '—' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Cantidad' | translate }}</small><strong>{{ entry.cantidad ?? 0 }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Precio unitario' | translate }}</small><strong>{{ entry.precioUnitario | number:'1.2-2' }} Bs.</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Importe' | translate }}</small><strong>{{ entry.subtotal | number:'1.2-2' }} Bs.</strong></div>
        <div class="col-12" *ngIf="entry.tipoEntrada === 'MEMBRESIA'"><small class="text-muted d-block">{{ 'Periodo' | translate }}</small><strong>{{ entry.fechaInicio | date:'dd/MM/yyyy' }} – {{ entry.fechaFin | date:'dd/MM/yyyy' }}</strong></div>
        <div class="col-12" *ngIf="entry.tipoEntrada === 'SESION'"><small class="text-muted d-block">{{ 'Fecha de sesión' | translate }}</small><strong>{{ entry.fechaSesion | date:'dd/MM/yyyy' }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Estado del detalle' | translate }}</small><strong>{{ (entry.estadoDetalle || 'Registrado') | translate }}</strong></div>
        <div class="col-md-6"><small class="text-muted d-block">{{ 'Fecha de creación' | translate }}</small><strong>{{ entry.fechaCreacion | date:'dd/MM/yyyy HH:mm' }}</strong></div>
      </div>
    </div>
    <div class="modal-footer"><button type="button" class="btn btn-light" (click)="close()">{{ 'Cerrar' | translate }}</button></div>
  `
})
export class ServicesBookViewComponent {
  @Input() entry!: ReservaServicesBook;
  constructor(@Optional() private readonly activeModal: NgbActiveModal | null) {}
  close(): void { this.activeModal?.close(); }
}
