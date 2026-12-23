import { TipoOrganizacion, FiltroOrganizacionReserva, OrganizacionReservaOptions } from 'src/app/core/constants/Features';
import { UserRoleName, UserRoles } from 'src/app/core/constants/UserData';
import { Component, OnInit } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal, NgbNavChangeEvent } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';

import { PaginationService } from 'src/app/core/services/pagination.service';
import { CategoriasService } from 'src/app/core/services/api/categorias.service';
import { ReservaBorderouxService } from 'src/app/core/services/api/reserva-borderoux.service';
import { ReservaPuntualFilters, ReservaPuntualService } from 'src/app/core/services/api/reserva-puntual.service';
import { showReservationRevision } from 'src/app/core/services/api/reserva.service';
import { EstadoUsuario, StatusUtils, TipoContribuyenteReserva} from 'src/app/core/constants/Estados';
import { ConfiguracionSistema } from 'src/app/core/models/configuracionSistema.model';
import { Categoria } from 'src/app/core/models/categoria.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { ReservaPuntual } from 'src/app/core/models/reservaPuntual.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { TicketComponent } from '../reports/ticket/ticket.component';
import { BookingOneTimeModalComponent } from '../../modals/modal-booking-one-time/modal-booking-one-time.component';
import { BookingBorderouxModalComponent } from '../../modals/modal-booking-borderoux/modal-booking-borderoux.component';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { CreateOption, CsvColumn } from 'src/app/shared/data-header/data-header.component';
import { BreadCrumbItem } from 'src/app/shared/breadcrumbs/breadcrumbs.component';

@Component({
  selector: 'app-booking-one-time',
  templateUrl: './booking-one-time.component.html',
  styleUrls: ['./booking-one-time.component.scss']
})
export class BookingOneTimeComponent implements OnInit {
  private searchTimer?: ReturnType<typeof setTimeout>;
  private refreshTimer?: ReturnType<typeof setInterval>;
  private listRequestVersion = 0;
  breadCrumbItems: BreadCrumbItem[] =[];
  viewMode: 'table' | 'cards' = 'table';
  canActivate: string[];
  columnsList: any[] = [];
  private puntualColumnsList: any[] = [];
  private puntualResagadaColumnsList: any[] = [];
  isPuntualResagada = false;
  temp: any[] = [];
  loading: boolean = true;
  serverSidePagination: boolean = true;
  currentPage: number = 1;
  pageSize: number = 5;
  sortBy = 'fechaActualizacion';
  sortDirection: 'asc' | 'desc' = 'desc';

  userRole: UserRoleName = UserRoles.CONTRIBUYENTE;
  userData!:any;
  contribuyente!: Contribuyente;
  systemConfigList: { [key: string]: ConfiguracionSistema } = {};
    
  reservasList: any;
  categoryList: Categoria[] = [];
  readonly closeActionLabel = (row: any): string =>
    StatusUtils.reservationCloseAction(row?.reservaDto || row, this.canActivate)?.label || '';

  estadoReservaOptions = StatusUtils.getReservationStatusOptions();
  estadoValidacionOptions = StatusUtils.getEstadoValidacionOptions();
  tipoOrganizacionOptions = OrganizacionReservaOptions;
  get createOptions(): CreateOption[] {
    return [
      ...(this.canActivate.includes('CREAR')
        ? [{ value: 'puntual', label: 'Reserva puntual' }]
        : []),
      ...(this.canActivate.includes('CREAR-RESAGADO')
        ? [{ value: 'puntual_resagada', label: 'Puntual rezagada' }]
        : [])
    ];
  }
  tipoContribuyenteOptions = [
    { value: TipoContribuyenteReserva.NATURAL, label: 'Persona natural' },
    { value: TipoContribuyenteReserva.JURIDICA, label: 'Persona jurídica' }
  ];

  filters = {
    searchTerm: '',
    estadoReserva: '',
    estadoValidacion: '',
    categoria: '',
    tipoContribuyente: '',
    tipoOrganizacion: '',
    fromDate: null as Date | null,
    toDate: null as Date | null,
    tab: 0
  };
  dateRange: { from: Date, to: Date } | null = null;
  searchResults: any;
  selectedItems: any[] = [];
  csvExportItems: any[] = [];
  readonly CSV_COLUMNS: CsvColumn<ReservaPuntual>[] = [
    { header: 'Complejo', value: i => i.reservaDto?.campoDeportivoDto?.complejoDto?.nombre || '-' },
    { header: 'Campo Deportivo', value: i => i.reservaDto?.campoDeportivoDto?.nombre || '-' },
    { header: 'Superficie', value: i => i.superficie || '-' },
    { header: 'Categoría', value: i => i.categoria || '-' },
    { header: 'Fecha Uso', value: i => i.fechaUso ? new Date(i.fechaUso).toLocaleDateString() : '-' },
    { header: 'Hora Inicio', value: i => i.horaInicio || '-' },
    { header: 'Hora Fin', value: i => i.horaFin || '-' },
    { header: 'Duración', value: i => i.duracionHoras ? `${i.duracionHoras} hrs` : '-' },
    { header: 'Cant. Personas', value: i => i.cantidadPersonas || '-' },
    { header: 'Precio Base Aplicado', value: i => i.precioBaseAplicado || '-' },
    { header: 'Tipo Reserva', value: i => i.reservaDto?.tipoReserva || '-' },
    { header: 'Tipo Cobro', value: i => i.reservaDto?.tarifaDto?.tipoCobro || '-' },
    { header: 'Número Reserva', value: i => i.reservaDto?.numeroReserva || '-' },
    { header: 'Número Tasa', value: i => i.reservaDto?.numeroTasa || '-' },
    { header: 'Monto Total', value: i => i.reservaDto?.montoTotal || '-' },
    { header: 'Clasificador RUAT', value: i => i.reservaDto?.tarifaDto?.clasificadorRuatDto?.nombre || '-' },
    { header: 'Reserva Gratuita', value: i => i.reservaDto?.esReservaGratuita ? 'SI' : 'NO' },
    { header: 'Motivo Gratuidad', value: i => i.reservaDto?.motivoGratuidad || '-' },
    { header: 'Tipo Organización', value: i => i.reservaDto?.organizacionDto?.tipoOrganizacion || '-' },
    { header: 'Estudiante', value: () => '-' },
    { header: 'Matrícula', value: () => '-' },
    { header: 'Estado Validación', value: i => i.reservaDto?.estadoValidacion || '-' },
    { header: 'Estado Reserva', value: i => i.reservaDto?.estadoReserva || '-' },
    { header: 'Observaciones', value: i => i.reservaDto?.observaciones || '-' },
    { header: 'Fecha Aprobación', value: i => i.reservaDto?.fechaAprobacion ? new Date(i.reservaDto.fechaAprobacion).toLocaleDateString() : '-' },
    { header: 'Fecha Rechazo', value: i => i.reservaDto?.fechaRechazo ? new Date(i.reservaDto.fechaRechazo).toLocaleDateString() : '-' },
    { header: 'Motivo Rechazo', value: i => i.reservaDto?.motivoRechazo || '-' },
    { header: 'Aprobado Por', value: i => i.reservaDto?.aprobadoPor || '-' },
    { header: 'Tipo Contribuyente', value: i => i.reservaDto?.contribuyenteDto?.tipoContribuyente || '-' },
    { header: 'Contribuyente', value: i => i.reservaDto?.contribuyenteDto?.nombreCompleto || `${i.reservaDto?.contribuyenteDto?.nombre || ''} ${i.reservaDto?.contribuyenteDto?.primerApellido || ''} ${i.reservaDto?.contribuyenteDto?.segundoApellido || ''}`.trim() || '-' },
    { header: 'Carnet', value: i => i.reservaDto?.contribuyenteDto?.numeroDocumento || '-' },
    { header: 'Es Para Organización', value: i => i.reservaDto?.organizacionDto ? 'SI' : 'NO' },
    { header: 'Nombre Organización', value: i => i.reservaDto?.organizacionDto?.nombre || '-' },
    { header: 'Fecha Creación', value: i => i.reservaDto?.fechaCreacion ? new Date(i.reservaDto.fechaCreacion).toLocaleDateString() : '-' },
  ];

  readonly PUNTUAL_RESAGADA_CSV_COLUMNS: CsvColumn<Reserva>[] = [
    { header: 'Número Reserva', value: item => item.numeroReserva || '' },
    { header: 'Organización', value: item => item.organizacionDto?.nombre || '' },
    { header: 'Contribuyente', value: item => item.contribuyenteDto?.nombreCompleto || '' },
    { header: 'Fechas de uso', value: item => this.fechasPuntualResagada(item) },
    { header: 'Complejos', value: item => this.complejosPuntualResagada(item) },
    { header: 'Tipo de cobro', value: item => item.tarifaDto?.tipoCobro === 'por_persona' ? 'Por persona' : item.tarifaDto?.tipoCobro === 'por_evento' ? 'Por evento' : 'Por hora' },
    { header: 'Cantidad', value: item => this.horasPuntualResagada(item) },
    { header: 'Monto total', value: item => item.montoTotal || 0 },
    { header: 'Número Tasa', value: item => item.numeroTasa || '' },
    { header: 'Estado Reserva', value: item => item.estadoReserva || '' },
    { header: 'Fecha Creación', value: item => item.fechaCreacion ? new Date(item.fechaCreacion).toLocaleDateString() : '' }
  ];

  get activeCsvColumns(): CsvColumn<any>[] {
    return this.isPuntualResagada
      ? this.PUNTUAL_RESAGADA_CSV_COLUMNS
      : this.CSV_COLUMNS;
  }

  get tableActions(): any {
    if (this.isPuntualResagada) {
      return {
        show: this.canActivate.includes('VER-RESAGADOS'),
        consult: this.canActivate.includes('CONSULTAR'),
        records: this.canActivate.includes('GENERAR TICKET'),
        closeForRow: this.closeActionLabel
      };
    }
    return {
      show: this.canActivate.includes('VER'),
      consult: this.canActivate.includes('CONSULTAR'),
      validate: this.canActivate.includes('VALIDAR'),
      edit: this.canActivate.includes('CAMBIAR-HORARIO'),
      process: this.canActivate.includes('REGISTRAR-NO-SHOW') ? 'No Show' : '',
      records: this.canActivate.includes('GENERAR TICKET'),
      closeForRow: this.closeActionLabel
    };
  }


  constructor(
    private authService: AuthenticationService,
    public paginationService: PaginationService,
    private route: ActivatedRoute,
    private router: Router,
    public modalService: NgbModal,
    public formBuilder: UntypedFormBuilder,
    private categoriesService: CategoriasService,
    private reservaPuntualService: ReservaPuntualService,
    private reservaBorderouxService: ReservaBorderouxService,
  ) {
    this.canActivate = this.authService.hasPermission('/reservations/one-time');
  }

  async ngOnInit() {
    const requestedResagadas = this.route.snapshot.queryParamMap.get('view') === 'puntual_resagada';
    this.isPuntualResagada = this.canActivate.includes('VER-RESAGADOS')
      && (requestedResagadas || !this.canActivate.includes('VER'));
    this.breadCrumbItems = [
      { label: 'Reservas' },
      { label: this.isPuntualResagada ? 'Puntuales rezagadas' : 'Reservas Puntuales', active: true }
    ];
    this.columnsList = [
      { name: 'Número Reserva', prop: 'reservaDto.numeroReserva', nowrap: true, visible: false, sortable: true },
      { name: 'Contribuyente', prop: 'reservaDto.contribuyenteDto.nombreCompleto', visible: !this.contribuyente, sortable: true },
      { name: 'Complejo', prop: 'reservaDto.campoDeportivoDto.complejoDto.nombre', visible: true, sortable: true },
      { name: 'Campo Deportivo', prop: 'reservaDto.campoDeportivoDto.nombre', visible: true, sortable: true },
      { name: 'Superficie', prop: 'superficie', visible: false },
      { name: 'Categoría', prop: 'categoria', visible: false, tag: true, sortable: true },

      { name: 'Clasificador RUAT', prop: 'reservaDto.tarifaDto.clasificadorRuatDto.nombre', visible: false },
      { name: 'Tipo Cobro', prop: 'reservaDto.tarifaDto.tipoCobro', nowrap: true, visible: false, sortable: true },

      { name: 'Fecha Uso', prop: 'fechaUso', date: true, visible: true, sortable: true },
      { name: 'Hora Inicio', prop: 'horaInicio', visible: false },
      { name: 'Hora Fin', prop: 'horaFin', visible: false },
      { name: 'Duración', prop: 'duracionHoras', visible: false },
      { name: 'Cant. Personas', prop: 'cantidadPersonas', visible: false },
      { name: 'Precio Base Aplicado', prop: 'precioBaseAplicado', visible: false },
      { name: 'Monto Total', prop: 'reservaDto.montoTotal', visible: true, currency: true, sortable: true },
      { name: 'Tasa', prop: 'reservaDto.numeroTasa', nowrap: true, visible: true, sortable: true },
      { name: 'Fecha Límite Pago', prop: 'reservaDto.fechaLimitePago', date: true, visible: false },
      { name: 'Anulación Automática', prop: 'reservaDto.cancelacionAutomatica', visible: false, tag: true },

      { name: 'Gratuita', prop: 'reservaDto.esReservaGratuita', visible: false, tag: true },
      { name: 'Motivo Gratuidad', prop: 'reservaDto.motivoGratuidad', visible: false },

      { name: 'Organización', prop: 'reservaDto.organizacionDto.nombre', visible: false },
      
      { name: 'Estado Validación', prop: 'reservaDto.estadoValidacion', tag: true, visible: this.canActivate.includes('VALIDAR') },
      { name: 'Estado Reserva', prop: 'reservaDto.estadoReserva', tag: true, visible: true, sortable: true },
      { name: 'Estado Pago', prop: 'reservaDto.pagosDtoList[0].estadoPago', tag: true, visible: false },
      { name: 'Observaciones', prop: 'observaciones', visible: false },

      { name: 'Fecha Creación', prop: 'reservaDto.fechaCreacion', date: true, visible: false },
      { name: 'Fecha Actualización', prop: 'reservaDto.fechaActualizacion', date: true, visible: false }
    ];
    this.columnsList = this.columnsList.map(column => ({ ...column, sortable: true }));
    this.puntualColumnsList = this.columnsList;
    this.puntualResagadaColumnsList = [
      { name: 'Número Reserva', prop: 'numeroReserva', visible: true, sortable: true, nowrap: true },
      { name: 'Organización', prop: 'organizacionDto.nombre', visible: false, sortable: true },
      { name: 'Contribuyente', prop: 'contribuyenteDto.nombreCompleto', visible: true, sortable: true },
      { name: 'Fechas de uso', prop: 'reservasBorderouxDtoList', visible: false,
        value: (row: Reserva) => this.fechasPuntualResagada(row) },
      { name: 'Complejos', prop: 'reservasBorderouxDtoList', visible: true,
        value: (row: Reserva) => this.complejosPuntualResagada(row) },
      { name: 'Cantidad', prop: 'reservasBorderouxDtoList', visible: true,
        value: (row: Reserva) => `${this.horasPuntualResagada(row)} ${row.tarifaDto?.tipoCobro === 'por_persona' ? 'personas' : row.tarifaDto?.tipoCobro === 'por_evento' ? 'eventos' : 'horas'}` },
      { name: 'Monto total', prop: 'montoTotal', visible: true, currency: true, sortable: true },
      { name: 'Tasa', prop: 'numeroTasa', visible: true, sortable: true, nowrap: true },
      { name: 'Estado Reserva', prop: 'estadoReserva', visible: true, sortable: true, tag: true },
      { name: 'Fecha Creación', prop: 'fechaCreacion', visible: false, sortable: true, date: true }
    ];
    if (this.isPuntualResagada) this.columnsList = this.puntualResagadaColumnsList;
    const savedViewMode = localStorage.getItem('dataTableViewMode');
    if (savedViewMode === 'table' || savedViewMode === 'cards') {
      this.viewMode = savedViewMode;
    }
    this.systemConfigList = this.authService.getAllConfigs()
    const currentUser = this.authService.currentUser();
    if (this.authService.getUserRole() === 'Contribuyente') {
      this.contribuyente = currentUser;
      if (this.contribuyente.estadoUsuario !== EstadoUsuario.ACTIVO) {
        this.canActivate = this.canActivate.filter(action =>
          action === 'VER' || action === 'VER-RESAGADOS');
      }
    } else {
      this.userData = currentUser.designacion.personaDto;
    }
    await this.getCategories();
    await this.getPuntualReservations();
    this.refreshTimer = setInterval(() => this.getPuntualReservations(), 5 * 60 * 1000);
  }
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    clearInterval(this.refreshTimer);
    ++this.listRequestVersion;
  }

  /* UI HANDLERS */
  onSearchChange(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 300);
  }
  getSelectedItems(items: any) {
    this.selectedItems = items;
  }
  toggleColumn(column: any) {
      column.visible = !column.visible;
  }
  toggleViewMode(): void {
    this.viewMode = this.viewMode === 'table' ? 'cards' : 'table';
    localStorage.setItem('dataTableViewMode', this.viewMode);
  }
  onPageChange(page: number): void {
    this.currentPage = page
    this.getPuntualReservations(false);
  }

  onSortChange(sort: { column: string; direction: 'asc' | 'desc' }): void {
    if (!this.columnsList.some(column => column.prop === sort.column && column.sortable)) return;
    this.sortBy = sort.column;
    this.sortDirection = sort.direction;
    this.currentPage = 1;
    this.getPuntualReservations(false);
  }
  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.currentPage = 1;
    this.getPuntualReservations(false);
  }

  onNavChange(changeEvent: NgbNavChangeEvent) {
    this.filters.estadoReserva = '';
    this.filters.tab = changeEvent.nextId;
    this.currentPage = 1;
    this.getPuntualReservations(false);
  }

  selectListType(reservationType: 'puntual' | 'puntual_resagada'): void {
    if (reservationType === 'puntual_resagada' && !this.canActivate.includes('VER-RESAGADOS')) return;
    if (reservationType === 'puntual' && !this.canActivate.includes('VER')) return;
    this.isPuntualResagada = reservationType === 'puntual_resagada';
    this.columnsList = this.isPuntualResagada
      ? this.puntualResagadaColumnsList
      : this.puntualColumnsList;
    this.breadCrumbItems[1] = {
      label: this.isPuntualResagada ? 'Puntuales rezagadas' : 'Reservas Puntuales',
      active: true
    };
    this.filters.tab = 0;
    this.filters.estadoReserva = '';
    this.currentPage = 1;
    this.selectedItems = [];
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: this.isPuntualResagada ? 'puntual_resagada' : null },
      queryParamsHandling: 'merge'
    });
    void this.getPuntualReservations(false);
  }

  onReservationStatusChange(): void {
    this.filters.tab = 0;
    this.applyFilters();
  }

  applyFilters() {
    this.currentPage = 1;
    this.getPuntualReservations(false);
  }
  clearFilters() {
    clearTimeout(this.searchTimer);
    this.filters = {
      searchTerm: '',
      estadoReserva: '',
      estadoValidacion: '',
      categoria: '',
      tipoContribuyente: '',
      tipoOrganizacion: '',
      fromDate: null,
      toDate: null,
      tab: 0
    };
    this.dateRange = null;
    this.currentPage = 1;
    this.getPuntualReservations(true);
  }

  onDateRangeChange(value: { from: Date, to: Date } | null): void {
      this.dateRange = value;
      if (value) {
          this.filters.fromDate = value.from;
          this.filters.toDate = value.to;
      } else {
          this.filters.fromDate = null;
          this.filters.toDate = null;
      }
      this.applyFilters();
  }

  /* NAVIGATIONS & MODALS */
  public addReservation(reservationType: string = 'puntual') {
    console.log('addReservation', reservationType);
    if (reservationType === 'puntual_resagada') {
      if (!this.canActivate.includes('CREAR-RESAGADO')) return;
      void this.router.navigate(['/reservations/one-time/late/new']);
      return;
    }
    if (!this.canActivate.includes('CREAR')) return;
    this.router.navigate(['/reservations/details'], {
      state: {
        tipoReserva: 'puntual',
        actionType:'book'
      }
    });
  }
  public openModal(data: any | undefined, accion: string, size: string) {
    if (this.isPuntualResagada) {
      if (!data) return;
      const selectedRows = Array.isArray(data) ? data : [data];
      const modalRef = this.modalService.open(BookingBorderouxModalComponent, {
        size: size || 'xl',
        backdrop: 'static',
        windowClass: 'borderoux-modal'
      });
      modalRef.componentInstance.row = selectedRows[0];
      modalRef.componentInstance.selectedRows = selectedRows;
      modalRef.componentInstance.accion = accion;
      modalRef.componentInstance.canActivate = this.canActivate;
      modalRef.componentInstance.isPuntualResagada = true;
      modalRef.componentInstance.emitList.subscribe(() => {
        void this.getPuntualReservations(false);
      });
      return;
    }
    const modalRef = this.modalService.open(BookingOneTimeModalComponent, {
      backdrop: 'static',
      size: size
    });
    modalRef.componentInstance.selectedRows = Array.isArray(data) ? [...data] : [data];
    modalRef.componentInstance.row = Array.isArray(data) ? data[0] : data;
    modalRef.componentInstance.accion = accion;
    modalRef.componentInstance.canActivate = this.canActivate;
    modalRef.componentInstance.emitList.subscribe(() => {
      this.getPuntualReservations();
    });
  }
  public showTicket(data: ReservaPuntual | Reserva) {
    const modalRef = this.modalService.open(TicketComponent, { 
      size: 'lg',
      windowClass: 'ticket-modal'
    });
    if (this.isPuntualResagada) {
      modalRef.componentInstance.bookingType = 'borderoux';
      modalRef.componentInstance.reservationData = data as Reserva;
      modalRef.componentInstance.showAsModal = true;
      modalRef.componentInstance.autoLoad = true;
      return;
    }
    modalRef.componentInstance.bookingType = 'puntual'
    modalRef.componentInstance.reservationData = (data as ReservaPuntual).reservaDto;
    modalRef.componentInstance.showAsModal = true;
    modalRef.componentInstance.autoLoad = true;
  }
  
  private revisionEnCurso?: Promise<any>;
  private revisionesPendientes: any[] = [];

  private async getPuntualReservations(revisarEstados = true) {
    clearTimeout(this.searchTimer);
    const version = ++this.listRequestVersion;
    this.loading = true;
    try {
      if (!this.isPuntualResagada && this.revisionEnCurso) {
        await this.revisionEnCurso;
        if (version !== this.listRequestVersion) return;
        revisarEstados = false;
      }
      let data: any;
      if (this.isPuntualResagada) {
        data = await this.reservaBorderouxService.getPuntualesResagadas(
          this.currentPage - 1,
          this.pageSize,
          this.getResagadaPaginationFilters()
        ).toPromise();
      } else {
        const request = this.reservaPuntualService.getAll(this.currentPage - 1, this.pageSize,
          { ...this.getPaginationFilters(), revisarEstados }).toPromise();
        if (revisarEstados) this.revisionEnCurso = request;
        try {
          data = await request;
          if (data?.revision) this.revisionesPendientes.push(data.revision);
        }
        finally { if (this.revisionEnCurso === request) this.revisionEnCurso = undefined; }
      }
      if (version !== this.listRequestVersion) return;
      if (!data) throw new Error('Respuesta inválida del servidor');
      const list = Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : [];
      this.reservasList = { ...data, content: list };
      this.temp = list;
      this.csvExportItems = list;
      this.loading = false;
      for (const revision of this.revisionesPendientes.splice(0)) {
        await showReservationRevision(revision);
      }
    } catch (error: any) {
      if (version !== this.listRequestVersion) return;
      this.handleError(error, 'Error al obtener las reservas');
      this.reservasList = { content: [], totalElements: 0, totalPages: 0, first: true, last: true,
        pageable: { pageNumber: 0, pageSize: this.pageSize } };
      this.temp = [];
      this.csvExportItems = [];
    } finally {
      if (version === this.listRequestVersion) this.loading = false;
    }
  }

  private getPaginationFilters(): ReservaPuntualFilters {
    return {
      tab: this.filters.tab,
      searchTerm: this.filters.searchTerm,
      estadoReserva: this.filters.estadoReserva,
      estadoValidacion: this.filters.estadoValidacion,
      categoria: this.filters.categoria,
      tipoContribuyente: this.filters.tipoContribuyente,
      conOrganizacion: this.filters.tipoOrganizacion === FiltroOrganizacionReserva.CON_ORGANIZACION ? true
        : this.filters.tipoOrganizacion === FiltroOrganizacionReserva.SIN_ORGANIZACION ? false : undefined,
      tipoOrganizacion: Object.values(TipoOrganizacion).includes(this.filters.tipoOrganizacion as TipoOrganizacion)
        ? this.filters.tipoOrganizacion : undefined,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection,
      fromDate: this.filters.fromDate?.toISOString(),
      toDate: this.filters.toDate?.toISOString(),
    };
  }

  private getResagadaPaginationFilters() {
    const statusByTab: Record<number, string> = {
      1: 'SOLICITADA',
      2: 'PENDIENTE',
      3: 'PAGADA',
      4: 'EN_CURSO',
      5: 'COMPLETADA',
      6: 'CANCELADA'
    };
    return {
      searchTerm: this.filters.searchTerm,
      estadoReserva: this.filters.estadoReserva || statusByTab[this.filters.tab],
      organization: undefined,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection
    };
  }

  readonly loadExportItems = async (): Promise<any[]> => {
    if (this.isPuntualResagada) {
      const total = Number(this.reservasList?.totalElements || this.reservasList?.content?.length || 0);
      const data = await this.reservaBorderouxService.getPuntualesResagadas(
        0,
        Math.max(1, total),
        this.getResagadaPaginationFilters()
      ).toPromise();
      const items = Array.isArray(data?.content) ? data.content : [];
      this.csvExportItems = items;
      return items;
    }
    await this.loadPuntualReservationsForExport(this.reservasList, this.reservasList.content, this.listRequestVersion);
    return this.csvExportItems;
  };

  private fechasPuntualResagada(reserva: Reserva): string {
    const fechas = Array.from(new Set((reserva.reservasBorderouxDtoList || [])
      .map(actividad => actividad.fechaActividad)
      .filter((fecha): fecha is string => !!fecha)))
      .sort();
    return fechas.map(fecha => new Date(`${fecha}T12:00:00`).toLocaleDateString()).join(', ') || '-';
  }

  private complejosPuntualResagada(reserva: Reserva): string {
    return Array.from(new Set((reserva.reservasBorderouxDtoList || [])
      .map(actividad => actividad.complejoDto?.nombre || actividad.campoDeportivoDto?.complejoDto?.nombre)
      .filter((nombre): nombre is string => !!nombre)))
      .join(', ') || '-';
  }

  private horasPuntualResagada(reserva: Reserva): number {
    return (reserva.reservasBorderouxDtoList || []).reduce((total, actividad) =>
      total + (actividad.talonariosDtoList || []).reduce(
        (subtotal, talonario) => subtotal + Number(talonario.cantidadVendida || 0), 0
      ), 0);
  }

  private async loadPuntualReservationsForExport(
    pageData: any,
    currentPageList: ReservaPuntual[],
    requestVersion: number
  ): Promise<void> {
    const totalElements = Number(pageData?.totalElements || currentPageList.length);
    if (totalElements <= currentPageList.length) {
      this.csvExportItems = currentPageList;
      return;
    }
    try {
      const data: any = await this.reservaPuntualService.getAll(
        0,
        totalElements,
        { ...this.getPaginationFilters(), revisarEstados: false }
      ).toPromise();
      let list: ReservaPuntual[] = Array.isArray(data?.content)
        ? data.content
        : Array.isArray(data)
          ? data
          : [];
      if (requestVersion === this.listRequestVersion) this.csvExportItems = list;
    } catch {
      if (requestVersion === this.listRequestVersion) this.csvExportItems = currentPageList;
    }
  }

  private getCategories() {
    this.categoriesService.getAll().subscribe({
      next: (data: any) => {
        this.categoryList = data;
      },
      error: (error:any) => {
        this.handleError(error, 'Error al obtener las Categorías');
      }
    });
  }

  private handleError(error: any, defaultMessage: string): void {
    Swal.fire({ 
        text: error?.message || defaultMessage, 
        icon: 'error', 
        confirmButtonColor: '#299cdb' 
    });
  } 
}
