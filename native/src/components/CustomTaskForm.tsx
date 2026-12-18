import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { Button, Card, Chip, Row, Txt } from '@/components/ui';
import { CUSTOM_SLOTS, type CustomSlot, type CustomTask } from '@/data/tasks';
import { useIsRTL, useT } from '@/i18n';
import { FONTS, useColors } from '@/theme/colors';

/** Formulaire « nouvelle tâche » : titre, importance, moment de la journée, jours de la semaine. */
export function CustomTaskForm({ onSave, onCancel }: { onSave: (task: Omit<CustomTask, 'id'>) => void; onCancel: () => void }) {
  const c = useColors();
  const t = useT();
  const rtl = useIsRTL();
  const [title, setTitle] = useState('');
  const [importance, setImportance] = useState<CustomTask['importance']>(2);
  const [slot, setSlot] = useState<CustomSlot>('day');
  const [days, setDays] = useState<number[]>([]);
  const ok = title.trim().length > 0;

  return (
    <Card style={{ gap: 10 }}>
      <Txt weight="bold">{t.taskAddTitle}</Txt>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={t.taskAddPlaceholder}
        placeholderTextColor={c.muted}
        maxLength={60}
        autoFocus
        returnKeyType="done"
        style={{
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 10,
          color: c.text,
          fontFamily: FONTS.ui,
          fontSize: 15,
          textAlign: rtl ? 'right' : 'left',
          backgroundColor: c.background,
        }}
      />

      <Txt variant="label">{t.taskAddImportance}</Txt>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {([1, 2, 3, 4] as const).map(n => (
          <Chip key={n} label={`${'●'.repeat(n)} ${t.taskImportanceLevels[n - 1]}`} on={importance === n} onPress={() => setImportance(n)} />
        ))}
      </Row>

      <Txt variant="label">{t.taskAddSlot}</Txt>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {CUSTOM_SLOTS.map(s => (
          <Chip key={s} label={t.taskSlots[s]} on={slot === s} onPress={() => setSlot(s)} />
        ))}
      </Row>

      <Txt variant="label">{t.taskAddDays}</Txt>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {[0, 1, 2, 3, 4, 5, 6].map(d => (
          <Chip key={d} label={t.weekdaysShort[d]} on={days.includes(d)} onPress={() => setDays(days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort())} />
        ))}
      </Row>

      <View
        style={{
          flexDirection: 'row',
          gap: 10,
          justifyContent: 'flex-end',
          marginTop: 4,
        }}>
        <Button label={t.taskAddCancel} kind="ghost" onPress={onCancel} />
        <Button label={t.taskAddSave} disabled={!ok} style={{ opacity: ok ? 1 : 0.5 }} onPress={() => ok && onSave({ title: title.trim(), importance, slot, days })} />
      </View>
    </Card>
  );
}
