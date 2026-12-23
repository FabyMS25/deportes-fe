import { inject as injectTermsModal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TermsConditionsComponent } from 'src/app/shared/extraspages/terms-conditions/terms-conditions.component';
import { UserRoleName, UserRoles } from 'src/app/core/constants/UserData';

import { Component, inject, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';

import Swal from 'sweetalert2';

import { AuthenticationService } from 'src/app/core/services/auth.service';
import { RuatRequestsService } from 'src/app/core/services/ruatRequest.service';
import { ReservaPeriodoService } from 'src/app/core/services/api/reserva-periodo.service';
import { ReservaService } from 'src/app/core/services/api/reserva.service';
import { EstudianteEscuelaService } from 'src/app/core/services/api/estudianteEscuela.service';
import { OrganizacionService } from 'src/app/core/services/api/organizacion.service';

import { Reserva } from 'src/app/core/models/reserva.model';
import { ReservaPeriodo } from 'src/app/core/models/reservaPeriodo.model';

import { Organizacion } from 'src/app/core/models/organizacion.model';
import { EstudianteEscuela } from 'src/app/core/models/EstudianteEscuela.model';
import { Contribuyente } from 'src/app/core/models/contribuyente.model';

import { TipoOrganizacion } from 'src/app/core/constants/Features';
import { EstadoReserva, EstadoValidacion } from 'src/app/core/constants/Estados';

import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClasificadorRuatService } from 'src/app/core/services/api/clasificadorRuat.service';
import { ClasificadorRuat } from 'src/app/core/models/clasificadorRuat.model';
import { GlobalComponent } from 'src/app/global-component';

function validarObservacion(control: AbstractControl): ValidationErrors | null {
  const valor = String(control.value ?? '').trim();
  if (!valor) return { required: true };
  if (valor.length < 10) return { minlength: { requiredLength: 10, actualLength: valor.length } };
  if (valor.length > 500) return { maxlength: { requiredLength: 500, actualLength: valor.length } };
  return null;
}

type PeriodOption = { mes: number; año: number; label: string };

type MensualitySelection = {
  students: EstudianteEscuela[];
  payer?: Contribuyente;
  detailKeys: Set<string>;
  studentSearch: string;
  school?: Organizacion;
  entrenador?: string;
  baseReservation?: Reserva;
  month?: number;
  year?: number;
};

type MensualityCatalogs = {
  organizations: Organizacion[];
  schools: Organizacion[];
  recurrentReservations: Reserva[];
  filteredRecurrentReservations: Reserva[];
  periodRegistrations: ReservaPeriodo[];
  periods: PeriodOption[];
};

@Component({
  selector: 'app-monthly-registration-page', standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, TranslateModule],
  templateUrl: './mensuality.component.html',
  styleUrls: ['./mensuality.component.scss']
})
export class MensualityComponent implements OnInit {
  private readonly termsModal = injectTermsModal(NgbModal);

  openTerms(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.termsModal.open(TermsConditionsComponent, { size: 'lg', scrollable: true });
  }

  canActivate: string[] = [];

  estudiantes: EstudianteEscuela[] = [];
  tutorStudentUuid = '';
  private organizationsLoaded = false;
  private studentsLoaded = false;

  defaultPeriodo?: { mesFiltro?: number; anioFiltro?: number };

  isLoading = false;
  private clasificadorMensualidad?: ClasificadorRuat;
  periodRegistrationsLoaded = false;

  catalogs: MensualityCatalogs = {
    organizations: [],
    schools: [],
    recurrentReservations: [],
    filteredRecurrentReservations: [],
    periodRegistrations: [],
    periods: []
  };

  selection: MensualitySelection = {
    students: [],
    payer: undefined,
    detailKeys: new Set<string>(),
    studentSearch: '',
    school: undefined,
    entrenador: undefined,
    baseReservation: undefined,
    month: undefined,
    year: undefined
  };

  reservationForm!: FormGroup;

  userData!: any;

  userRole: UserRoleName = UserRoles.CONTRIBUYENTE;

  months = [
    { value: 1, name: 'Enero' },
    { value: 2, name: 'Febrero' },
    { value: 3, name: 'Marzo' },
    { value: 4, name: 'Abril' },
    { value: 5, name: 'Mayo' },
    { value: 6, name: 'Junio' },
    { value: 7, name: 'Julio' },
    { value: 8, name: 'Agosto' },
    { value: 9, name: 'Septiembre' },
    { value: 10, name: 'Octubre' },
    { value: 11, name: 'Noviembre' },
    { value: 12, name: 'Diciembre' }
  ];

  constructor(
    private formBuilder: FormBuilder,
    private authService: AuthenticationService,
    private ruatService: RuatRequestsService,
    private reservaService: ReservaService,
    private reservaPeriodoService: ReservaPeriodoService,
    private estudianteService: EstudianteEscuelaService,
    private organizationService: OrganizacionService,
    private clasificadorService: ClasificadorRuatService
  ) {}

  ngOnInit(): void {
    this.initializePageContext();
    this.userRole = this.authService.getUserRole();
    this.userData = this.authService.currentUser();
    if (this.userRole !== 'Contribuyente') this.userData = this.userData.designacion.personaDto;
    this.initializeForm();
    void this.loadClasificadorMensualidad().catch(() => { this.clasificadorMensualidad = undefined; });
    this.getOrganizations();
    this.loadAllPeriodRegistrations();
    if (this.userRole === 'Contribuyente' || !this.estudiantes.length) this.getStudents();
    this.syncDefaultContribuyente();
  }

  get form() {
    return this.reservationForm.controls;
  }

  get estudiantesFiltrados(): EstudianteEscuela[] {
    const term = this.selection.studentSearch.trim().toLowerCase();
    return this.estudiantes
      .filter(estudiante => this.studentBelongsToBaseReservation(estudiante))
      .filter(estudiante => !this.selection.school?.uuid ||
        estudiante.organizacionDto?.uuid === this.selection.school.uuid)
      .filter(estudiante => !term ||
        `${estudiante.nombreCompleto || ''} ${estudiante.matricula || ''} ${estudiante.numeroDocumento || ''}`
          .toLowerCase()
          .includes(term));
  }

  get isTutorOnly(): boolean {
    return this.userRole === 'Contribuyente' && !this.getRepresentedSchoolIds().size;
  }

  get tutorStudents(): EstudianteEscuela[] {
    return this.estudiantes.filter(student => student.activo !== false &&
      student.contribuyenteDto?.uuid === this.userData?.uuid && !!student.organizacionDto?.uuid);
  }

  onTutorStudentChange(event: Event): void {
    this.tutorStudentUuid = (event.target as HTMLSelectElement).value;
    this.refreshSchoolOptions();
    const student = this.tutorStudents.find(item => item.uuid === this.tutorStudentUuid);
    const school = this.catalogs.schools.find(item => item.uuid === student?.organizacionDto?.uuid);
    if (school) {
      this.onEscuelaSelected(school);
    } else {
      this.selection.school = undefined;
      this.selection.baseReservation = undefined;
      this.selection.students = [];
      this.selection.detailKeys.clear();
      this.catalogs.periods = [];
      this.catalogs.filteredRecurrentReservations = [];
      this.reservationForm.patchValue({ escuela: '', reservaRecurrente: '', periodSelection: false });
    }
  }

  private getRepresentedSchoolIds(): Set<string> {
    const userUuid = this.userData?.uuid;
    const ids = new Set<string>((this.userData?.organizacionesRepresentadas || [])
      .map((org: Organizacion) => org.uuid).filter((uuid: string | undefined): uuid is string => !!uuid));
    this.catalogs.organizations.forEach(org => {
      if (org.uuid && org.representantesDto?.some(rep => rep.contribuyenteDto?.uuid === userUuid)) ids.add(org.uuid);
    });
    return ids;
  }

  private refreshSchoolOptions(): void {
    if (!this.organizationsLoaded || !this.studentsLoaded) return;
    const activeSchools = this.catalogs.organizations.filter(org =>
      org.tipoOrganizacion === TipoOrganizacion.ESCUELA_MUNICIPAL && org.activo);
    if (this.userRole !== 'Contribuyente') {
      this.catalogs.schools = activeSchools;
      return;
    }
    const represented = this.getRepresentedSchoolIds();
    const selectedStudent = this.tutorStudents.find(item => item.uuid === this.tutorStudentUuid);
    this.catalogs.schools = activeSchools.filter(org => represented.size
      ? !!org.uuid && represented.has(org.uuid)
      : !!selectedStudent && org.uuid === selectedStudent.organizacionDto?.uuid);
    if (represented.size && this.catalogs.schools.length === 1 && !this.selection.school) {
      this.onEscuelaSelected(this.catalogs.schools[0]);
    }
  }

  private studentBelongsToBaseReservation(estudiante: EstudianteEscuela): boolean {
    return !!this.selection.baseReservation && !!this.selection.school?.uuid &&
      estudiante.activo !== false &&
      estudiante.organizacionDto?.uuid === this.selection.school.uuid &&
      (this.userRole !== 'Contribuyente' || this.currentContributorCanManageStudent(estudiante));
  }

  get contribuyentesDisponibles(): Contribuyente[] {
    const currentUser = this.userData as Contribuyente | undefined;
    if (this.userRole === 'Contribuyente') {
      return currentUser?.uuid ? [currentUser] : [];
    }
    const candidates: (Contribuyente | undefined)[] = [
      this.selection.baseReservation?.contribuyenteDto,
      ...this.getSchoolRepresentatives(this.selection.school),
      ...this.selection.students.map(estudiante => estudiante.contribuyenteDto)
    ];
    return this.uniqueContribuyentes(candidates);
  }

  get entrenadoresDisponibles(): string[] {
    const representatives = this.getSchoolRepresentatives(this.selection.school)
      .map(representative => this.getRepresentativeDisplayName(representative))
      .filter((nombre): nombre is string => !!nombre.trim());

    return representatives.length
      ? Array.from(new Set(representatives))
      : (this.getConfiguredEntrenador() ? [this.getConfiguredEntrenador()!] : []);
  }

  get entrenadorFijado(): boolean {
    const representatives = this.getSchoolRepresentatives(this.selection.school);
    return representatives.length === 1 && this.singleRepresentativeMatchesTrainer(representatives[0]);
  }

  get selectedDetailsCount(): number {
    return this.getSelectedDetails().length;
  }

  get submitBlockers(): string[] {
    const blockers: string[] = [];
    if (this.reservationForm?.get('escuela')?.touched && !this.selection.school) {
      blockers.push('Seleccione una escuela municipal.');
    }
    if (this.reservationForm?.get('reservaRecurrente')?.touched &&
        this.selection.school && !this.selection.baseReservation) {
      blockers.push('Seleccione una reserva recurrente base disponible.');
    }
    if (this.reservationForm?.get('contribuyente')?.touched &&
        this.selection.school && !this.selection.payer) {
      blockers.push('Seleccione el responsable de pago de la tasa.');
    }
    if (this.reservationForm?.get('entrenador')?.touched &&
        this.selection.school && !this.selection.entrenador) {
      blockers.push(this.entrenadoresDisponibles.length
        ? 'Seleccione el entrenador responsable.'
        : 'No hay entrenadores configurados para la escuela o reserva seleccionada.');
    }
    if (this.selection.baseReservation) {
      blockers.push(...this.validateMensualidadTariffConfiguration());
      if (!this.selection.payer?.codigoContribuyente) {
        blockers.push('El responsable de pago no tiene un código de contribuyente RUAT registrado.');
      }
      if (this.reservationForm?.get('periodSelection')?.touched && !this.selectedDetailsCount) {
        blockers.push('Seleccione al menos un estudiante y una mensualidad.');
      }
      if (!this.periodRegistrationsLoaded) {
        blockers.push('No se pudo verificar las mensualidades registradas. Vuelva a cargar el formulario antes de continuar.');
      }
      if (this.hasSelectedRegisteredPeriod()) {
        blockers.push('Hay mensualidades seleccionadas que ya están registradas. Desmarque esos períodos.');
      }
      if (this.userRole === 'Contribuyente' && this.selection.students.length &&
          !this.canCurrentContributorRegisterSelection()) {
        blockers.push('La cuenta actual no puede registrar mensualidades para parte de la selección.');
      }
    }
    if (this.reservationForm?.get('aceptaTerminos')?.touched &&
        this.reservationForm.get('aceptaTerminos')?.value !== true) {
      blockers.push('Acepte los Términos y Condiciones de Uso.');
    }
    return [...new Set(blockers)];
  }

  get payerSectionTitle(): string {
    return 'Responsable de pago de la tasa';
  }

  get canChoosePayer(): boolean {
    return this.userRole !== 'Contribuyente';
  }

  private initializeForm(): void {
    this.reservationForm = this.formBuilder.group({
      escuela: ['', Validators.required],
      aceptaTerminos: [false, Validators.requiredTrue],
      reservaRecurrente: ['', Validators.required],
      contribuyente: ['', Validators.required],
      entrenador: ['', Validators.required],
      periodSelection: [false, Validators.requiredTrue],
      observaciones: [GlobalComponent.OBSERVACIONES_DEFAULTS.MENSUALIDADES, [validarObservacion]]
    });
  }

  onEscuelaChange(event: Event): void {
    const escuelaUuid = (event.target as HTMLSelectElement).value;
    const escuela = this.catalogs.schools.find(e => e.uuid === escuelaUuid);
    if (escuela) {
      this.onEscuelaSelected(escuela);
    }
  }

  onEscuelaSelected(escuela: Organizacion): void {
    this.selection.school = escuela;
    this.selection.entrenador = this.getDefaultEntrenador();
    this.reservationForm.patchValue({ escuela: escuela.uuid });
    this.reservationForm.get('reservaRecurrente')?.reset('');
    this.reservationForm.get('entrenador')?.reset(this.selection.entrenador || '');
    this.reservationForm.get('contribuyente')?.reset('');
    this.reservationForm.get('periodSelection')?.reset(false);
    this.selection.baseReservation = undefined;
    this.catalogs.periods = [];
    this.selection.students = [];
    this.selection.detailKeys.clear();
    this.reservationForm.patchValue({ reservaRecurrente: '' });
    this.syncDefaultContribuyente();
    void this.loadReservationsFromSchool(escuela);
  }

  onEntrenadorChange(event: Event): void {
    const nombre = (event.target as HTMLSelectElement).value;
    this.selection.entrenador = this.entrenadoresDisponibles.includes(nombre) ? nombre : undefined;
    this.reservationForm.get('entrenador')?.setValue(this.selection.entrenador || '');
  }

  onReservaRecurrenteChange(event: Event): void {
    const reservaUuid = (event.target as HTMLSelectElement).value;
    const reserva = this.catalogs.filteredRecurrentReservations.find(r => r.uuid === reservaUuid);

    if (reserva) {
      this.selectReservaRecurrente(reserva);
    }
  }

  private async loadReservationsFromSchool(escuela: Organizacion): Promise<void> {
    const schoolUuid = escuela.uuid;
    const setReservations = (reservations: Reserva[]): void => {
      if (this.selection.school?.uuid !== schoolUuid) return;
      const eligibleReservations = reservations;
      this.catalogs.recurrentReservations = eligibleReservations;
      this.catalogs.filteredRecurrentReservations = eligibleReservations;
      this.autoSelectBestReservaBase();
    };

    this.selection.baseReservation = undefined;
    this.catalogs.recurrentReservations = [];
    this.catalogs.filteredRecurrentReservations = [];
    this.reservationForm.get('reservaRecurrente')?.reset('');

    if (!schoolUuid) {
      setReservations([]);
      return;
    }

    try {
      setReservations(await this.getAvailableBaseReservations(schoolUuid));
    } catch {
      setReservations([]);
    }
  }

  private async getAvailableBaseReservations(schoolUuid: string): Promise<Reserva[]> {
    const reservations: Reserva[] = [];
    let page = 0;
    while (true) {
      const response = await this.reservaService.getAll(page, 1000, {
        typeReserva: 'recurrente', estadoValidacion: EstadoValidacion.APROBADA,
        organization: schoolUuid, revisarEstados: false
      }).toPromise();
      if (!response || !Array.isArray(response.content) || !Number.isInteger(response.totalPages) || response.totalPages < 0) {
        throw new Error('No se pudieron consultar las reservas base.');
      }
      reservations.push(...response.content.filter(reserva =>
        reserva.organizacionDto?.uuid === schoolUuid && this.isAvailableBaseReservation(reserva)));
      page++;
      if (page >= response.totalPages || response.content.length === 0) return reservations;
    }
  }

  private isAvailableBaseReservation(reserva?: Reserva): boolean {
    return reserva?.tipoReserva === 'recurrente' && reserva.estadoValidacion === EstadoValidacion.APROBADA &&
      [EstadoReserva.PENDIENTE, EstadoReserva.PAGADA, EstadoReserva.EN_CURSO].includes(reserva.estadoReserva) &&
      reserva.reservaRecurrenteDto?.activo === true && !!reserva.reservaRecurrenteDto.fechaInicio &&
      !!reserva.reservaRecurrenteDto.fechaFin;
  }

  private getReferenceDateForReservationFilter(): Date {
    if (this.selection.year && this.selection.month) {
      return new Date(this.selection.year, this.selection.month - 1, 1);
    }
    return new Date();
  }

  private autoSelectBestReservaBase(): void {
    if (!this.catalogs.filteredRecurrentReservations.length) return;

    if (this.userRole === 'Contribuyente') {
      const userUuid = this.userData?.uuid;
      const ownReservations = this.catalogs.filteredRecurrentReservations.filter(reserva =>
        !!userUuid && reserva.contribuyenteDto?.uuid === userUuid
      );

      const latestOwnReservation = [...(ownReservations.length ? ownReservations : this.catalogs.filteredRecurrentReservations)].sort((first, second) =>
        this.getReservationSortTime(second) - this.getReservationSortTime(first)
      )[0];
      this.selectReservaRecurrente(latestOwnReservation);
      return;
    }

    const referenceDate = this.getReferenceDateForReservationFilter();
    const matchingReserva = this.catalogs.filteredRecurrentReservations.find(r =>
      this.isDateWithinReserva(referenceDate, r)
    );

    if (matchingReserva) {
      this.selectReservaRecurrente(matchingReserva);
      return;
    }

    this.selectReservaRecurrente(this.catalogs.filteredRecurrentReservations[0]);
  }

  private getReservationSortTime(reserva: Reserva): number {
    const dateValue = reserva.fechaCreacion || reserva.fechaReserva;
    const timestamp = dateValue ? new Date(dateValue).getTime() : 0;
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  private selectReservaRecurrente(reserva: Reserva): void {
    if (!this.isAvailableBaseReservation(reserva)) return;
    this.selection.baseReservation = reserva;
    this.selection.entrenador = this.getDefaultEntrenador();
    this.reservationForm.get('entrenador')?.reset(this.selection.entrenador || '');
    this.reservationForm.get('contribuyente')?.markAsUntouched();
    this.reservationForm.get('periodSelection')?.reset(false);
    this.selection.students = this.selection.students.filter(student =>
      this.studentBelongsToBaseReservation(student)
    );
    this.selection.detailKeys = new Set(
      Array.from(this.selection.detailKeys).filter(key =>
        this.selection.students.some(student => key.startsWith(`${student.uuid}|`))
      )
    );
    this.reservationForm.get('reservaRecurrente')?.setValue(reserva.uuid);
    this.generateAvailablePeriods();
    this.applyDefaultPeriodoSelection();
    this.selection.detailKeys.clear();
    if (this.isTutorOnly && this.tutorStudentUuid) {
      const student = this.tutorStudents.find(item => item.uuid === this.tutorStudentUuid);
      if (student && this.studentBelongsToBaseReservation(student)) {
        this.toggleEstudiante(student, { target: { checked: true } } as unknown as Event);
      }
    }
    if (this.userRole !== 'Contribuyente') {
      this.selection.payer = undefined;
    }
    this.syncDefaultContribuyente();
  }

  private generateAvailablePeriods(): void {
    this.catalogs.periods = [];
    if (!this.selection.baseReservation?.reservaRecurrenteDto) return;

    const inicio = this.parseLocalDate(this.selection.baseReservation.reservaRecurrenteDto.fechaInicio);
    const fin = this.parseLocalDate(this.selection.baseReservation.reservaRecurrenteDto.fechaFin);

    let current = new Date(inicio.getFullYear(), inicio.getMonth(), 1);
    const end = new Date(fin.getFullYear(), fin.getMonth(), 1);

    while (current <= end) {
      const mes = current.getMonth() + 1;
      const año = current.getFullYear();

      this.catalogs.periods.push({
        mes,
        año,
        label: `${this.getMonthName(mes)} ${año}`
      });

      current.setMonth(current.getMonth() + 1);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.isLoading) return;
    if (!this.canActivate.includes('CREAR')) {
      this.handleError(
        'Funcionalidad deshabilitada',
        'Su usuario no tiene permiso para registrar mensualidades.'
      );
      return;
    }
    if (this.reservationForm.get('aceptaTerminos')?.value !== true) {
      this.reservationForm.get('aceptaTerminos')?.markAsTouched();
      this.handleError('Aceptación requerida', 'Debe leer y aceptar los Términos y Condiciones de Uso antes de generar el cobro.');
      return;
    }
    if (this.reservationForm.invalid) {
      Swal.fire({
        title: 'Formulario incompleto',
        text: 'Por favor complete todos los campos requeridos.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    if (!this.selection.school || !this.selection.baseReservation || !this.selection.payer) {
      Swal.fire({
        title: 'Datos incompletos',
        text: 'Seleccione escuela, reserva recurrente y responsable de la tasa.',
        icon: 'error',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    if (!this.selection.entrenador) {
      Swal.fire({
        title: 'Entrenador requerido',
        text: 'Seleccione el responsable que corresponde a esta mensualidad.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    if (!this.getSelectedDetails().length) {
      Swal.fire({
        title: 'Sin mensualidades seleccionadas',
        text: 'Seleccione al menos una combinación de estudiante y período.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    if (!this.selection.students.every(student => this.studentBelongsToBaseReservation(student))) {
      this.handleError('Estudiantes no válidos', 'Seleccione únicamente estudiantes autorizados de la escuela elegida.');
      return;
    }

    if (this.userRole === 'Contribuyente' && !this.canCurrentContributorRegisterSelection()) {
      this.handleError(
        'Operación no permitida',
        'Solo puede registrar mensualidades de estudiantes a su cargo o de escuelas que representa.'
      );
      return;
    }

    try {
      this.isLoading = true;

      const schoolUuid = this.selection.school.uuid!;
      const baseUuid = this.selection.baseReservation.uuid;
      const basesActuales = await this.getAvailableBaseReservations(schoolUuid);
      const baseActual = basesActuales.find(reserva => reserva.uuid === baseUuid);
      if (!baseActual || schoolUuid !== this.selection.school?.uuid || baseUuid !== this.selection.baseReservation?.uuid) {
        throw new Error('La reserva base ya no está disponible para registrar mensualidades. Vuelva a seleccionar una reserva.');
      }
      this.selection.baseReservation = baseActual;
      await this.loadClasificadorMensualidad();
      await this.refreshPeriodRegistrations();
      if (this.hasSelectedRegisteredPeriod()) {
        throw new Error('Una o más mensualidades seleccionadas ya fueron registradas. Revise los períodos disponibles e intente nuevamente.');
      }
      const configurationErrors = this.validateMensualidadTariffConfiguration();
      if (configurationErrors.length > 0) throw new Error(configurationErrors.join('\n'));
      const reservaData = this.prepareReservaPeriodoData();
      const numeroTasa = await this.createTasaInRuat(reservaData);

      reservaData.numeroTasa = numeroTasa;

      await this.saveReservaPeriodo(reservaData);
      this.clearIssuedTasa();

      this.isLoading = false;
      this.notify('Mensualidad registrada correctamente.', 'success');
      this.completed = true;
      this.onCloseModal();
    } catch (error: any) {
      this.isLoading = false;
      this.handleError('Error', error?.message || 'No se pudo registrar la mensualidad.');
    }
  }

  getMonthName(month: number): string {
    return this.months.find(m => m.value === month)?.name || '';
  }

  getTotalAmount(): number {
    const monthlyCents = Math.round((this.getMonthlyAmount() + Number.EPSILON) * 100);
    return monthlyCents * this.getSelectedDetails().length / 100;
  }

  private getDefaultPeriodoMatch(): { mes: number; año: number; label: string } | undefined {
    if (!this.defaultPeriodo?.mesFiltro || !this.defaultPeriodo?.anioFiltro) {
      return undefined;
    }
    return this.catalogs.periods.find(periodo =>
      periodo.mes === Number(this.defaultPeriodo?.mesFiltro) &&
      periodo.año === Number(this.defaultPeriodo?.anioFiltro)
    );
  }

  private applyDefaultPeriodoSelection(): void {
    const defaultPeriodo = this.getDefaultPeriodoMatch();
    if (!defaultPeriodo) {
      return;
    }
    this.selection.month = defaultPeriodo.mes;
    this.selection.year = defaultPeriodo.año;
  }

  private getMonthlyAmount(): number {
    return Number(this.selection.school?.tarifaMensual || 0);
  }

  private async loadClasificadorMensualidad(): Promise<void> {
    const clasificadores = await firstValueFrom(this.clasificadorService.getAll());
    const matches = clasificadores.filter(item => item.activo !== false &&
      GlobalComponent.CLASIFICADORES_RUAT.MENSUALIDADES.includes(String(item.nombre || '').trim().toUpperCase()));
    if (matches.length !== 1 || !matches[0].uuid || !matches[0].codigo || !matches[0].tipoArancel) {
      this.clasificadorMensualidad = undefined;
      throw new Error('Debe existir un clasificador RUAT activo y completo para mensualidades.');
    }
    this.clasificadorMensualidad = matches[0];
  }

  private validateMensualidadTariffConfiguration(): string[] {
    const errors: string[] = [];
    const clasificadorRuat = this.clasificadorMensualidad;
    const monthlyAmount = this.getMonthlyAmount();

    if (!clasificadorRuat?.codigo) {
      errors.push('No se encontró el clasificador RUAT configurado para mensualidades.');
    }

    if (!clasificadorRuat?.tipoArancel) {
      errors.push('El clasificador RUAT de mensualidades no tiene tipo de arancel.');
    }

    if (clasificadorRuat && clasificadorRuat.activo === false) {
      errors.push('El clasificador RUAT de la tarifa mensual está inactivo.');
    }

    if (!Number.isFinite(monthlyAmount) || monthlyAmount <= 0) {
      errors.push('La escuela debe tener una tarifa mensual mayor a cero.');
    }

    return errors;
  }

  getReservaDisplayInfo(reserva: Reserva): string {
    const recurrente = reserva.reservaRecurrenteDto;
    if (!recurrente) return 'Reserva sin información';

    const campo = reserva.campoDeportivoDto?.nombre || 'Campo no especificado';
    const dias = recurrente.diasSemana || 'Días no especificados';
    const fechaInicio = this.parseLocalDate(recurrente.fechaInicio).toLocaleDateString('es-BO');
    const fechaFin = this.parseLocalDate(recurrente.fechaFin).toLocaleDateString('es-BO');

    return `${campo} - ${dias} (${fechaInicio} a ${fechaFin})`;
  }

  private parseLocalDate(value: Date | string | undefined): Date {
    if (!value) {
      return new Date();
    }
    if (typeof value === 'string') {
      const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      }
    }
    return new Date(value);
  }

  formatLocalDate(value: Date | string | undefined): string {
    return this.parseLocalDate(value).toLocaleDateString('es-BO');
  }

  private loadAllPeriodRegistrations(): void {
    this.periodRegistrationsLoaded = false;
    this.reservaPeriodoService.getAllWithoutPagination().subscribe({
      next: (response: any) => {
        const registrations = Array.isArray(response) ? response : response?.content;
        if (!Array.isArray(registrations)) {
          this.catalogs.periodRegistrations = [];
          this.periodRegistrationsLoaded = false;
          return;
        }
        this.catalogs.periodRegistrations = registrations;
        this.periodRegistrationsLoaded = true;
      },
      error: () => {
        this.catalogs.periodRegistrations = [];
        this.periodRegistrationsLoaded = false;
      }
    });
  }

  /** Reload immediately before RUAT so stale browser data cannot create a known duplicate. */
  private async refreshPeriodRegistrations(): Promise<void> {
    const response: any = await this.reservaPeriodoService.getAllWithoutPagination().toPromise();
    if (!Array.isArray(response)) {
      this.periodRegistrationsLoaded = false;
      throw new Error('No se pudo verificar las mensualidades ya registradas. Intente nuevamente.');
    }
    this.catalogs.periodRegistrations = response;
    this.periodRegistrationsLoaded = true;
  }

  private hasSelectedRegisteredPeriod(): boolean {
    return this.selection.students.some(estudiante =>
      this.catalogs.periods.some(periodo =>
        this.isPeriodoSelected(estudiante, periodo) && this.isPeriodoRegistrado(estudiante, periodo)
      )
    );
  }

  private prepareReservaPeriodoData(): any {
    const formValue = this.reservationForm.value;
    const detalles = this.getSelectedDetails();

    return {
      fechaCreacion: new Date().toISOString(),
      fechaReserva: new Date().toISOString(),
      estadoValidacion: EstadoValidacion.APROBADA,
      estadoReserva: EstadoReserva.PENDIENTE,
      tipoReserva: 'periodo',
      cancelacionAutomatica: false,
      fechaLimitePago: null,
      montoTotal: this.getTotalAmount(),
      clasificadorRuatId:
        this.clasificadorMensualidad?.uuid,
      observaciones: String(formValue.observaciones || '').trim(),

      esReservaGratuita: false,
      motivoGratuidad: null,

      campoDeportivoDto: {
        uuid: this.selection.baseReservation?.campoDeportivoDto?.uuid
      },
      contribuyenteDto: {
        uuid: this.selection.payer?.uuid
      },
      organizacionDto: {
        uuid: this.selection.school?.uuid
      },
      reservasPeriodoDtoList: detalles
    };
  }

  onContribuyenteChange(event: Event): void {
    const uuid = (event.target as HTMLSelectElement).value;
    this.selection.payer = this.contribuyentesDisponibles.find(item => item.uuid === uuid);
  }

  toggleEstudiante(estudiante: EstudianteEscuela, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked && !this.studentBelongsToBaseReservation(estudiante)) return;
    if (checked) {
      if (!this.selection.students.some(item => item.uuid === estudiante.uuid)) {
        this.selection.students = [...this.selection.students, estudiante];
      }
      const defaultPeriodo = this.getDefaultPeriodoMatch();
      if (defaultPeriodo && !this.isPeriodoRegistrado(estudiante, defaultPeriodo)) {
        this.selection.detailKeys.add(this.getDetailKey(estudiante.uuid!, defaultPeriodo.año, defaultPeriodo.mes));
      }
    } else {
      this.selection.students = this.selection.students.filter(item => item.uuid !== estudiante.uuid);
      const prefix = `${estudiante.uuid}|`;
      Array.from(this.selection.detailKeys)
        .filter(key => key.startsWith(prefix))
        .forEach(key => this.selection.detailKeys.delete(key));
    }
    this.updatePeriodSelectionControl(true);
    this.syncDefaultContribuyente();
  }

  selectAllVisibleStudents(): void {
    if (!this.selection.school || !this.selection.baseReservation || this.isLoading) return;
    for (const estudiante of this.estudiantesFiltrados) {
      if (!this.isEstudianteSelected(estudiante)) {
        this.toggleEstudiante(estudiante, { target: { checked: true } } as unknown as Event);
      }
    }
  }

  clearAllStudents(): void {
    this.selection.students = [];
    this.selection.detailKeys.clear();
    this.updatePeriodSelectionControl(true);
    this.syncDefaultContribuyente();
  }

  get allVisibleStudentsSelected(): boolean {
    const visible = this.estudiantesFiltrados;
    return visible.length > 0 && visible.every(student => this.isEstudianteSelected(student));
  }

  isEstudianteSelected(estudiante: EstudianteEscuela): boolean {
    return this.selection.students.some(item => item.uuid === estudiante.uuid);
  }

  togglePeriodo(estudiante: EstudianteEscuela, periodo: { mes: number; año: number }, event: Event): void {
    const key = this.getDetailKey(estudiante.uuid!, periodo.año, periodo.mes);
    if ((event.target as HTMLInputElement).checked) {
      if (!this.periodRegistrationsLoaded || this.isPeriodoRegistrado(estudiante, periodo)) {
        this.selection.detailKeys.delete(key);
        this.updatePeriodSelectionControl(true);
        return;
      }
      this.selection.detailKeys.add(key);
    } else {
      this.selection.detailKeys.delete(key);
    }
    this.updatePeriodSelectionControl(true);
  }

  isPeriodoSelected(estudiante: EstudianteEscuela, periodo: { mes: number; año: number }): boolean {
    return this.selection.detailKeys.has(this.getDetailKey(estudiante.uuid!, periodo.año, periodo.mes));
  }

  isPeriodoRegistrado(estudiante: EstudianteEscuela, periodo: { mes: number; año: number }): boolean {
    return this.catalogs.periodRegistrations.some(item =>
      item.estudianteEscuelaDto?.uuid === estudiante.uuid &&
      item.reservaDto?.organizacionDto?.uuid === this.selection.school?.uuid &&
      item.mes === periodo.mes &&
      item.año === periodo.año &&
      item.reservaDto?.estadoReserva !== EstadoReserva.CANCELADA &&
      item.reservaDto?.estadoReserva !== EstadoReserva.EXPIRADA
    );
  }

  getAvailableStudentsForPeriod(periodo: { mes: number; año: number }): EstudianteEscuela[] {
    return this.selection.students.filter(estudiante => !this.isPeriodoRegistrado(estudiante, periodo));
  }

  isPeriodColumnSelected(periodo: { mes: number; año: number }): boolean {
    const availableStudents = this.getAvailableStudentsForPeriod(periodo);
    return availableStudents.length > 0 && availableStudents.every(estudiante =>
      this.isPeriodoSelected(estudiante, periodo)
    );
  }

  isPeriodColumnPartiallySelected(periodo: { mes: number; año: number }): boolean {
    const availableStudents = this.getAvailableStudentsForPeriod(periodo);
    const selectedCount = availableStudents.filter(estudiante =>
      this.isPeriodoSelected(estudiante, periodo)
    ).length;
    return selectedCount > 0 && selectedCount < availableStudents.length;
  }

  togglePeriodColumn(periodo: { mes: number; año: number }, event: Event): void {
    if (!this.periodRegistrationsLoaded) return;

    const checked = (event.target as HTMLInputElement).checked;
    this.getAvailableStudentsForPeriod(periodo).forEach(estudiante => {
      const key = this.getDetailKey(estudiante.uuid!, periodo.año, periodo.mes);
      if (checked) {
        this.selection.detailKeys.add(key);
      } else {
        this.selection.detailKeys.delete(key);
      }
    });
    this.updatePeriodSelectionControl(true);
  }

  selectAvailablePeriods(estudiante: EstudianteEscuela): void {
    if (!this.periodRegistrationsLoaded) return;
    this.catalogs.periods.forEach(periodo => {
      if (!this.isPeriodoRegistrado(estudiante, periodo)) {
        this.selection.detailKeys.add(this.getDetailKey(estudiante.uuid!, periodo.año, periodo.mes));
      }
    });
    this.updatePeriodSelectionControl(true);
  }

  clearStudentPeriods(estudiante: EstudianteEscuela): void {
    const prefix = `${estudiante.uuid}|`;
    Array.from(this.selection.detailKeys)
      .filter(key => key.startsWith(prefix))
      .forEach(key => this.selection.detailKeys.delete(key));
    this.updatePeriodSelectionControl(true);
  }

  private updatePeriodSelectionControl(touched: boolean): void {
    const control = this.reservationForm.get('periodSelection');
    control?.setValue(this.selectedDetailsCount > 0, { emitEvent: false });
    if (touched) control?.markAsTouched();
  }

  private getDetailKey(estudianteUuid: string, año: number, mes: number): string {
    return `${estudianteUuid}|${año}-${mes}`;
  }

  private getSelectedDetails(): any[] {
    const details: any[] = [];
    this.selection.students.forEach(estudiante => {
      this.catalogs.periods.forEach(periodo => {
        if (this.isPeriodoSelected(estudiante, periodo)) {
          details.push({
            mes: periodo.mes,
            año: periodo.año,
            matricula: estudiante.matricula,
            disciplina: this.selection.school?.disciplina,
            entrenador: this.selection.entrenador,
            estudianteEscuelaDto: { uuid: estudiante.uuid },
            reservaRecurrenteBaseDto: { uuid: this.selection.baseReservation?.uuid }
          });
        }
      });
    });
    return details;
  }

  private syncDefaultContribuyente(): void {
    const candidates = this.contribuyentesDisponibles;
    if (this.userRole === 'Contribuyente') {
      this.selection.payer = candidates[0];
      this.reservationForm.patchValue({ contribuyente: this.selection.payer?.uuid || '' });
      return;
    }
    const reservationContributor = this.selection.baseReservation?.contribuyenteDto;
    const defaultPayer = reservationContributor?.uuid
      ? candidates.find(item => item.uuid === reservationContributor.uuid)
      : undefined;

    if (defaultPayer) {
      this.selection.payer = defaultPayer;
    } else if (!this.selection.payer || !candidates.some(item => item.uuid === this.selection.payer?.uuid)) {
      this.selection.payer = candidates[0];
    }
    this.reservationForm.patchValue({ contribuyente: this.selection.payer?.uuid || '' });
  }

  private createTasaInRuat(reservaData: any): Promise<string> {
    return new Promise((resolve, reject) => {
      const tasaExistente = this.getIssuedTasa();
      if (tasaExistente) {
        resolve(tasaExistente);
        return;
      }
      const contribuyente = this.selection.payer;

      if (!contribuyente?.codigoContribuyente) {
        reject(new Error('Falta el código de contribuyente para registrar en RUAT.'));
        return;
      }

      const clasificadorRuat = this.clasificadorMensualidad;

      if (!clasificadorRuat?.codigo || !clasificadorRuat?.tipoArancel) {
        reject(new Error('La tarifa no tiene un clasificador RUAT válido.'));
        return;
      }

      const totalAmount = this.getTotalAmount();

      const ruatData = {
        codigoContribuyente: contribuyente.codigoContribuyente,
        datosConcepto: [
          {
            codigoClasificador: clasificadorRuat.codigo,
            tipoArancel: clasificadorRuat.tipoArancel,
            monto: totalAmount.toFixed(2)
          }
        ],
        observacion: reservaData.observaciones
      };

      const ruatValidationErrors = this.validateRuatRegistrationData(ruatData);
      if (ruatValidationErrors.length > 0) {
        reject(new Error(ruatValidationErrors.join('\n')));
        return;
      }

      this.ruatService.createTasa(ruatData, contribuyente.codigoContribuyente).subscribe({
        next: (response: any) => {
          const ruatData = this.ruatService.getResponseData(response);
          if (!this.ruatService.canContinue(response) || !ruatData?.numeroTasa) {
            reject(
              new Error(
                this.ruatService.getResponseMessage(response, 'RUAT no devolvió un número de tasa válido.')
              )
            );
            return;
          }

          const numeroTasa = String(ruatData.numeroTasa);
          this.rememberIssuedTasa(numeroTasa);
          resolve(numeroTasa);
        },
        error: (error) => {
          reject(
            new Error(
              this.ruatService.getResponseMessage(error, 'Error de conexión con RUAT.')
            )
          );
        }
      });
    });
  }

  private saveReservaPeriodo(reservaData: any): Promise<Reserva> {
    return new Promise((resolve, reject) => {
      this.reservaService.create(reservaData).subscribe({
        next: (response: any) => {
          resolve(response);
        },
        error: (error) => {
          reject(
            new Error(
              error?.error?.message ||
              error?.error?.payload ||
              error?.message ||
              'No se pudo registrar la mensualidad.'
            )
          );
        }
      });
    });
  }

  /** If the browser receives a RUAT tasa but the local save fails, retry the
   * same registration with that tasa instead of emitting a second charge. */
  private issuedTasaStorageKey(): string {
    const detalles = this.getSelectedDetails()
      .map(detalle => `${detalle.reservaRecurrenteBaseDto?.uuid}:${detalle.estudianteEscuelaDto?.uuid}:${detalle.año}-${detalle.mes}`)
      .sort();
    const legacyKey = `mensualidad-tasa:${JSON.stringify({
      pagador: this.selection.payer?.uuid,
      escuela: this.selection.school?.uuid,
      total: this.getTotalAmount(),
      detalles
    })}`;
    return legacyKey + ':clasificador:' + (this.clasificadorMensualidad?.uuid || '')
      + ':observacion:' + encodeURIComponent(String(this.reservationForm.get('observaciones')?.value || '').trim());
  }

  private getIssuedTasa(): string | null {
    try {
      const key = this.issuedTasaStorageKey();
      const legacyKey = key.split(':clasificador:')[0];
      const legacyTasa = localStorage.getItem(legacyKey);
      if (legacyTasa) {
        throw new Error('Existe una tasa anterior pendiente. Verifique ese registro antes de continuar.');
      }
      const otherKey = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
        .find(candidate => candidate !== null && candidate !== key && candidate.startsWith(legacyKey + ':clasificador:'));
      if (otherKey && localStorage.getItem(otherKey)) {
        throw new Error('Existe una tasa anterior con datos diferentes. Verifique ese registro antes de continuar.');
      }
      return localStorage.getItem(key);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Existe una tasa anterior')) throw error;
      return null;
    }
  }

  private rememberIssuedTasa(numeroTasa: string): void {
    try { localStorage.setItem(this.issuedTasaStorageKey(), numeroTasa); } catch { /* storage is optional */ }
  }

  private clearIssuedTasa(): void {
    try { localStorage.removeItem(this.issuedTasaStorageKey()); } catch { /* storage is optional */ }
  }

  private validateRuatRegistrationData(ruatData: any): string[] {
    const errors: string[] = [];
    const concepts = Array.isArray(ruatData?.datosConcepto) ? ruatData.datosConcepto : [];

    if (!ruatData?.codigoContribuyente) {
      errors.push('Falta el código de contribuyente RUAT.');
    }

    if (concepts.length === 0) {
      errors.push('La tasa debe tener al menos un concepto.');
    }

    concepts.forEach((concepto: any, index: number) => {
      const item = `Concepto ${index + 1}`;
      const amount = Number(String(concepto?.monto ?? '').replace(',', '.'));

      if (!concepto?.codigoClasificador) {
        errors.push(`${item}: falta el clasificador RUAT.`);
      }

      if (!concepto?.tipoArancel) {
        errors.push(`${item}: falta el tipo de arancel.`);
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        errors.push(`${item}: el monto debe ser mayor a cero.`);
      }
    });

    if (!String(ruatData?.observacion || '').trim()) {
      errors.push('Falta la observación para el registro de la tasa.');
    }

    return errors;
  }

  private isDateWithinReserva(date: Date, reserva: Reserva): boolean {
    const recurrente = reserva.reservaRecurrenteDto;
    if (!recurrente?.fechaInicio || !recurrente?.fechaFin) return false;

    const inicio = this.parseLocalDate(recurrente.fechaInicio);
    const fin = this.parseLocalDate(recurrente.fechaFin);

    inicio.setHours(0, 0, 0, 0);
    fin.setHours(23, 59, 59, 999);

    return date >= inicio && date <= fin;
  }

  private getConfiguredEntrenador(): string | undefined {
    return this.selection.baseReservation?.organizacionDto?.entrenador?.trim() ||
      this.selection.school?.entrenador?.trim();
  }

  private getDefaultEntrenador(): string | undefined {
    const representatives = this.getSchoolRepresentatives(this.selection.school);

    const reservationContributor = this.selection.baseReservation?.contribuyenteDto;
    const reservationRepresentative = representatives.find(representative =>
      this.samePerson(representative, reservationContributor)
    );
    if (reservationRepresentative) {
      return this.getRepresentativeDisplayName(reservationRepresentative);
    }

    if (representatives.length === 1 && this.singleRepresentativeMatchesTrainer(representatives[0])) {
      return this.getRepresentativeDisplayName(representatives[0]);
    }
    if (!representatives.length) {
      return this.getConfiguredEntrenador();
    }
    return undefined;
  }

  private singleRepresentativeMatchesTrainer(representative?: Contribuyente): boolean {
    const trainerTokens = this.normalizePersonName(this.getConfiguredEntrenador()).split(' ');
    const representativeTokens = this.normalizePersonName(this.getRepresentativeDisplayName(representative)).split(' ');

    return trainerTokens.length >= 2 && representativeTokens.length >= 2 &&
      trainerTokens[0] === representativeTokens[0] && trainerTokens[1] === representativeTokens[1];
  }

  private getRepresentativeDisplayName(representative?: Contribuyente): string {
    return String(representative?.nombreCompleto ||
      `${representative?.nombre || ''} ${representative?.primerApellido || ''} ${representative?.segundoApellido || ''}`)
      .trim()
      .replace(/\s+/g, ' ');
  }

  private samePerson(first?: Contribuyente, second?: Contribuyente): boolean {
    if (!first || !second) return false;
    if (first.uuid && second.uuid) return first.uuid === second.uuid;

    return this.normalizePersonName(this.getRepresentativeDisplayName(first)) ===
      this.normalizePersonName(this.getRepresentativeDisplayName(second));
  }

  private normalizePersonName(value?: string): string {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  }

  private uniqueContribuyentes(candidates: (Contribuyente | undefined)[]): Contribuyente[] {
    const unique = new Map<string, Contribuyente>();
    candidates.forEach(candidate => {
      if (candidate?.uuid) unique.set(candidate.uuid, candidate);
    });
    return Array.from(unique.values());
  }

  private getSchoolRepresentatives(school?: Organizacion): Contribuyente[] {
    const representatives = (school?.representantesDto || [])
      .map(rep => rep.contribuyenteDto)
      .filter((rep): rep is Contribuyente => !!rep?.uuid);
    return representatives;
  }

  private currentUserRepresentsSelectedSchool(): boolean {
    const userUuid = this.userData?.uuid;
    const school = this.selection.school;
    if (!userUuid || !school) {
      return false;
    }
    return this.getSchoolRepresentatives(school).some(rep => rep.uuid === userUuid) ||
      (this.userData?.organizacionesRepresentadas || []).some((org: Organizacion) => org.uuid === school.uuid);
  }

  private currentContributorCanManageStudent(estudiante: EstudianteEscuela): boolean {
    const userUuid = this.userData?.uuid;
    if (!userUuid) {
      return false;
    }
    return estudiante.contribuyenteDto?.uuid === userUuid || this.currentUserRepresentsSelectedSchool();
  }

  private canCurrentContributorRegisterSelection(): boolean {
    const userUuid = this.userData?.uuid;
    const payerUuid = this.selection.payer?.uuid;
    if (!userUuid || !payerUuid || !this.selection.students.length) {
      return false;
    }
    const canManageStudents = this.selection.students.every(estudiante =>
      this.currentContributorCanManageStudent(estudiante)
    );
    if (!canManageStudents) {
      return false;
    }
    return payerUuid === userUuid;
  }

  private getOrganizations(): void {
    this.organizationService.getAll().subscribe({
      next: (response: any) => {
        this.catalogs.organizations = response?.content || response || [];
        this.organizationsLoaded = true;
        this.refreshSchoolOptions();
      },
      error: () => {
        this.catalogs.organizations = [];
      }
    });
  }

  private getStudents(): void {
    this.estudianteService.getAll().subscribe({
      next: (response: any) => {
        this.estudiantes = response?.content || response || [];
        this.studentsLoaded = true;
        this.refreshSchoolOptions();
        if (this.userRole === 'Contribuyente' && !this.estudiantes.some(student => student.activo !== false)) {
          this.handleError('No puede registrar mensualidades',
            'Su usuario no tiene estudiantes a cargo, por lo que no puede registrar mensualidades.');
        }
      },
      error: () => {
        this.estudiantes = [];
      }
    });
  }

  onCloseModal(): void { void this.backToList(); }

  private notify(message: string, type: any): void {
    Swal.fire({
      title: message,
      icon: type,
      timer: 4000,
      timerProgressBar: true,
      showConfirmButton: false
    });
  }

  private handleError(title: string, message: string): void {
    this.isLoading = false;
    Swal.fire({
      title,
      text: message,
      icon: 'error',
      confirmButtonText: 'Entendido'
    });
  }

    private pageRouter = inject(Router);
  private pageRoute = inject(ActivatedRoute);
  private pageAuth = inject(AuthenticationService);
  completed = false;

  initializePageContext(): void {
    this.canActivate = this.pageAuth.hasPermission('/reservations/schools');
    const month = Number(this.pageRoute.snapshot.queryParamMap.get('mes'));
    const year = Number(this.pageRoute.snapshot.queryParamMap.get('anio'));
    this.defaultPeriodo = {
      mesFiltro: Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined,
      anioFiltro: Number.isInteger(year) && year >= 1900 && year <= 9999 ? year : undefined
    };
  }

  get hasPendingChanges(): boolean {
    return !this.completed && (
      this.reservationForm?.dirty || !!this.selection.school ||
      this.selection.students.length > 0 || this.selection.detailKeys.size > 0);
  }

  async backToList(): Promise<void> {
    if (this.isLoading) return;
    if (!this.hasPendingChanges) {
      await this.pageRouter.navigate(['/reservations/schools']);
      return;
    }
    const result = await Swal.fire({
      title: '¿Salir del registro?',
      text: 'Se perderán la selección de estudiantes, los meses y los datos que aún no registró.',
      icon: 'warning', showCancelButton: true,
      confirmButtonText: 'Salir sin registrar', cancelButtonText: 'Continuar registro',
      focusCancel: true
    });
    if (result.isConfirmed) {
      await this.pageRouter.navigate(['/reservations/schools']);
    }
  }

}
