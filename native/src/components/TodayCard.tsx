import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { TaskRow } from '@/components/TaskRow';
import { ProgressBar, Row, Txt } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import { useTasks } from '@/lib/tasks';
import { STATE_COLORS, useNow, useTodayPlan } from '@/lib/today';
import { useColors } from '@/theme/colors';

/** Accueil : avancement du jour et les 2 tâches les plus urgentes. */
export function TodayCard() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const now = useNow();
  const { plan, sorted } = useTodayPlan(now);
  const toggle = useTasks(s => s.toggle);
  if (!plan)
    return (
      <Pressable
        onPress={() => router.navigate('/adhan')}
        accessibilityRole="button"
        style={{ gap: 6, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={6}>
            <Ionicons name="checkbox" size={18} color={c.accentStrong} />
            <Txt weight="bold">{t.todayTitle}</Txt>
          </Row>
          <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={16} color={c.accentStrong} />
        </Row>
        <Txt variant="small">{t.todayNoPlace}</Txt>
      </Pressable>
    );
  const doneN = sorted.filter(x => x.state === 'done').length;
  const top = sorted.filter(x => x.state !== 'done' && x.state !== 'later').slice(0, 2);
  return (
    <View style={{ gap: 8, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: 12 }}>
      <Pressable onPress={() => router.push('/today' as never)} accessibilityRole="button" style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={6}>
            <Ionicons name="checkbox" size={18} color={c.accentStrong} />
            <Txt weight="bold">{t.todayTitle}</Txt>
          </Row>
          <Row gap={2}>
            <Txt variant="small" weight="bold" color={c.accentStrong}>
              {t.todayProgress(doneN, sorted.length)}
            </Txt>
            <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={16} color={c.accentStrong} />
          </Row>
        </Row>
        <ProgressBar value={sorted.length ? doneN / sorted.length : 0} color={STATE_COLORS.done} />
      </Pressable>
      {top.length === 0 ? (
        <Txt variant="small" color={STATE_COLORS.done}>
          {doneN === sorted.length ? t.todayAllDone : ''}
        </Txt>
      ) : (
        top.map(({ task, state }) => <TaskRow key={task.id} task={task} state={state} onToggle={() => toggle(plan.key, task.id)} compact />)
      )}
    </View>
  );
}
