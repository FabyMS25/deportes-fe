export const environment = {
  production: false,

  backendUrl: '/api',
  assetsUrl: window.location.origin,

  EmailJS: {
    idService: 'service_auth',
    idTemplate: 'template_6htavso',
    idTemplatePasswordReset: 'template_m93u8sa',
    publicKey: 'X9362U1QpUzthcHGT',
    idServiceReservation: 'service_8fw4clg',
    idTemplateReservation: 'template_cwykhov',
    publicKeyReservation: 'LvRUPzE2ZiLeZy93H'
  },

  // Keep local development independent of the production ArcGIS API key.
  mapTiles: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  },
};
