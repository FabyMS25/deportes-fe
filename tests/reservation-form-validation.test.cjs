const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = 'src/app/pages/modals/booking/reservation-form/reservation-form.component.ts';
const source = ts.createSourceFile(
  sourcePath,
  fs.readFileSync(sourcePath, 'utf8'),
  ts.ScriptTarget.Latest,
  true
);
const componentNode = source.statements.find(
  node => ts.isClassDeclaration(node) && node.name?.text === 'ReservationFormComponent'
);

function createComponent(methodNames) {
  const methods = methodNames.map(name => {
    const member = componentNode.members.find(item => item.name?.getText(source) === name);
    assert.ok(member, `Missing ReservationFormComponent member ${name}`);
    return member.getText(source);
  });
  const module = { exports: {} };
  const javascript = ts.transpileModule(
    `class UnderTest { ${methods.join('\n')} } module.exports = UnderTest;`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  vm.runInNewContext(javascript, { module, exports: module.exports });
  return module.exports;
}

test('one associated organization is automatically selected for the taxpayer', () => {
  const Component = createComponent([
    'checkOrganizationToggleEligibility',
    'isInternalUser',
    'canClientUseOrganizationReservation'
  ]);
  const formValue = { esParaOrganizacion: false, organizacionDto: null };
  const organization = { uuid: 'org-1' };
  const component = Object.assign(new Component(), {
    userRole: 'Admin',
    canActivate: ['CREAR-PARA-ORGANIZACIONES'],
    selectedContribuyente: { uuid: 'person-1', organizacionesRepresentadas: [organization] },
    reservationForm: { patchValue: value => Object.assign(formValue, value) },
    organizationsList: []
  });

  component.checkOrganizationToggleEligibility();

  assert.equal(component.showOrganizationToggle, true);
  assert.equal(formValue.esParaOrganizacion, true);
  assert.equal(formValue.organizacionDto, organization);
});

test('taxpayer with no associated organizations has no organization toggle or selection', () => {
  const Component = createComponent([
    'checkOrganizationToggleEligibility',
    'isInternalUser',
    'canClientUseOrganizationReservation'
  ]);
  const formValue = { esParaOrganizacion: true, organizacionDto: { uuid: 'old-org' } };
  const component = Object.assign(new Component(), {
    userRole: 'Admin',
    canActivate: ['CREAR-PARA-ORGANIZACIONES'],
    selectedContribuyente: { uuid: 'person-1', organizacionesRepresentadas: [] },
    selectedOrganization: formValue.organizacionDto,
    reservationForm: { patchValue: value => Object.assign(formValue, value) },
    organizationsList: []
  });

  component.checkOrganizationToggleEligibility();

  assert.equal(component.showOrganizationToggle, false);
  assert.equal(component.selectedOrganization, undefined);
  assert.equal(formValue.esParaOrganizacion, false);
  assert.equal(formValue.organizacionDto, null);
});

test('multiple organizations require a choice and changing taxpayer clears the previous organization', () => {
  const Component = createComponent([
    'checkOrganizationToggleEligibility',
    'isInternalUser',
    'canClientUseOrganizationReservation'
  ]);
  const organization = { uuid: 'org-1' };
  const formValue = { esParaOrganizacion: false, organizacionDto: null };
  const component = Object.assign(new Component(), {
    userRole: 'Admin',
    canActivate: ['CREAR-PARA-ORGANIZACIONES'],
    selectedContribuyente: {
      uuid: 'person-1',
      organizacionesRepresentadas: [organization, { uuid: 'org-2' }]
    },
    reservationForm: { patchValue: value => Object.assign(formValue, value) },
    organizationsList: []
  });

  component.checkOrganizationToggleEligibility();
  assert.equal(component.showOrganizationToggle, true);
  assert.equal(formValue.esParaOrganizacion, false);

  component.selectedOrganization = organization;
  Object.assign(formValue, { esParaOrganizacion: true, organizacionDto: organization });
  component.checkOrganizationToggleEligibility();
  assert.equal(formValue.esParaOrganizacion, true);

  component.selectedContribuyente = {
    uuid: 'person-2',
    organizacionesRepresentadas: [{ uuid: 'org-3' }, { uuid: 'org-4' }]
  };
  component.checkOrganizationToggleEligibility();

  assert.equal(component.selectedOrganization, undefined);
  assert.equal(formValue.esParaOrganizacion, false);
  assert.equal(formValue.organizacionDto, null);
});

test('recurrent reservations allow a taxpayer when the regular create permission is granted', () => {
  const Component = createComponent(['canClientUseRecurrentBooking']);
  const component = Object.assign(new Component(), {
    canActivate: ['CREAR'],
    dataField: { requiereAprobacion: false },
    actionType: 'book'
  });

  assert.equal(
    component.canClientUseRecurrentBooking({ getRawValue: () => ({ esParaOrganizacion: false }) }),
    true
  );
});

test('organization is required only when organization booking is selected', () => {
  const Component = createComponent([
    'entityValidator',
    'isInternalUser',
    'canClientUseOrganizationReservation'
  ]);
  const values = {
    esParaOrganizacion: false,
    organizacionDto: null,
    contribuyenteDto: { uuid: 'person-1' }
  };
  const component = Object.assign(new Component(), {
    userRole: 'Admin',
    canActivate: [],
    bookingType: 'recurrente'
  });
  const form = { get: name => ({ value: values[name] }) };

  assert.equal(component.entityValidator(form), null);
  values.esParaOrganizacion = true;
  assert.equal(
    component.entityValidator(form).organizacionRequired,
    'Debe seleccionar una organización'
  );
});

test('form summary identifies the missing organization field', () => {
  const Component = createComponent(['getFormError']);
  const component = Object.assign(new Component(), {
    submitted: true,
    reservationForm: {
      errors: { organizacionRequired: 'Debe seleccionar una organización' }
    }
  });

  assert.equal(component.getFormError(), 'Organización: Debe seleccionar una organización');
});
