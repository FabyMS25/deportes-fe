import { Component, ElementRef, ViewChild, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Spanish } from 'flatpickr/dist/l10n/es.js';
import { ComplejoDeportivo } from 'src/app/core/models/complejoDeportivo.model';
import { FacilitiesService } from 'src/app/core/services/api/facilities.service';
import { ReportsService } from 'src/app/core/services/api/reportes.service';
import { StatusUtils } from 'src/app/core/constants/Estados';
import { OrganizacionService } from 'src/app/core/services/api/organizacion.service';
import { EstudianteEscuelaService } from 'src/app/core/services/api/estudianteEscuela.service';
import { Organizacion } from 'src/app/core/models/organizacion.model';
import { EstudianteEscuela } from 'src/app/core/models/EstudianteEscuela.model';
import { TipoOrganizacion } from 'src/app/core/constants/Features';
import { TipoCobro } from 'src/app/core/constants/TipoCobro';

@Component({
  selector: 'app-reports',
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss'
})
export class ListReportComponent implements OnInit {

  breadCrumbItems!: Array<{}>;
  title = 'Reporte';
  showLoading: boolean = false; 

  date!: { from: Date, to: Date };
  Spanish = Spanish; 
  
  complejosList: ComplejoDeportivo[] = [];
  organizationsEscuelasList: Organizacion[]=[];
  organizationsList: Organizacion[]=[];
  estudiantesList: EstudianteEscuela[]=[];
  reportType: string = 'mensual';
  status: string = 'TODO';
  paymentStatus: string = 'TODO';
  dateCorte: Date = new Date();
  paymentType: string = 'TODO';
  cancha: string = 'TODO';
  escuelita: string = 'TODO';
  estudiante: string = 'TODO';
  matricula: string = '';

  vistaMensual: string = 'detalle';
  contribuyente: string = '';
  
  vistaMensualOptions = [
    { value: 'detalle', label: 'Detalle general' },
    { value: 'estudiante', label: 'Por estudiante' },
    { value: 'resumen', label: 'Resumen por escuela' }
  ];
  statusOptions = [
    { value: 'TODO', label: 'Todos los estados' },
    ...StatusUtils.getReservationStatusOptions()
  ];
  paymentStatusOptions = [
    { value: 'TODO', label: 'Todos los estados de pago' },
    ...StatusUtils.getPaymentStatusOptions()
  ];
  reportTypeOptions = [
    { value: 'puntual', label: 'Reservas Puntuales' },
    { value: 'resagados', label: 'Reservas Puntuales Rezagadas' },
    { value: 'recurrente', label: 'Reservas Recurrentes' },
    { value: 'mensual', label: 'Reporte Mensualidades Escuelas' },
    { value: 'borderoux', label: 'Reporte Borderoux' },
    { value: 'services', label: 'Liquidaciones de Servicios' },
    { value: 'resume', label: 'Resumen de datos activos' }
  ];

  paymentTypeOptions = TipoCobro

  @ViewChild('pdfViewer') pdfViewer!: ElementRef;

  constructor(
    private route: ActivatedRoute,
    private reportsService: ReportsService, 
    private complejoService: FacilitiesService,
    private organizationService: OrganizacionService,
    private estudianteEscuelaService: EstudianteEscuelaService
  ) {}

  async ngOnInit() {    
    this.route.paramMap.subscribe(params => {
      const tipoReporte = params.get('tipoReporte');
      const reportType = tipoReporte ?? this.route.snapshot.routeConfig?.path;
      if (reportType && ['mensual', 'puntual', 'resagados', 'recurrente', 'borderoux', 'services', 'resume'].includes(reportType)) {
        this.reportType = reportType;
        this.updateTitle();
      }
    });
    this.breadCrumbItems = [
      { label: 'Reportes' },
      { label: this.title, active: true }
    ];      
    this.getFacilities();
    this.getSchools(TipoOrganizacion.ESCUELA_MUNICIPAL);
    this.getStudents();
  }

  private updateTitle() {
    switch (this.reportType) {
      case 'puntual':
        this.title = 'Reservas Puntuales';
        break;
      case 'recurrente':
        this.title = 'Reservas Recurrentes';
        break;
      case 'borderoux':
        this.title = 'Liquidaciones Borderoux';
        break;
      case 'resagados':
        this.title = 'Reservas Puntuales Rezagadas';
        break;
      case 'services':
        this.title = 'Liquidaciones de Servicios';
        break;
      case 'resume':
        this.title = 'Resumen de datos activos';
        break;
      case 'mensual':
      default:
        this.title = 'Reservas Mensuales';
        break;
    }
    this.breadCrumbItems = [
      { label: 'Reportes' },
      { label: this.title, active: true }
    ];
  }

  applyFilters() {
    if (this.reportType === 'resume') {
      this.showLoading = true;
      this.reportsService.getActiveSummaryReport(
        this.formatDateToDDMMYYYY(new Date(this.dateCorte))
      ).subscribe({
        next: data => {
          this.displayPDF(data);
          this.showLoading = false;
        },
        error: error => {
          console.error('Error generating active data summary:', error);
          this.showLoading = false;
          alert('Error al generar el resumen de datos activos');
        }
      });
      return;
    }
    if (!this.date || !this.date.from || !this.date.to) {
      alert('Por favor seleccione un rango de fechas');
      return;
    }
    const fechaIni = this.formatDateToDDMMYYYY(new Date(this.date.from));
    const fechaFin = this.formatDateToDDMMYYYY(new Date(this.date.to));
    this.showLoading = true;
    switch (this.reportType) {
      case 'puntual':
        this.generatePuntualesReport(fechaIni, fechaFin);
        break;
      case 'recurrente':
        this.generateRecurrentesReport(fechaIni, fechaFin);
        break;
      case 'mensual':
        this.generateMensualesReport(fechaIni, fechaFin);
        break;
      case 'borderoux':
        this.generateBorderouxReport(fechaIni, fechaFin);
        break;
      case 'resagados':
        this.generateResagadosReport(fechaIni, fechaFin);
        break;
      case 'services':
        this.generateServicesReport(fechaIni, fechaFin);
        break;
      default:
        this.generateMensualesReport(fechaIni, fechaFin);
        break;
    }
  }

  private generateBorderouxReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getBorderouxReport(
      fechaIni,
      fechaFin,
      this.status,
      this.cancha,
      this.escuelita,
      this.paymentStatus
    ).subscribe({
      next: (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      error: error => {
        console.error('Error generating Borderoux report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de liquidaciones Borderoux');
      }
    });
  }

  private generateResagadosReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getResagadosReport(
      fechaIni, fechaFin, this.status, this.cancha, this.escuelita, this.paymentStatus
    ).subscribe({
      next: data => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      error: error => {
        console.error('Error generating puntual rezagadas report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de reservas puntuales rezagadas');
      }
    });
  }

  private generateServicesReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getServicesReport(
      fechaIni, fechaFin, this.status, this.cancha, this.escuelita, this.paymentStatus
    ).subscribe({
      next: data => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      error: error => {
        console.error('Error generating services liquidation report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de liquidaciones de servicios');
      }
    });
  }

  private formatDateToDDMMYYYY(date: Date): string {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }

  private generatePuntualesReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getPuntualReport(
      fechaIni, 
      fechaFin, 
      this.paymentType, 
      this.status,
      this.cancha,
      this.paymentStatus
    ).subscribe(
      (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      (error) => {
        console.error('Error generating reservas report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de reservas puntuales');
      }
    );
  }

  private generateRecurrentesReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getRecurrentReport(
      fechaIni, 
      fechaFin, 
      this.paymentType, 
      this.status,
      this.cancha,
      this.paymentStatus
    ).subscribe(
      (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      (error) => {
        console.error('Error generating recurrentes report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de reservas recurrentes');
      }
    );
  }

  private generateMensualesReport(fechaIni: string, fechaFin: string) {
    switch (this.vistaMensual) {
      case 'estudiante':
        this.generateStudentMonthlyReport(fechaIni, fechaFin);
        break;
      case 'resumen':
        this.generateMensualResumen(fechaIni, fechaFin);
        break;
      case 'detalle':
      default:
        this.generateGeneralMonthlyReport(fechaIni, fechaFin);
        break;
    }
  }

  private generateMensualResumen(fechaIni: string, fechaFin: string) {
    const contribuyenteParam =
      this.contribuyente.trim() || 'TODO';
    this.reportsService.getMensualResumen(
      fechaIni,
      fechaFin,
      this.status,
      this.escuelita,
      contribuyenteParam,
      this.paymentStatus
    ).subscribe(
      (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      (error) => {
        console.error(
          'Error generating resumen mensual report:',
          error
        );
        this.showLoading = false;
        alert(
          'Error al generar el reporte simple de mensualidades'
        );
      }
    );
  }
getVistaMensualLabel(): string {
  const option = this.vistaMensualOptions.find(
    opt => opt.value === this.vistaMensual
  );

  return option ? option.label : this.vistaMensual;
}
  private generateGeneralMonthlyReport(fechaIni: string, fechaFin: string) {
    this.reportsService.getMonthlyReport(
      fechaIni, 
      fechaFin, 
      this.status,
      this.escuelita,
      this.paymentStatus
    ).subscribe(
      (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      (error) => {
        console.error('Error generating mensuales report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de reservas mensuales');
      }
    );
  }

  private generateStudentMonthlyReport(fechaIni: string, fechaFin: string) {
    const matriculaParam = this.matricula.trim() || 'TODO';
    this.reportsService.getStudentMonthlyReport(
      fechaIni, 
      fechaFin, 
      this.status,
      matriculaParam,
      this.estudiante,
      this.paymentStatus
    ).subscribe(
      (data: ArrayBuffer) => {
        this.displayPDF(data);
        this.showLoading = false;
      },
      (error) => {
        console.error('Error generating student mensuales report:', error);
        this.showLoading = false;
        alert('Error al generar el reporte de reservas mensuales por estudiante');
      }
    );
  }

  private shouldUseStudentMonthlyReport(): boolean {
    return this.estudiante !== 'TODO' || this.matricula.trim() !== '';
  }

  private displayPDF(data: ArrayBuffer) {
    const file = new Blob([data], { type: 'application/pdf' });
    const fileURL = URL.createObjectURL(file);
    this.pdfViewer.nativeElement.data = fileURL;
  }

  getStatusLabel(statusValue: string): string {
    const option = this.statusOptions.find(opt => opt.value === statusValue);
    return option ? option.label : statusValue;
  }

  getPaymentStatusLabel(statusValue: string): string {
    const option = this.paymentStatusOptions.find(opt => opt.value === statusValue);
    return option ? option.label : statusValue;
  }

  getPaymentTypeLabel(paymentValue: string): string {
    const option = this.paymentTypeOptions.find(opt => opt.value === paymentValue);
    return option ? option.label : paymentValue;
  }

  getReportTypeLabel(): string {
    const option = this.reportTypeOptions.find(opt => opt.value === this.reportType);
    return option ? option.label : this.reportType;
  }

  getDateRangeLabel(): string {
    if (this.reportType === 'resume') return 'Fecha de corte';
    if (this.reportType === 'borderoux' || this.reportType === 'resagados') return 'Intervalo de fechas de actividad';
    if (this.reportType === 'services') return 'Intervalo de fechas del servicio';
    return this.reportType === 'puntual'
      ? 'Intervalo de fechas de uso'
      : this.reportType === 'recurrente'
        ? 'Intervalo de fechas programadas'
        : this.reportType === 'mensual'
          ? 'Mes/año de la mensualidad'
          : 'Intervalo de fechas';
  }

  getCanchaLabel(canchaValue: string): string {
    if (canchaValue === 'TODO') return 'Todos los complejos';
    const complejo = this.complejosList.find(c => c.nombre === canchaValue);
    return complejo ? complejo.nombre : canchaValue;
  }

  getSchoolLabel(escuelitaValue: string): string {
    if (escuelitaValue === 'TODO') return 'Todas las Escuelas';
    const option = this.organizationsEscuelasList.find((opt) => opt.nombre === escuelitaValue);
    return option ? option.nombre : escuelitaValue;
  }

  getOrganizationLabel(organizationValue: string): string {
    if (organizationValue === 'TODO') return 'Todas las organizaciones';
    const option = this.organizationsList.find((item) => item.nombre === organizationValue);
    return option ? option.nombre : organizationValue;
  }

  getStudentLabel(estudianteValue: string): string {
    if (estudianteValue === 'TODO') return 'Todos los estudiantes';
    const estudiante:any = this.estudiantesList.find(e => e.nombreCompleto === estudianteValue);
    return estudiante ? estudiante.nombreCompleto : estudianteValue;
  }

  getMatriculaLabel(): string {
    if (!this.matricula.trim()) return 'Todas las matrículas';
    return this.matricula;
  }

  onStudentChange() {
    if (this.estudiante !== 'TODO') {
      const selectedEstudiante = this.estudiantesList.find(e => e.nombreCompleto === this.estudiante);
      if (selectedEstudiante) {
        this.matricula = selectedEstudiante.matricula ?? '';
      }
    } else {
      this.matricula = '';
    }
  }

  onMatriculaInput() {
    if (this.matricula.trim()) {
      const selectedEstudiante:any = this.estudiantesList.find(e => e.matricula === this.matricula.trim());
      if (selectedEstudiante) {
        this.estudiante = selectedEstudiante.nombreCompleto;
      } else {
        this.estudiante = 'TODO';
      }
    } else {
      this.estudiante = 'TODO';
    }
  }

  clearMatricula() {
    this.matricula = '';
    this.estudiante = 'TODO';
  }

  private getFacilities() {
    this.complejoService.getAll().subscribe({
      next: (data: any) => {
        this.complejosList = data;
      },
      error: (error) => {
        console.error('Error loading complejos:', error);
      }
    });
  }

  private getSchools(type:string) {
    this.organizationService.getAll().subscribe({
      next: (data: any) => {
        const list = data.content || data;
        this.organizationsList = list;
        this.organizationsEscuelasList = list.filter((item:Organizacion)=>
          item.tipoOrganizacion === TipoOrganizacion.ESCUELA_MUNICIPAL
        );
      },
      error: (error) => {
        console.error('Error loading complejos:', error);
      }
    });
  }

  private getStudents() {
    this.estudianteEscuelaService.getAll().subscribe({
      next: (data: any) => {
        this.estudiantesList = data;
      },
      error: (error) => {
        console.error('Error loading estudiantes:', error);
      }
    });
  }
}
