import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { NgbModal, NgbNavChangeEvent } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { PaginationService } from 'src/app/core/services/pagination.service';
import { ReservaBorderouxFilters, ReservaBorderouxService } from 'src/app/core/services/api/reserva-borderoux.service';
import { OrganizacionService } from 'src/app/core/services/api/organizacion.service';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { CategoriasService } from 'src/app/core/services/api/categorias.service';
import { ClaveConfiguracion } from 'src/app/core/constants/Configurations';
import { EstadoReserva, EstadoUsuario, StatusUtils } from 'src/app/core/constants/Estados';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { Organizacion } from 'src/app/core/models/organizacion.model';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { Categoria } from 'src/app/core/models/categoria.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { CsvColumn } from 'src/app/shared/data-header/data-header.component';
import { ColumnDefinition } from 'src/app/shared/data-table/data-table.component';
import { BreadCrumbItem } from 'src/app/shared/breadcrumbs/breadcrumbs.component';
import { BookingBorderouxModalComponent } from '../../modals/modal-booking-borderoux/modal-booking-borderoux.component';
import { TicketComponent } from '../reports/ticket/ticket.component';

@Component({
  selector: 'app-booking-borderoux',
  templateUrl: './booking-borderoux.component.html',
  styleUrls: ['./booking-borderoux.component.scss']
})
export class BookingBorderouxComponent implements OnInit, OnDestroy {
  private listRequestVersion = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;

  breadCrumbItems: BreadCrumbItem[] = [];
  viewMode: 'table' | 'cards' = 'table';
  canActivate: string[] = [];
  columnsList: ColumnDefinition[] = [];
  serverSidePagination = true;
  currentPage = 1;
  pageSize = 5;
  loading = true;
  sortBy = 'fechaCreacion';
  sortDirection: 'asc' | 'desc' = 'desc';

  contribuyente!: Contribuyente;
    
  borderouxList: any = {
    content: [],
    totalElements: 0,
    totalPages: 0,
    first: true,
    last: true,
    pageable: { pageNumber: 0, pageSize: 5 }
  };
  categoriasList: Categoria[] = [];
  escuelasList: Organizacion[] = [];
  complejosList: ComplejoDeportivo[] = [];

  estadoReservaOptions = StatusUtils.getReservationStatusOptions();
  EstadoReserva = EstadoReserva;

  filters: ReservaBorderouxFilters = {
    tab: 0,
    searchTerm: '',
    estadoReserva: '',
    organization: ''
  };

  selectedItems: Reserva[] = [];
  readonly closeActionLabel = (row: any): string =>
    StatusUtils.reservationCloseAction(row?.reservaDto || row, this.canActivate)?.label || '';
  csvExportItems: Reserva[] = [];
  readonly CSV_COLUMNS: CsvColumn<Reserva>[] = [
    { header: 'Número Reserva', value: item => item.numeroReserva ?? '' },
    { header: 'Organización', value: item => item.organizacionDto?.nombre ?? '' },
    { header: 'Contribuyente', value: item => item.contribuyenteDto?.nombreCompleto ?? '' },
    { header: 'Porcentaje Borderoux', value: item => this.porcentajeReserva(item) },
    { header: 'Registros Borderoux', value: item => String(item.reservasBorderouxDtoList?.length ?? 0) },
    { header: 'Monto a Liquidar', value: item => item.montoTotal ?? '' },
    { header: 'Número Tasa', value: item => item.numeroTasa ?? '' },
    { header: 'Estado Reserva', value: item => item.estadoReserva ?? '' },
    { header: 'Fecha Creación', value: item => item.fechaCreacion
        ? new Date(item.fechaCreacion).toLocaleDateString()
        : '' }
  ];

  constructor(
    private authService: AuthenticationService,
    private router: Router,
    public paginationService: PaginationService,
    public modalService: NgbModal,
    private reservaBorderouxService: ReservaBorderouxService,
    private organizacionesService: OrganizacionService,
    private facilitiesService: FacilitiesService,
    private categoriasService: CategoriasService
  ) {
    this.canActivate = this.authService.hasPermission('/reservations/borderoux');
  }

  ngOnInit(): void {
    this.breadCrumbItems = [
      { label: '' },
      { label: 'Liquidaciones Borderoux', active: true }
    ];

    this.columnsList = [
      { name: 'Número', prop: 'numeroReserva', sortable: true, visible: true, nowrap: true },
      { name: 'Organización', prop: 'organizacionDto.nombre', sortable: true, visible: true },
      { name: 'Contribuyente', prop: 'contribuyenteDto.nombreCompleto', sortable: true, visible: true },
      { name: 'Porcentaje Borderoux', prop: 'porcentajeReserva',
        sortable: false, visible: false,
        value: row => this.porcentajeReserva(row as Reserva)
      },
      { name: 'Registros Borderoux', prop: 'reservasBorderouxCount',
        sortable: false, number: true, visible: false,
        value: row => (row as any)?.reservasBorderouxDtoList?.length || 0
      },
      { name: 'Monto a Liquidar', prop: 'montoTotal', sortable: true, currency: true, visible: true },
      { name: 'Número Tasa', prop: 'numeroTasa', sortable: true, visible: true, nowrap: true },
      { name: 'Estado Liquidación', prop: 'estadoReserva', sortable: true, tag: true, visible: true },
      { name: 'Fecha Creación', prop: 'fechaCreacion', sortable: true, date: true, visible: false }
    ];
    const savedViewMode = localStorage.getItem('dataTableViewMode');
    if (savedViewMode === 'table' || savedViewMode === 'cards') {
      this.viewMode = savedViewMode;
    }
    const currentUser = this.authService.currentUser();
    if (this.authService.getUserRole() === 'Contribuyente') {
      this.contribuyente = currentUser;
      if (this.contribuyente?.estadoUsuario !== EstadoUsuario.ACTIVO) {
        this.canActivate = this.canActivate.filter(action => action === 'VER');
      }
    }

    this.loadOrganizations();
    this.loadComplexes();
    this.loadCategorias();
    void this.getBorderoux();
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    ++this.listRequestVersion;
  }

  get esContribuyente(): boolean {
    return this.authService.getUserRole() === 'Contribuyente';
  }

  get canCreate(): boolean {
    return this.canActivate.includes('CREAR');
  }

  trackByColumn = (_: number, column: ColumnDefinition): string => column.prop || column.name;

  get porcentajes(): { etiqueta: string; tipoOrganizacion?: string; porcentaje: number }[] {
    const config = this.authService.getAllConfigs()?.[ClaveConfiguracion.BORDEROUX_PORCENTAJES];
    const raw = config?.valorJson as unknown;
    if (!raw) return [];
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed)
        ? parsed
            .filter(item => item && item.porcentaje !== null && item.porcentaje !== undefined)
            .map(item => ({
              etiqueta: String(item.etiqueta || 'Porcentaje'),
              tipoOrganizacion: item.tipoOrganizacion,
              porcentaje: Number(item.porcentaje)
            }))
        : [];
    } catch {
      return [];
    }
  }

  onSearchChange(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 300);
  }

  getSelectedItems(items: any): void {
    this.selectedItems = items;
  }

  toggleViewMode(): void {
    this.viewMode = this.viewMode === 'table' ? 'cards' : 'table';
    localStorage.setItem('dataTableViewMode', this.viewMode);
  }

  onPageChange(page: number): void {
    this.currentPage = page;
    void this.getBorderoux();
  }

  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.currentPage = 1;
    void this.getBorderoux();
  }

  onSortChange(event: { column: string; direction: 'asc' | 'desc' }): void {
    if (!this.columnsList.some(column => column.prop === event.column && column.sortable)) return;
    this.sortBy = event.column;
    this.sortDirection = event.direction;
    this.currentPage = 1;
    void this.getBorderoux();
  }

  onNavChange(changeEvent: NgbNavChangeEvent): void {
    this.filters.estadoReserva = '';
    this.filters.tab = changeEvent.nextId;
    this.currentPage = 1;
    void this.getBorderoux();
  }

  onReservationStatusChange(): void {
    this.filters.tab = 0;
    this.applyFilters();
  }

  applyFilters(): void {
    this.currentPage = 1;
    void this.getBorderoux();
  }

  clearFilters(): void {
    clearTimeout(this.searchTimer);
    this.filters = {
      tab: 0,
      searchTerm: '',
      estadoReserva: '',
      organization: ''
    };
    this.currentPage = 1;
    void this.getBorderoux();
  }

  openForm(): void {
    if (!this.canCreate) {
      Swal.fire({
        title: 'Funcionalidad deshabilitada',
        text: 'El registro de liquidaciones Borderoux no está habilitado para su usuario.',
        icon: 'warning',
        confirmButtonColor: '#299cdb'
      });
      return;
    }

    void this.router.navigate(['/reservations/borderoux/new']);
  }

  public openModal(data: Reserva | Reserva[] | undefined, accion: string, size: string): void {
    if (!data) {
      this.openForm();
      return;
    }
    const permission = accion === 'show' ? 'VER'
      : accion === 'consult' ? 'CONSULTAR'
        : accion === 'annularModal' ? 'ANULAR' : undefined;
    if (!permission || !this.canActivate.includes(permission)) return;
    if (accion === 'annularModal') {
      const row = Array.isArray(data) ? data[0] : data;
      if (StatusUtils.reservationCloseAction(row, this.canActivate)?.kind !== 'annul') return;
    }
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
    modalRef.componentInstance.emitList.subscribe(() => void this.getBorderoux());
  }

  public showTicket(data: Reserva): void {
    if (!this.canActivate.includes('GENERAR TICKET')) return;
    const modalRef = this.modalService.open(TicketComponent, { size: 'lg', windowClass: 'ticket-modal' });
    modalRef.componentInstance.bookingType = 'borderoux';
    modalRef.componentInstance.reservationData = data;
    modalRef.componentInstance.showAsModal = true;
    modalRef.componentInstance.autoLoad = true;
  }

  private async getBorderoux(): Promise<void> {
    const version = ++this.listRequestVersion;
    this.loading = true;
    try {
      const data = await firstValueFrom(
        this.reservaBorderouxService.getAll(this.currentPage - 1, this.pageSize, this.getPaginationFilters())
      );
      if (version !== this.listRequestVersion) return;
      const list = Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : [];
      this.borderouxList = { ...data, content: list };
      this.csvExportItems = list;
      this.loading = false;
    } catch (error: any) {
      if (version !== this.listRequestVersion) return;
      this.handleError(error, 'Error al obtener las liquidaciones Borderoux');
      this.borderouxList = {
        content: [],
        totalElements: 0,
        totalPages: 0,
        first: true,
        last: true,
        pageable: { pageNumber: 0, pageSize: this.pageSize }
      };
      this.csvExportItems = [];
    } finally {
      if (version === this.listRequestVersion) this.loading = false;
    }
  }

  readonly loadExportItems = async (): Promise<Reserva[]> => {
    try {
      const data = await firstValueFrom(this.reservaBorderouxService.getAll(
        0,
        Math.max(1, this.borderouxList.totalElements),
        this.getPaginationFilters()
      ));
      return Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : [];
    } catch (error) {
      this.handleError(error, 'Error al obtener las liquidaciones para exportar');
      return [];
    }
  };

  private getPaginationFilters(): ReservaBorderouxFilters {
    return {
      ...this.filters,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection
    };
  }

  private loadOrganizations(): void {
    this.organizacionesService.getAll().subscribe({
      next: (data: any) => {
        const organizations: Organizacion[] = data?.content || data || [];
        this.escuelasList = this.esContribuyente
          ? organizations.filter(org => this.puedeRepresentar(org))
          : organizations;
      },
      error: () => {
        Swal.fire({
          text: 'Error al obtener las organizaciones',
          icon: 'error',
          confirmButtonColor: '#299cdb'
        });
      }
    });
  }

  private loadComplexes(): void {
    this.facilitiesService.getAll().subscribe({
      next: (data: any) => {
        this.complejosList = data?.content || data || [];
      },
      error: () => {
        Swal.fire({
          text: 'Error al obtener los complejos deportivos',
          icon: 'error',
          confirmButtonColor: '#299cdb'
        });
      }
    });
  }

  private loadCategorias(): void {
    this.categoriasService.getForBorderoux().subscribe({
      next: (data: any) => {
        const categorias: Categoria[] = data?.content || data || [];
        this.categoriasList = categorias.filter(categoria => categoria.activo !== false);
      },
      error: () => {
        this.categoriasList = [];
      }
    });
  }

  private porcentajeReserva(item: Reserva): string {
    const valores = (item.reservasBorderouxDtoList || [])
      .map(registro => registro.porcentajeAplicado)
      .filter((valor): valor is number => valor !== null && valor !== undefined)
      .map(valor => Number(valor));
    if (!valores.length) return '-';
    const unicos = Array.from(new Set(valores));
    return unicos.map(valor => `${valor}%`).join(' / ');
  }

  private puedeRepresentar(org: Organizacion): boolean {    const uuid = this.contribuyente?.uuid;
    if (!uuid) return false;
    if (org.representantesDto?.some(rep => rep.contribuyenteDto?.uuid === uuid)) {
      return true;
    }
    return (this.contribuyente?.organizacionesRepresentadas || [])
      .some(representada => representada.uuid === org.uuid);
  }

  private handleError(error: any, defaultMessage: string): void {
    Swal.fire({
      text: error?.message || defaultMessage,
      icon: 'error',
      confirmButtonColor: '#299cdb'
    });
  }
}
