const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');

const source = readFileSync(join(__dirname, '../assets/app.js'), 'utf8').replace(/\ninit\(\);\s*$/, '');
const translations = JSON.parse(readFileSync(join(__dirname, '../assets/translations.json'), 'utf8'));

function setup({data, language = 'fr', fails = false} = {}) {
  const elements = {'#calendar': {innerHTML: ''}, '#calendar-status': {innerHTML: ''}};
  const context = vm.createContext({
    document: {querySelector: selector => elements[selector] || null},
    fetch: async () => {
      if (fails) throw Error('network');
      return {ok: true, json: async () => data};
    },
    translations, language,
  });
  vm.runInContext(source + '\ncatalogue = translations; currentLanguage = language;', context);
  return {
    load: () => vm.runInContext('loadCalendar()', context),
    calendar: elements['#calendar'],
    status: elements['#calendar-status'],
  };
}

test('erreur réseau : pas de faux jours libres', async () => {
  const ui = setup({fails: true});
  await ui.load();
  assert.match(ui.status.innerHTML, /Calendrier indisponible/);
  assert.match(ui.calendar.innerHTML, /class="day unknown/);
  assert.doesNotMatch(ui.calendar.innerHTML, /class="day free/);
});

test('synchronisation en attente : état neutre traduit dans les quatre langues', async () => {
  for (const [language, label] of Object.entries({fr: 'À confirmer', en: 'To confirm', de: 'Zu bestätigen', es: 'Por confirmar'})) {
    const ui = setup({data: {status: 'pending', busy: []}, language});
    await ui.load();
    assert.ok(ui.calendar.innerHTML.includes('<small>' + label + '</small>'));
    assert.doesNotMatch(ui.calendar.innerHTML, /class="day free/);
  }
});

test('flux actif invalide : pas de jours libres', async () => {
  for (const data of [null, {status: 'active'}, {status: 'active', busy: [null]}, {status: 'active', busy: [{start:'bad', end:'bad'}]}]) {
    const ui = setup({data});
    await ui.load();
    assert.match(ui.status.innerHTML, /Calendrier indisponible/);
    assert.doesNotMatch(ui.calendar.innerHTML, /class="day free/);
  }
});

test('flux actif valide : distingue les nuits bloquées et les autres dates', async () => {
  const ui = setup({data: {status: 'active', busy: [{start:'2000-01-01', end:'2100-01-01'}]}});
  await ui.load();
  assert.match(ui.calendar.innerHTML, /class="day busy/);
  assert.doesNotMatch(ui.calendar.innerHTML, /class="day free/);
  const empty = setup({data: {status: 'active', busy: []}});
  await empty.load();
  assert.match(empty.calendar.innerHTML, /class="day free/);
});
