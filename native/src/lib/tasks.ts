import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { customDef, TASKS, type CustomTask, type TaskDef } from '@/data/tasks';
import { dayKey } from '@/lib/taskPlan';
import { zustandStorage } from '@/lib/storage';

export * from '@/lib/taskPlan';

// --- Mémoire : tâches cochées par jour, tâches activées ---

type TasksStore = {
  /** Tâches faites, par jour (AAAA-MM-JJ du jour de Fajr) ; 30 jours gardés */
  done: Record<string, string[]>;
  /** Tâches activées ou retirées par l'utilisateur (absent = valeur par défaut) */
  enabled: Record<string, boolean>;
  /** Premier jour suivi */
  since: string;
  /** Tâches ajoutées par l'utilisateur */
  custom: CustomTask[];
  toggle: (day: string, id: string, value?: boolean) => void;
  setDone: (day: string, ids: string[]) => void;
  setEnabled: (id: string, on: boolean) => void;
  addCustom: (task: Omit<CustomTask, 'id'>) => void;
  removeCustom: (id: string) => void;
};

export const useTasks = create<TasksStore>()(
  persist(
    (set, get) => ({
      done: {},
      enabled: {},
      since: dayKey(new Date()),
      custom: [],
      toggle: (day, id, value) => {
        const cur = get().done[day] ?? [];
        const on = value ?? !cur.includes(id);
        const next = on ? [...new Set([...cur, id])] : cur.filter(x => x !== id);
        get().setDone(day, next);
      },
      setDone: (day, ids) => {
        const done = { ...get().done, [day]: ids };
        // On ne garde que les 30 derniers jours
        const keys = Object.keys(done).sort();
        for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete done[k];
        set({ done });
      },
      setEnabled: (id, on) => set({ enabled: { ...get().enabled, [id]: on } }),
      addCustom: task =>
        set({
          custom: [...get().custom, { ...task, id: `c_${Date.now().toString(36)}` }],
        }),
      removeCustom: id => {
        const { [id]: _, ...enabled } = get().enabled;
        set({ custom: get().custom.filter(x => x.id !== id), enabled });
      },
    }),
    { name: 'tasks', storage: zustandStorage, version: 1 },
  ),
);

/** Toutes les tâches : celles de l'app puis celles de l'utilisateur */
export function allDefs(custom: CustomTask[]): TaskDef[] {
  return [...TASKS, ...custom.map(customDef)];
}
