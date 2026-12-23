import { Component, OnDestroy, OnInit } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NgbModal, NgbNavChangeEvent } from '@ng-bootstrap/ng-bootstrap';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { PaginationService } from 'src/app/core/services/pagination.service';
import { ReservaServices, ReservaServicesBook } from 'src/app/core/models/reservaServices.model';
import { ReservaTarifaDetalle } from 'src/app/core/models/reservaTarifaDetalle.model';
import { ReservaServicesFilters, ReservaServicesService } from 'src/app/core/services/api/reserva-services.service';
import { StatusUtils } from 'src/app/core/constants/Estados';
import { CsvColumn, CreateOption } from 'src/app/shared/data-header/data-header.component';
import { ColumnDefinition } from 'src/app/shared/data-table/data-table.component';
import { BreadCrumbItem } from 'src/app/shared/breadcrumbs/breadcrumbs.component';
import { ServicesFormComponent } from '../../modals/booking-services/services-form.component';
import { ServicesBookFormComponent } from '../../modals/booking-services/services-book-form.component';
import { ServicesBookEntryModalComponent } from '../../modals/services-book-entry-modal/services-book-entry-modal.component';
import { TicketComponent } from '../reports/ticket/ticket.component';
import { CampoDeportivo } from 'src/app/core/models/campoDeportivo.model';
import { SportsFieldsService } from 'src/app/core/services/api/sports-fields.service';

@Component({
  selector: 'app-booking-services',
  templateUrl: './booking-services.component.html',
  styleUrls: ['./booking-services.component.scss']
})
export class BookingServicesComponent implements OnInit, OnDestroy {
  private listRequestVersion = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;

  breadCrumbItems: BreadCrumbItem[] = [];
  viewMode: 'table' | 'cards' = 'table';
  canActivate: string[] = [];
  createOptions: CreateOption[] = [];
  columnsList: ColumnDefinition[] = [];
  bookColumnsList: ColumnDefinition[] = [];
  serverSidePagination = true;
  currentPage = 1;
  pageSize = 20;
  loading = true;
  sortBy = 'fechaCreacion';
  sortDirection: 'asc' | 'desc' = 'desc';
  activeReservationTab = 0;
  activeBookStatusTab = 0;
  activeList: 'LIQUIDACIONES' | 'LIBRO' = 'LIQUIDACIONES';
  bookEntriesList: ReservaServicesBook[] = [];
  bookSearchTerm = '';
  bookLoading = false;
  servicesList = {
    content: [] as ReservaServices[],
    totalElements: 0,
    totalPages: 0,
    first: true,
    last: true,
    pageable: { pageNumber: 0, pageSize: 20 }
  };
  fieldsList: CampoDeportivo[] = [];
  estadoReservaOptions = StatusUtils.getReservationStatusOptions();
  filters: ReservaServicesFilters = {
    tab: 0,
    searchTerm: '',
    estadoReserva: '',
    campoUuid: '',
    fromDate: '',
    toDate: ''
  };
  selectedItems: ReservaServices[] = [];
  csvExportItems: ReservaServices[] = [];

  readonly closeActionLabel = (row: any): string =>
    StatusUtils.reservationCloseAction(row?.reservaDto || row, this.canActivate)?.label || '';

  readonly bookCloseActionLabel = (entry: ReservaServicesBook): string =>
    this.canActivate.includes('ANULAR-LIBRO') && !!entry?.uuid && !entry.reservaServicesUuid
      ? this.translate.instant('Eliminar')
      : '';

  csvColumns: CsvColumn<ReservaServices>[] = [];

  constructor(
    private readonly authService: AuthenticationService,
    public readonly paginationService: PaginationService,
    private readonly modalService: NgbModal,
    private readonly reservaServicesService: ReservaServicesService,
    private readonly sportsFieldsService: SportsFieldsService,
    private readonly router: Router,
    private readonly translate: TranslateService
  ) {
    this.canActivate = this.authService.hasPermission('/reservations/services');
  }

  ngOnInit(): void {
    this.breadCrumbItems = [
      { label: '' },
      { label: 'Liquidaciones de servicios', active: true }
    ];
    this.columnsList = [
      { name: 'Número de reserva', prop: 'reservaDto.numeroReserva', sortable: true, visible: false, nowrap: true },
      { name: 'Campo deportivo', prop: 'reservaDto.campoDeportivoDto.nombre', sortable: true, visible: true },
      { name: 'Responsable', prop: 'reservaDto.contribuyenteDto.nombreCompleto', sortable: true, visible: true },
      { name: 'Periodo', prop: 'fechaInicio', sortable: true, visible: true, value: row => this.period(row as ReservaServices) },
      { name: 'Monto total', prop: 'reservaDto.montoTotal', sortable: true, currency: true, visible: true },
      { name: 'Complejo deportivo', prop: 'reservaDto.campoDeportivoDto.complejoDto.nombre', sortable: true, visible: false },
      { name: 'Organización', prop: 'reservaDto.organizacionDto.nombre', sortable: true, visible: false },
      { name: 'Tipo de reserva', prop: 'reservaDto.tipoReserva', sortable: true, visible: false },
      { name: 'Clasificador RUAT', prop: 'clasificadorNombre', sortable: false, visible: false, value: row => this.classifierName(row as ReservaServices) },
      { name: 'Tarifas', prop: 'tarifasResumen', sortable: false, visible: false, value: row => this.tariffsSummary(row as ReservaServices) },
      { name: 'Cantidad de tarifas', prop: 'tarifasCount', sortable: false, number: true, visible: false, value: row => this.tariffDetails(row as ReservaServices).length },
      { name: 'Detalles del libro', prop: 'bookEntriesCount', sortable: false, number: true, visible: false, value: row => (row as ReservaServices).bookEntries?.length || 0 },
      { name: 'Resumen del libro', prop: 'bookEntriesSummary', sortable: false, visible: false, value: row => this.bookSummary(row as ReservaServices) },
      { name: 'Tasa', prop: 'reservaDto.numeroTasa', sortable: true, visible: true, nowrap: true },
      { name: 'Estado', prop: 'reservaDto.estadoReserva', sortable: true, tag: true, visible: true },
      { name: 'Observaciones', prop: 'reservaDto.observaciones', sortable: true, visible: false, truncate: 120 },
      { name: 'Estado de validación', prop: 'reservaDto.estadoValidacion', sortable: true, tag: true, visible: false },
      { name: 'Fecha de reserva', prop: 'reservaDto.fechaReserva', sortable: true, date: true, visible: false },
      { name: 'Fecha límite de pago', prop: 'reservaDto.fechaLimitePago', sortable: true, date: true, visible: false },
      { name: 'Cancelación automática', prop: 'reservaDto.cancelacionAutomatica', sortable: true, tag: true, visible: false },
      { name: 'Motivo de cancelación automática', prop: 'reservaDto.motivoCancelacionAutomatica', sortable: true, visible: false, truncate: 120 },
      { name: 'Fecha de aprobación', prop: 'reservaDto.fechaAprobacion', sortable: true, date: true, visible: false },
      { name: 'Fecha de rechazo', prop: 'reservaDto.fechaRechazo', sortable: true, date: true, visible: false },
      { name: 'Motivo de rechazo', prop: 'reservaDto.motivoRechazo', sortable: true, visible: false, truncate: 120 },
      { name: 'Fecha de creación', prop: 'fechaCreacion', sortable: true, date: true, visible: false },
      { name: 'Fecha de actualización', prop: 'reservaDto.fechaActualizacion', sortable: true, date: true, visible: false },
      { name: 'Reserva gratuita', prop: 'reservaDto.esReservaGratuita', sortable: true, tag: true, visible: false },
      { name: 'Motivo de gratuidad', prop: 'reservaDto.motivoGratuidad', sortable: true, visible: false },
      { name: 'Estado de pago', prop: 'reservaDto.pagosDtoList[0].estadoPago', sortable: false, tag: true, visible: false },
      { name: 'Folio de pago', prop: 'reservaDto.pagosDtoList[0].folio', sortable: false, visible: false },
      { name: 'Forma de pago', prop: 'reservaDto.pagosDtoList[0].formaPago', sortable: false, visible: false },
      { name: 'Entidad financiera', prop: 'reservaDto.pagosDtoList[0].entidadFinanciera', sortable: false, visible: false },
      { name: 'Fecha de pago', prop: 'reservaDto.pagosDtoList[0].fechaPago', sortable: false, date: true, visible: false },
      { name: 'Monto pagado', prop: 'reservaDto.pagosDtoList[0].montoPagado', sortable: false, currency: true, visible: false },
      { name: 'Última consulta de pago', prop: 'reservaDto.pagosDtoList[0].ultimaConsulta', sortable: false, date: true, visible: false },
      { name: 'Observaciones de pago', prop: 'reservaDto.pagosDtoList[0].observaciones', sortable: false, visible: false, truncate: 120 },
      { name: 'Tipos de cobro', prop: 'tiposCobroResumen', sortable: false, visible: false, value: row => this.typesSummary(row as ReservaServices) },
      { name: 'Reglas tarifarias aplicadas', prop: 'reglasTarifarias', sortable: false, visible: false, value: row => this.rulesSummary(row as ReservaServices) },
    ];
    this.bookColumnsList = [
      { name: 'Cliente', prop: 'clienteNombre', sortable: true, visible: true },
      { name: 'Campo deportivo', prop: 'campoNombre', sortable: true, visible: true },
      { name: 'Tipo de entrada', prop: 'tipoEntrada', sortable: true, visible: true, value: row => this.entryTypeLabel(row as ReservaServicesBook) },
      { name: 'Tarifa', prop: 'tarifaDescripcion', sortable: true, visible: false },
      { name: 'Fecha / periodo', prop: 'fechaInicio', sortable: true, visible: true, value: row => this.bookPeriod(row as ReservaServicesBook) },
      { name: 'Importe', prop: 'subtotal', sortable: true, currency: true, visible: false },
      { name: 'Complejo deportivo', prop: 'complejoNombre', sortable: true, visible: false },
      { name: 'Código del campo', prop: 'campoCodigo', sortable: false, visible: false },
      { name: 'Contribuyente asociado', prop: 'contribuyenteNombre', sortable: true, visible: false },
      { name: 'Tipo de cobro', prop: 'tarifaTipoCobro', sortable: true, visible: false },
      { name: 'Clasificador RUAT', prop: 'clasificadorRuatNombre', sortable: false, visible: false },
      { name: 'Cantidad', prop: 'cantidad', sortable: true, number: true, visible: false },
      { name: 'Precio unitario', prop: 'precioUnitario', sortable: true, currency: true, visible: false },
      { name: 'Precio base de tarifa', prop: 'tarifaPrecioBase', sortable: true, currency: true, visible: true },
      { name: 'Vigencia de tarifa', prop: 'tarifaFechaInicio', sortable: false, visible: false, value: row => this.tariffPeriod(row as ReservaServicesBook) },
      { name: 'Frecuencia de tarifa', prop: 'tarifaFrecuencia', sortable: false, visible: false },
      { name: 'Sesiones incluidas', prop: 'tarifaSesionesIncluidas', sortable: false, number: true, visible: false },
      { name: 'Estado', prop: 'estadoDetalle', sortable: true, tag: true, visible: true },
      { name: 'Fecha de creación', prop: 'fechaCreacion', sortable: true, date: true, visible: false }
    ];
    this.createOptions = [
      ...(this.canActivate.includes('CREAR') ? [{ value: 'LIQUIDACION', label: 'Liquidación de servicios' }] : []),
      ...(this.canActivate.includes('CREAR-LIBRO-DETALLE') ? [{ value: 'LIBRO_DETALLE', label: 'Detalle de libro' }] : [])
    ];
    this.csvColumns = this.columnsList.map(column => ({
      header: column.name,
      value: row => this.csvCell(column.value ? column.value(row) : this.readPath(row, column.prop))
    }));

    const savedViewMode = localStorage.getItem('dataTableViewMode');
    if (savedViewMode === 'table' || savedViewMode === 'cards') this.viewMode = savedViewMode;

    if (this.canActivate.includes('VER')) {
      this.loadFields();
      void this.getServices();
      void this.getBookEntries();
    } else {
      this.loading = false;
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    ++this.listRequestVersion;

  }

  trackByColumn = (_: number, column: ColumnDefinition): string => column.prop || column.name;

  onPageChange(page: number): void {
    this.currentPage = page;
    void this.getServices();
  }

  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.currentPage = 1;
    void this.getServices();
  }

  onSortChange(event: { column: string; direction: 'asc' | 'desc' }): void {
    if (!this.columnsList.some(column => column.prop === event.column && column.sortable)) return;
    this.sortBy = event.column;
    this.sortDirection = event.direction;
    this.currentPage = 1;
    void this.getServices();
  }

  onSearchChange(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 300);
  }

  onReservationTabChange(changeEvent: NgbNavChangeEvent): void {
    this.activeReservationTab = changeEvent.nextId;
    this.filters.tab = changeEvent.nextId;
    this.filters.estadoReserva = '';
    this.applyFilters();
  }

  onReservationStatusChange(): void {
    this.activeReservationTab = 0;
    this.filters.tab = 0;
    this.applyFilters();
  }

  applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.currentPage = 1;
    this.selectedItems = [];
    void this.getServices();
  }

  clearFilters(): void {
    clearTimeout(this.searchTimer);
    this.filters = {
      searchTerm: '',
      estadoReserva: '',
      tab: 0,
      campoUuid: '',
      fromDate: '',
      toDate: ''
    };
    this.activeReservationTab = 0;
    this.currentPage = 1;
    this.selectedItems = [];
    void this.getServices();
  }

  getSelectedItems(items: ReservaServices[]): void {
    this.selectedItems = items;
  }

  toggleViewMode(): void {
    this.viewMode = this.viewMode === 'table' ? 'cards' : 'table';
    localStorage.setItem('dataTableViewMode', this.viewMode);
  }

  openForm(action = 'LIQUIDACION'): void {
    if (action === 'LIBRO_DETALLE' && this.canActivate.includes('CREAR-LIBRO-DETALLE')) {
      const modalRef = this.modalService.open(ServicesBookFormComponent, { size: 'lg', centered: true, backdrop: 'static' });
      modalRef.result.then(() => void this.getBookEntries(), () => undefined);
      return;
    }
    if (action === 'LIQUIDACION' && this.canActivate.includes('CREAR')) {
      void this.router.navigate(['/reservations/services/new']);
    }
  }

  selectList(type: 'LIQUIDACIONES' | 'LIBRO'): void {
    this.activeList = type;
    if (type === 'LIBRO' && this.canActivate.includes('VER') && !this.bookEntriesList.length) void this.getBookEntries();
  }

  onBookStatusTabChange(changeEvent: NgbNavChangeEvent): void {
    this.activeBookStatusTab = changeEvent.nextId;
  }

  openModalBook(
    entry: ReservaServicesBook | undefined,
    action: 'show' | 'delete',
    size: 'sm' | 'md' | 'lg' | 'xl'
  ): void {
    const permission = action === 'show' ? 'VER' : 'ANULAR-LIBRO';
    if (!entry || !this.canActivate.includes(permission)) return;
    if (action === 'delete' && (!entry.uuid || entry.reservaServicesUuid)) return;

    const modalRef = this.modalService.open(ServicesBookEntryModalComponent, {
      ...(size === 'md' ? {} : { size }),
      centered: true,
      backdrop: 'static'
    });
    modalRef.componentInstance.entry = entry;
    modalRef.componentInstance.action = action;
    modalRef.componentInstance.canActivate = this.canActivate;
    modalRef.result.then(
      deleted => {
        if (deleted) void this.getBookEntries();
      },
      () => undefined
    );
  }

  filteredBookEntries(): ReservaServicesBook[] {
    const term = this.normalizeSearch(this.bookSearchTerm);
    const status = this.activeBookStatusTab === 1 ? 'REGISTRADO'
      : this.activeBookStatusTab === 2 ? 'DECLARADO' : '';
    return this.bookEntriesList.filter(entry => {
      const entryStatus = String(entry.estadoDetalle || 'REGISTRADO').toUpperCase();
      if (status && entryStatus !== status) return false;
      if (!term) return true;
      return this.normalizeSearch([
        entry.clienteNombre, entry.contribuyenteNombre, entry.tipoEntrada,
        entry.tarifaDescripcion, entry.tarifaTipoCobro, entry.clasificadorRuatNombre,
        entry.campoNombre, entry.campoCodigo, entry.complejoNombre,
        entry.fechaInicio, entry.fechaFin, entry.fechaSesion
      ].filter(Boolean).join(' ')).includes(term);
    });
  }

  private async getBookEntries(): Promise<void> {
    this.bookLoading = true;
    try {
      this.bookEntriesList = await firstValueFrom(this.reservaServicesService.getAllAvailableBookEntries());
    } catch (error: any) {
      await Swal.fire({
        icon: 'error',
        text: this.translate.instant(error?.message || 'No fue posible obtener los detalles del libro.')
      });
    } finally {
      this.bookLoading = false;
    }
  }

  private normalizeSearch(value?: string): string {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  private readPath(row: ReservaServices, path: string): unknown {
    return path.replace(/\[(\d+)\]/g, '.$1').split('.').reduce<unknown>((value, key) => {
      if (value == null) return undefined;
      return (value as Record<string, unknown>)[key];
    }, row);
  }

  private csvCell(value: unknown): string | number | Date | boolean {
    if (value === null || value === undefined) return '';
    if (value instanceof Date || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }
    return String(value);
  }

  openModal(
    data: ReservaServices | ReservaServices[] | undefined,
    action: string,
    size: string
  ): void {
    if (!data || (Array.isArray(data) && data.length === 0)) return;
    const selectedRows = Array.isArray(data) ? data : [data];
    const permission = action === 'show' ? 'VER'
      : action === 'consult' ? 'CONSULTAR'
        : action === 'annularModal' ? 'ANULAR'
          : undefined;
    if (!permission || !this.canActivate.includes(permission)) return;
    if (action === 'annularModal' && !this.closeActionLabel(selectedRows[0])) return;

    const modalRef = this.modalService.open(ServicesFormComponent, {
      size: size || 'xl',
      backdrop: 'static',
      windowClass: 'services-modal'
    });
    modalRef.componentInstance.row = selectedRows[0];
    modalRef.componentInstance.selectedRows = selectedRows;
    modalRef.componentInstance.accion = action;
    modalRef.componentInstance.canActivate = this.canActivate;
    modalRef.componentInstance.emitList.subscribe(() => void this.getServices());
  }

  showTicket(data: ReservaServices): void {
    if (!this.canActivate.includes('GENERAR TICKET') || !data.reservaDto?.uuid) return;
    const modalRef = this.modalService.open(TicketComponent, {
      size: 'lg',
      windowClass: 'ticket-modal'
    });
    modalRef.componentInstance.bookingType = 'services';
    modalRef.componentInstance.reservationData = data.reservaDto;
    modalRef.componentInstance.showAsModal = true;
    modalRef.componentInstance.autoLoad = true;
  }

  private async getServices(): Promise<void> {
    const version = ++this.listRequestVersion;
    this.loading = true;
    try {
      const page = await firstValueFrom(
        this.reservaServicesService.getAll(this.currentPage - 1, this.pageSize, this.getPaginationFilters())
      );
      if (version !== this.listRequestVersion) return;
      this.servicesList = {
        ...page,
        content: Array.isArray(page?.content) ? page.content : [],
        totalElements: page?.totalElements || 0,
        totalPages: page?.totalPages || 0,
        first: page?.number === 0,
        last: (page?.number ?? 0) >= (page?.totalPages ?? 1) - 1,
        pageable: page?.pageable || { pageNumber: this.currentPage - 1, pageSize: this.pageSize }
      };
      this.csvExportItems = this.servicesList.content;
    } catch (error: any) {
      if (version !== this.listRequestVersion) return;
      this.servicesList = {
        content: [],
        totalElements: 0,
        totalPages: 0,
        first: true,
        last: true,
        pageable: { pageNumber: this.currentPage - 1, pageSize: this.pageSize }
      };
      this.csvExportItems = [];
      await Swal.fire({
        icon: 'error',
        text: this.translate.instant(error?.message || 'No fue posible obtener las liquidaciones de servicios.')
      });
    } finally {
      if (version === this.listRequestVersion) this.loading = false;
    }
  }

  readonly loadExportItems = async (): Promise<ReservaServices[]> => {
    const result: ReservaServices[] = [];
    let page = 0;
    while (result.length < this.servicesList.totalElements && page < this.servicesList.totalPages) {
      try {
        const response = await firstValueFrom(this.reservaServicesService.getAll(page, 100, this.getPaginationFilters()));
        if (!response.content?.length) break;
        result.push(...response.content);
        page++;
      } catch (error: any) {
        await Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible cargar todas las liquidaciones para exportar.')
        });
        return [];
      }
    }
    return result;
  };

  private getPaginationFilters(): ReservaServicesFilters {
    return {
      ...this.filters,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection
    };
  }

  private loadFields(): void {
    this.sportsFieldsService.getAll().subscribe({
      next: fields => {
        this.fieldsList = fields;
      },
      error: error => {
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible cargar los campos deportivos para filtrar.')
        });
      }
    });
  }

  private period(row: ReservaServices): string {
    return [row.fechaInicio, row.fechaFin].filter(Boolean).join(' – ') || '—';
  }

  private tariffDetails(row: ReservaServices): ReservaTarifaDetalle[] {
    return row.reservaDto?.tarifaDetallesDtoList || [];
  }

  private classifierName(row: ReservaServices): string {
    const names = this.tariffDetails(row)
      .map(detail => detail.tarifaDto?.clasificadorRuatDto?.nombre)
      .filter((name): name is string => !!name);
    return [...new Set(names)].join(', ') || 'Clasificador no disponible';
  }

  private tariffsSummary(row: ReservaServices): string {
    return this.tariffDetails(row).map(detail => {
      const name = detail.tarifaDto?.descripcion || detail.nombreConcepto || detail.tipoCobro || 'Tarifa';
      const quantity = detail.cantidad ?? 0;
      const subtotal = detail.subtotal == null ? '' : ` = ${detail.subtotal} Bs.`;
      return `${name}: ${quantity}${subtotal}`;
    }).join(' · ') || '—';
  }

  private typesSummary(row: ReservaServices): string {
    return [...new Set(this.tariffDetails(row).map(detail => detail.tipoCobro).filter(Boolean))].join(', ') || '—';
  }

  private rulesSummary(row: ReservaServices): string {
    return this.tariffDetails(row).map(detail => detail.reglaAplicada).filter(Boolean).join(' · ') || '—';
  }


  private bookSummary(row: ReservaServices): string {
    return (row.bookEntries || []).map(entry => {
      const client = entry.clienteNombre || entry.contribuyenteNombre || 'Cliente';
      const tariff = entry.tarifaDescripcion || entry.tarifaTipoCobro || 'Tarifa';
      return `${client} · ${tariff} · ${entry.subtotal ?? 0} Bs.`;
    }).join(' | ') || '—';
  }

  private entryTypeLabel(entry: ReservaServicesBook): string {
    return entry.tipoEntrada === 'MEMBRESIA' ? 'Membresía' : 'Sesión';
  }

  private bookPeriod(entry: ReservaServicesBook): string {
    return entry.tipoEntrada === 'MEMBRESIA'
      ? [entry.fechaInicio, entry.fechaFin].filter(Boolean).join(' – ') || '—'
      : String(entry.fechaSesion || '—');
  }

  private tariffPeriod(entry: ReservaServicesBook): string {
    return [entry.tarifaFechaInicio, entry.tarifaFechaFin].filter(Boolean).join(' – ') || '—';
  }

}
