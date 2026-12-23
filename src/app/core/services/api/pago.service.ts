import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { Observable } from 'rxjs';

import { Pago } from '../../models/pago.model';
import { apiGet, apiPost, apiPut } from '../apiResponses';

@Injectable({
  providedIn: 'root'
})

export class PagoService {
  apiUrl = environment.backendUrl + '/pagos';

  constructor(private http: HttpClient) { }

  getAll(): Observable<any[]> {
    return apiGet<any[]>(this.http, this.apiUrl, 'obtener pagos');
  }

  getByDate(fechaIni: Date, fechaFin: Date): Observable<any[]> {
    const params = new HttpParams()
      .set('fechaIni', this.formatDate(fechaIni))
      .set('fechaFin', this.formatDate(fechaFin));

    return apiGet<any[]>(this.http, `${this.apiUrl}/fechas`, 'obtener pagos por rango de fechas', { params });
  }

  private formatDate(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  }

  getByUuid(uuid: String): Observable<any> {
    return apiGet<any>(this.http, `${this.apiUrl}/${uuid}`, `obtener pago (${uuid})`);
  }

  save(data: any): Observable<any> {
    return apiPost<any>(this.http, this.apiUrl, data, 'guardar pago');
  }

  update(data: any): Observable<any> {
    return apiPut<any>(this.http, this.apiUrl, data, 'actualizar pago');
  }

}
