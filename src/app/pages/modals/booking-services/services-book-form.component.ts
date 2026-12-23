import { CommonModule } from '@angular/common';
import { Component, OnInit, Optional } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { catchError, forkJoin, of } from 'rxjs';
import Swal from 'sweetalert2';
import { EstadoActual } from 'src/app/core/constants/Estados';
import { CampoDeportivo } from 'src/app/core/models/campoDeportivo.model';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { ReservaServicesBook, ReservaServicesEntryType } from 'src/app/core/models/reservaServices.model';
import { Tarifa } from 'src/app/core/models/tarifa.model';
import { ContribuyentesService } from 'src/app/core/services/api/contribuyentes.service';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { ReservaServicesService } from 'src/app/core/services/api/reserva-services.service';
import { SportsFieldsService } from 'src/app/core/services/api/sports-fields.service';
import { TarifaService } from 'src/app/core/services/api/tarifa.service';
import { AuthenticationService } from 'src/app/core/services/auth.service';
import { GlobalComponent } from 'src/app/global-component';

@Component({
  selector: 'app-services-book-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './services-book-form.component.html',
  styleUrls: ['./services-book-form.component.scss']
})
export class ServicesBookFormComponent implements OnInit {
  readonly classifierNames = GlobalComponent.CLASIFICADORES_RUAT.SERVICIOS;
  readonly entryTypes: ReservaServicesEntryType[] = ['MEMBRESIA', 'SESION'];
  complexes: ComplejoDeportivo[] = [];
  fields: CampoDeportivo[] = [];
  contributors: Contribuyente[] = [];
  filteredContributors: Contribuyente[] = [];
  tariffs: Tarifa[] = [];
  selectedComplexUuid = '';
  selectedFieldUuid = '';
  selectedContributorUuid = '';
  contributorSearch = '';
  tipoEntrada: ReservaServicesEntryType = 'MEMBRESIA';
  clienteNombre = '';
  tarifaUuid = '';
  fechaInicio = '';
  fechaFin = '';
  fechaSesion = '';
  isLoading = false;

  constructor(
    private readonly router: Router,
    @Optional() private readonly activeModal: NgbActiveModal | null,
    private readonly authService: AuthenticationService,
    private readonly facilitiesService: FacilitiesService,
    private readonly fieldsService: SportsFieldsService,
    private readonly contributorsService: ContribuyentesService,
    private readonly tarifaService: TarifaService,
    private readonly servicesService: ReservaServicesService,
    private readonly translate: TranslateService
  ) {}

  ngOnInit(): void {
    if (!this.authService.hasPermission('/reservations/services').includes('CREAR-LIBRO-DETALLE')) {
      void this.router.navigate(['/reservations/services']);
      return;
    }
    this.loadOptions();
  }

  get availableFields(): CampoDeportivo[] {
    return this.fields.filter(field => field.complejoDto?.uuid === this.selectedComplexUuid);
  }

  get availableTariffs(): Tarifa[] {
    const field = this.fields.find(item => item.uuid === this.selectedFieldUuid);
    const fieldTariffs = field?.tarifasDtoList || [];
    return [...this.tariffs, ...fieldTariffs]
      .filter((tariff, index, list) => !tariff.uuid || list.findIndex(item => item.uuid === tariff.uuid) === index)
      .filter(tariff => (tariff.campoDeportivoDto?.uuid === this.selectedFieldUuid || fieldTariffs.some(item => item.uuid === tariff.uuid))
        && tariff.activo !== false
        && tariff.clasificadorRuatDto?.activo !== false
        && (tariff.tipoCobro === 'mensualidad' || tariff.tipoCobro === 'por_sesion')
        && this.classifierNames.some(name => this.normalize(name) === this.normalize(tariff.clasificadorRuatDto?.nombre)));
  }

  complexChanged(): void {
    this.selectedFieldUuid = '';
    this.tarifaUuid = '';
  }

  fieldChanged(): void {
    this.tarifaUuid = '';
  }

  contributorChanged(): void {
    const contributor = this.contributors.find(item => item.uuid === this.selectedContributorUuid);
    this.clienteNombre = contributor
      ? String(contributor.nombreCompleto || `${contributor.nombre || ''} ${contributor.primerApellido || ''} ${contributor.segundoApellido || ''}`).replace(/\s+/g, ' ').trim()
      : '';
  }

  typeChanged(): void {
    this.tarifaUuid = this.availableTariffs.find(item =>
      this.tipoEntrada === 'MEMBRESIA' ? item.tipoCobro === 'mensualidad' : item.tipoCobro === 'por_sesion'
    )?.uuid || '';
  }

  tariffsForEntry(): Tarifa[] {
    return this.availableTariffs.filter(item =>
      this.tipoEntrada === 'MEMBRESIA' ? item.tipoCobro === 'mensualidad' : item.tipoCobro === 'por_sesion'
    );
  }

  async save(): Promise<void> {
    const validation = this.validate();
    if (validation) {
      await Swal.fire({ icon: 'warning', text: this.translate.instant(validation) });
      return;
    }
    this.isLoading = true;
    const payload: ReservaServicesBook = {
      campoUuid: this.selectedFieldUuid,
      contribuyenteUuid: this.selectedContributorUuid || undefined,
      clienteNombre: this.clienteNombre.trim(),
      tarifaUuid: this.tarifaUuid,
      tipoEntrada: this.tipoEntrada,
      fechaInicio: this.tipoEntrada === 'MEMBRESIA' ? this.fechaInicio : undefined,
      fechaFin: this.tipoEntrada === 'MEMBRESIA' ? this.fechaFin : undefined,
      fechaSesion: this.tipoEntrada === 'SESION' ? this.fechaSesion : undefined,
      cantidad: 1
    };
    this.servicesService.createBookEntry(payload).subscribe({
      next: () => {
        this.isLoading = false;
        void Swal.fire({ icon: 'success', text: this.translate.instant('Detalle registrado en el libro.') });
        if (this.activeModal) this.activeModal.close();
        else void this.router.navigate(['/reservations/services']);
      },
      error: error => {
        this.isLoading = false;
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible registrar el detalle.')
        });
      }
    });
  }

  cancel(): void { if (this.activeModal) this.activeModal.dismiss(); else void this.router.navigate(['/reservations/services']); }

  private validate(): string | undefined {
    if (!this.selectedComplexUuid) return 'Seleccione un complejo deportivo.';
    if (!this.selectedFieldUuid) return 'Seleccione un campo deportivo.';
    if (!this.tarifaUuid || !this.tariffsForEntry().some(item => item.uuid === this.tarifaUuid)) return 'Seleccione una tarifa válida para el campo.';
    if (!this.clienteNombre.trim()) return 'Ingrese o seleccione el nombre del cliente.';
    if (this.tipoEntrada === 'MEMBRESIA' && (!this.fechaInicio || !this.fechaFin || this.fechaInicio > this.fechaFin)) return 'Ingrese un rango válido para la membresía.';
    if (this.tipoEntrada === 'SESION' && !this.fechaSesion) return 'Ingrese la fecha de la sesión.';
    return undefined;
  }

  private loadOptions(): void {
    this.isLoading = true;
    forkJoin({
      complexes: this.facilitiesService.getAll().pipe(catchError(() => this.facilitiesService.getPublicWithSportsFields())),
      fields: this.fieldsService.getAll().pipe(catchError(() => of([] as CampoDeportivo[]))),
      contributors: this.contributorsService.getAll(),
      tariffs: this.tarifaService.getAll().pipe(catchError(() => of([] as Tarifa[])))
    }).subscribe({
      next: result => {
        const complexes = this.asArray<ComplejoDeportivo>(result.complexes).filter(item => !item.estadoActual || this.normalize(item.estadoActual) === EstadoActual.ACTIVO);
        const nestedFields = complexes.flatMap(complex => (complex.camposDeportivosDtoList || []).map(field => ({ ...field, complejoDto: field.complejoDto || complex })));
        const allFields = [...nestedFields, ...this.asArray<CampoDeportivo>(result.fields)];
        const byUuid = new Map<string, CampoDeportivo>();
        allFields.forEach(field => { if (field?.uuid) byUuid.set(field.uuid, field); });
        this.tariffs = this.asArray<Tarifa>(result.tariffs);
        this.fields = Array.from(byUuid.values()).filter(field =>
          this.normalize(field.estadoActual || EstadoActual.ACTIVO) === EstadoActual.ACTIVO && this.fieldHasServiceTariff(field));
        this.complexes = complexes.filter(complex => this.fields.some(field => field.complejoDto?.uuid === complex.uuid));
        this.contributors = this.asArray<Contribuyente>(result.contributors);
        this.filteredContributors = [...this.contributors];
        this.isLoading = false;
      },
      error: error => {
        this.isLoading = false;
        void Swal.fire({
          icon: 'error',
          text: this.translate.instant(error?.message || 'No fue posible cargar los datos del libro.')
        });
      }
    });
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

  private normalize(value?: string): string { return String(value || '').trim().toUpperCase(); }

  searchContributors(term: string): void {
    const normalized = this.normalizeSearch(term);
    if (normalized !== this.normalizeSearch(this.contributorName(this.selectedContributorUuid))) this.selectedContributorUuid = '';
    this.filteredContributors = !normalized ? [...this.contributors] : this.contributors.filter(item =>
      this.normalizeSearch([item.nombreCompleto, item.nombre, item.primerApellido, item.segundoApellido, item.numeroDocumento, item.email].filter(Boolean).join(' ')).includes(normalized));
  }

  selectContributor(contributor: Contribuyente): void {
    this.selectedContributorUuid = contributor.uuid || '';
    this.contributorSearch = this.contributorName(this.selectedContributorUuid);
    this.clienteNombre = this.contributorSearch;
    this.filteredContributors = [];
  }

  private contributorName(uuid: string): string {
    const item = this.contributors.find(contributor => contributor.uuid === uuid);
    return item ? String(item.nombreCompleto || `${item.nombre || ''} ${item.primerApellido || ''} ${item.segundoApellido || ''}`).replace(/\s+/g, ' ').trim() : '';
  }

  private normalizeSearch(value?: string): string {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  private fieldHasServiceTariff(field: CampoDeportivo): boolean {
    const candidates = [...(field.tarifasDtoList || []), ...this.tariffs.filter(item => item.campoDeportivoDto?.uuid === field.uuid)];
    return candidates.some(tariff => tariff.activo !== false && tariff.clasificadorRuatDto?.activo !== false
      && (tariff.tipoCobro === 'mensualidad' || tariff.tipoCobro === 'por_sesion')
      && this.classifierNames.some(name => this.normalize(name) === this.normalize(tariff.clasificadorRuatDto?.nombre)));
  }
}
