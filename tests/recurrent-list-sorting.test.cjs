const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const componentPath = 'src/app/pages/modules/booking-recurrent/booking-recurrent.component.ts';
const componentSource = ts.createSourceFile(
  componentPath,
  fs.readFileSync(componentPath, 'utf8'),
  ts.ScriptTarget.Latest,
  true
);
const componentNode = componentSource.statements.find(
  node => ts.isClassDeclaration(node) && node.name?.text === 'BookingRecurrentComponent'
);
const members = ['sortBy', 'getRecurrentReservationFilters'].map(name => {
  const member = componentNode.members.find(item => item.name?.getText(componentSource) === name);
  assert.ok(member, `Missing BookingRecurrentComponent member ${name}`);
  return member.getText(componentSource);
});
const testModule = { exports: {} };
const javascript = ts.transpileModule(
  `class UnderTest { ${members.join('\n')} } module.exports = UnderTest;`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText;
vm.runInNewContext(javascript, {
  module: testModule,
  exports: testModule.exports,
  TipoOrganizacion: { ASOCIACION: 'ASOCIACION' },
  FiltroOrganizacionReserva: {
    CON_ORGANIZACION: 'CON_ORGANIZACION',
    SIN_ORGANIZACION: 'SIN_ORGANIZACION'
  }
});

test('recurrent list requests newest updated reservations first', () => {
  const Component = testModule.exports;
  const component = Object.assign(new Component(), {
    sortDirection: 'desc',
    filters: {
      tab: 0,
      searchTerm: '',
      estadoReserva: '',
      estadoValidacion: '',
      categoria: '',
      tipoContribuyente: '',
      tipoOrganizacion: '',
      activo: '',
      fromDate: null,
      toDate: null
    }
  });

  const filters = component.getRecurrentReservationFilters();
  assert.equal(filters.sortBy, 'reservaDto.fechaActualizacion');
  assert.equal(filters.sortDirection, 'desc');
});

test('recurrent backend sort maps update date to the reservation timestamp', () => {
  const backendPath = '../deportes-be/src/main/java/com/gamq/deportes/service/implement/ReservaServiceImpl.java';
  const backendSource = fs.readFileSync(backendPath, 'utf8');

  assert.match(backendSource, /Map\.entry\("fechaActualizacion", "fechaActualizacion"\)/);
});
