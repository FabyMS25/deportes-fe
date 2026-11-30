import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';
import { EstadoReserva, StatusUtils } from 'src/app/core/constants/Estados';
import { Reserva } from 'src/app/core/models/reserva.model';
import { RuatRequestsService } from 'src/app/core/services/ruatRequest.service';
import { ReservaService } from 'src/app/core/services/api/reserva.service';
import { TicketComponent } from '../../modules/reports/ticket/ticket.component';

@Component({
  selector: 'app-modal-booking-borderoux', standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './modal-booking-borderoux.component.html',
  styleUrls: ['./modal-booking-borderoux.component.scss']
})
export class BookingBorderouxModalComponent implements OnInit {
  @Input() accion = 'show';
  @Input() row!: Reserva;
  @Input() selectedRows: Reserva[] = [];
  @Input() canActivate: string[] = [];
  @Output() emitList = new EventEmitter<void>();
  isLoading = false;
  isConsulting = false;
  motivo = '';
  observation = '';
  consultation: any;

  constructor(public activeModal: NgbActiveModal, private modalService: NgbModal,
    private ruatService: RuatRequestsService, private reservaService: ReservaService) {}

  ngOnInit(): void {
    if (this.accion === 'consult') void this.consultPayment();
  }

  get closeAction() { return StatusUtils.reservationCloseAction(this.row, this.canActivate); }
  openTicket(): void {
    if (!this.canActivate.includes('GENERAR TICKET') || !this.row) return;
    const ref = this.modalService.open(TicketComponent, { size: 'lg', windowClass: 'ticket-modal' });
    ref.componentInstance.bookingType = 'borderoux';
    ref.componentInstance.reservationData = this.row;
    ref.componentInstance.showAsModal = true;
    ref.componentInstance.autoLoad = true;
  }

  async consultPayment(): Promise<void> {
    if (!this.canActivate.includes('CONSULTAR') || this.isConsulting) return;
    this.isConsulting = true;
    try {
      const rows = this.selectedRows.length ? this.selectedRows : [this.row];
      this.consultation = await Promise.all(rows.filter(r => !!r?.numeroTasa).map(r => this.ruatService.consultReservationPayment(r)));
      if (this.consultation.some((r: any) => r.type === 'success')) this.emitList.emit();
    } catch (error: any) {
      await Swal.fire({ icon: 'error', text: error?.message || 'No fue posible consultar RUAT.' });
    } finally { this.isConsulting = false; }
  }

  annul(): void {
    if (!this.canActivate.includes('ANULAR') || this.closeAction?.kind !== 'annul' ||
        !this.row?.uuid || !this.row.numeroTasa || !this.motivo || this.observation.trim().length < 11 || this.isLoading) return;
    this.isLoading = true;
    this.ruatService.cancelTasa({ numeroTasa: this.row.numeroTasa, motivo: this.motivo, observacion: this.observation }).subscribe({
      next: response => {
        if (!this.ruatService.canContinue(response)) { this.isLoading = false; void Swal.fire({ icon: 'error', text: this.ruatService.getResponseMessage(response, 'RUAT no confirmó la anulación.') }); return; }
        this.reservaService.cancelReservation(this.row.uuid!, this.motivo, this.observation).subscribe({
          next: result => {
            this.isLoading = false;
            if (result?.reservaDto?.estadoReserva !== EstadoReserva.CANCELADA) { void Swal.fire({ icon: 'error', text: result?.detalleLocal || 'RUAT confirmó la anulación, pero no se confirmó el cambio local.' }); return; }
            this.emitList.emit(); this.activeModal.close(true);
            void Swal.fire({ icon: 'success', text: 'Liquidación Borderoux anulada.' });
          },
          error: error => { this.isLoading = false; void Swal.fire({ icon: 'error', text: error?.message || 'RUAT confirmó la anulación, pero falló la actualización local.' }); }
        });
      },
      error: error => { this.isLoading = false; void Swal.fire({ icon: 'error', text: this.ruatService.getResponseMessage(error, 'RUAT no confirmó la anulación.') }); }
    });
  }

  close(): void { this.activeModal.dismiss(); }
}
