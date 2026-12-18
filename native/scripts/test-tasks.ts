// Tests de la liste des tâches (sans dépendance) : npm run test:tasks
import { customDef, TASKS } from '../src/data/tasks.ts';
import { buildDay, currentDay, dayKey, sortTasks, stateOf } from '../src/lib/taskPlan.ts';

let fails = 0;
const ok = (c: boolean, m: string) => {
  console.log((c ? 'OK   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const timesFor = (d: Date) => {
  const t = (h: number, m: number) => {
    const x = new Date(d);
    x.setHours(h, m, 0, 0);
    return x;
  };
  return {
    fajr: t(6, 30),
    sunrise: t(8, 0),
    dhuhr: t(13, 0),
    asr: t(16, 0),
    maghrib: t(18, 30),
    isha: t(20, 0),
  };
};
const at = (s: string) => new Date(s);
const base = {
  defs: TASKS,
  timesFor,
  enabled: {},
  done: {},
  since: '2026-12-01',
};

// Jeudi 17 décembre 2026
const day = buildDay(at('2026-12-17T10:00:00'), base)!;
const ids = day.tasks.map(t => t.id);
ok(ids.includes('dhuhr') && !ids.includes('jumuah') && !ids.includes('kahf'), 'jeudi : Dhuhr, pas de Jumu‘a ni al-Kahf');
ok(ids.includes('monThu'), 'jeudi : jeûne du lundi/jeudi proposé');
ok(!ids.includes('qiyam') && !ids.includes('sadaqa'), 'tâches désactivées par défaut absentes');
const fri = buildDay(at('2026-12-18T10:00:00'), base)!.tasks.map(t => t.id);
ok(fri.includes('jumuah') && fri.includes('kahf') && !fri.includes('dhuhr'), 'vendredi : Jumu‘a + al-Kahf, pas de Dhuhr');

const dhuhr = day.tasks.find(t => t.id === 'dhuhr')!;
ok(stateOf(dhuhr, +at('2026-12-17T12:00:00'), false) === 'later', 'Dhuhr avant 13 h : plus tard');
ok(stateOf(dhuhr, +at('2026-12-17T13:30:00'), false) === 'open', 'Dhuhr 13 h 30 : ouvert');
ok(stateOf(dhuhr, +at('2026-12-17T15:30:00'), false) === 'urgent', 'Dhuhr 15 h 30 : urgent (dernier quart)');
ok(stateOf(dhuhr, +at('2026-12-17T16:10:00'), false) === 'missed', 'Dhuhr après ‘Asr : manqué');
ok(stateOf(dhuhr, +at('2026-12-17T16:10:00'), true) === 'done', 'coché : fait');

const now = +at('2026-12-17T16:10:00');
const sorted = sortTasks(day.tasks, now, []);
ok(sorted.slice(0, 2).every(x => x.state === 'missed' && x.task.def.kind === 'fard') && sorted[1].task.id === 'dhuhr', 'prières obligatoires manquées (Fajr, Dhuhr) en tête : à rattraper');
ok(sorted.findIndex(s => s.task.id === 'asr') < sorted.findIndex(s => s.task.id === 'duha'), '‘Asr ouvert avant le Duha manqué');
ok(sortTasks(day.tasks, now, ['dhuhr']).at(-1)!.task.id === 'dhuhr', 'tâche faite en bas');

// Escalade : Witr manqué 3 jours d'affilée → importance 4 + 2 (plafond)
const done = {
  '2026-12-16': ['fajr'],
  '2026-12-15': [],
  '2026-12-14': [],
  '2026-12-13': ['witr'],
};
const esc = buildDay(at('2026-12-17T10:00:00'), { ...base, done })!.tasks.find(t => t.id === 'witr')!;
ok(esc.missStreak === 3 && esc.importance === 6, `Witr manqué 3 jours : série ${esc.missStreak}, importance ${esc.importance}`);
const fresh = buildDay(at('2026-12-17T10:00:00'), {
  ...base,
  done,
  since: '2026-12-16',
})!.tasks.find(t => t.id === 'witr')!;
ok(fresh.missStreak === 1, 'pas de série avant le premier jour suivi');
// al-Kahf : les jours non concernés ne cassent pas la série
const kahf = buildDay(at('2026-12-18T10:00:00'), {
  ...base,
  since: '2026-11-20',
  done: { '2026-11-27': ['kahf'] },
})!.tasks.find(t => t.id === 'kahf')!;
ok(kahf.missStreak === 2, `al-Kahf manqué les 2 vendredis précédents (série ${kahf.missStreak})`);

// Jour « Fajr à Fajr »
ok(dayKey(currentDay(at('2026-12-18T02:00:00'), timesFor)) === '2026-12-17', '2 h du matin : encore le jour de la veille');
ok(dayKey(currentDay(at('2026-12-18T07:00:00'), timesFor)) === '2026-12-18', 'après Fajr : nouveau jour');
const witr = day.tasks.find(t => t.id === 'witr')!;
ok(stateOf(witr, +at('2026-12-18T02:00:00'), false) === 'open', 'Witr encore ouvert à 2 h');

// Tâches personnelles : créneau selon le moment choisi, jours de la semaine, série de jours manqués
const mine = [
  customDef({
    id: 'c_1',
    title: 'Appeler mes parents',
    importance: 3,
    slot: 'evening',
    days: [],
  }),
  customDef({
    id: 'c_2',
    title: 'Cours du samedi',
    importance: 2,
    slot: 'morning',
    days: [6],
  }),
];
const withMine = buildDay(at('2026-12-17T10:00:00'), {
  ...base,
  defs: [...TASKS, ...mine],
  since: '2026-12-16',
})!;
const call = withMine.tasks.find(t => t.id === 'c_1');
ok(!!call && call.start === withMine.tasks.find(t => t.id === 'maghrib')!.start, 'tâche du soir : commence au Maghrib');
ok(!withMine.tasks.some(t => t.id === 'c_2'), 'tâche du samedi absente un jeudi');
ok(call!.missStreak === 1 && call!.importance === 4, `tâche personnelle manquée hier : importance ${call!.importance}`);
ok(
  !buildDay(at('2026-12-17T10:00:00'), {
    ...base,
    defs: mine,
    enabled: { c_1: false },
  })!.tasks.some(t => t.id === 'c_1'),
  'tâche personnelle désactivée',
);

console.log(fails ? `\n${fails} échec(s)` : '\nTous les tests passent');
process.exit(fails ? 1 : 0);
