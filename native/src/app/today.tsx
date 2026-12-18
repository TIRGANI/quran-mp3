import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CustomTaskForm } from '@/components/CustomTaskForm';
import { TaskRow } from '@/components/TaskRow';
import { Button, Card, ProgressBar, Row, Screen, Toggle, Txt } from '@/components/ui';
import { TASKS } from '@/data/tasks';
import { useIsRTL, useT } from '@/i18n';
import { Alerts } from '@/lib/alerts';
import { useTasks } from '@/lib/tasks';
import { STATE_COLORS, useNow, useTodayPlan } from '@/lib/today';
import { useColors } from '@/theme/colors';

/** Mes tâches du jour : triées par urgence et importance, avec leur couleur d'état. */
export default function TodayScreen() {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const now = useNow();
  const { plan, sorted } = useTodayPlan(now);
  const toggle = useTasks(s => s.toggle);
  const enabled = useTasks(s => s.enabled);
  const setEnabled = useTasks(s => s.setEnabled);
  const custom = useTasks(s => s.custom);
  const addCustom = useTasks(s => s.addCustom);
  const removeCustom = useTasks(s => s.removeCustom);
  const [customize, setCustomize] = useState(false);
  const [adding, setAdding] = useState(false);

  const pending = sorted.filter(x => x.state !== 'done');
  const done = sorted.filter(x => x.state === 'done');
  const total = sorted.length;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 12,
          paddingBottom: 40,
          maxWidth: 820,
          width: '100%',
          alignSelf: 'center',
        }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={t.back}>
            <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} color={c.text} />
          </Pressable>
          <Txt
            variant="title"
            style={{
              flex: 1,
              color: c.primary,
              textAlign: rtl ? 'right' : 'left',
            }}>
            {t.todayTitle}
          </Txt>
        </Row>
        <Txt variant="small">{t.todaySubtitle}</Txt>

        {!plan ? (
          <Card style={{ gap: 10 }}>
            <Txt>{t.todayNoPlace}</Txt>
            <Button label={t.tabAdhan} onPress={() => router.navigate('/adhan')} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : (
          <>
            <Card style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt weight="bold">{t.todayProgress(done.length, total)}</Txt>
                <Txt weight="bold" color={c.accentStrong}>
                  {total ? Math.round((done.length / total) * 100) : 0}%
                </Txt>
              </Row>
              <ProgressBar value={total ? done.length / total : 0} color={STATE_COLORS.done} height={8} />
              {/* Légende des couleurs */}
              <Row gap={12} style={{ flexWrap: 'wrap', marginTop: 4 }}>
                {(['open', 'urgent', 'missed', 'done'] as const).map(s => (
                  <Row key={s} gap={5}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: STATE_COLORS[s],
                      }}
                    />
                    <Txt variant="small">
                      {
                        {
                          open: t.taskOpenShort,
                          urgent: t.taskUrgentShort,
                          missed: t.taskMissedShort,
                          done: t.taskDone,
                        }[s]
                      }
                    </Txt>
                  </Row>
                ))}
              </Row>
              <Txt variant="small">{t.todayLegend}</Txt>
            </Card>

            {/* Tâche personnelle */}
            {adding ? (
              <CustomTaskForm
                onCancel={() => setAdding(false)}
                onSave={task => {
                  addCustom(task);
                  setAdding(false);
                }}
              />
            ) : (
              <Button label={t.taskAdd} kind="ghost" icon={<Ionicons name="add-circle" size={20} color={c.accentStrong} />} onPress={() => setAdding(true)} />
            )}

            {pending.length === 0 && total > 0 && (
              <Card
                style={{
                  alignItems: 'center',
                  backgroundColor: `${STATE_COLORS.done}18`,
                }}>
                <Txt weight="bold" color={STATE_COLORS.done}>
                  {t.todayAllDone}
                </Txt>
              </Card>
            )}

            {pending.map(({ task, state }) => (
              <TaskRow key={task.id} task={task} state={state} onToggle={() => toggle(plan.key, task.id)} />
            ))}

            {done.length > 0 && (
              <>
                <Txt variant="label" style={{ marginTop: 8 }}>
                  {t.todayDoneSection}
                </Txt>
                {done.map(({ task, state }) => (
                  <TaskRow key={task.id} task={task} state={state} onToggle={() => toggle(plan.key, task.id)} compact />
                ))}
              </>
            )}

            {Alerts && (
              <Card
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'center',
                  backgroundColor: c.accentSoft,
                }}>
                <Ionicons name="apps" size={22} color={c.accentStrong} />
                <Txt variant="small" style={{ flex: 1 }}>
                  {t.todayWidgetHint}
                </Txt>
              </Card>
            )}
          </>
        )}

        {/* Choix des tâches */}
        <Pressable
          onPress={() => setCustomize(!customize)}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 6,
          }}>
          <Ionicons name="options" size={18} color={c.accentStrong} />
          <Txt weight="bold" color={c.accentStrong}>
            {t.todayCustomize}
          </Txt>
          <Ionicons name={customize ? 'chevron-up' : 'chevron-down'} size={16} color={c.accentStrong} />
        </Pressable>
        {customize && custom.length > 0 && (
          <Card style={{ gap: 2 }}>
            <Txt variant="label">{t.taskCustomSection}</Txt>
            {custom.map(task => (
              <Row key={task.id} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Txt>{task.title}</Txt>
                  <Txt variant="small">
                    {[t.taskImportanceLevels[task.importance - 1], t.taskSlots[task.slot], ...(task.days.length ? [task.days.map(d => t.weekdaysShort[d]).join(' ')] : [])].join(' · ')}
                  </Txt>
                </View>
                <Pressable onPress={() => removeCustom(task.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t.taskDelete} ${task.title}`} style={{ padding: 6 }}>
                  <Ionicons name="trash-outline" size={20} color={c.danger} />
                </Pressable>
                <Toggle value={enabled[task.id] ?? true} onChange={on => setEnabled(task.id, on)} label={task.title} />
              </Row>
            ))}
          </Card>
        )}
        {customize && (
          <Card style={{ gap: 2 }}>
            {TASKS.map(def => (
              <Row key={def.id} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Txt>{rtl ? def.ar : def.fr}</Txt>
                  <Txt variant="small">{t.taskKind[def.kind]}</Txt>
                </View>
                <Toggle value={enabled[def.id] ?? def.defaultOn} onChange={on => setEnabled(def.id, on)} label={rtl ? def.ar : def.fr} />
              </Row>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
