export const environment = {
  production: true,
  subscriberId: "66acdd37aa4218d126588112",
  applicationIdentifier: "uo-XSwSEFlyM",
  
  backendUrl: '/api',
  assetsUrl: window.location.origin,

  EmailJS:{
    idService:'service_auth',
    idTemplate:'template_6htavso',
    idTemplatePasswordReset:'template_m93u8sa',
    publicKey:'X9362U1QpUzthcHGT',
    idServiceReservation:'service_8fw4clg',
    idTemplateReservation:'template_cwykhov',
    publicKeyReservation:'LvRUPzE2ZiLeZy93H'
  },

  leaflet_key: 'AAPKadc3f8c4eef24ed9a1661108b18757e3GCFAMQ9s5jtK-QxcX8Iyz34ROvTYWRjf8BELicUVCvNX3Dbw5NJ6KJ46CYUvYjsx',
  mapTiles: {
    // Do not use the public OSM tile servers in production. They are volunteer-run
    // and can block high-volume application traffic (HTTP 403).
    url: 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/streets/static/tile/{z}/{y}/{x}?token=AAPKadc3f8c4eef24ed9a1661108b18757e3GCFAMQ9s5jtK-QxcX8Iyz34ROvTYWRjf8BELicUVCvNX3Dbw5NJ6KJ46CYUvYjsx',
    attribution: '&copy; <a href="https://www.esri.com/">Esri</a>'
  },
  recaptcha: {
    siteKey: '6LcDpuIpAAAAAIAyzT8MyfVAZYc48aZUJeDDeBH4',
  },
};
