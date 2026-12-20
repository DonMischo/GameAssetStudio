import { SHAPES, SPAWNS } from '../core/catalog';
import { FILTERS } from '../core/filters';
import { POWERS, POWER_GROUPS } from '../core/powers';
import { TEMPLATES } from '../core/templates';
import { tr } from '../i18n';
import { h, modal } from './dom';

const card = (icon: string, name: string, desc: string, onclick: () => void, extra = '') =>
  h('button.pick' + extra, { onclick, title: tr(desc) }, h('span.pi', null, icon), h('b', null, tr(name)), h('small', null, tr(desc)));

export function pickShape(onPick: (id: string) => void, title = tr('What shape?')) {
  const body = h('div.picker');
  const groups: [string, string][] = [['2d', tr('🟦 Flat shapes')], ['solid', tr('🧊 3D solids')], ['math', tr('ƒ Made from math')]];
  let close = () => {};
  for (const [g, label] of groups) {
    const list = Object.values(SHAPES).filter((s) => s.group === g);
    if (!list.length) continue;
    body.append(h('h3', null, label), h('div.grid', null, list.map((s) => card(s.icon, s.name, s.desc, () => { close(); onPick(s.id); }))));
  }
  close = modal(title, body, { wide: true });
}

export function pickPower(onPick: (id: string) => void) {
  const body = h('div.picker');
  let close = () => {};
  for (const g of POWER_GROUPS) {
    const list = Object.values(POWERS).filter((p) => p.group === g.id);
    if (!list.length) continue;
    body.append(h('h3', null, `${g.icon} ${tr(g.label)}`), h('div.grid', null, list.map((p) => card(p.icon, p.name, p.desc, () => { close(); onPick(p.id); }, '.' + g.id))));
  }
  close = modal(tr('Teach it a power'), body, { wide: true });
}

export function pickFilter(onPick: (id: string) => void) {
  const body = h('div.picker');
  let close = () => {};
  body.append(h('div.grid', null, Object.values(FILTERS).map((f) => card(f.icon, f.name, f.desc, () => { close(); onPick(f.id); }))));
  close = modal(tr('Add a lens'), body, { wide: true });
}

export function pickSpawn(current: string, onPick: (id: string) => void): HTMLElement {
  return h('div.spawns', null, Object.values(SPAWNS).map((s) =>
    h('button.spawn' + (s.id === current ? '.on' : ''), { title: tr(s.desc), onclick: () => onPick(s.id) }, h('span', null, s.icon), tr(s.name))));
}

export function spellBook(onPick: (id: string) => void) {
  const body = h('div.picker');
  let close = () => {};
  body.append(h('p.lead', null, tr('Pick a spell to remix. Everything in it can be changed!')),
    h('div.grid.big', null, TEMPLATES.map((t) => card(t.icon, t.name, `${tr(t.blurb)} · ${tr('starts in {view}', { view: t.view === 'iso' ? tr('isometric') : t.view === '3d' ? tr('3D') : tr('Flat') })}`, () => { close(); onPick(t.id); }))));
  close = modal(tr('📚 Spell book'), body, { wide: true });
}
