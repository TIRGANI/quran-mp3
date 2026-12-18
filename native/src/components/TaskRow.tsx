import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useIsRTL, useT } from '@/i18n';
import type { DayTask, TaskState } from '@/lib/tasks';
import { ESCALATED, STATE_COLORS, stateText } from '@/lib/today';
import { useColors } from '@/theme/colors';

/** Une tâche : barre de couleur (état), titre, échéance, importance, case à cocher. */
export function TaskRow({ task, state, onToggle, compact }: { task: DayTask; state: TaskState; onToggle: () => void; compact?: boolean }) {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const color = STATE_COLORS[state];
  const done = state === 'done';
  const escalated = !done && task.missStreak >= 2;
  const open = () => (task.def.url ? router.push(task.def.url as never) : onToggle());
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'stretch',
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: done ? c.surface : `${color}14`,
        borderWidth: escalated ? 2 : 1,
        borderColor: escalated ? ESCALATED : done ? c.line : `${color}55`,
        opacity: pressed ? 0.8 : done ? 0.7 : 1,
      })}>
      <View style={{ width: 6, backgroundColor: color }} />
      <View style={{ flex: 1, paddingVertical: compact ? 8 : 11, paddingHorizontal: 12, gap: 3 }}>
        <Txt weight="bold" numberOfLines={1} style={{ textDecorationLine: done ? 'line-through' : 'none', textAlign: rtl ? 'right' : 'left' }}>
          {rtl ? task.def.ar : task.def.fr}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Txt variant="small" color={done ? c.muted : color} weight="bold">
            {stateText(task, state)}
          </Txt>
          {!compact && (
            <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={t.taskImportance(task.importance)}>
              {[1, 2, 3, 4, 5].map(i => (
                <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i <= Math.min(task.importance, 5) ? (task.importance > 5 ? ESCALATED : c.accentStrong) : c.line }} />
              ))}
            </View>
          )}
          {!compact && <Txt variant="small">{t.taskKind[task.def.kind]}</Txt>}
        </View>
        {!done && task.missStreak > 0 && (
          <Txt variant="small" color={ESCALATED}>
            {t.taskStreak(task.missStreak)}
          </Txt>
        )}
      </View>
      <Pressable
        onPress={onToggle}
        hitSlop={6}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? t.taskUnmark : t.taskMark}
        style={{ width: 54, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={30} color={done ? STATE_COLORS.done : color} />
      </Pressable>
    </Pressable>
  );
}
