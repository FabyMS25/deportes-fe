import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, EventEmitter, Input, OnInit, Optional, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import Swal from 'sweetalert2';
import { EstadoActual, EstadoReserva, EstadoValidacion, StatusUtils } from 'src/app/core/constants/Estados';
import { BookingType } from 'src/app/core/constants/Features';
import { CampoDeportivo } from 'src/app/core/models/campoDeportivo.model';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { ReservaServices, ReservaServicesBook } from 'src/app/core/models/reservaServices.model';
import { ReservaTarifaDetalle } from 'src/app/core/models/reservaTarifaDetalle.model';
import { Tarifa } from 'src/app/core/models/tarifa.model';
import { ContribuyentesService } from 'src/app/core/services/api/contribuyentes.service';
import { ReservaService } from 'src/app/core/services/api/reserva.service';
import { ReservaServicesService } from 'src/app/core/services/api/reserva-services.service';
import { SportsFieldsService } from 'src/app/core/services/api/sports-fields.service';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { TarifaService } from 'src/app/core/services/api/tarifa.service';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { ReservationPaymentConsultation, RuatRequestsService } from 'src/app/core/services/ruatRequest.service';
import { TicketComponent } from '../../modules/reports/ticket/ticket.component';
import { GlobalComponent } from 'src/app/global-component';
import { Router } from '@angular/router';

interface SummaryRow {
  tarifaUuid: string;
  cantidad: number;
}

type RegistrationMethod = 'RESUMEN' | 'LIBRO_DETALLADO' | 'MIXTO';

@Component({
  selector: 'app-services-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './services-form.component.html',
  styleUrls: ['./services-form.component.scss']
})
export class ServicesFormComponent implements OnInit, AfterViewInit {
  @Input() accion = 'create';
  @Input() row!: ReservaServices;
  @Input() selectedRows: ReservaServices[] = [];
  @Input() canActivate: string[] = [];
  @Output() emitList = new EventEmitter<void>();

  readonly classifierNames = GlobalComponent.CLASIFICADORES_RUAT.SERVICIOS;
  readonly registrationMethods: RegistrationMethod[] = ['RESUMEN', 'LIBRO_DETALLADO', 'MIXTO'];
  registrationMethod: RegistrationMethod = 'RESUMEN';
  fields: CampoDeportivo[] = [];
  complexes: ComplejoDeportivo[] = [];
  contributors: Contribuyente[] = [];
  filteredContributors: Contribuyente[] = [];
  tariffs: Tarifa[] = [];
  summaryRows: SummaryRow[] = [];
  availableBookEntries: ReservaServicesBook[] = [];
  selectedBookUuids = new Set<string>();
  selectedFieldUuid = '';
  selectedComplexUuid = '';
  responsibleUuid = '';
  contributorSearch = '';
  fechaInicio = '';
  fechaFin = '';
  observaciones = GlobalComponent.OBSERVACIONES_DEFAULTS.SERVICIOS;
  motivo = '';
  observation = '';
  isLoading = false;
  isLoadingDetail = false;
  isConsulting = false;
  consultation: ReservationPaymentConsultation[] = [];
  activeShowTab = 1;

  constructor(
    @Optional() public activeModal: NgbActiveModal | null,
    private modalService: NgbModal,
    private fieldsService: SportsFieldsService,
    private facilitiesService: FacilitiesService,
    private contributorsService: ContribuyentesService,
    private tariffService: TarifaService,
    private reservaService: ReservaService,
    private servicesService: ReservaServicesService,
    private ruatService: RuatRequestsService,
    private authService: AuthenticationService,
    private router: Router,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    if (!this.canActivate.length) this.canActivate = this.authService.hasPermission('/reservations/services');
    if (this.accion === 'create') {
      this.observaciones = GlobalComponent.OBSERVACIONES_DEFAULTS.SERVICIOS;
      this.loadFormOptions();
    } else if (this.accion === 'show') {
      this.activeShowTab = 1;
      this.loadFullDetail();
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      if (this.accion === 'consult') void this.consultPayment();
    });
  }

  get reservation(): Reserva | undefined {
    return this.row?.reservaDto;
  }

  get closeAction() {
    return StatusUtils.reservationCloseAction(this.reservation, this.canActivate);
  }

  get availableTariffs(): Tarifa[] {
    const today = this.toDateOnly(new Date());
    const periodStart = this.fechaInicio || today;
    const periodEnd = this.fechaFin || periodStart;
    const selectedField = this.fields.find(field => field.uuid === this.selectedFieldUuid);
    const fieldTariffs = selectedField?.tarifasDtoList || [];
    const candidates = [...this.tariffs, ...fieldTariffs]
      .filter((tariff, index, list) => !tariff.uuid || list.findIndex(item => item.uuid === tariff.uuid) === index);
    return candidates.filter(tariff =>
      (tariff.campoDeportivoDto?.uuid === this.selectedFieldUuid || fieldTariffs.some(item => item.uuid === tariff.uuid)) &&
      this.isServiceTariff(tariff) &&
      this.toDateOnly(tariff.fechaInicio) <= periodEnd &&
      (!tariff.fechaFin || this.toDateOnly(tariff.fechaFin) >= periodStart)
    );
  }

  get availableFields(): CampoDeportivo[] {
    if (!this.selectedComplexUuid) return [];
    return this.fields.filter(field => field.complejoDto?.uuid === this.selectedComplexUuid);
  }

  get availableBookEntriesInRange(): ReservaServicesBook[] {
    if (!this.fechaInicio || !this.fechaFin) return this.availableBookEntries;
    return this.availableBookEntries.filter(entry => {
      if (entry.tipoEntrada === 'MEMBRESIA') {
        const start = this.toDateOnly(entry.fechaInicio as string | Date);
        const end = this.toDateOnly(entry.fechaFin as string | Date);
        return !!start && !!end && start >= this.fechaInicio && end <= this.fechaFin;
      }
      const date = this.toDateOnly(entry.fechaSesion as string | Date);
      return !!date && date >= this.fechaInicio && date <= this.fechaFin;
    });
  }

  get groupedTotal(): number {
    if (this.registrationMethod === 'LIBRO_DETALLADO') return 0;
    return this.summaryRows.reduce((total, row) => total + this.rowSubtotal(row), 0);
  }

  get bookTotal(): number {
    if (this.registrationMethod === 'RESUMEN') return 0;
    return this.availableBookEntriesInRange
      .filter(entry => entry.uuid && this.selectedBookUuids.has(entry.uuid))
      .reduce((total, entry) => total + Number(entry.subtotal || 0), 0);
  }

  get hasMembershipTariff(): boolean {
    return this.availableTariffs.some(tariff => tariff.tipoCobro === 'mensualidad');
  }

  get hasSessionTariff(): boolean {
    return this.availableTariffs.some(tariff => tariff.tipoCobro === 'por_sesion');
  }

  get total(): number {
    return this.groupedTotal + this.bookTotal;
  }

  getStatusBadgeClass(estado?: string): string {
    return StatusUtils.getStatusBadgeClass(estado || '');
  }

  private loadFormOptions(): void {
    this.isLoading = true;
    forkJoin({
      complexes: this.facilitiesService.getAll().pipe(
        catchError(() => this.facilitiesService.getPublicWithSportsFields())
      ),
      fields: this.fieldsService.getAll().pipe(catchError(() => of([] as CampoDeportivo[]))),
      contributors: this.contributorsService.getAll(),
      tariffs: this.tariffService.getAll().pipe(catchError(() => of([] as Tarifa[])))
    }).subscribe({
      next: result => {
        this.setFormOptions(
          this.asArray<ComplejoDeportivo>(result.complexes),
          this.asArray<CampoDeportivo>(result.fields),
          this.asArray<Contribuyente>(result.contributors),
          this.asArray<Tarifa>(result.tariffs)
        );
        this.isLoading = false;
      },
      error: error => {
        this.isLoading = false;
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible cargar los datos del formulario.')
        });
      }
    });
  }

  private setFormOptions(complexes: ComplejoDeportivo[], fields: CampoDeportivo[], contributors: Contribuyente[], tariffs: Tarifa[]): void {
    const activeComplexes = complexes.filter(complex =>
      !complex.estadoActual || String(complex.estadoActual).trim().toUpperCase() === EstadoActual.ACTIVO
    );
    const fieldsFromComplexes = activeComplexes.flatMap(complex =>
      (complex.camposDeportivosDtoList || []).map(field => ({
        ...field,
        complejoDto: field.complejoDto || complex
      }))
    );
    const fieldsByUuid = new Map<string, CampoDeportivo>();
    [...fieldsFromComplexes, ...fields].forEach(field => {
      if (!field?.uuid) return;
      const complexUuid = field.complejoDto?.uuid ||
        (field as CampoDeportivo & { complejoUuid?: string }).complejoUuid;
      const complex = activeComplexes.find(item => item.uuid === complexUuid);
      fieldsByUuid.set(field.uuid, {
        ...field,
        complejoDto: field.complejoDto || complex
      });
    });
    const normalizedFields = Array.from(fieldsByUuid.values());
    const normalizedTariffs = [...tariffs];
    for (const field of normalizedFields) {
      for (const tariff of field.tarifasDtoList || []) {
        const existingIndex = tariff.uuid
          ? normalizedTariffs.findIndex(item => item.uuid === tariff.uuid)
          : -1;
        if (existingIndex >= 0) {
          normalizedTariffs[existingIndex] = {
            ...normalizedTariffs[existingIndex],
            ...tariff,
            campoDeportivoDto: normalizedTariffs[existingIndex].campoDeportivoDto || tariff.campoDeportivoDto || field
          };
        } else {
          normalizedTariffs.push({
            ...tariff,
            campoDeportivoDto: tariff.campoDeportivoDto || field
          });
        }
      }
    }
    this.tariffs = normalizedTariffs;
    this.fields = normalizedFields.filter(field => {
      const currentState = String(field.estadoActual || EstadoActual.ACTIVO).trim().toUpperCase();
      return currentState === EstadoActual.ACTIVO && this.fieldHasServiceTariff(field);
    });
    this.complexes = activeComplexes.filter(complex =>
      this.fields.some(field => field.complejoDto?.uuid === complex.uuid)
    );
    // El usuario staff/admin debe poder seleccionar cualquier contribuyente.
    // Las restricciones de uso se validan al guardar, no se eliminan opciones del selector.
    this.contributors = contributors;
    this.filteredContributors = [...contributors];
  }

  private fieldHasServiceTariff(field: CampoDeportivo): boolean {
    const candidates = [
      ...(field.tarifasDtoList || []),
      ...this.tariffs.filter(item => item.campoDeportivoDto?.uuid === field.uuid)
    ];
    return candidates.some(tariff => this.isServiceTariff(tariff));
  }

  private asArray<T>(value: unknown): T[] {
    if (Array.isArray(value)) return value as T[];
    if (value && typeof value === 'object') {
      const data = value as { content?: unknown; items?: unknown; data?: unknown };
      if (Array.isArray(data.content)) return data.content as T[];
      if (Array.isArray(data.items)) return data.items as T[];
      if (Array.isArray(data.data)) return data.data as T[];
    }
    return [];
  }

  private isServiceTariff(tariff: Tarifa): boolean {
    return tariff.activo !== false &&
      tariff.clasificadorRuatDto?.activo !== false &&
      ['mensualidad', 'por_sesion'].includes(tariff.tipoCobro) &&
      this.classifierNames.some(name =>
        this.normalizeClassifier(tariff.clasificadorRuatDto?.nombre) === this.normalizeClassifier(name));
  }

  fieldChanged(): void {
    this.summaryRows = this.availableTariffs.map(tariff => ({
      tarifaUuid: tariff.uuid || '',
      cantidad: 0
    })).filter(row => !!row.tarifaUuid);
    this.availableBookEntries = [];
    this.selectedBookUuids.clear();
    if (this.selectedFieldUuid) {
      const fieldUuid = this.selectedFieldUuid;
      this.servicesService.getAvailableBookEntries(this.selectedFieldUuid)
        .subscribe({
          next: entries => {
            if (fieldUuid === this.selectedFieldUuid) this.availableBookEntries = entries;
          },
          error: error => {
            if (fieldUuid !== this.selectedFieldUuid) return;
            void Swal.fire({
              icon: 'error',
              text: this.translate.instant(error?.message || 'No fue posible cargar los detalles disponibles del libro.')
            });
          }
        });
    }
  }

  dateRangeChanged(): void {
    if (!this.selectedFieldUuid || !this.fechaInicio || !this.fechaFin || this.fechaInicio > this.fechaFin) return;
    const quantities = new Map(this.summaryRows.map(row => [row.tarifaUuid, row.cantidad]));
    this.summaryRows = this.availableTariffs
      .filter((tariff): tariff is Tarifa & { uuid: string } => !!tariff.uuid)
      .map(tariff => ({
        tarifaUuid: tariff.uuid,
        cantidad: quantities.get(tariff.uuid) || 0
      }));
    const availableUuids = new Set(this.availableBookEntriesInRange.map(entry => entry.uuid).filter((uuid): uuid is string => !!uuid));
    for (const uuid of this.selectedBookUuids) {
      if (!availableUuids.has(uuid)) this.selectedBookUuids.delete(uuid);
    }
  }

  complexChanged(): void {
    this.selectedFieldUuid = '';
    this.fieldChanged();
  }

  searchContributors(term: string): void {
    const normalized = this.normalizeSearch(term);
    if (normalized !== this.normalizeSearch(this.contributorName(this.responsibleUuid))) this.responsibleUuid = '';
    this.filteredContributors = !normalized
      ? [...this.contributors]
      : this.contributors.filter(item => this.normalizeSearch([
        item.nombreCompleto, item.nombre, item.primerApellido, item.segundoApellido,
        item.numeroDocumento, item.email
      ].filter(Boolean).join(' ')).includes(normalized));
  }

  selectContributor(contributor: Contribuyente): void {
    this.responsibleUuid = contributor.uuid || '';
    this.contributorSearch = this.contributorName(this.responsibleUuid);
    this.filteredContributors = [];
  }

  toggleBookEntry(uuid: string | undefined): void {
    if (!uuid) return;
    if (this.selectedBookUuids.has(uuid)) this.selectedBookUuids.delete(uuid);
    else this.selectedBookUuids.add(uuid);
  }

  isBookEntrySelected(uuid?: string): boolean { return !!uuid && this.selectedBookUuids.has(uuid); }

  rowSubtotal(row: SummaryRow): number {
    return (this.tariffByUuid(row.tarifaUuid)?.precioBase || 0) * Number(row.cantidad || 0);
  }

  tariffByUuid(uuid: string): Tarifa | undefined {
    return this.availableTariffs.find(tariff => tariff.uuid === uuid);
  }

  contributorName(uuid: string): string {
    const contributor = this.contributors.find(item => item.uuid === uuid);
    return contributor?.nombreCompleto?.toString() || contributor?.nombre?.toString() || '';
  }

  tariffLabel(uuid: string): string {
    const fromCatalog = this.tariffs.find(item => item.uuid === uuid);
    if (fromCatalog) return fromCatalog.descripcion || fromCatalog.tipoCobro || 'Tarifa no disponible';
    const fromReservation = this.reservation?.tarifaDetallesDtoList?.find(
      detail => detail.tarifaDto?.uuid === uuid
    )?.tarifaDto;
    return fromReservation?.descripcion || fromReservation?.tipoCobro || 'Tarifa no disponible';
  }

  async save(): Promise<void> {
    if (!this.canActivate.includes('CREAR') || this.isLoading) return;
    const validation = this.validateForm();
    if (validation) {
      await Swal.fire({ icon: 'warning', text: this.translate.instant(validation) });
      return;
    }
    if (this.registrationMethod === 'MIXTO') {
      const confirmation = await Swal.fire({
        icon: 'warning',
        title: this.translate.instant('Revise posibles duplicados'),
        text: this.translate.instant('Confirme que los ingresos del resumen no estén incluidos también en el libro detallado.'),
        showCancelButton: true,
        confirmButtonText: this.translate.instant('Continuar'),
        cancelButtonText: this.translate.instant('Revisar')
      });
      if (!confirmation.isConfirmed) return;
    }

    const responsible = this.contributors.find(item => item.uuid === this.responsibleUuid);
    const field = this.fields.find(item => item.uuid === this.selectedFieldUuid);
    const allTariffUuids = this.usedTariffUuids();
    const usedTariffs = allTariffUuids
      .map(uuid => this.tariffByUuid(uuid))
      .filter((tariff): tariff is Tarifa => !!tariff);
    const classifierUuid = usedTariffs[0]?.clasificadorRuatDto?.uuid;
    if (!responsible?.uuid || !field?.uuid || !classifierUuid) {
      await Swal.fire({
        icon: 'error',
        text: this.translate.instant('Seleccione un responsable, campo y tarifa válidos.')
      });
      return;
    }

    const details = this.buildTariffDetails(usedTariffs);
    const now = new Date();
    const reservation: Reserva = {
      clasificadorRuatId: classifierUuid,
      tipoReserva: 'services' as BookingType,
      fechaReserva: this.reservation?.fechaReserva || now,
      fechaCreacion: this.reservation?.fechaCreacion || now,
      numeroReserva: this.reservation?.numeroReserva || '',
      montoTotal: this.total,
      observaciones: this.observaciones.trim(),
      estadoReserva: this.reservation?.estadoReserva || EstadoReserva.PENDIENTE,
      estadoValidacion: this.reservation?.estadoValidacion || EstadoValidacion.APROBADA,
      esReservaGratuita: false,
      tarifaDto: usedTariffs.length === 1 ? usedTariffs[0] : undefined,
      campoDeportivoDto: field,
      contribuyenteDto: responsible,
      tarifaDetallesDtoList: details
    };

    this.isLoading = true;
    try {
      const contributorCode = responsible.codigoContribuyente;
      if (!contributorCode) throw new Error('El contribuyente no tiene código RUAT.');
      const concepts = details.map(detail => ({
        codigoClasificador: detail.tarifaDto?.clasificadorRuatDto?.codigo,
        tipoArancel: detail.tarifaDto?.clasificadorRuatDto?.tipoArancel || 'DI',
        monto: Number(detail.subtotal || 0).toFixed(2)
      }));
      if (!concepts.length || concepts.some(item => !item.codigoClasificador || Number(item.monto) <= 0)) {
        throw new Error('La liquidación no tiene conceptos RUAT válidos.');
      }
      const response = await firstValueFrom(this.ruatService.createTasa({
        codigoContribuyente: contributorCode,
        datosConcepto: concepts,
        observacion: reservation.observaciones
      }, contributorCode));
      const ruatData = this.ruatService.getResponseData(response);
      if (!this.ruatService.canContinue(response) || !ruatData?.numeroTasa) {
        throw new Error(this.ruatService.getResponseMessage(response, 'RUAT no devolvió un número de tasa válido.'));
      }

      const createdReservation = await firstValueFrom(this.reservaService.create({
        ...reservation,
        numeroTasa: String(ruatData.numeroTasa),
        estadoReserva: EstadoReserva.PENDIENTE,
        estadoValidacion: EstadoValidacion.APROBADA
      }));
      if (!createdReservation.uuid) throw new Error('La reserva fue creada sin identificador.');
      await firstValueFrom(this.servicesService.create({
        reservaDto: createdReservation,
        fechaInicio: this.fechaInicio,
        fechaFin: this.fechaFin,
        bookEntries: this.buildBookEntries()
      }));
      this.isLoading = false;
      this.finishAndReturn();
      this.notify('Tasa RUAT y liquidación de servicios registradas.', 'success');
    } catch (error: any) {
      this.isLoading = false;
      void Swal.fire({
        icon: 'error',
        title: this.translate.instant('No se completó la liquidación'),
        text: this.translate.instant(error?.message || 'No fue posible registrar la tasa RUAT y la liquidación de servicios.')
      });
    }
  }

  private validateForm(): string | undefined {
    if (!this.selectedComplexUuid) return 'Seleccione primero el complejo deportivo.';
    if (!this.selectedFieldUuid || !this.responsibleUuid) return 'Seleccione el campo deportivo y el contribuyente responsable.';
    if (!this.availableFields.some(field => field.uuid === this.selectedFieldUuid)) {
      return 'El campo deportivo no pertenece al complejo seleccionado.';
    }
    if (!this.fechaInicio || !this.fechaFin || this.fechaInicio > this.fechaFin) return 'El intervalo de fechas no es válido.';
    const observationsLength = this.observaciones.trim().length;
    if (observationsLength < 10 || observationsLength > 500) return 'Las observaciones deben tener entre 10 y 500 caracteres.';
    if (!this.availableTariffs.length) return 'El campo seleccionado no tiene tarifas de servicios activas.';
    const hasSummary = this.registrationMethod !== 'LIBRO_DETALLADO'
      && this.summaryRows.some(row => Number.isFinite(+row.cantidad) && +row.cantidad > 0);
    const hasBook = this.registrationMethod !== 'RESUMEN'
      && this.selectedBookUuids.size > 0;
    if (this.registrationMethod === 'MIXTO' && (!hasSummary || !hasBook)) {
      return 'El método mixto requiere cantidades de resumen y detalles del libro.';
    }
    if (!hasSummary && !hasBook) return 'Registre una cantidad manual o seleccione detalles del libro.';
    if (this.registrationMethod !== 'LIBRO_DETALLADO'
      && this.summaryRows.some(row => !this.tariffByUuid(row.tarifaUuid)
        || !Number.isInteger(+row.cantidad) || +row.cantidad < 0)) {
      return 'Revise las tarifas y cantidades del resumen.';
    }
    if (this.total <= 0) return 'El total de la liquidación debe ser mayor que cero.';
    return undefined;
  }

  private usedTariffUuids(): string[] {
    const uuids = [
      ...(this.registrationMethod !== 'LIBRO_DETALLADO'
        ? this.summaryRows.filter(item => Number(item.cantidad) > 0).map(item => item.tarifaUuid)
        : []),
      ...(this.registrationMethod !== 'RESUMEN'
        ? this.availableBookEntriesInRange
          .filter(item => item.uuid && this.selectedBookUuids.has(item.uuid))
          .map(item => item.tarifaUuid)
        : [])
    ];
    return [...new Set(uuids)];
  }

  private buildTariffDetails(tariffs: Tarifa[]): ReservaTarifaDetalle[] {
    const quantityByTariff = new Map<string, number>();
    if (this.registrationMethod !== 'LIBRO_DETALLADO') {
      for (const row of this.summaryRows) {
        if (Number(row.cantidad) > 0) {
          quantityByTariff.set(row.tarifaUuid, (quantityByTariff.get(row.tarifaUuid) || 0) + Number(row.cantidad));
        }
      }
    }
    if (this.registrationMethod !== 'RESUMEN') {
      for (const entry of this.availableBookEntriesInRange) {
        if (entry.uuid && this.selectedBookUuids.has(entry.uuid)) {
          quantityByTariff.set(entry.tarifaUuid, (quantityByTariff.get(entry.tarifaUuid) || 0) + Number(entry.cantidad || 1));
        }
      }
    }
    return tariffs.filter(tariff => (quantityByTariff.get(tariff.uuid || '') || 0) > 0).map(tariff => {
      const quantity = quantityByTariff.get(tariff.uuid || '') || 0;
      return {
        tipoLinea: 'BASE',
        tipoCobro: tariff.tipoCobro,
        tipoCalculo: 'CANTIDAD_X_PRECIO',
        cantidad: quantity,
        precioUnitario: tariff.precioBase,
        subtotal: quantity * tariff.precioBase,
        tarifaDto: tariff
      };
    });
  }

  private buildBookEntries(): ReservaServicesBook[] {
    if (this.registrationMethod === 'RESUMEN') return [];
    return this.availableBookEntriesInRange.filter(entry => entry.uuid && this.selectedBookUuids.has(entry.uuid));
  }

  private loadFullDetail(): void {
    if (!this.row?.uuid) return;
    this.isLoadingDetail = true;
    this.servicesService.getByUuid(this.row.uuid).subscribe({
      next: detail => {
        this.row = { ...this.row, ...detail };
        this.isLoadingDetail = false;
      },
      error: error => {
        this.isLoadingDetail = false;
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible cargar el detalle de la liquidación.')
        });
      }
    });
  }

  openDeleteModal(): void {
    if (!this.closeAction || this.closeAction.kind !== 'annul') return;
    this.motivo = '';
    this.observation = '';
    this.accion = 'annularModal';
  }

  annul(): void {
    if (!this.canActivate.includes('ANULAR') ||
      this.closeAction?.kind !== 'annul' ||
      !this.reservation?.uuid ||
      !this.reservation.numeroTasa ||
      !this.motivo ||
      this.observation.trim().length < 11 ||
      this.observation.trim().length > 500 ||
      this.isLoading) return;
    this.isLoading = true;
    this.reservaService.cancelReservation(this.reservation.uuid, this.motivo, this.observation.trim()).subscribe({
      next: result => {
        this.isLoading = false;
        if (result?.reservaDto?.estadoReserva !== EstadoReserva.CANCELADA) {
          void Swal.fire({
            icon: 'error',
            text: this.translate.instant(
              result?.detalleLocal || this.ruatService.getResponseMessage(result?.respuestaRuat, 'RUAT no confirmó la anulación.')
            )
          });
          return;
        }
        this.emitList.emit();
        this.modalService.dismissAll();
        this.notify('Liquidación de servicios anulada.', 'success');
      },
      error: error => {
        this.isLoading = false;
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No se confirmó la anulación. Verifique el resultado antes de reintentar.')
        });
      }
    });
  }

  async consultPayment(): Promise<void> {
    if (!this.canActivate.includes('CONSULTAR') || this.isConsulting) return;
    this.isConsulting = true;
    try {
      const rows = this.selectedRows.length ? this.selectedRows : [this.row];
      this.consultation = await Promise.all(
        rows.filter(item => !!item?.reservaDto?.numeroTasa)
          .map(item => this.ruatService.consultReservationPayment(item.reservaDto))
      );
      if (this.consultation.length) this.emitList.emit();
    } catch (error) {
      const message = this.translate.instant(
        error instanceof Error ? error.message : 'No fue posible consultar RUAT.'
      );
      await Swal.fire({ icon: 'error', text: message });
    } finally {
      this.isConsulting = false;
    }
  }

  openTicket(): void {
    if (!this.canActivate.includes('GENERAR TICKET') || !this.reservation) return;
    const ref = this.modalService.open(TicketComponent, { size: 'lg', windowClass: 'ticket-modal' });
    ref.componentInstance.bookingType = 'services';
    ref.componentInstance.reservationData = this.reservation;
    ref.componentInstance.showAsModal = true;
    ref.componentInstance.autoLoad = true;
  }

  close(): void {
    if (this.activeModal) {
      this.activeModal.close();
    } else {
      void this.router.navigate(['/reservations/services']);
    }
  }

  private finishAndReturn(): void {
    this.emitList.emit();
    if (this.activeModal) {
      this.activeModal.close();
    } else {
      void this.router.navigate(['/reservations/services']);
    }
  }

  private notify(message: string, type: 'success' | 'error' | 'warning' | 'info'): void {
    void Swal.fire({
      title: this.translate.instant(message),
      icon: type,
      timer: 4000,
      timerProgressBar: true,
      showConfirmButton: false
    });
  }

  private normalizeClassifier(name?: string): string {
    return (name || '').trim().toLocaleUpperCase();
  }

  private normalizeSearch(value?: string): string {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  private toDateOnly(value: string | Date): string {
    if (!value) return '';
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value || '').slice(0, 10);
  }
}
