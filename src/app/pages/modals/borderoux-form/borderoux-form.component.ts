import { Component, Input, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { ReservaBorderouxService } from 'src/app/core/services/api/reserva-borderoux.service';
import { OrganizacionService } from 'src/app/core/services/api/organizacion.service';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { CategoriasService } from 'src/app/core/services/api/categorias.service';
import { RuatRequestsService } from 'src/app/core/services/ruatRequest.service';
import { ClaveConfiguracion } from 'src/app/core/constants/Configurations';
import { Organizacion } from 'src/app/core/models/organizacion.model';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { Categoria } from 'src/app/core/models/categoria.model';
import { ClasificadorRuat } from 'src/app/core/models/clasificadorRuat.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';
import { ReservaBorderoux } from 'src/app/core/models/reservaBorderoux.model';
import { Reserva } from 'src/app/core/models/reserva.model';
import { EstadoReserva, EstadoValidacion } from 'src/app/core/constants/Estados';
import { TicketComponent } from 'src/app/pages/modules/reports/ticket/ticket.component';

interface TalonarioForm {
  serieTalonario: string;
  precioBoleta: number | null;
  numeroInicial: number | null;
  numeroFinal: number | null;
  cantidadAnuladas: number | null;
}

interface ActividadForm {
  fechaActividad: string;
  complejoUuid: string;
  complejoNombre?: string;
  categoriaUuid: string;
  observaciones: string;
  talonarios: TalonarioForm[];
}

type TalonarioField = 'precioBoleta' | 'numeroInicial' | 'numeroFinal' | 'cantidadAnuladas';

@Component({
  selector: 'app-borderoux-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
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
  porcentajeTouched = false;
  organizacionUuid = '';
  responsableUuid = '';
  porcentaje: number | null = null;
  actividades: ActividadForm[] = [];
  private clasificadorBorderoux?: ClasificadorRuat;

  constructor(
    @Optional() public activeModal: NgbActiveModal | null,
    private modalService: NgbModal,
    private authService: AuthenticationService,
    private reservaBorderouxService: ReservaBorderouxService,
    private ruatService: RuatRequestsService,
    private organizacionesService: OrganizacionService,
    private facilitiesService: FacilitiesService,
    private categoriasService: CategoriasService,
    private router: Router
  ) {}

  ngOnInit(): void {
    if (this.row) {
      this.cargarDesdeReserva();
      return;
    }

    if (this.esPagina) {
      this.isLoadingCatalogs = true;
      if (!this.authService.hasPermission('/reservations/borderoux').includes('CREAR')) {
        void Swal.fire({
          title: 'Funcionalidad deshabilitada',
          text: 'El registro de liquidaciones Borderoux no está habilitado para su usuario.',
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

  /** Internal staff can enter an exceptional rate; taxpayers select a configured rate. */
  get puedeEditarPorcentaje(): boolean {
    return !this.esContribuyente;
  }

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

  nuevaActividad(): ActividadForm {
    return {
      fechaActividad: '',
      complejoUuid: '',
      categoriaUuid: '',
      observaciones: 'REGISTRO BORDEROUX',
      talonarios: [this.nuevoTalonario()]
    };
  }

  nuevoTalonario(): TalonarioForm {
    return { serieTalonario: '', precioBoleta: null, numeroInicial: null, numeroFinal: null, cantidadAnuladas: 0 };
  }

  agregarActividad(): void {
    if (this.soloLectura) return;
    this.actividades.push(this.nuevaActividad());
  }

  quitarActividad(index: number): void {
    if (this.soloLectura) return;
    this.actividades.splice(index, 1);
    if (!this.actividades.length) {
      this.actividades.push(this.nuevaActividad());
    }
  }

  agregarTalonario(actividad: ActividadForm): void {
    if (this.soloLectura) return;
    actividad.talonarios.push(this.nuevoTalonario());
  }

  quitarTalonario(actividad: ActividadForm, index: number): void {
    if (this.soloLectura) return;
    actividad.talonarios.splice(index, 1);
    if (!actividad.talonarios.length) {
      actividad.talonarios.push(this.nuevoTalonario());
    }
  }

  cantidad(talonario: TalonarioForm): number {
    const inicial = Number(talonario.numeroInicial);
    const final = Number(talonario.numeroFinal);
    if (!Number.isFinite(inicial) || !Number.isFinite(final) || final < inicial) {
      return 0;
    }
    return final - inicial + 1;
  }

  cantidadVendida(talonario: TalonarioForm): number {
    const anuladas = Number(talonario.cantidadAnuladas);
    if (!Number.isInteger(anuladas) || anuladas < 0) return 0;
    return Math.max(0, this.cantidad(talonario) - anuladas);
  }

  totalBoletas(talonario: TalonarioForm): number {
    const precio = Number(talonario.precioBoleta);
    if (!Number.isFinite(precio) || precio < 0) return 0;
    return this.redondear(this.redondear(precio) * this.cantidadVendida(talonario));
  }

  montoBorderoux(talonario: TalonarioForm): number {
    const porcentaje = this.porcentaje === null ? NaN : this.redondear(Number(this.porcentaje));
    if (!Number.isFinite(porcentaje) || porcentaje <= 0) return 0;
    return this.redondear(this.totalBoletas(talonario) * porcentaje / 100);
  }

  subtotalActividad(actividad: ActividadForm): number {
    return this.redondear(
      actividad.talonarios.reduce((total, talonario) => total + this.montoBorderoux(talonario), 0)
    );
  }

  get totalBoletasLiquidacion(): number {
    return this.redondear(
      this.actividades.reduce((total, actividad) =>
        total + actividad.talonarios.reduce((suma, talonario) =>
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
      total + actividad.talonarios.reduce((suma, talonario) => suma + this.cantidadVendida(talonario), 0), 0);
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
    const porcentaje = Number(this.porcentaje);
    if (!Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      errors.push('Ingrese un porcentaje Borderoux mayor a 0 y menor o igual a 100.');
    } else if (this.esContribuyente &&
        !this.porcentajesDisponibles.some(item => Number(item.porcentaje) === porcentaje)) {
      errors.push('Seleccione un porcentaje Borderoux habilitado para la organización.');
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
        errors.push(`Actividad ${activityNumber}: agregue al menos un talonario.`);
      }
      actividad.talonarios.forEach((talonario, ticketIndex) => {
        const ticketNumber = ticketIndex + 1;
        const ticketErrors = this.getTalonarioErrors(talonario);
        ticketErrors.forEach(error =>
          errors.push(`Actividad ${activityNumber}, talonario ${ticketNumber}: ${error}`)
        );
      });
    });

    if (!errors.length && !(this.totalLiquidacion > 0)) {
      errors.push('El monto total a liquidar debe ser mayor a cero.');
    }
    return errors;
  }

  getTalonarioFieldError(talonario: TalonarioForm, field: TalonarioField): string | null {
    switch (field) {
      case 'precioBoleta': {
        const precio = Number(talonario.precioBoleta);
        if (talonario.precioBoleta === null || talonario.precioBoleta === undefined || !Number.isFinite(precio)) {
          return 'Ingrese el precio por boleta.';
        }
        return precio < 0 ? 'El precio no puede ser negativo.' : null;
      }
      case 'numeroInicial': {
        const inicial = Number(talonario.numeroInicial);
        if (talonario.numeroInicial === null || talonario.numeroInicial === undefined || !Number.isFinite(inicial)) {
          return 'Ingrese el número inicial.';
        }
        return !Number.isInteger(inicial) || inicial < 0
          ? 'Use un número entero igual o mayor a cero.'
          : null;
      }
      case 'numeroFinal': {
        const final = Number(talonario.numeroFinal);
        if (talonario.numeroFinal === null || talonario.numeroFinal === undefined || !Number.isFinite(final)) {
          return 'Ingrese el número final.';
        }
        if (!Number.isInteger(final) || final < 0) {
          return 'Use un número entero igual o mayor a cero.';
        }
        const inicial = Number(talonario.numeroInicial);
        return Number.isInteger(inicial) && final < inicial
          ? 'El número final no puede ser menor que el inicial.'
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
        return anuladas > this.cantidad(talonario)
          ? 'No puede superar la cantidad de boletas del rango.'
          : null;
      }
    }
  }

  private getTalonarioErrors(talonario: TalonarioForm): string[] {
    return (['precioBoleta', 'numeroInicial', 'numeroFinal', 'cantidadAnuladas'] as const)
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
      const clasificador = await this.obtenerClasificadorBorderoux();
      // Primero se emite la tasa en RUAT; sólo con la tasa confirmada se
      // registra la liquidación y sus actividades.
      const numeroTasa = await this.createTasaInRuat(clasificador);
      const reserva = await this.saveReserva(
        this.construirPayload(numeroTasa, clasificador.uuid)
      );
      this.clearIssuedTasa();

      this.isLoading = false;
      await Swal.fire({
        title: 'Liquidación Borderoux registrada',
        html: `Número de reserva: <strong>${reserva?.numeroReserva || ''}</strong><br>
               Monto a liquidar: <strong>${this.formatearMonto(this.totalLiquidacion)} Bs.</strong>`,
        icon: 'success',
        confirmButtonText: this.authService.hasPermission('/reservations/borderoux').includes('GENERAR TICKET')
          ? 'Ver boleta' : 'Continuar',
        confirmButtonColor: '#299cdb'
      });
      if (this.authService.hasPermission('/reservations/borderoux').includes('GENERAR TICKET')) {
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
        text: error?.message || 'Error al registrar la liquidación Borderoux',
        icon: 'error',
        confirmButtonColor: '#299cdb'
      });
    }
  }

  private finishAfterRegistration(reserva: Reserva): void {
    if (this.activeModal) this.activeModal.close(reserva);
    else void this.router.navigate(['/reservations/borderoux']);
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
      void this.router.navigate(['/reservations/borderoux']);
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
      tipoReserva: 'borderoux',
      fechaReserva: new Date(),
      cancelacionAutomatica: false,
      esReservaGratuita: false,
      numeroTasa,
      clasificadorRuatId: clasificadorRuatId || '',
      montoTotal: this.totalLiquidacion,
      organizacionDto: organizacion,
      contribuyenteDto: responsable,
      reservasBorderouxDtoList: this.actividades.map(actividad => ({
        fechaActividad: actividad.fechaActividad,
        porcentajeAplicado: this.redondear(Number(this.porcentaje)),
        subtotal: this.subtotalActividad(actividad),
        categoriaDeportivaDto: actividad.categoriaUuid ? { uuid: actividad.categoriaUuid } : null,
        observaciones: actividad.observaciones?.trim() || null,
        complejoDto: { uuid: actividad.complejoUuid },
        talonariosDtoList: actividad.talonarios.map(talonario => ({
          precioBoleta: this.redondear(Number(talonario.precioBoleta)),
          numeroInicial: Number(talonario.numeroInicial),
          numeroFinal: Number(talonario.numeroFinal),
          serieTalonario: talonario.serieTalonario?.trim() || null,
          cantidad: this.cantidad(talonario),
          cantidadAnuladas: Number(talonario.cantidadAnuladas),
          cantidadVendida: this.cantidadVendida(talonario),
          totalBoletas: this.totalBoletas(talonario),
          montoBorderoux: this.montoBorderoux(talonario)
        }))
      }))
    };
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
        || !this.clasificadorBorderoux.tipoArancel) {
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
        observacion: this.obtenerObservacionRuat()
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

  private obtenerObservacionRuat(): string {
    const observaciones = [...new Set(this.actividades
      .map(actividad => actividad.observaciones.trim())
      .filter(observacion => observacion && observacion !== 'REGISTRO BORDEROUX'))];
    return observaciones.length
      ? observaciones.join(' | ')
      : 'REGISTRO BORDEROUX';
  }

  private saveReserva(payload: Partial<Reserva>): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      this.reservaBorderouxService.create(payload).subscribe({
        next: (reserva) => resolve(reserva),
        error: (error) => reject(new Error(
          error?.error?.message ||
          error?.error?.payload ||
          error?.message ||
          'No se pudo registrar la liquidación Borderoux.'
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
      talonarios: actividad.talonarios.map(talonario => [
        talonario.serieTalonario?.trim() || '', talonario.numeroInicial,
        talonario.numeroFinal, talonario.cantidadAnuladas,
        talonario.precioBoleta === null ? null : this.redondear(Number(talonario.precioBoleta))
      ])
    }));
    return `borderoux-tasa:${JSON.stringify({
      organizacion: this.organizacionUuid,
      responsable: this.responsableUuid,
      porcentaje: this.porcentaje === null ? null : this.redondear(Number(this.porcentaje)),
      actividades
    })}`;
  }

  private getIssuedTasa(): string | null {
    try { return localStorage.getItem(this.issuedTasaStorageKey()); } catch { return null; }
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
    this.porcentaje = reserva?.reservasBorderouxDtoList?.[0]?.porcentajeAplicado ?? null;
    this.actividades = (reserva?.reservasBorderouxDtoList || []).map(actividad => ({
      fechaActividad: this.normalizarFecha(actividad.fechaActividad),
      complejoUuid: actividad.complejoDto?.uuid
        || actividad.campoDeportivoDto?.complejoDto?.uuid
        || '',
      complejoNombre: actividad.complejoDto?.nombre
        || actividad.campoDeportivoDto?.complejoDto?.nombre
        || actividad.campoDeportivoDto?.nombre,
      categoriaUuid: actividad.categoriaDeportivaDto?.uuid || '',
      observaciones: actividad.observaciones || '',
      talonarios: (actividad.talonariosDtoList || []).map(talonario => ({
        serieTalonario: talonario.serieTalonario || '',
        precioBoleta: talonario.precioBoleta,
        numeroInicial: talonario.numeroInicial,
        numeroFinal: talonario.numeroFinal,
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
