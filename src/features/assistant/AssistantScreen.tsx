import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  ScrollView,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AmountText,
  Appear,
  Button,
  Card,
  EmptyState,
  Icon,
  IconButton,
  IconTile,
  isReducedMotion,
  move,
  Pressable,
  Screen,
  Text,
  TextField,
  useAnimatedValue,
  useToast,
} from '@/components';
import { deleteTransaction } from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useSettings } from '@/features/shared/useSettings';
import { hideAmountsInText, parseChatText } from '@/lib/chatText';
import { formatDayLabel } from '@/lib/dates';
import { saveDraft, type Draft } from '@/services/ai/tools';

import { AiSetupSheet, useAiConfig } from './AiSettings';
import {
  resetChat,
  sendQuestion,
  setDraftState,
  stopAnswer,
  takeFailedQuestion,
  useChat,
  type ChatItem,
} from './session';

const SUGGESTIONS = [
  'Pengeluaran terbesarku siklus ini apa?',
  'Kenapa lebih boros dari siklus lalu?',
  'Aman belanja berapa per hari sampai gajian?',
  'Tagihan apa yang sebentar lagi jatuh tempo?',
];

/** "Tanya pwal": chat over the user's own data, with drafts saved by a tap. */
export function AssistantScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const cfg = useAiConfig();
  const { items, step } = useChat();
  const [text, setText] = useState('');
  const [setup, setSetup] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const send = (q: string) => {
    if (!q.trim() || step || !settings.ready) return;
    haptic.tap();
    setText('');
    void sendQuestion(q, { db, payday: settings.payday, now: Date.now() });
  };

  return (
    <Screen edges={['top']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
          <View className="w-[104px]">
            <IconButton icon="back" label="Kembali" onPress={() => router.back()} />
          </View>
          <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
            Tanya pwal
          </Text>
          <View className="w-[104px] flex-row justify-end gap-2">
            {items.length ? (
              <IconButton icon="edit" label="Percakapan baru" onPress={resetChat} />
            ) : null}
            <IconButton icon="sliders" label="Setelan AI" onPress={() => setSetup(true)} />
          </View>
        </View>

        {cfg === null ? (
          <ScrollView contentContainerClassName="flex-grow justify-center">
            <EmptyState
              icon="spark"
              title="Asisten AI belum diatur"
              body="Tanya soal keuanganmu atau catat transaksi lewat obrolan. Pakai API key dari AI pilihanmu."
              action="Atur AI"
              onAction={() => setSetup(true)}
            />
          </ScrollView>
        ) : (
          <>
            <ScrollView
              ref={scroll}
              className="flex-1"
              contentContainerClassName="px-gutter pb-4 pt-2 gap-3"
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => {
                if (items.length) scroll.current?.scrollToEnd({ animated: !isReducedMotion() });
              }}
            >
              {items.length === 0 ? (
                <View className="pt-4">
                  <Text variant="title">Mau tahu apa?</Text>
                  <Text variant="body" className="mt-1 text-ink-2">
                    Aku membaca catatanmu di pwal, lalu menjawab. Bisa juga menyiapkan catatan,
                    misalnya "catat kopi 25 ribu dari DANA".
                  </Text>
                  <View className="mt-5 gap-2">
                    {SUGGESTIONS.map((q) => (
                      <Pressable
                        key={q}
                        onPress={() => send(q)}
                        accessibilityRole="button"
                        className="min-h-[52px] flex-row items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
                      >
                        <Text variant="body" className="flex-1">
                          {q}
                        </Text>
                        <Icon name="chevron" size={18} color="ink-3" />
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {items.map((i) => (
                <Appear key={i.id}>
                  <Item item={i} hidden={settings.hideAmounts} onRetry={send} />
                </Appear>
              ))}
              {step ? <Thinking label={step} /> : null}
            </ScrollView>

            <View className="px-gutter pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
              <View className="flex-row items-end gap-2">
                <TextField
                  value={text}
                  onChangeText={setText}
                  placeholder="Tulis pertanyaan…"
                  accessibilityLabel="Pertanyaan"
                  multiline
                  maxLength={2000}
                  className="max-h-[132px] flex-1 py-3.5"
                />
                <Pressable
                  onPress={() => (step ? stopAnswer() : send(text))}
                  disabled={!step && !text.trim()}
                  accessibilityRole="button"
                  accessibilityLabel={step ? 'Hentikan' : 'Kirim'}
                  className={`h-[52px] w-[52px] items-center justify-center rounded-full bg-primary ${
                    !step && !text.trim() ? 'opacity-40' : ''
                  }`}
                >
                  <Icon name={step ? 'stop' : 'send'} size={22} color="on-primary" />
                </Pressable>
              </View>
              <Text variant="caption" className="mt-2 text-center text-ink-3">
                AI bisa keliru. Cek lagi sebelum mengambil keputusan penting.
              </Text>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
      <AiSetupSheet visible={setup} current={cfg ?? null} onClose={() => setSetup(false)} />
    </Screen>
  );
}

function Item({
  item,
  hidden,
  onRetry,
}: {
  item: ChatItem;
  hidden: boolean;
  onRetry: (q: string) => void;
}) {
  const show = (t: string) => (hidden ? hideAmountsInText(t) : t);
  if (item.role === 'user')
    return (
      <View className="max-w-[85%] self-end rounded-[20px] rounded-br-md bg-primary px-4 py-3">
        <Text variant="body" className="text-on-primary" selectable>
          {show(item.text)}
        </Text>
      </View>
    );
  if (item.role === 'draft') return <DraftCard item={item} hidden={hidden} />;
  if (item.role === 'error')
    return (
      <Card className="flex-row items-center gap-3 p-4">
        <Icon name="alert" size={20} color="expense" />
        <Text variant="body" className="flex-1 text-ink-2">
          {item.text}
        </Text>
        <Button
          label="Coba lagi"
          variant="secondary"
          size="sm"
          onPress={() => {
            const q = takeFailedQuestion(item.id);
            if (q) onRetry(q);
          }}
        />
      </Card>
    );
  return <Answer text={show(item.text)} />;
}

function Answer({ text }: { text: string }) {
  const lines = useMemo(() => parseChatText(text), [text]);
  return (
    <Card className="gap-2 rounded-bl-md px-4 py-3.5">
      {lines.map((l, i) => (
        <View key={i} className="flex-row gap-2">
          {l.marker ? (
            <Text variant="body" className="text-ink-3">
              {l.marker}
            </Text>
          ) : null}
          <Text
            variant="body"
            className="flex-1"
            style={{ fontVariant: ['tabular-nums'] }}
            selectable
          >
            {l.spans.map((s, n) =>
              s.bold ? (
                <Text key={n} variant="body" className="font-bold">
                  {s.text}
                </Text>
              ) : (
                s.text
              ),
            )}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function Thinking({ label }: { label: string }) {
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (isReducedMotion()) return;
    const loop = Animated.loop(
      Animated.sequence([move(pulse, 0.35, { duration: 600 }), move(pulse, 1, { duration: 600 })]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View className="flex-row items-center gap-2 px-1 py-2" accessibilityLiveRegion="polite">
      <Animated.View style={{ opacity: pulse }}>
        <Icon name="spark" size={18} color="ink-2" />
      </Animated.View>
      <Text variant="caption" className="text-ink-2">
        {label}
      </Text>
    </View>
  );
}

const TYPE = {
  EXPENSE: { label: 'Pengeluaran', icon: 'up', tone: 'expense' },
  INCOME: { label: 'Pemasukan', icon: 'down', tone: 'income' },
  TRANSFER: { label: 'Transfer', icon: 'transfer', tone: 'transfer' },
  ADJUSTMENT: { label: 'Penyesuaian', icon: 'edit', tone: 'neutral' },
} as const;

function draftRows(d: Draft): [string, string][] {
  if (d.kind === 'budget') return [['Kategori', d.categoryName]];
  const rows: [string, string][] = [
    d.toName ? ['Dari → ke', `${d.accountName} → ${d.toName}`] : ['Akun', d.accountName],
  ];
  if (d.input.type !== 'TRANSFER') rows.push(['Kategori', d.categoryName ?? 'Tanpa kategori']);
  if (d.input.merchant) rows.push(['Merchant', d.input.merchant]);
  rows.push(['Tanggal', formatDayLabel(d.input.transaction_date, Date.now())]);
  return rows;
}

function DraftCard({
  item,
  hidden,
}: {
  item: Extract<ChatItem, { role: 'draft' }>;
  hidden: boolean;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { draft: d, state } = item;
  const look = d.kind === 'budget' ? null : TYPE[d.input.type];
  const amount = d.kind === 'budget' ? d.amount : d.input.amount;
  const fee = d.kind === 'budget' ? 0 : (d.input.admin_fee ?? 0);

  const save = async () => {
    if (state !== 'open') return;
    setDraftState(item.id, 'saving');
    try {
      const txId = await saveDraft(db, d);
      setDraftState(item.id, 'saved', txId);
      haptic.success();
      toast({
        message: d.kind === 'budget' ? 'Anggaran tersimpan.' : 'Transaksi tersimpan.',
        tone: 'success',
        actionLabel: txId ? 'Urungkan' : undefined,
        onAction: txId
          ? () => void deleteTransaction(db, txId).then(() => setDraftState(item.id, 'open'))
          : undefined,
      });
    } catch (e) {
      setDraftState(item.id, 'open');
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal menyimpan.', tone: 'error' });
    }
  };

  return (
    <Card className={`p-4 ${state === 'dropped' ? 'opacity-50' : ''}`}>
      <View className="flex-row items-center gap-3">
        <IconTile icon={look?.icon ?? 'sliders'} tone={look?.tone ?? 'neutral'} size={40} />
        <View className="flex-1">
          <Text variant="caption" className="text-ink-3">
            Draf {look ? look.label.toLowerCase() : 'anggaran per siklus'}
          </Text>
          <AmountText value={amount} sign="never" variant="metric" hidden={hidden} />
        </View>
      </View>
      <View className="mt-3 gap-1.5">
        {draftRows(d).map(([k, v]) => (
          <View key={k} className="flex-row gap-3">
            <Text variant="caption" className="w-[84px] text-ink-3">
              {k}
            </Text>
            <Text variant="caption" className="flex-1 text-ink">
              {v}
            </Text>
          </View>
        ))}
        {fee > 0 ? (
          <View className="flex-row gap-3">
            <Text variant="caption" className="w-[84px] text-ink-3">
              Biaya admin
            </Text>
            <AmountText value={fee} sign="never" variant="caption" hidden={hidden} />
          </View>
        ) : null}
        {d.kind === 'budget' && d.previous !== null ? (
          <View className="flex-row gap-3">
            <Text variant="caption" className="w-[84px] text-ink-3">
              Sebelumnya
            </Text>
            <AmountText value={d.previous} sign="never" variant="caption" hidden={hidden} />
          </View>
        ) : null}
      </View>
      {state === 'dropped' ? (
        <Text variant="caption" className="mt-3 text-ink-2">
          Dibatalkan
        </Text>
      ) : (
        <View className="mt-4 flex-row gap-2">
          <Button
            label="Simpan"
            icon="check"
            size="sm"
            loading={state === 'saving'}
            done={state === 'saved' ? 'Tersimpan' : null}
            onPress={() => void save()}
            className="flex-1"
          />
          {state === 'open' ? (
            <Button
              label="Batal"
              variant="secondary"
              size="sm"
              onPress={() => setDraftState(item.id, 'dropped')}
            />
          ) : null}
        </View>
      )}
    </Card>
  );
}
