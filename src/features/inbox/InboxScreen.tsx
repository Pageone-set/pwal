import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import {
  AmountText,
  Appear,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconTile,
  Pressable,
  Screen,
  settle,
  SkeletonList,
  SWIPE_EXIT_MS,
  SwipeCard,
  Text,
  useToast,
  type SwipeSide,
} from '@/components';
import {
  approveAllConfident,
  approvePending,
  ignorePending,
  reopenPending,
  TxError,
  undoApprove,
  type PendingView,
} from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useInbox } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { formatDayLabel, formatTime } from '@/lib/dates';
import { getGasConfig, syncGasInbox } from '@/services/gas/client';
import { syncNotificationCaptures } from '@/services/notifications/listener';

const SOURCE: Record<PendingView['source'], string> = {
  NOTIF_LISTENER: 'Notifikasi',
  GMAIL_GAS: 'Email',
};

/** Items at or above this are "Yakin" and can be approved in bulk. */
export const CONFIDENT = 0.8;

const isReady = (p: PendingView) => !!p.account_id && (p.type !== 'TRANSFER' || !!p.to_account_id);

/**
 * Staging inbox: captures never touch balances until approved. Fed by the notification
 * listener and the email bridge; "Ubah" opens the form to correct before approving.
 */
export function InboxScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const settings = useSettings();
  const { hideAmounts } = settings;
  const q = useInbox();
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  /** Cards on their way out; stays set until the row is gone (cleared again on undo/error). */
  const [leaving, setLeaving] = useState<Record<string, SwipeSide>>({});
  const now = Date.now();

  const items = q.data ?? [];
  const bulk = items.filter(
    (p) => p.status === 'PENDING' && p.confidence_score >= CONFIDENT && isReady(p),
  );

  /** Slides the cards out first; the data changes once they are gone. */
  const leave = (ids: string[], side: SwipeSide) => {
    setLeaving((l) => ({ ...l, ...Object.fromEntries(ids.map((id) => [id, side])) }));
    return settle(SWIPE_EXIT_MS);
  };
  const bringBack = (ids: string[]) =>
    setLeaving((l) => Object.fromEntries(Object.entries(l).filter(([id]) => !ids.includes(id))));

  const undo = (id: string, fn: () => Promise<void>) => {
    bringBack([id]);
    fn().catch((e: unknown) =>
      toast({
        message: e instanceof TxError ? e.message : 'Gagal mengurungkan.',
        tone: 'error',
      }),
    );
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNotificationCaptures(db);
      const cfg = await getGasConfig();
      if (cfg) await syncGasInbox(db, cfg, Number(settings.raw.last_gas_sync_at) || undefined);
    } catch (e) {
      toast({
        message: e instanceof Error ? e.message : 'Gagal mengambil data baru.',
        tone: 'error',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const approve = async (p: PendingView) => {
    if (leaving[p.id]) return;
    haptic.success();
    await leave([p.id], 'right');
    try {
      await approvePending(db, p.id);
      toast({
        message: 'Disetujui dan masuk ke saldo.',
        tone: 'success',
        actionLabel: 'Urungkan',
        onAction: () => undo(p.id, () => undoApprove(db, p.id)),
      });
    } catch (e) {
      bringBack([p.id]);
      haptic.warning();
      toast({ message: e instanceof TxError ? e.message : 'Gagal menyetujui.', tone: 'error' });
    }
  };

  const approveAll = async () => {
    const ids = bulk.map((p) => p.id);
    haptic.success();
    await leave(ids, 'right');
    try {
      const n = await approveAllConfident(db, CONFIDENT);
      toast({ message: `${n} transaksi disetujui.`, tone: 'success' });
    } catch (e) {
      bringBack(ids);
      haptic.warning();
      toast({ message: e instanceof TxError ? e.message : 'Gagal menyetujui.', tone: 'error' });
    }
  };

  const ignore = async (p: PendingView) => {
    if (leaving[p.id]) return;
    haptic.select();
    await leave([p.id], 'left');
    try {
      await ignorePending(db, p.id);
      toast({
        message: 'Diabaikan.',
        tone: 'neutral',
        actionLabel: 'Urungkan',
        onAction: () => undo(p.id, () => reopenPending(db, p.id)),
      });
    } catch {
      bringBack([p.id]);
      haptic.warning();
      toast({ message: 'Gagal mengabaikan.', tone: 'error' });
    }
  };

  return (
    <Screen>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerClassName="px-gutter pb-tab-end"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListHeaderComponent={
          <View className="pb-5 pt-3">
            <Text variant="title" accessibilityRole="header">
              Inbox
            </Text>
            <Text variant="caption" className="mt-1 text-ink-3">
              Transaksi tertangkap otomatis menunggu persetujuanmu. Saldo baru berubah setelah kamu
              setujui. Geser kartu ke kanan untuk setujui, ke kiri untuk abaikan.
            </Text>
            {bulk.length > 1 ? (
              <Button
                label={`Setujui semua yang yakin (${bulk.length})`}
                icon="check"
                onPress={() => void approveAll()}
                className="mt-4"
              />
            ) : null}
          </View>
        }
        renderItem={({ item: p }) => {
          const tone =
            p.type === 'INCOME' ? 'income' : p.type === 'TRANSFER' ? 'transfer' : 'expense';
          const ready = isReady(p);
          const confident = p.confidence_score >= CONFIDENT;
          return (
            <SwipeCard
              leaving={leaving[p.id]}
              canApprove={ready}
              onSwipe={(side) => void (side === 'right' ? approve(p) : ignore(p))}
            >
              <Card className="p-4">
                <View className="flex-row items-start gap-3">
                  <IconTile
                    icon={p.type === 'TRANSFER' ? 'transfer' : p.type === 'INCOME' ? 'down' : 'up'}
                    tone={tone}
                  />
                  <View className="flex-1 gap-1">
                    <View className="flex-row items-start gap-3">
                      <Text variant="body" className="flex-1 font-semibold" numberOfLines={2}>
                        {p.type === 'TRANSFER'
                          ? `${p.account_name ?? '?'} → ${p.to_account_name ?? '?'}`
                          : (p.merchant ??
                            p.category_name ??
                            (p.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'))}
                      </Text>
                      <AmountText
                        value={p.type === 'EXPENSE' ? -(p.amount + p.admin_fee) : p.amount}
                        sign={p.type === 'TRANSFER' ? 'never' : 'always'}
                        tone={tone}
                        hidden={hideAmounts}
                      />
                    </View>
                    <Text variant="caption" className="text-ink-3" numberOfLines={1}>
                      {[
                        SOURCE[p.source],
                        p.type === 'TRANSFER' ? null : (p.account_name ?? 'akun belum dikenali'),
                        `${formatDayLabel(p.transaction_date, now)} ${formatTime(p.transaction_date)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </View>

                <View className="mt-3 flex-row flex-wrap gap-2">
                  <Tag
                    label={confident ? 'Yakin' : 'Perlu dicek'}
                    tone={confident ? 'income' : 'pending'}
                  />
                  {p.note ? <Tag label={p.note} tone="neutral" /> : null}
                  {p.category_name && p.type !== 'TRANSFER' ? (
                    <Tag label={p.category_name} tone="neutral" />
                  ) : null}
                </View>

                {p.status === 'DUPLICATE' ? (
                  <View className="mt-3 rounded-xl bg-transfer-bg px-3 py-2">
                    <Text variant="caption" className="text-transfer">
                      Mirip transaksi yang sudah tercatat (nominal sama, selisih waktu ≤ 10 menit).
                      Abaikan kalau sama.
                    </Text>
                  </View>
                ) : null}
                {!ready ? (
                  <Text variant="caption" className="mt-3 text-pending">
                    Akun belum dikenali. Ketuk Ubah untuk memilih akun.
                  </Text>
                ) : null}

                {p.raw_text ? (
                  <Pressable
                    onPress={() => setExpanded(expanded === p.id ? null : p.id)}
                    pressScale={1}
                    accessibilityRole="button"
                    className="mt-2 min-h-[36px] justify-center"
                  >
                    <Text variant="caption" className="font-semibold text-link">
                      {expanded === p.id ? 'Sembunyikan teks asli' : 'Lihat teks asli'}
                    </Text>
                  </Pressable>
                ) : null}
                {expanded === p.id && p.raw_text ? (
                  <Appear from={-8} duration={180}>
                    <View className="mt-1 rounded-xl bg-subtle p-3">
                      <Text variant="caption" className="text-ink-2" selectable>
                        {p.raw_text}
                      </Text>
                    </View>
                  </Appear>
                ) : null}

                <View className="mt-4 flex-row items-center gap-2 border-t border-line pt-3">
                  <Button
                    label="Abaikan"
                    variant="ghost"
                    size="sm"
                    onPress={() => void ignore(p)}
                  />
                  <View className="flex-1" />
                  <Button
                    label="Ubah"
                    variant="secondary"
                    size="sm"
                    icon="edit"
                    onPress={() =>
                      router.push({ pathname: '/tambah', params: { pendingId: p.id } })
                    }
                  />
                  <Button
                    label={p.status === 'DUPLICATE' ? 'Tetap catat' : 'Setujui'}
                    size="sm"
                    icon="check"
                    onPress={() => void approve(p)}
                    disabled={!ready}
                  />
                </View>
              </Card>
            </SwipeCard>
          );
        }}
        ListEmptyComponent={
          q.error ? (
            <ErrorState onRetry={q.reload} />
          ) : q.loading ? (
            <SkeletonList rows={3} />
          ) : (
            <EmptyState
              icon="inbox"
              title="Inbox bersih"
              body="Transaksi dari notifikasi Livin', SeaBank, ShopeePay, dan DANA muncul di sini. Aktifkan di tab Sync."
              action="Catat manual"
              onAction={() => router.push('/tambah')}
            />
          )
        }
      />
    </Screen>
  );
}

function Tag({ label, tone }: { label: string; tone: 'income' | 'pending' | 'neutral' }) {
  const cls =
    tone === 'income'
      ? 'bg-income-bg text-income'
      : tone === 'pending'
        ? 'bg-pending-bg text-pending'
        : 'bg-subtle text-ink-2';
  const [bg, fg] = cls.split(' ');
  return (
    <View className={`rounded-full px-2.5 py-1 ${bg}`}>
      <Text variant="caption" className={`font-semibold text-[11px] ${fg}`} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
