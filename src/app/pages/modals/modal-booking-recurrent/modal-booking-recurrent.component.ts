import { Component, EventEmitter, Input, Output, OnInit, TemplateRef, ViewChild, AfterViewInit, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { NgbModal, NgbNavModule } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { RuatRequestsService, ReservationPaymentConsultation } from 'src/app/core/services/ruatRequest.service';
import { ReservaRecurrenteService } from 'src/app/core/services/api/reserva-recurrente.service';
import { ReservaService } from 'src/app/core/services/api/reserva.service';
import { PagoService } from 'src/app/core/services/api/pago.service';
import { ConfiguracionSistema } from 'src/app/core/models/configuracionSistema.model';
import { ReservaRecurrente } from 'src/app/core/models/reservaRecurrente.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { Pago } from 'src/app/core/models/pago.model';
import { TicketComponent } from '../../modules/reports/ticket/ticket.component';
import { CityAcronym } from 'src/app/core/constants/Places';
import { EstadoReserva, EstadoValidacion, EstadoPago, StatusUtils } from 'src/app/core/constants/Estados';
import { BookingDetailModalComponent } from '../booking-detail-modal/booking-detail-modal.component';
import { obtenerLabelTipoCobro } from 'src/app/core/constants/TipoCobro';
import { obtenerHorasValidacionPago } from 'src/app/core/utils/configuracion-sistema.util';
@Component({
  selector: 'app-booking-recurrent-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, 
    NgbNavModule, FormsModule, TicketComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './modal-booking-recurrent.component.html',
  styleUrls: ['./modal-booking-recurrent.component.scss']
})
export class BookingRecurrentModalComponent implements OnInit, AfterViewInit {
  @Input() accion!: string;
  @Input() row!: ReservaRecurrente;
  @Input() canActivate!: any[];
  @Output() emitList = new EventEmitter();
  @Input() openedFromCalendar: boolean = false;
  @Input() calendarContext?: {
    reserva: Reserva;
    clickedDate?: Date;
    horaInicio?: string;
    horaFin?: string;
    canActivate: string[];
  };

  @ViewChild('validationModal') validationModel!: TemplateRef<any>;
  @ViewChild('annularModal') annularModal!: TemplateRef<any>;

  diasSemanaOptions = [
    { value: 'LUNES', label: 'Lunes' },
    { value: 'MARTES', label: 'Martes' },
    { value: 'MIERCOLES', label: 'Miércoles' },
    { value: 'JUEVES', label: 'Jueves' },
    { value: 'VIERNES', label: 'Viernes' },
    { value: 'SABADO', label: 'Sábado' },
    { value: 'DOMINGO', label: 'Domingo' }
  ];
  showReservedDates = false;
  activeTab: number = 1;
  today: Date = new Date();

  systemConfigList: ConfiguracionSistema[] = [];
  get paymentDeadlineHours(): number {
    const configs = Object.fromEntries(this.systemConfigList.map(config => [config.clave, config]));
    return obtenerHorasValidacionPago(configs, 'recurrente', undefined);
  }
  EstadoReserva = EstadoReserva;
  EstadoPago = EstadoPago;
  EstadoValidacion = EstadoValidacion;
  StatusUtils = StatusUtils;
  CityAcronym = CityAcronym;

  userData!: any;
  motivo: string = '';
  observation: string = '';

  validationForm: FormGroup;
  validationSubmitted = false;
  showLoading = false;
  isConsultingRuat = false;
  @Input() selectedRows: ReservaRecurrente[] = [];
  consultationResults: ReservationPaymentConsultation[] = [];
  consultationResult?: ReservationPaymentConsultation;

  constructor(
    private modalService: NgbModal,
    private formBuilder: FormBuilder,
    private authService: AuthenticationService ,
    private ruatService: RuatRequestsService,
    private reservaRecurrenteService: ReservaRecurrenteService,
    private reservaService: ReservaService,
    private pagoService: PagoService,
  ) {
    this.validationForm = this.buildValidationForm();
  }

  ngOnInit(): void {
    this.userData = this.authService.currentUser();
    if (!this.authService.isTaxpayer()) {
      this.userData = this.userData.designacion.personaDto;
    }
    this.getConfigsSystem();
    this.setupValidationForm();

    this.validationForm.get('validationStatus')?.valueChanges.subscribe(status => {
      this.updateObservationValidation(status);
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => {      
      if (!this.accion) return;
      switch (this.accion) {
        case 'validarModal':
          this.openValidationModal(this.validationModel);
          break;
        case 'annularModal':
          if (this.annularModal) {
            this.openDeleteModal(this.annularModal);
          }
          break;
        case 'ticketModal': 
          this.openTicketModal();
          break;
        case 'consult':
          void this.consultPaymentInModal();
          break;
        case 'noShowModal':
          this.openNoShowModal();
          break;
      }
    });
  }
  private buildValidationForm(): FormGroup {
    return this.formBuilder.group({
      validationStatus: [EstadoValidacion.APROBADA, Validators.required],
      validationObservation: ['']
    });
  }

  setActiveTab(tab: number): void {
    this.activeTab = tab;
  }
  
  get validationFormControls() {
    return this.validationForm?.controls || {};
  }

  private setupValidationForm(): void {
    this.validationForm.reset({
      validationStatus: EstadoValidacion.APROBADA,
      validationObservation: ''
    });

    this.validationForm.get('validationStatus')?.setValidators([Validators.required]);
    this.updateObservationValidation(this.validationForm.get('validationStatus')?.value);
  }

  private updateObservationValidation(status: string): void {
    const observationControl = this.validationForm.get('validationObservation');
    if (status === EstadoValidacion.RECHAZADA) {
      observationControl?.setValidators([Validators.required]);
      observationControl?.updateValueAndValidity();
    } else {
      observationControl?.clearValidators();
      observationControl?.updateValueAndValidity();
    }
  }
  
  validateReservation() {
    this.validationSubmitted = true;
    this.updateObservationValidation(this.validationForm.value.validationStatus);
    if (this.validationForm.valid) {
      this.showLoading = true;
      const validationData = this.validationForm.value;
      const isApproved = validationData.validationStatus === EstadoValidacion.APROBADA;
      const reservaUuid = this.row.reservaDto?.uuid;
      if (!reservaUuid) {
        this.showLoading = false;
        this.notify('Error: No se pudo identificar la reserva', 'error');
        return;
      }
      if (isApproved) {
        this.approveReserva(reservaUuid, validationData.validationObservation);
      } else {
        this.rejectReserva(reservaUuid, validationData.validationObservation);
      }
    } else {
      this.notify('Por favor complete todos los campos de validación', 'error');
    }
  }


  /**
   * Open modals
   */
  openValidationModal(content: any) {
    this.setupValidationForm();
    this.validationSubmitted = false;

    const modalRef = this.modalService.open(content, {
      centered: true,
      size: 'md',
      backdrop: 'static'
    });

    modalRef.dismissed.subscribe(() => {
      this.onCloseModal();
    });

    modalRef.closed.subscribe(() => {
      this.onCloseModal();
    });
  }

  get closeAction() {
    return StatusUtils.reservationCloseAction(this.row?.reservaDto, this.canActivate);
  }

  openDeleteModal(content: any) {
    if (!this.closeAction) return;
    this.accion = content;
    this.motivo = '';
    this.observation = '';
  }

  openTicketModal() {
    const modalRef = this.modalService.open(TicketComponent, { size: 'lg', windowClass: 'ticket-modal' });
    modalRef.componentInstance.reservationData = this.row.reservaDto;
    modalRef.componentInstance.bookingType = 'recurrente';
    modalRef.componentInstance.autoLoad = true;
    modalRef.componentInstance.showAsModal = true;
    this.emitList.emit();
  }

  annularData(formValues: any) {
    if (this.showLoading || !this.closeAction || !formValues?.motivo?.trim()) return;
    if (this.closeAction.kind === 'reject') {
      if (!this.row?.reservaDto?.uuid) return;
      this.showLoading = true;
      this.rejectReserva(this.row.reservaDto.uuid, formValues.motivo.trim());
      return;
    }
    if (!formValues || !this.row?.reservaDto) {
      this.notify('No se pudo obtener los datos de la reserva', 'error');
      return;
    }
    const reserva = this.row.reservaDto;
    if (reserva.esReservaGratuita && (!reserva.numeroTasa || reserva.numeroTasa.trim() === '')) {
      if (reserva.estadoReserva === EstadoReserva.SOLICITADA) {
        this.notify('Una solicitud no se anula: requiere rechazo administrativo.', 'warning');
        return;
      }
      this.cancelGratuitousReservation(reserva, formValues);
    } else {
      this.cancelPaidReservation(reserva, formValues);
    }
  }

  openNoShowModal(): void {
    this.accion = StatusUtils.esRecurrenteGratuitaDeEscuela(this.row?.reservaDto) ? 'completeModal' : 'noShowModal';
    this.motivo = '';
    this.observation = '';
  }

  canMarkNoShow(): boolean {
    const estado = this.row?.reservaDto?.estadoReserva;
    return this.canActivate?.includes('REGISTRAR-NO-SHOW') && !StatusUtils.esRecurrenteGratuitaDeEscuela(this.row?.reservaDto) &&
      (estado === EstadoReserva.PAGADA || estado === EstadoReserva.EN_CURSO);
  }

  markNoShowData(formValues: any): void {
    if (!this.row?.reservaDto) {
      this.notify('No se pudo obtener los datos de la reserva', 'error');
      return;
    }

    if (!this.canMarkNoShow()) {
      this.notify('Solo se puede marcar No Show en reservas PAGADAS o EN_CURSO.', 'warning');
      return;
    }

    if (this.showLoading || !this.row.reservaDto.uuid) return;
    this.showLoading = true;
    this.reservaService.markNoShow(this.row.reservaDto.uuid, formValues?.observation || '').toPromise()
      .then(updated => {
        if (!updated || updated.uuid !== this.row.reservaDto?.uuid || updated.estadoReserva !== EstadoReserva.NO_SHOW) {
          throw new Error('El servidor no confirmó el estado No Show.');
        }
        this.row = { ...this.row, reservaDto: updated };
        this.showLoading = false;
        this.notify('Reserva recurrente marcada como No Show exitosamente.', 'success');
        this.emitList.emit();
        this.onCloseModal();
      })
      .catch((error) => {
        this.showLoading = false;
        this.notify(error?.message || 'No se pudo marcar la reserva recurrente como No Show.', 'error');
      });
  }

  confirmUsage() {
    if (StatusUtils.esRecurrenteGratuitaDeEscuela(this.row?.reservaDto)) {
      this.accion = 'completeModal';
      return;
    }
    Swal.fire({
      title: 'Confirmar Uso',
      text: '¿Estás seguro de que la reserva recurrente se ha utilizado completamente?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, confirmar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#299cdb',
      cancelButtonColor: '#6c757d'
    }).then((result) => {
      if (result.isConfirmed && !this.showLoading && this.canActivate.includes('REGISTRAR-COMPLETADO')) {
        this.showLoading = true;
        this.reservaService.completeUsage(this.row.reservaDto!.uuid!).toPromise().then(updated => {
          if (!updated || updated.uuid !== this.row.reservaDto?.uuid || updated.estadoReserva !== EstadoReserva.COMPLETADA) {
            throw new Error('El servidor no confirmó el uso completo.');
          }
          this.row = { ...this.row, reservaDto: updated };
          this.showLoading = false;
          this.notify('Reserva recurrente marcada como completada exitosamente', 'success');
          this.emitList.emit();
          this.onCloseModal();
        }).catch(error => {
          this.showLoading = false;
          this.notify('Error al actualizar la reserva: ' + error, 'error');
        });
      }
    });
  }

  private getConfigsSystem() {
    this.systemConfigList = Object.values(this.authService.getAllConfigs() || {});
  }

  canCompleteSchoolReservation(): boolean {
    return this.canActivate?.includes('REGISTRAR-COMPLETADO') && StatusUtils.puedeCompletarReservaEscuela(this.row?.reservaDto);
  }

  async completeSchoolReservation(): Promise<void> {
    if (this.showLoading || !this.canCompleteSchoolReservation() || !this.row.reservaDto?.uuid) return;
    this.showLoading = true;
    try {
      const updated = await this.reservaService.completeSchoolReservation(this.row.reservaDto.uuid).toPromise();
      if (!updated || updated.uuid !== this.row.reservaDto.uuid || updated.estadoReserva !== EstadoReserva.COMPLETADA) {
        throw new Error('El servidor no confirmó el cierre de la reserva.');
      }
      this.row = { ...this.row, reservaDto: updated };
      this.emitList.emit();
      this.onCloseModal();
      this.notify('Reserva base completada. Ya no estará disponible para registrar mensualidades.', 'success');
    } catch (error: any) {
      this.notify(error?.message || 'No se pudo completar la reserva base.', 'error');
    } finally {
      this.showLoading = false;
    }
  }

  canConsultPayment(): boolean {
    return !!this.row?.reservaDto?.numeroTasa &&
      this.canActivate?.includes('CONSULTAR') &&
      this.row.reservaDto.estadoReserva !== EstadoReserva.CANCELADA;
  }

  async consultPaymentInModal(): Promise<void> {
    if (this.isConsultingRuat) return;
    const rows = this.accion === 'consult' && this.selectedRows.length ? [...this.selectedRows] : [this.row];
    this.isConsultingRuat = true;
    this.consultationResults = [];
    this.consultationResult = undefined;
    this.activeTab = 3;
    try {
      for (const item of rows) {
        const result = await this.ruatService.consultReservationPayment(item.reservaDto);
        this.consultationResults.push(result);
      }
      this.consultationResult = this.consultationResults[0];
      if (this.consultationResults.some(result => result.type === 'success')) this.emitList.emit();
    } finally {
      this.isConsultingRuat = false;
    }
  }

  private parseRuatPaymentDate(fechaPago: string): Date | null {
    if (!fechaPago || !/^\d{2}\/\d{2}\/\d{4}$/.test(fechaPago)) return null;
    const [day, month, year] = fechaPago.split('/').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  private updateReservaRecurrente(data: ReservaRecurrente): Promise<ReservaRecurrente> {
    return new Promise((resolve, reject) => {
      this.reservaRecurrenteService.update(data).subscribe({
        next: (resp: any) => resolve(resp),
        error: (error) => {
          console.error("Error updating reserva recurrente:", error);
          reject(error);
        }
      });
    });
  }
  private updateReserva(data: Reserva): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      this.reservaService.update(data).subscribe({
        next: (resp: any) => resolve(resp),
        error: (error) => {
          console.error("Error updating reserva:", error);
          reject(error);
        }
      });
    });
  }
  
  private rejectReserva(reservaUuid: any, motivoRechazo: string = '') {
    const aprobadoPor = this.userData.nombreCompleto || this.userData.fullName; 
    this.reservaService.rejectReservation(reservaUuid, motivoRechazo, aprobadoPor).subscribe({
      next: async (data: any) => {
        try {
          this.showLoading = false;
          this.row.reservaDto = data;
          this.emitList.emit();
          this.onCloseModal();
          this.notify('Reserva recurrente rechazada exitosamente', 'success');
        } catch (error) {
          this.showLoading = false;
          console.error('Error in rejection process:', error);
          this.notify('Reserva rechazada pero error en proceso adicional', 'warning');
        }
      },
      error: (error) => {
        this.showLoading = false;
        console.error('Error rejecting reservation:', error);
        this.notify('Error al rechazar la reserva: ' + (error.error?.message || error.message), 'error');
      }
    });
  }

  private async approveReserva(reservaUuid: any, observaciones: string = '') {
    try {
      this.showLoading = true;

      const reservaCompleta = await this.getReservaByUuid(reservaUuid);
      if (!this.canActivate?.includes('VALIDAR')) {
        throw new Error('No tiene el permiso VALIDAR requerido para aprobar esta reserva.');
      }
      if (!reservaCompleta.esReservaGratuita && !reservaCompleta.numeroTasa?.trim()
          && !this.canActivate?.includes('CREAR')) {
        throw new Error('No tiene el permiso CREAR requerido para registrar la tasa en RUAT y completar la aprobación.');
      }
      const reservaConTasa = reservaCompleta.esReservaGratuita || reservaCompleta.numeroTasa?.trim()
        ? reservaCompleta
        : await this.registerReservationInRuat(reservaCompleta);

      const aprobadoPor = this.userData.nombreCompleto || this.userData.fullName;
      const reservaAprobada = await this.approveReservaAfterRuat(
        reservaConTasa.uuid!, aprobadoPor, observaciones
      );
      this.row = { ...this.row, reservaDto: reservaAprobada };

      this.showLoading = false;
      this.openTicketModal();
      this.notify(reservaAprobada.esReservaGratuita ? 'Reserva recurrente gratuita aprobada exitosamente'
        : 'Reserva recurrente aprobada exitosamente y registrada en RUAT', 'success');
      this.emitList.emit();
    } catch (error: any) {
      this.showLoading = false;
      this.notify(error?.message || 'No se pudo aprobar la reserva porque falló el registro en RUAT.', 'error');
    }
  }

  private registerReservationInRuat(reservaData: Reserva): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      const ruatData = {
        codigoContribuyente: reservaData.contribuyenteDto.codigoContribuyente,
        datosConcepto: [{
          numero: '1',
          codigoClasificador: reservaData.tarifaDto?.clasificadorRuatDto?.codigo || '',
          tipoArancel: reservaData.tarifaDto?.clasificadorRuatDto?.tipoArancel || 'DI',
          monto: Number(reservaData.montoTotal).toFixed(2)
        }],
        observacion: reservaData.reservaRecurrenteDto?.observaciones || 'Reserva Recurrente de Cancha Deportiva GAMQ'
      };

      const code = reservaData.contribuyenteDto.codigoContribuyente || '';

      this.ruatService.createTasa(ruatData, code)
        .subscribe({
          next: async (response: any) => {
            try {
              const ruatData = this.ruatService.getResponseData(response);
              if (!this.ruatService.canContinue(response) || !ruatData?.numeroTasa) {
                reject(new Error(this.ruatService.getResponseMessage(response, 'RUAT no devolvió un número de tasa válido')));
                return;
              }

              reservaData.numeroTasa = ruatData.numeroTasa;
              const updatedReserva = await this.updateReserva(reservaData);
              resolve(updatedReserva);
            } catch (err) {
              reject(err);
            }
          },
          error: (error) => {
            reject(new Error(this.ruatService.getResponseMessage(error, 'Error de conexión con RUAT')));
          }
        });
    });
  }

  private getReservaByUuid(uuid: string): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      this.reservaService.getByUuid(uuid).subscribe({
        next: (resp: any) => resolve(resp),
        error: (error) => {
          reject(new Error(error?.error?.message || error?.message || 'Error al obtener la reserva'));
        }
      });
    });
  }

  private approveReservaAfterRuat(
    reservaUuid: string, aprobadoPor: string, observaciones = ''
  ): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      this.reservaService.approveReservation(reservaUuid, aprobadoPor, observaciones).subscribe({
        next: (resp: any) => resolve(resp),
        error: (error) => {
          reject(new Error(error?.error?.message || error?.message || 'Error al aprobar la reserva'));
        }
      });
    });
  }

  private cancelGratuitousReservation(reserva: Reserva, formValues: any) {
    this.showLoading = true;
    this.reservaService.cancelReservation(reserva.uuid!, formValues.motivo).subscribe({
      next: (resultado) => {
        this.showLoading = false;
        if (resultado.reservaDto?.uuid !== reserva.uuid
            || resultado.reservaDto?.estadoReserva !== EstadoReserva.CANCELADA) {
          this.notify(this.ruatService.getResponseMessage(resultado.respuestaRuat, '')
            || resultado.detalleLocal || 'No se confirmó la cancelación local.', 'error');
          return;
        }
        this.row = { ...this.row, reservaDto: resultado.reservaDto };
        Swal.fire({
          title: 'Reserva cancelada',
          text: 'La reserva gratuita ha sido cancelada exitosamente.',
          icon: 'success',
          confirmButtonColor: '#299cdb',
          timer: 5000,
          timerProgressBar: true,
        });
        this.emitList.emit();
        this.modalService.dismissAll('close click');
      },
      error: (error) => {
        this.showLoading = false;
        this.notify('Error al cancelar la reserva gratuita localmente', 'error');
      }
    });
  }
  private cancelPaidReservation(reserva: Reserva, formValues: any) {
    if (this.showLoading || !this.canActivate?.includes('ANULAR')) return;
    if (!reserva.numeroTasa?.trim() || reserva.estadoReserva === EstadoReserva.SOLICITADA) {
      this.notify('No corresponde anular una solicitud o reserva sin tasa. La solicitud requiere rechazo administrativo.', 'warning');
      return;
    }
    this.showLoading = true;
    this.ruatService.cancelTasa({
      numeroTasa: reserva.numeroTasa,
      motivo: formValues.motivo,
      observacion: formValues.observation
    }).subscribe({
      next: (respuestaRuat) => {
        if (!this.ruatService.canContinue(respuestaRuat)) {
          this.showLoading = false;
          this.notify(this.ruatService.getResponseMessage(respuestaRuat, 'RUAT no confirmÃ³ la anulaciÃ³n de la tasa.'), 'error');
          return;
        }
        this.finalizePaidReservationCancellation(reserva, formValues);
      },
      error: (error) => {
        this.showLoading = false;
        this.notify(this.ruatService.getResponseMessage(error, 'RUAT no confirmÃ³ la anulaciÃ³n de la tasa.'), 'error');
      }
    });
  }

  private finalizePaidReservationCancellation(reserva: Reserva, formValues: any) {
    if (!this.canActivate?.includes('ANULAR')) return;
    if (!reserva.numeroTasa?.trim() || reserva.estadoReserva === EstadoReserva.SOLICITADA) {
      this.notify('No corresponde anular una solicitud o reserva sin tasa. La solicitud requiere rechazo administrativo.', 'warning');
      return;
    }
    this.showLoading = true;
    this.reservaService.cancelReservation(reserva.uuid!, formValues.motivo, formValues.observation).subscribe({
      next: (resultado) => {
        this.showLoading = false;
        const confirmada = resultado.reservaDto?.uuid === reserva.uuid
          && resultado.reservaDto?.estadoReserva === EstadoReserva.CANCELADA;
        const mensaje = this.ruatService.getResponseMessage(resultado.respuestaRuat, '');
        if (resultado.ruat === 'PAGO_CONFIRMADO' && resultado.resultado === 'ACTUALIZADA'
            && resultado.reservaDto?.uuid === reserva.uuid) {
          this.row = { ...this.row, reservaDto: resultado.reservaDto };
          this.notify(mensaje || resultado.detalleLocal || 'Pago confirmado; no se anuló la tasa.', 'info');
          this.emitList.emit();
          this.modalService.dismissAll('close click');
          return;
        }
        if (!confirmada) {
          this.notify(mensaje || resultado.detalleLocal || 'No se confirmó la cancelación local.', 'error');
          return;
        }
        this.row = { ...this.row, reservaDto: resultado.reservaDto };
        this.notify(mensaje || 'La reserva ya está cancelada.', 'success');
        this.emitList.emit();
        this.modalService.dismissAll('close click');
      },
      error: (error) => {
        this.showLoading = false;
        this.notify(error.message || 'No se confirmó la cancelación. Verifique el resultado antes de reintentar.', 'error');
      }
    });
  }
  goBackToCalendarView(): void {
    this.modalService.dismissAll();
    const modalRef = this.modalService.open(BookingDetailModalComponent, {
      backdrop: true, size: 'md', centered: true
    });
    modalRef.componentInstance.reserva = this.calendarContext!.reserva;
    modalRef.componentInstance.clickedDate = this.calendarContext!.clickedDate;
    modalRef.componentInstance.horaInicio = this.calendarContext!.horaInicio;
    modalRef.componentInstance.horaFin = this.calendarContext!.horaFin;
    modalRef.componentInstance.canActivate = this.calendarContext!.canActivate;
    modalRef.componentInstance.emitList.subscribe(() => this.emitList.emit());
  }
  public onCloseModal() {
    this.validationForm.enable();
    this.validationForm.reset({
      validationStatus: EstadoValidacion.APROBADA,
      validationObservation: ''
    });
    this.modalService.dismissAll();
    this.activeTab = 1;
  }
  
  private notify(message: string, type: any): void {
    Swal.fire({
      title: message,
      icon: type,
      timer: 4000,
      timerProgressBar: true,
      showConfirmButton: false
    });
  }
  private handleError(title: string, error: any): void {
    Swal.fire({
      title: title,
      text: error.message || 'Por favor, intente nuevamente.',
      icon: 'error',
      confirmButtonText: 'Entendido'
    });
  }

  isCriticalStatus(estado?: string): boolean {
    if (!estado) return false;
    const criticalStates = [
      'EXPIRADA',
      'RECHAZADA',
      'ANULADA'
    ];
    return criticalStates.includes(estado);
  }

  canValidateReservation(): boolean {
    const estadoValidacion = this.row?.reservaDto?.estadoValidacion;
    const estadoReserva = this.row?.reservaDto?.estadoReserva;
    return (estadoValidacion === EstadoValidacion.PENDIENTE && 
            estadoReserva === EstadoReserva.SOLICITADA && 
            this.canActivate.includes('VALIDAR'));
  }
  canConsultReservation(): boolean {
    const estado = this.row?.reservaDto?.estadoReserva;
    return (estado === EstadoReserva.SOLICITADA || estado === EstadoReserva.PENDIENTE) && 
           this.canActivate.includes('CONSULTAR');
  }


  formatTipoCobro(tipo?: string): string {
    return obtenerLabelTipoCobro(tipo, 'N/A');
  }

  formatTipoOrganizacion(tipo?: string): string {
    const map: Record<string, string> = {
      ASOCIACION: 'Asociación',
      CLUB: 'Club',
      ESCUELA_MUNICIPAL: 'Escuela Municipal',
      ORGANIZACION: 'Organización'
    };
    return tipo ? (map[tipo] || tipo) : 'N/A';
  }

  formatFrecuenciaMensual(frecuencia?: string): string {
    const map: Record<string, string> = {
      lunes_a_viernes: 'Lunes a Viernes',
      lunes_a_sabado: 'Lunes a Sábado',
      todos_los_dias: 'Todos los días',
      personalizado: 'Personalizado'
    };
    return frecuencia ? (map[frecuencia] || frecuencia) : 'N/A';
  }
  getScheduledDates(): { date: Date; slots: string[] }[] {
    const result: { date: Date; slots: string[] }[] = [];
    const horario3D = this.row?.tableroDto?.horario;
    if (!horario3D || !Array.isArray(horario3D) || horario3D.length === 0) {
      return result;
    }
    const startDate = this.normalizeDate(this.row.fechaInicio);
    const endDate = this.normalizeDate(this.row.fechaFin);
    const startYear = startDate.getFullYear();
    const startMonth = startDate.getMonth();
    for (let monthIndex = 0; monthIndex < horario3D.length; monthIndex++) {
      const monthMatrix = horario3D[monthIndex] as any[];
      let targetYear = startYear;
      let targetMonth = startMonth + monthIndex;
      while (targetMonth >= 12) {
        targetMonth -= 12;
        targetYear++;
      }
      for (let dayIndex = 0; dayIndex < monthMatrix.length; dayIndex++) {
        const daySlots = monthMatrix[dayIndex];
        if (Array.isArray(daySlots)) {
          const validSlots = daySlots.filter(slot => slot && typeof slot === 'string' && slot !== '' && slot.includes('-'));
          if (validSlots.length > 0) {
            const currentDate = new Date(targetYear, targetMonth, dayIndex + 1);
            if (currentDate >= startDate && currentDate <= endDate) {
              result.push({
                date: currentDate,
                slots: validSlots
              });
            }
          }
        }
      }
    }  
    return result.sort((a, b) => a.date.getTime() - b.date.getTime());
  }
  generateCalendarMonths(): any[] {
    if (!this.row?.fechaInicio || !this.row?.fechaFin) return [];
    const startDate = this.normalizeDate(this.row.fechaInicio);
    const endDate = this.normalizeDate(this.row.fechaFin);
    const calendarMonths: any[] = [];
    let currentYear = startDate.getFullYear();
    let currentMonth = startDate.getMonth();
    const endYear = endDate.getFullYear();
    const endMonth = endDate.getMonth();
    while (currentYear < endYear || (currentYear === endYear && currentMonth <= endMonth)) {
      calendarMonths.push(this.generateMonthCalendar(currentYear, currentMonth));
      currentMonth++;
      if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
      }
    }
    return calendarMonths;
  }
  private generateMonthCalendar(year: number, month: number): any {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const weeks: any[] = [];
    let week: any[] = [];  
    const startDate = this.normalizeDate(this.row.fechaInicio);
    const endDate = this.normalizeDate(this.row.fechaFin);
    const monthSlots = this.getSlotsForMonth(year, month);
    const startWeekday = firstDayOfMonth.getDay();
    for (let i = 0; i < startWeekday; i++) {
      week.push({ empty: true });
    }
    const totalDays = lastDayOfMonth.getDate();
    for (let day = 1; day <= totalDays; day++) {
      const currentDate = new Date(year, month, day);
      const isInRange = currentDate >= startDate && currentDate <= endDate;
      const slots = monthSlots.get(day) || [];
      const hasSchedule = slots.length > 0;
      week.push({
        date: currentDate,
        day: day,
        isInRange: isInRange,
        hasSchedule: hasSchedule,
        slots: slots,
        empty: false
      });
      if (week.length === 7) {
        weeks.push([...week]);
        week = [];
      }
    }
    if (week.length > 0) {
      while (week.length < 7) {
        week.push({ empty: true });
      }
      weeks.push(week);
    }
    return {
      year: year,
      month: month,
      monthName: this.getMonthName(month),
      weeks: weeks
    };
  }
  private getMonthName(month: number): string {
    const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return months[month];
  }
  private getSlotsForMonth(year: number, month: number): Map<number, string[]> {
    const result = new Map<number, string[]>();
    const horario3D = this.row?.tableroDto?.horario;
    if (!horario3D || !Array.isArray(horario3D)) {
      return result;
    }
    const startDate = this.normalizeDate(this.row.fechaInicio);
    const startYear = startDate.getFullYear();
    const startMonth = startDate.getMonth();
    let monthIndex = (year - startYear) * 12 + (month - startMonth);
    if (monthIndex >= 0 && monthIndex < horario3D.length) {
      const monthMatrix = horario3D[monthIndex] as any[];
      for (let dayIndex = 0; dayIndex < monthMatrix.length; dayIndex++) {
        const daySlots = monthMatrix[dayIndex];
        if (Array.isArray(daySlots)) {
          const validSlots = daySlots.filter(slot => slot && typeof slot === 'string' && slot !== '' && slot.includes('-'));
          if (validSlots.length > 0) {
            result.set(dayIndex + 1, validSlots);
          }
        }
      }
    }  
    return result;
  }

  getTotalWeeklySessions(): number {
    const scheduledDates = this.getScheduledDates();
    let total = 0;
    scheduledDates.forEach(item => {
      total += item.slots.length;
    });
    return total;
  }
  getTotalWeeklyHours(): number {
    return this.getScheduledDates().reduce((total, item) => {
      return total + item.slots.reduce((slotTotal, slot) => slotTotal + this.getSlotDurationHours(slot), 0);
    }, 0);
  }

  private getSlotDurationHours(slot: string): number {
    const [start, end] = slot.split('-');
    if (!start || !end) return 0;

    const startMinutes = this.timeToMinutes(start);
    const endMinutes = this.timeToMinutes(end);
    return Math.max(0, endMinutes - startMinutes) / 60;
  }

  private timeToMinutes(time: string): number {
    const [hours = '0', minutes = '0'] = time.split(':');
    return (parseInt(hours, 10) * 60) + parseInt(minutes, 10);
  }

  getCantidadMeses(): number | null {
    if (!this.row?.fechaInicio || !this.row?.fechaFin) return null;
    const inicio = this.normalizeDate(this.row.fechaInicio);
    const fin = this.normalizeDate(this.row.fechaFin);
    if (fin < inicio) return 0;
    return this.calculateBillingMonths(inicio, fin);
  }

  getCantidadMesesLabel(): string {
    const meses = this.getCantidadMeses();
    if (meses === null) return 'N/A';
    return `${meses} ${meses === 1 ? 'mes' : 'meses'}`;
  }
  
  private normalizeDate(date: string | Date): Date {
    if (typeof date === 'string') {
      const parts = date.split('-');
      if (parts.length === 3) {
        return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      }
    }
    const d = new Date(date);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private calculateBillingMonths(start: Date, end: Date): number {
    let count = 1;
    let cycleEnd = this.addMonthsSafe(start, count);
    while (end > cycleEnd) {
      count++;
      cycleEnd = this.addMonthsSafe(start, count);
    }
    return count;
  }

  private addMonthsSafe(date: Date, months: number): Date {
    const d = new Date(date);
    const originalDay = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(originalDay, lastDay));
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  getPaymentStatusText(): string {
    const reserva = this.row?.reservaDto;
    const pagos = reserva?.pagosDtoList || [];

    if (!reserva) return 'N/A';

    if (reserva.esReservaGratuita) {
      return reserva.motivoGratuidad
        ? `Gratuita (${reserva.motivoGratuidad})`
        : 'Gratuita';
    }

    if (!pagos.length) {
      if (reserva.estadoReserva === EstadoReserva.SOLICITADA) return 'Pendiente de validación';
      if (reserva.estadoReserva === EstadoReserva.PENDIENTE) return 'Pendiente de pago';
      return reserva.numeroTasa ? 'Sin pagos registrados' : 'Sin tasa registrada';
    }

    const pagados = pagos.filter(p => p.estadoPago === EstadoPago.PAGADO).length;

    if (pagados === pagos.length) return 'Pagado';
    if (pagados > 0) return `${pagados}/${pagos.length} pagos confirmados`;

    return 'Pendiente de verificación';
  }


  getDiasSemanaLabels(diasString: string): string {
    if (!diasString) return 'N/A';
    const diasArray = diasString.split(',').map(dia => dia.trim()).filter(Boolean);
    return diasArray.map(dia => {
      const option = this.diasSemanaOptions.find(d => d.value === dia.toUpperCase());
      return option ? option.label : dia;
    }).join(', ');
  }

  getCityDescription(cityId: string | undefined): string {
    if (!cityId) return 'N/A';
    const city = this.CityAcronym.find(c => '' + c.id === cityId);
    return city ? city.value : 'Desconocido';
  }

  getStatusBadgeClass(estado: string | undefined): string {
    return StatusUtils.getStatusBadgeClass(estado || '');
  }

  getStatusAlertClass(estado: string | undefined): string {
    return StatusUtils.getStatusAlertClass(estado || '');
  }

  getStatusDescription(estado: any): string {
    return StatusUtils.getReservationStatusDescription(estado);
  }
  
  representantesOrganizacionLabel(organizacion: any): string {
    const reps = organizacion?.representantesDto
      ?.map((item: any) => item?.contribuyenteDto?.nombreCompleto || [
        item?.contribuyenteDto?.nombre,
        item?.contribuyenteDto?.primerApellido,
        item?.contribuyenteDto?.segundoApellido
      ].filter(Boolean).join(' '))
      .map((value: string) => String(value || '').trim())
      .filter(Boolean);
    return reps?.length ? [...new Set(reps)].join(', ') : 'N/A';
  }

}
