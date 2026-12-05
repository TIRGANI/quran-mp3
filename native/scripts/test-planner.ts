// Tests du planificateur de notifications (sans dépendance) : npm run test:notifications
import { buildPlan, type PlanInput } from '../src/notifications/planner.ts';
const base = (over: Partial<PlanInput['prayer']> = {}, rem: any = {}, budget = 60, maxDays = 8): PlanInput => ({
  now: new Date('2026-12-04T17:24:00').getTime(),
  reminders: { wird: { on: true, hour: 20, minute: 0 }, morning: { on: true, hour: 6, minute: 30 }, evening: { on: true, hour: 17, minute: 30 }, sleep: { on: false, hour: 22, minute: 30 }, kahf: { on: true, hour: 10, minute: 0 }, ...rem },
  prayer: { hasPlace: true, adhanOn: true, notify: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, before: 0, adhkarWithPrayers: true, alarmMode: false, adhanSound: 'simple', ...over },
  timesFor: d => { const t = (h: number, m: number) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; }; return { fajr: t(6, 32), dhuhr: t(12, 42), asr: t(14, 36), maghrib: t(16, 55), isha: t(18, 43) }; },
  texts: { adhan: (n, time, before) => ({ title: `Adhan ${n}${before ? ` -${before}` : ''}`, body: `${time.getHours()}:${time.getMinutes()}` }), reminder: k => ({ title: k, body: k }), renew: { title: 'renew', body: 'r' } },
  budget, maxDays,
});
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const p = buildPlan(base());
const now = base().now;
ok(p.length <= 60, `budget iOS respecté (${p.length})`);
ok(p.filter(n => n.trigger.type !== 'date').length === 2, 'wird (daily) + kahf (weekly) en répétitif; matin/soir pas en heure fixe');
ok(p.some(n => n.kind === 'renew'), 'notification « ouvrez l’app » présente');
ok(p.every(n => n.trigger.type !== 'date' || n.trigger.at > now), 'rien dans le passé');
const first = p.find(n => n.kind === 'adhan')!;
ok(first.title === 'Adhan isha' && first.trigger.type === 'date' && new Date(first.trigger.at).getHours() === 18, 'premier adhan = Isha 18:43 aujourd’hui');
ok(new Set(p.map(n => n.id)).size === p.length, 'identifiants uniques');
const p2 = buildPlan(base());
ok(JSON.stringify(p.map(n => n.id)) === JSON.stringify(p2.map(n => n.id)), 'identifiants stables entre deux synchronisations');
const days = new Set(p.filter(n => n.kind === 'adhan').map(n => new Date((n.trigger as any).at).toDateString())).size;
ok(days === 8, `8 jours programmés sur iOS (${days})`);
const pa = buildPlan(base({}, {}, 120, 14));
ok(new Set(pa.filter(n => n.kind === 'adhan').map(n => new Date((n.trigger as any).at).toDateString())).size === 14, 'Android : 14 jours');
const before = buildPlan(base({ before: 10 })).find(n => n.kind === 'adhan')!;
ok(new Date((before.trigger as any).at).getMinutes() === 33, 'rappel 10 min avant : 18:33');
ok(buildPlan(base({ alarmMode: true })).filter(n => n.kind === 'adhan').every(n => n.alarm), 'mode alarme appliqué à l’adhan');
ok(buildPlan(base({ alarmMode: true })).filter(n => n.kind !== 'adhan').every(n => !n.alarm), 'mode alarme pas pour les autres rappels');
const noPlace = buildPlan(base({ hasPlace: false }));
ok(noPlace.filter(n => n.kind === 'morning' && n.trigger.type === 'daily').length === 1 && !noPlace.some(n => n.kind === 'adhan'), 'sans lieu : matin à heure fixe, pas d’adhan');
const off = buildPlan(base({ adhanOn: false, adhkarWithPrayers: false }, { wird: { on: false, hour: 20, minute: 0 }, morning: { on: false, hour: 6, minute: 30 }, evening: { on: false, hour: 17, minute: 30 }, kahf: { on: false, hour: 10, minute: 0 } }));
ok(off.length === 0, 'tout désactivé : plan vide');
const changed = buildPlan({ ...base(), texts: { ...base().texts, reminder: k => ({ title: k + '!', body: k }) } });
ok(changed.find(n => n.kind === 'wird')!.id !== p.find(n => n.kind === 'wird')!.id, 'texte changé (langue) → identifiant changé → reprogrammé');
// Durée de vie : chaque notification disparaît quand elle n'a plus de sens
const ttl = (kind: string, title?: string) => p.find(n => n.kind === kind && (!title || n.title === title))!.ttlMin;
ok(ttl('adhan', 'Adhan isha') === 24 * 60 - (18 * 60 + 43) + 6 * 60 + 32, 'adhan Isha 18:43 → disparaît au Fajr suivant 06:32');
const dhuhr = p.find(n => n.title === 'Adhan dhuhr')!;
ok(dhuhr.ttlMin === (14 * 60 + 36) - (12 * 60 + 42), 'adhan Dhuhr → disparaît à Asr');
ok(ttl('morning') === (12 * 60 + 42) - (6 * 60 + 47), 'adhkar du matin → jusqu’à Dhuhr');
ok(ttl('evening') === (16 * 60 + 55) - (14 * 60 + 51), 'adhkar du soir → jusqu’à Maghrib');
ok(ttl('wird') === 4 * 60, 'wird 20:00 → jusqu’à minuit');
ok(p.find(n => n.kind === 'renew')!.ttlMin === undefined, '« ouvrez l’app » reste affichée');
// Son de l'adhan : toujours à l'heure exacte, rappel simple séparé si « X min avant »
const snd = buildPlan(base({ adhanSound: 'full', before: 10 })).filter(n => n.kind === 'adhan');
const isha = snd.filter(n => n.title.startsWith('Adhan isha'));
ok(isha.length >= 2 && isha[0].title === 'Adhan isha -10' && !isha[0].sound && new Date((isha[0].trigger as any).at).getMinutes() === 33, 'rappel 10 min avant : son simple à 18:33');
ok(isha[1].title === 'Adhan isha' && isha[1].sound === 'full' && new Date((isha[1].trigger as any).at).getMinutes() === 43, 'adhan complet à 18:43 pile');
ok(isha[0].ttlMin === 10, 'le rappel « avant » disparaît à l’heure de la prière');
ok(buildPlan(base({ adhanSound: 'short' })).filter(n => n.kind === 'adhan').every(n => n.sound === 'short'), 'début seulement → son court');
ok(buildPlan(base({ adhanSound: 'full', before: 10 })).length <= 60, 'budget iOS respecté avec le double rappel');
console.log(fails ? `${fails} ÉCHEC(S)` : 'Tous les tests passent');
process.exit(fails ? 1 : 0);
