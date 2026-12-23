import { GlobalComponent } from 'src/app/global-component';
import { Component, Input, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { firstValueFrom } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { ReservaBorderouxService } from 'src/app/core/services/api/reserva-borderoux.service';
import { OrganizacionService } from 'src/app/core/services/api/organizacion.service';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { SportsFieldsService } from 'src/app/core/services/api/sports-fields.service';
import { CategoriasService } from 'src/app/core/services/api/categorias.service';
import { RuatRequestsService } from 'src/app/core/services/ruatRequest.service';
import { ClaveConfiguracion } from 'src/app/core/constants/Configurations';
import { Organizacion } from 'src/app/core/models/organizacion.model';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { CampoDeportivo } from 'src/app/core/models/campoDeportivo.model';
import { Tarifa } from 'src/app/core/models/tarifa.model';
import { Categoria } from 'src/app/core/models/categoria.model';
import { ClasificadorRuat } from 'src/app/core/models/clasificadorRuat.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { ReservaBorderoux } from 'src/app/core/models/reservaBorderoux.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { EstadoReserva, EstadoValidacion } from 'src/app/core/constants/Estados';
import { TicketComponent } from 'src/app/pages/modules/reports/ticket/ticket.component';

type TalonarioField = 'precioBoleta' | 'numeroInicial' | 'numeroFinal' | 'cantidadVendidaManual' | 'cantidadAnuladas';

@Component({
  selector: 'app-borderoux-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './borderoux-form.component.html',
  styleUrls: ['./borderoux-form.component.scss']
})
export class BorderouxFormComponent implements OnInit {
  @Input() row?: Reserva;
  @Input() accion = 'show';
  @Input() selectedRows: Reserva[] = [];
  @Input() canActivate: string[] = [];
  @Input() escuelasList: Organizacion[] = [];
  @Input() complejosList: ComplejoDeportivo[] = [];
  @Input() categoriasList: Categoria[] = [];
  @Input() presets: { etiqueta: string; tipoOrganizacion?: string; porcentaje: number }[] = [];
  @Input() contribuyente?: Contribuyente;

  isLoading = false;
  isLoadingCatalogs = false;
  isLoadingLateFields = false;
  lateFieldsLoadFailed = false;
  porcentajeTouched = false;
  mostrarCamposOpcionalesTalonario = false;
  organizacionUuid = '';
  responsableUuid = '';
  lateComplexUuid = '';
  lateTariffUuid = '';
  intervalStartDate = '';
  intervalEndDate = '';
  lateFields: CampoDeportivo[] = [];
  porcentaje: number | null = null;
  observaciones = '';
  actividades: any[] = [];
  private clasificadorBorderoux?: ClasificadorRuat;

  constructor(
    @Optional() public activeModal: NgbActiveModal | null,
    private modalService: NgbModal,
    private authService: AuthenticationService,
    private reservaBorderouxService: ReservaBorderouxService,
    private ruatService: RuatRequestsService,
    private organizacionesService: OrganizacionService,
    private facilitiesService: FacilitiesService,
    private sportsFieldsService: SportsFieldsService,
    private categoriasService: CategoriasService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    if (this.row) {
      this.cargarDesdeReserva();
      return;
    }

    this.observaciones = this.esPuntualResagada
      ? GlobalComponent.OBSERVACIONES_DEFAULTS.PUNTUALES_RESAGADAS
      : GlobalComponent.OBSERVACIONES_DEFAULTS.BORDEROUX;

    if (this.esPagina) {
      this.isLoadingCatalogs = true;
      this.canActivate = this.esPuntualResagada
        ? this.authService.hasPermission('/reservations/one-time')
        : this.authService.hasPermission('/reservations/borderoux');
      if (!this.canActivate.includes(this.esPuntualResagada ? 'CREAR-RESAGADO' : 'CREAR')) {
        void Swal.fire({
          title: 'Funcionalidad deshabilitada',
          text: this.esPuntualResagada
            ? 'El registro de puntuales rezagadas no está habilitado para su usuario.'
            : 'El registro de liquidaciones Borderoux no está habilitado para su usuario.',
          icon: 'warning',
          confirmButtonColor: '#299cdb'
        }).then(() => this.cancel());
        return;
      }
      if (this.esContribuyente) {
        this.contribuyente = this.authService.currentUser();
      }
      this.loadPresets();
      void this.loadCatalogs();
    }

    this.actividades = [this.nuevaActividad()];
    if (this.esContribuyente) {
      this.responsableUuid = this.contribuyente?.uuid || '';
    }
    if (!this.esPagina && this.escuelasList.length === 1) {
      this.onOrganizacionChange(this.escuelasList[0].uuid || '');
    }
  }

  get esContribuyente(): boolean {
    return this.authService.getUserRole() === 'Contribuyente';
  }

  get esPuntualResagada(): boolean {
    return this.route.snapshot.data['operationType'] === 'puntual_resagada';
  }

  get soloLectura(): boolean {
    return !!this.row;
  }

  get esPagina(): boolean {
    return !this.activeModal;
  }

  get organizacionSeleccionada(): Organizacion | undefined {
    return this.escuelasList.find(org => org.uuid === this.organizacionUuid);
  }

  get responsableNombre(): string {
    if (this.soloLectura) {
      const contribuyente = this.row?.contribuyenteDto;
      return String(contribuyente?.nombreCompleto || contribuyente?.nombre || '-');
    }
    const responsable = this.representantesDisponibles.find(rep => rep.uuid === this.responsableUuid);
    return String(responsable?.nombreCompleto || '');
  }

  get representantesDisponibles(): Contribuyente[] {
    const org = this.organizacionSeleccionada;
    const reps = (org?.representantesDto || [])
      .map(rep => rep.contribuyenteDto)
      .filter((rep): rep is Contribuyente => !!rep && !!rep.uuid);
    if (this.esContribuyente && this.contribuyente?.uuid
        && !reps.some(rep => rep.uuid === this.contribuyente?.uuid)) {
      reps.unshift(this.contribuyente);
    }
    return reps;
  }

  get responsableSeleccionado(): Contribuyente | undefined {
    return this.representantesDisponibles.find(rep => rep.uuid === this.responsableUuid);
  }

  get complexTariffOptions(): Tarifa[] {
    const options = new Map<string, Tarifa>();

    for (const field of this.lateFields) {
      for (const tariff of field.tarifasDtoList || []) {
        if (!tariff.uuid || !GlobalComponent.CLASIFICADORES_RUAT.PUNTUALES.includes(String(tariff.clasificadorRuatDto?.nombre || '').trim().toUpperCase())) continue;
        options.set(tariff.uuid, tariff);
      }
    }

    return Array.from(options.values());
  }

  get selectedLateTariff(): Tarifa | undefined {
    return this.complexTariffOptions.find(tariff => tariff.uuid === this.lateTariffUuid);
  }

  get lateIsPerPerson(): boolean {
    return (this.selectedLateTariff || this.row?.tarifaDto)?.tipoCobro?.toLowerCase() === 'por_persona';
  }

  get lateUnit(): string { const tipo = (this.selectedLateTariff || this.row?.tarifaDto)?.tipoCobro?.toLowerCase(); return tipo === 'por_persona' ? 'persona' : tipo === 'por_evento' ? 'evento' : 'hora'; }
  get lateQuantity(): string { return this.lateUnit === 'persona' ? 'personas' : this.lateUnit === 'evento' ? 'eventos' : 'horas'; }

  get porcentajesDisponibles(): { etiqueta: string; tipoOrganizacion?: string; porcentaje: number }[] {
    if (!this.esContribuyente) return this.presets;
    const tipo = this.organizacionSeleccionada?.tipoOrganizacion;
    return this.presets.filter(preset => !preset.tipoOrganizacion || preset.tipoOrganizacion === tipo);
  }

  onOrganizacionChange(uuid: string): void {
    this.organizacionUuid = uuid;
    const org = this.organizacionSeleccionada;

    if (this.esContribuyente) {
      this.responsableUuid = this.contribuyente?.uuid || '';
    } else {
      this.responsableUuid = this.representantesDisponibles[0]?.uuid || '';
    }

    if (org && (this.porcentaje === null || this.porcentaje === undefined)) {
      const preset = this.presets.find(item =>
        !!item.tipoOrganizacion && item.tipoOrganizacion === org.tipoOrganizacion);
      if (preset) {
        this.porcentaje = Number(preset.porcentaje);
      }
    }
  }

  seleccionarPorcentaje(preset: { etiqueta: string; tipoOrganizacion?: string; porcentaje: number }): void {
    if (this.soloLectura) return;
    this.porcentaje = this.redondear(Number(preset.porcentaje));
    this.porcentajeTouched = true;
  }

  onPorcentajeBlur(): void {
    if (this.porcentaje !== null && Number.isFinite(Number(this.porcentaje))) {
      this.porcentaje = this.redondear(Number(this.porcentaje));
    }
    this.porcentajeTouched = true;
  }

  onLateComplexChange(uuid: string): void {
    this.lateComplexUuid = uuid;
    this.lateTariffUuid = '';
    this.isLoadingLateFields = false;
    this.lateFieldsLoadFailed = false;
    const complex = this.complejosList.find(item => item.uuid === uuid);

    this.actividades.forEach(activity => {
      activity.complejoUuid = uuid;
      activity.complejoNombre = complex?.nombre;
      activity.campoUuid = '';
      activity.campoNombre = undefined;
      activity.talonarios.forEach((ticket: any) => ticket.precioBoleta = null);
    });
    void this.loadLateFields(uuid);
  }

  private async loadLateFields(uuid: string): Promise<void> {
    const complex = this.complejosList.find(item => item.uuid === uuid);
    this.lateFields = complex?.camposDeportivosDtoList || [];
    if (!uuid || this.complexTariffOptions.length) return;

    this.isLoadingLateFields = true;
    try {
      const fields = await firstValueFrom(this.sportsFieldsService.getByFacility({ uuid }));
      if (this.lateComplexUuid === uuid) {
        this.lateFields = fields || [];
      }
    } catch (error: any) {
      if (this.lateComplexUuid === uuid) {
        this.lateFieldsLoadFailed = true;
        this.showLoadError(error, 'No se pudieron cargar los campos y sus tarifas para el complejo seleccionado.');
      }
    } finally {
      if (this.lateComplexUuid === uuid) {
        this.isLoadingLateFields = false;
      }
    }
  }

  onLateTariffChange(uuid: string): void {
    this.lateTariffUuid = uuid;
    const price = this.selectedLateTariff?.precioBase;
    this.actividades.forEach(activity => {
      activity.complejoUuid = this.lateComplexUuid;
      activity.complejoNombre = this.complejosList.find(item => item.uuid === this.lateComplexUuid)?.nombre;
      activity.talonarios.forEach((ticket: any) => {
        ticket.precioBoleta = price === undefined ? null : this.redondear(Number(price));
      });
    });
  }

  nuevaActividad(): any {
    const complex = this.complejosList.find(item => item.uuid === this.lateComplexUuid);
    const tariff = this.selectedLateTariff;
    return {
      fechaActividad: '',
      complejoUuid: this.esPuntualResagada ? this.lateComplexUuid : '',
      complejoNombre: this.esPuntualResagada ? complex?.nombre : undefined,
      campoUuid: '',
      mostrarSelectorCampo: false,
      categoriaUuid: '',
      talonarios: [{
        ...this.nuevoTalonario(),
        precioBoleta: this.esPuntualResagada && tariff
          ? this.redondear(Number(tariff.precioBase))
          : null
      }]
    };
  }

  nuevoTalonario(): any {
    return {
      serieTalonario: '',
      precioBoleta: null,
      numeroInicial: null,
      numeroFinal: null,
      cantidadVendidaManual: null,
      cantidadAnuladas: 0
    };
  }

  agregarActividad(): void {
    if (this.soloLectura) return;
    this.actividades.push(this.nuevaActividad());
  }

  quitarActividad(index: number): void {
    if (this.soloLectura) return;
    this.actividades.splice(index, 1);
    if (!this.actividades.length && !this.esPuntualResagada) {
      this.actividades.push(this.nuevaActividad());
    }
  }

  async generarDiasDelIntervalo(): Promise<void> {
    const startDate = this.parseLocalDate(this.intervalStartDate);
    const endDate = this.parseLocalDate(this.intervalEndDate);
    if (!startDate || !endDate || startDate > endDate) {
      await Swal.fire({
        title: 'Revise el intervalo',
        text: 'Seleccione fechas válidas y asegúrese de que la fecha inicial no sea posterior a la final.',
        icon: 'warning',
        confirmButtonColor: '#299cdb'
      });
      return;
    }

    const numberOfDays = Math.floor(
      (Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())
        - Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()))
        / 86_400_000
    ) + 1;
    if (numberOfDays > 366) {
      await Swal.fire({
        title: 'Intervalo demasiado extenso',
        text: 'Genere como máximo 366 días por registro.',
        icon: 'warning',
        confirmButtonColor: '#299cdb'
      });
      return;
    }

    const hasExistingEntries = this.actividades.some(activity =>
      !!activity.fechaActividad || activity.talonarios.some((ticket: any) =>
        ticket.cantidadVendidaManual !== null && ticket.cantidadVendidaManual !== undefined
      )
    );
    if (hasExistingEntries) {
      const confirmation = await Swal.fire({
        title: '¿Reemplazar los días actuales?',
        text: 'Se reemplazarán las fechas y horas ingresadas por los días del intervalo.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Reemplazar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#299cdb'
      });
      if (!confirmation.isConfirmed) return;
    }

    const activities: any[] = [];
    const currentDate = new Date(startDate);
    for (let day = 0; day < numberOfDays; day++) {
      const activity = this.nuevaActividad();
      activity.fechaActividad = this.formatLocalDate(currentDate);
      activities.push(activity);
      currentDate.setDate(currentDate.getDate() + 1);
    }
    this.actividades = activities;
  }

  getTariffOptionLabel(tariff: Tarifa): string {
    const fieldNames = this.lateFields
      .filter(field => field.tarifasDtoList?.some(item => item.uuid === tariff.uuid))
      .map(field => field.nombre)
      .join(', ');
    const unit = tariff.tipoCobro?.toLowerCase() === 'por_persona' ? 'persona' : tariff.tipoCobro?.toLowerCase() === 'por_evento' ? 'evento' : 'hora';
    const description = tariff.descripcion?.trim() || `Tarifa por ${unit}`;
    const status = tariff.activo ? '' : ' · Inactiva';
    return `${fieldNames} · ${description} · ${this.formatearMonto(tariff.precioBase)} Bs./${unit}${status}`;
  }

  camposDisponibles(actividad: any): CampoDeportivo[] {
    if (this.esPuntualResagada && actividad.complejoUuid === this.lateComplexUuid) {
      return this.lateFields.length
        ? this.lateFields
        : this.complejosList.find(complejo => complejo.uuid === actividad.complejoUuid)
            ?.camposDeportivosDtoList || [];
    }
    return this.complejosList.find(complejo => complejo.uuid === actividad.complejoUuid)
      ?.camposDeportivosDtoList || [];
  }

  onComplejoChange(actividad: any, complejoUuid: string): void {
    actividad.complejoUuid = complejoUuid;
    actividad.complejoNombre = this.complejosList.find(complejo => complejo.uuid === complejoUuid)?.nombre;
    actividad.campoUuid = '';
    actividad.campoNombre = undefined;
  }

  private parseLocalDate(value: string): Date | undefined {
    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) return undefined;
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return undefined;
    }
    return date;
  }

  private formatLocalDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  agregarTalonario(actividad: any): void {
    if (this.soloLectura) return;
    actividad.talonarios.push(this.nuevoTalonario());
  }

  quitarTalonario(actividad: any, index: number): void {
    if (this.soloLectura) return;
    actividad.talonarios.splice(index, 1);
    if (!actividad.talonarios.length) {
      actividad.talonarios.push(this.nuevoTalonario());
    }
  }

  cantidad(talonario: any): number {
    if (!this.tieneRangoCompleto(talonario)) {
      return this.cantidadVendida(talonario) + (Number(talonario.cantidadAnuladas) || 0);
    }
    const inicial = Number(talonario.numeroInicial);
    const final = Number(talonario.numeroFinal);
    if (!Number.isFinite(inicial) || !Number.isFinite(final) || final < inicial) {
      return 0;
    }
    return final - inicial + 1;
  }

  tieneRangoCompleto(talonario: any): boolean {
    return talonario.numeroInicial !== null && talonario.numeroInicial !== undefined &&
      talonario.numeroFinal !== null && talonario.numeroFinal !== undefined &&
      Number.isFinite(Number(talonario.numeroInicial)) && Number.isFinite(Number(talonario.numeroFinal));
  }

  requiereCantidadVendidaManual(talonario: any): boolean {
    return !this.tieneRangoCompleto(talonario);
  }

  cantidadVendida(talonario: any): number {
    if (!this.tieneRangoCompleto(talonario)) {
      const manual = Number(talonario.cantidadVendidaManual);
      return Number.isInteger(manual) && manual >= 0 ? manual : 0;
    }
    const anuladas = Number(talonario.cantidadAnuladas);
    if (!Number.isInteger(anuladas) || anuladas < 0) return 0;
    return Math.max(0, this.cantidad(talonario) - anuladas);
  }

  totalBoletas(talonario: any): number {
    const precio = Number(talonario.precioBoleta);
    if (!Number.isFinite(precio) || precio < 0) return 0;
    return this.redondear(this.redondear(precio) * this.cantidadVendida(talonario));
  }

  montoBorderoux(talonario: any): number {
    if (this.esPuntualResagada) return this.totalBoletas(talonario);
    const porcentaje = this.porcentaje === null ? NaN : this.redondear(Number(this.porcentaje));
    if (!Number.isFinite(porcentaje) || porcentaje <= 0) return 0;
    return this.redondear(this.totalBoletas(talonario) * porcentaje / 100);
  }

  subtotalActividad(actividad: any): number {
    return this.redondear(
      actividad.talonarios.reduce((total: number, talonario: any) => total + this.montoBorderoux(talonario), 0)
    );
  }

  get totalBoletasLiquidacion(): number {
    return this.redondear(
      this.actividades.reduce((total, actividad) =>
        total + actividad.talonarios.reduce((suma: number, talonario: any) =>
          suma + this.totalBoletas(talonario), 0), 0)
    );
  }

  get totalLiquidacion(): number {
    return this.redondear(
      this.actividades.reduce((total, actividad) => total + this.subtotalActividad(actividad), 0)
    );
  }

  get cantidadVendidaLiquidacion(): number {
    return this.actividades.reduce((total, actividad) =>
      total + actividad.talonarios.reduce((suma: number, talonario: any) =>
        suma + this.cantidadVendida(talonario), 0), 0);
  }

  get puedeGuardar(): boolean {
    return !this.soloLectura && this.validationErrors.length === 0;
  }

  get porcentajeError(): string | null {
    const porcentaje = Number(this.porcentaje);
    if (!Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      return 'Ingrese un porcentaje mayor a 0 y menor o igual a 100.';
    }
    if (this.esContribuyente &&
        !this.porcentajesDisponibles.some(item => Number(item.porcentaje) === porcentaje)) {
      return 'Seleccione uno de los porcentajes habilitados para esta organización.';
    }
    return null;
  }

  get validationErrors(): string[] {
    const errors: string[] = [];
    if (!this.organizacionUuid) {
      errors.push('Seleccione la organización de la liquidación.');
    }
    if (!this.responsableUuid && this.organizacionUuid && !this.representantesDisponibles.length) {
      errors.push('La organización seleccionada no tiene representantes registrados. Registre uno antes de continuar.');
    } else if (!this.responsableUuid) {
      errors.push('Seleccione el contribuyente responsable.');
    }
    if (!this.esPuntualResagada) {
      const porcentaje = Number(this.porcentaje);
      if (!Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
        errors.push('Ingrese un porcentaje Borderoux mayor a 0 y menor o igual a 100.');
      } else if (this.esContribuyente &&
          !this.porcentajesDisponibles.some(item => Number(item.porcentaje) === porcentaje)) {
        errors.push('Seleccione un porcentaje Borderoux habilitado para la organización.');
      }
    }
    if (!this.actividades.length) {
      errors.push('Agregue al menos una actividad.');
    }

    this.actividades.forEach((actividad, activityIndex) => {
      const activityNumber = activityIndex + 1;
      if (!actividad.fechaActividad) {
        errors.push(`Actividad ${activityNumber}: ingrese la fecha.`);
      }
      if (!actividad.complejoUuid) {
        errors.push(`Actividad ${activityNumber}: seleccione el complejo deportivo.`);
      }
      if (!actividad.talonarios.length) {
        errors.push(this.esPuntualResagada
          ? `Día ${activityNumber}: agregue al menos un detalle de ${this.lateQuantity}.`
          : `Actividad ${activityNumber}: agregue al menos un talonario.`);
      }
      actividad.talonarios.forEach((talonario: any, ticketIndex: number) => {
        const ticketNumber = ticketIndex + 1;
        const ticketErrors = this.getTalonarioErrors(talonario);
        ticketErrors.forEach(error =>
          errors.push(`Actividad ${activityNumber}, talonario ${ticketNumber}: ${error}`)
        );
      });
    });

    const observacionesGenerales = this.observaciones.trim();
    if (!observacionesGenerales) {
      errors.push('Ingrese las observaciones generales de la liquidación.');
    } else if (observacionesGenerales.length < 10) {
      errors.push('Las observaciones deben tener al menos 10 caracteres.');
    } else if (observacionesGenerales.length > 500) {
      errors.push('Las observaciones no pueden superar 500 caracteres.');
    }

    if (!errors.length && !(this.totalLiquidacion > 0)) {
      errors.push('El monto total a liquidar debe ser mayor a cero.');
    }
    return errors;
  }

  getTalonarioFieldError(talonario: any, field: TalonarioField): string | null {
    switch (field) {
      case 'precioBoleta': {
        const precio = Number(talonario.precioBoleta);
        if (talonario.precioBoleta === null || talonario.precioBoleta === undefined || !Number.isFinite(precio)) {
          return this.esPuntualResagada ? `Ingrese el precio por ${this.lateUnit}.` : 'Ingrese el precio por boleta.';
        }
        return precio < 0 || (this.esPuntualResagada && precio === 0)
          ? (this.esPuntualResagada ? `El precio por ${this.lateUnit} debe ser mayor a cero.` : 'El precio no puede ser negativo.')
          : null;
      }
      case 'numeroInicial': {
        const inicial = Number(talonario.numeroInicial);
        if (talonario.numeroInicial === null || talonario.numeroInicial === undefined) {
          return talonario.numeroFinal !== null && talonario.numeroFinal !== undefined
            ? 'Ingrese también el número inicial o deje ambos números vacíos.'
            : null;
        }
        if (!Number.isFinite(inicial)) return 'Use un número inicial válido.';
        return !Number.isInteger(inicial) || inicial < 0
          ? 'Use un número entero igual o mayor a cero.'
          : null;
      }
      case 'numeroFinal': {
        const final = Number(talonario.numeroFinal);
        if (talonario.numeroFinal === null || talonario.numeroFinal === undefined) {
          return talonario.numeroInicial !== null && talonario.numeroInicial !== undefined
            ? 'Ingrese también el número final o deje ambos números vacíos.'
            : null;
        }
        if (!Number.isFinite(final)) return 'Use un número final válido.';
        if (!Number.isInteger(final) || final < 0) {
          return 'Use un número entero igual o mayor a cero.';
        }
        const inicial = Number(talonario.numeroInicial);
        return Number.isInteger(inicial) && final < inicial
          ? 'El número final no puede ser menor que el inicial.'
          : null;
      }
      case 'cantidadVendidaManual': {
        if (!this.requiereCantidadVendidaManual(talonario)) return null;
        const vendidas = Number(talonario.cantidadVendidaManual);
        if (talonario.cantidadVendidaManual === null || talonario.cantidadVendidaManual === undefined ||
            !Number.isFinite(vendidas)) {
          return this.esPuntualResagada ? `Ingrese el total de ${this.lateQuantity}.` : 'Ingrese la cantidad de boletas vendidas.';
        }
        return !Number.isInteger(vendidas) || vendidas < (this.esPuntualResagada ? 1 : 0)
          ? (this.esPuntualResagada ? `Use un total entero de ${this.lateQuantity} mayor a cero.` : 'Use una cantidad entera igual o mayor a cero.')
          : null;
      }
      case 'cantidadAnuladas': {
        const anuladas = Number(talonario.cantidadAnuladas);
        if (talonario.cantidadAnuladas === null || talonario.cantidadAnuladas === undefined ||
            !Number.isFinite(anuladas)) {
          return 'Ingrese la cantidad de boletas anuladas.';
        }
        if (!Number.isInteger(anuladas) || anuladas < 0) {
          return 'Use un número entero igual o mayor a cero.';
        }
        return this.tieneRangoCompleto(talonario) && anuladas > this.cantidad(talonario)
          ? 'No puede superar la cantidad de boletas del rango.'
          : null;
      }
    }
  }

  private getTalonarioErrors(talonario: any): string[] {
    return (['precioBoleta', 'numeroInicial', 'numeroFinal', 'cantidadVendidaManual', 'cantidadAnuladas'] as const)
      .map(field => this.getTalonarioFieldError(talonario, field))
      .filter((error): error is string => error !== null);
  }

  async guardar(): Promise<void> {
    if (this.soloLectura || this.isLoading) return;

    const errors = this.validationErrors;
    if (errors.length) {
      Swal.fire({
        title: 'Revise la liquidación',
        text: errors.join('\n'),
        icon: 'warning',
        confirmButtonColor: '#299cdb'
      });
      return;
    }

    this.isLoading = true;
    try {
      const clasificador = this.esPuntualResagada ? this.selectedLateTariff?.clasificadorRuatDto : await this.obtenerClasificadorBorderoux();
      if (!clasificador?.uuid || !clasificador.codigo || !clasificador.tipoArancel) {
        throw new Error('La tarifa seleccionada no tiene un clasificador RUAT valido.');
      }
      // Primero se emite la tasa en RUAT; sólo con la tasa confirmada se
      // registra la liquidación y sus actividades.
      const numeroTasa = await this.createTasaInRuat(clasificador);
      const reserva = await this.saveReserva(
        this.construirPayload(numeroTasa, clasificador.uuid)
      );
      this.clearIssuedTasa();

      this.isLoading = false;
      await Swal.fire({
        title: this.esPuntualResagada
          ? 'Puntuales rezagadas registradas'
          : 'Liquidación Borderoux registrada',
        html: `Número de reserva: <strong>${reserva?.numeroReserva || ''}</strong><br>
               Monto a liquidar: <strong>${this.formatearMonto(this.totalLiquidacion)} Bs.</strong>`,
        icon: 'success',
        confirmButtonText: this.canActivate.includes('GENERAR TICKET')
          ? 'Ver boleta' : 'Continuar',
        confirmButtonColor: '#299cdb'
      });
      if (this.canActivate.includes('GENERAR TICKET')) {
        const ticketModal = this.modalService.open(TicketComponent, {
          size: 'lg', windowClass: 'ticket-modal', backdrop: 'static'
        });
        ticketModal.componentInstance.bookingType = 'borderoux';
        ticketModal.componentInstance.reservationData = reserva;
        ticketModal.componentInstance.showAsModal = true;
        ticketModal.componentInstance.autoLoad = true;
        void ticketModal.result.then(
          () => this.finishAfterRegistration(reserva),
          () => this.finishAfterRegistration(reserva)
        );
      } else {
        this.finishAfterRegistration(reserva);
      }
    } catch (error: any) {
      this.isLoading = false;
      Swal.fire({
        title: 'No se pudo registrar la liquidación',
        text: error?.message || (this.esPuntualResagada
          ? 'Error al registrar las reservas puntuales rezagadas'
          : 'Error al registrar la liquidación Borderoux'),
        icon: 'error',
        confirmButtonColor: '#299cdb'
      });
    }
  }

  private finishAfterRegistration(reserva: Reserva): void {
    if (this.activeModal) this.activeModal.close(reserva);
    else void this.router.navigate(
      this.esPuntualResagada ? ['/reservations/one-time'] : ['/reservations/borderoux'],
      this.esPuntualResagada ? { queryParams: { view: 'puntual_resagada' } } : undefined
    );
  }

  formatearMonto(valor: number | null | undefined): string {
    return new Intl.NumberFormat('es-BO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(Number(valor) || 0);
  }

  cancel(): void {
    if (this.isLoading) return;
    if (this.activeModal) {
      this.activeModal.dismiss();
    } else {
      void this.router.navigate(this.esPuntualResagada
        ? ['/reservations/one-time']
        : ['/reservations/borderoux']);
    }
  }

  private async loadCatalogs(): Promise<void> {
    try {
      const [organizationsData, complexesData] = await Promise.all([
        firstValueFrom(this.organizacionesService.getAll()),
        firstValueFrom(this.facilitiesService.getAll())
      ]);
      const organizations: Organizacion[] = organizationsData || [];
      this.escuelasList = this.esContribuyente
        ? organizations.filter(organization => this.puedeRepresentar(organization))
        : organizations;
      this.complejosList = complexesData || [];
    } catch (error: any) {
      this.showLoadError(error, 'No se pudieron cargar las organizaciones y complejos deportivos.');
    }

    {
      try {
        const categories = await firstValueFrom(this.categoriasService.getForBorderoux());
        this.categoriasList = categories.filter(categoria => categoria.activo !== false);
      } catch (error: any) {
        this.showLoadError(error, 'No se pudieron cargar las categorías deportivas.');
      }
    }
    this.isLoadingCatalogs = false;

    if (this.escuelasList.length === 1) {
      this.onOrganizacionChange(this.escuelasList[0].uuid || '');
    }
  }

  private loadPresets(): void {
    const raw = this.authService.getAllConfigs()?.[ClaveConfiguracion.BORDEROUX_PORCENTAJES]?.valorJson as unknown;
    if (!raw) return;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(parsed)) return;
      this.presets = parsed
        .filter(item => item && item.porcentaje !== null && item.porcentaje !== undefined)
        .map(item => ({
          etiqueta: String(item.etiqueta || 'Porcentaje'),
          tipoOrganizacion: item.tipoOrganizacion,
          porcentaje: this.redondear(Number(item.porcentaje))
        }));
    } catch {
      this.presets = [];
    }
  }

  private puedeRepresentar(organizacion: Organizacion): boolean {
    const uuid = this.contribuyente?.uuid;
    if (!uuid) return false;
    if (organizacion.representantesDto?.some(rep => rep.contribuyenteDto?.uuid === uuid)) {
      return true;
    }
    return (this.contribuyente?.organizacionesRepresentadas || [])
      .some(representada => representada.uuid === organizacion.uuid);
  }

  private showLoadError(error: any, defaultMessage: string): void {
    void Swal.fire({
      title: 'No se pudieron cargar los datos del formulario',
      text: error?.error?.message || error?.message || defaultMessage,
      icon: 'error',
      confirmButtonColor: '#299cdb'
    });
  }

  private construirPayload(numeroTasa: string, clasificadorRuatId?: string): Partial<Reserva> {
    const organizacion = this.organizacionSeleccionada;
    const responsable = this.responsableSeleccionado;
    if (!organizacion?.uuid || !responsable?.uuid) {
      throw new Error('Seleccione una organización y un contribuyente responsable.');
    }

    return {
      estadoValidacion: EstadoValidacion.APROBADA,
      estadoReserva: EstadoReserva.PENDIENTE,
      tipoReserva: this.esPuntualResagada ? 'puntual_resagada' : 'borderoux',
      fechaReserva: new Date(),
      cancelacionAutomatica: false,
      esReservaGratuita: false,
      numeroTasa,
      clasificadorRuatId: clasificadorRuatId || '',
      montoTotal: this.totalLiquidacion,
      observaciones: this.obtenerObservaciones(),
      organizacionDto: organizacion,
      contribuyenteDto: responsable,
      reservasBorderouxDtoList: this.actividades.map(actividad => {
        const campoDeportivoDto = this.obtenerCampoDeportivoSeleccionado(actividad);
        return {
          fechaActividad: actividad.fechaActividad,
          porcentajeAplicado: this.esPuntualResagada
            ? 100
            : this.redondear(Number(this.porcentaje)),
          subtotal: this.subtotalActividad(actividad),
          categoriaDeportivaDto: actividad.categoriaUuid ? { uuid: actividad.categoriaUuid } : null,
          complejoDto: { uuid: actividad.complejoUuid },
          ...(campoDeportivoDto ? { campoDeportivoDto } : {}),
          talonariosDtoList: actividad.talonarios.map((talonario: any) => ({
            precioBoleta: this.redondear(Number(talonario.precioBoleta)),
            ...(this.tieneRangoCompleto(talonario) ? {
              numeroInicial: Number(talonario.numeroInicial),
              numeroFinal: Number(talonario.numeroFinal)
            } : {}),
            serieTalonario: talonario.serieTalonario?.trim() || null,
            cantidad: this.cantidad(talonario),
            cantidadAnuladas: Number(talonario.cantidadAnuladas),
            cantidadVendida: this.cantidadVendida(talonario),
            totalBoletas: this.totalBoletas(talonario),
            montoBorderoux: this.montoBorderoux(talonario)
          }))
        };
      })
    };
  }

  private obtenerCampoDeportivoSeleccionado(
    actividad: any
  ): Pick<CampoDeportivo, 'uuid' | 'nombre'> | undefined {
    if (!actividad.campoUuid) return undefined;
    const campo = this.camposDisponibles(actividad)
      .find(campoDisponible => campoDisponible.uuid === actividad.campoUuid);
    if (!campo?.uuid || !campo.nombre) {
      throw new Error('El campo seleccionado no pertenece al complejo deportivo elegido.');
    }
    return { uuid: campo.uuid, nombre: campo.nombre };
  }

  /**
   * Clasificador RUAT por defecto de las liquidaciones Borderoux. Se obtiene
   * del catálogo del backend para no duplicar el código en el frontend.
   */
  private async obtenerClasificadorBorderoux(): Promise<ClasificadorRuat> {
    if (this.clasificadorBorderoux?.uuid
        && this.clasificadorBorderoux.codigo
        && this.clasificadorBorderoux.tipoArancel) {
      return this.clasificadorBorderoux;
    }
    try {
      this.clasificadorBorderoux = await firstValueFrom(
        this.reservaBorderouxService.getClasificador()
      );
    } catch (error: any) {
      throw new Error(
        error?.message || 'No se pudo obtener el clasificador RUAT de liquidaciones Borderoux.'
      );
    }
    if (!this.clasificadorBorderoux?.uuid
        || !this.clasificadorBorderoux.codigo
        || !this.clasificadorBorderoux.tipoArancel
        || !GlobalComponent.CLASIFICADORES_RUAT.BORDEROUX.includes(String(this.clasificadorBorderoux.nombre || '').trim().toUpperCase())) {
      throw new Error('El clasificador RUAT de liquidaciones Borderoux no está configurado correctamente.');
    }
    return this.clasificadorBorderoux;
  }

  private createTasaInRuat(clasificador: ClasificadorRuat): Promise<string> {
    return new Promise((resolve, reject) => {
      const tasaExistente = this.getIssuedTasa();
      if (tasaExistente) {
        resolve(tasaExistente);
        return;
      }
      const responsable = this.responsableSeleccionado;

      if (!responsable?.codigoContribuyente) {
        reject(new Error('El contribuyente responsable no tiene código RUAT registrado.'));
        return;
      }

      if (!clasificador.codigo || !clasificador.tipoArancel) {
        reject(new Error('El clasificador RUAT de liquidaciones Borderoux no está configurado correctamente.'));
        return;
      }

      const monto = this.totalLiquidacion;
      if (!(monto > 0)) {
        reject(new Error('La liquidación debe tener un monto mayor a cero para registrar la tasa.'));
        return;
      }

      const ruatData = {
        codigoContribuyente: responsable.codigoContribuyente.trim(),
        datosConcepto: [{
          codigoClasificador: clasificador.codigo,
          tipoArancel: clasificador.tipoArancel,
          monto: monto.toFixed(2)
        }],
        observacion: this.obtenerObservaciones()
      };

      this.ruatService.createTasa(ruatData, ruatData.codigoContribuyente).subscribe({
        next: (response: any) => {
          const datos = this.ruatService.getResponseData(response);
          if (!this.ruatService.canContinue(response) || !datos?.numeroTasa) {
            reject(new Error(
              this.ruatService.getResponseMessage(response, 'RUAT no devolvió un número de tasa válido.')
            ));
            return;
          }
          const numeroTasa = String(datos.numeroTasa);
          this.rememberIssuedTasa(numeroTasa);
          resolve(numeroTasa);
        },
        error: (error) => {
          reject(new Error(
            this.ruatService.getResponseMessage(error, 'Error de conexión con RUAT.')
          ));
        }
      });
    });
  }

  private obtenerObservaciones(): string {
    const observacion = this.observaciones.trim();
    if (observacion.length < 10 || observacion.length > 500) {
      throw new Error('Las observaciones deben tener entre 10 y 500 caracteres.');
    }
    return observacion;
  }

  private saveReserva(payload: Partial<Reserva>): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      const saveRequest = this.esPuntualResagada
        ? this.reservaBorderouxService.createPuntualResagada({
            ...payload,
            tarifaDto: { uuid: this.lateTariffUuid }
          })
        : this.reservaBorderouxService.create(payload);
      saveRequest.subscribe({
        next: (reserva) => resolve(reserva),
        error: (error) => reject(new Error(
          error?.error?.message ||
          error?.error?.payload ||
          error?.message ||
          (this.esPuntualResagada
            ? 'No se pudo registrar las reservas puntuales rezagadas.'
            : 'No se pudo registrar la liquidación Borderoux.')
        ))
      });
    });
  }

  /** Keeps a received RUAT tasa for a failed local save. Retrying the exact
   * liquidation therefore persists the same tasa rather than charging twice. */
  private issuedTasaStorageKey(): string {
    const actividades = this.actividades.map(actividad => ({
      fecha: actividad.fechaActividad,
      complejo: actividad.complejoUuid,
      categoria: actividad.categoriaUuid,
      campo: actividad.campoUuid,
      talonarios: actividad.talonarios.map((talonario: any) => [
        talonario.serieTalonario?.trim() || '', talonario.numeroInicial,
        talonario.numeroFinal, talonario.cantidadVendidaManual, talonario.cantidadAnuladas,
        talonario.precioBoleta === null ? null : this.redondear(Number(talonario.precioBoleta))
      ])
    }));
    const key = `${this.esPuntualResagada ? 'puntual-rezagada' : 'borderoux'}-tasa:${JSON.stringify({
      organizacion: this.organizacionUuid,
      responsable: this.responsableUuid,
      porcentaje: this.esPuntualResagada || this.porcentaje === null
        ? null : this.redondear(Number(this.porcentaje)),
      actividades
    })}`;
    return this.esPuntualResagada ? key + ':clasificador:' + (this.selectedLateTariff?.clasificadorRuatDto?.codigo || '') : key;
  }

  private getIssuedTasa(): string | null {
    try {
      const key = this.issuedTasaStorageKey();
      if (this.esPuntualResagada) {
        const legacyKey = key.split(':clasificador:')[0];
        const otherKey = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
          .find(candidate => candidate !== null && candidate !== key
            && (candidate === legacyKey || candidate.startsWith(legacyKey + ':clasificador:')));
        if (otherKey && localStorage.getItem(otherKey)) {
          throw new Error('Existe una tasa pendiente de un intento anterior. Verifique su clasificador y registro antes de continuar.');
        }
      }
      return localStorage.getItem(key);
    } catch (error) { if (error instanceof Error && error.message.startsWith('Existe una tasa')) throw error; return null; }
  }

  private rememberIssuedTasa(numeroTasa: string): void {
    try { localStorage.setItem(this.issuedTasaStorageKey(), numeroTasa); } catch { /* storage is optional */ }
  }

  private clearIssuedTasa(): void {
    try { localStorage.removeItem(this.issuedTasaStorageKey()); } catch { /* storage is optional */ }
  }

  private cargarDesdeReserva(): void {
    const reserva = this.row;
    this.organizacionUuid = reserva?.organizacionDto?.uuid || '';
    this.responsableUuid = reserva?.contribuyenteDto?.uuid || '';
    this.observaciones = reserva?.observaciones || '';
    this.porcentaje = reserva?.reservasBorderouxDtoList?.[0]?.porcentajeAplicado ?? null;
    this.actividades = (reserva?.reservasBorderouxDtoList || []).map(actividad => ({
      fechaActividad: this.normalizarFecha(actividad.fechaActividad),
      complejoUuid: actividad.complejoDto?.uuid
        || actividad.campoDeportivoDto?.complejoDto?.uuid
        || '',
      complejoNombre: actividad.complejoDto?.nombre
        || actividad.campoDeportivoDto?.complejoDto?.nombre
        || actividad.campoDeportivoDto?.nombre,
      campoUuid: actividad.campoDeportivoDto?.uuid || '',
      campoNombre: actividad.campoDeportivoDto?.nombre,
      mostrarSelectorCampo: false,
      categoriaUuid: actividad.categoriaDeportivaDto?.uuid || '',
      talonarios: (actividad.talonariosDtoList || []).map(talonario => ({
        serieTalonario: talonario.serieTalonario || '',
        precioBoleta: talonario.precioBoleta,
        numeroInicial: talonario.numeroInicial ?? null,
        numeroFinal: talonario.numeroFinal ?? null,
        cantidadVendidaManual: talonario.cantidadVendida ?? null,
        cantidadAnuladas: talonario.cantidadAnuladas ?? 0
      }))
    }));
    if (!this.actividades.length) {
      this.actividades = [this.nuevaActividad()];
    }
  }

  private normalizarFecha(valor: string | Date | null | undefined): string {
    if (!valor) return '';
    if (typeof valor === 'string') {
      return valor.length >= 10 ? valor.slice(0, 10) : valor;
    }
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return '';
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mes}-${dia}`;
  }

  private redondear(valor: number): number {
    return Math.round((valor + Number.EPSILON) * 100) / 100;
  }
}
