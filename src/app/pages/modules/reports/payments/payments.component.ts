import { Component, ElementRef, ViewChild } from '@angular/core';
import { Spanish } from 'flatpickr/dist/l10n/es';
import { ReportsService } from 'src/app/core/services/api/reportes.service';
import { StatusUtils } from 'src/app/core/constants/Estados';

@Component({
  selector: 'app-payments',
  templateUrl: './payments.component.html',
  styleUrl: './payments.component.scss'
})
export class PaymentsCompoment {
  breadCrumbItems!: Array<{}>;
  title = 'Reporte de Pagos';
  showLoading: boolean = false; 

  date!: { from: Date, to: Date };
  Spanish = Spanish; 
  incomeType = 'TODO';
  paymentStatus = 'PAGADO';
  incomeTypeOptions = [
    { value: 'TODO', label: 'Todos los tipos' },
    { value: 'puntuales', label: 'Puntuales y puntuales rezagadas' },
    { value: 'recurrentes', label: 'Recurrentes' },
    { value: 'mensualidades', label: 'Mensualidades de escuelas' },
    { value: 'servicios', label: 'Servicios' },
    { value: 'borderoux', label: 'Borderoux' }
  ];
  paymentStatusOptions = [
    { value: 'TODO', label: 'Todos los estados de pago' },
    ...StatusUtils.getPaymentStatusOptions()
  ];

  @ViewChild('pdfViewer') pdfViewer!: ElementRef;

  constructor(private reportsService: ReportsService) {}

  async ngOnInit() {
    this.breadCrumbItems = [
      { label: 'Reportes' },
      { label: this.title, active: true }
    ];
  }

  applyFilters() {
    if (!this.date?.from || !this.date?.to) {
      alert('Por favor seleccione un rango de fechas');
      return;
    }

    const fecha_ini = this.formatDateToDDMMYYYY(new Date(this.date.from));
    const fecha_fin = this.formatDateToDDMMYYYY(new Date(this.date.to));
    this.showLoading = true;
    this.generatePdfReport(fecha_ini, fecha_fin, this.incomeType, this.paymentStatus);
  }

  private formatDateToDDMMYYYY(date: Date): string {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }
  
  /* API Services */
  private generatePdfReport(fecha_ini: string, fecha_fin: string, tipoIngreso: string, estadoPago: string) {
    this.reportsService.getPaymentsReport(fecha_ini, fecha_fin, tipoIngreso, estadoPago).subscribe(
      (data: ArrayBuffer) => {
        const file = new Blob([data], { type: 'application/pdf' });
        const fileURL = URL.createObjectURL(file);
        this.pdfViewer.nativeElement.data = fileURL;
        this.showLoading = false;
      },
      (error) => {
        this.showLoading = false;
        alert('Error al generar el reporte');
      }
    );
  }
}