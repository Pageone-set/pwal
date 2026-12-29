import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  FieldLabel,
  Pressable,
  Icon,
  SettingRow,
  Sheet,
  Text,
  TextField,
  useToast,
} from '@/components';
import { haptic } from '@/features/shared/haptics';
import { listModels } from '@/services/ai/client';
import {
  clearAiConfig,
  getAiConfig,
  getAiKey,
  saveAiConfig,
  subscribeAiConfig,
  type AiConfig,
} from '@/services/ai/config';
import {
  AI_PROVIDERS,
  aiProvider,
  matchModels,
  normalizeBaseUrl,
  resolveModelId,
  type AiProviderId,
} from '@/services/ai/providers';

/** undefined while loading, null when not set up. */
export function useAiConfig(): AiConfig | null | undefined {
  const [cfg, setCfg] = useState<AiConfig | null>();
  useEffect(() => {
    let live = true;
    const load = () =>
      void getAiConfig()
        .catch(() => null)
        .then((c) => {
          if (live) setCfg(c);
        });
    load();
    const off = subscribeAiConfig(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return cfg;
}

/** "Asisten AI" group on the Sync tab. */
export function AiSettings() {
  const cfg = useAiConfig();
  const [open, setOpen] = useState(false);
  return (
    <View className="mt-6">
      <Text variant="overline" className="mb-2 px-1 text-ink-3">
        Asisten AI
      </Text>
      <Card>
        <SettingRow
          icon="spark"
          title="Penyedia AI & API key"
          subtitle={
            cfg
              ? `${aiProvider(cfg.provider)?.label} · ${cfg.model}`
              : 'Belum diatur · pakai AI pilihanmu'
          }
          onPress={() => setOpen(true)}
        />
      </Card>
      <AiSetupSheet visible={open} current={cfg ?? null} onClose={() => setOpen(false)} />
    </View>
  );
}

const MAX_SHOWN = 8;

export function AiSetupSheet({
  visible,
  current,
  onClose,
}: {
  visible: boolean;
  current: AiConfig | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [provider, setProvider] = useState<AiProviderId>('claude');
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [hasSaved, setHasSaved] = useState(false);
  const [model, setModel] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<'check' | 'save' | null>(null);

  const preset = aiProvider(provider);
  const baseUrl = preset?.baseUrl ?? normalizeBaseUrl(url);

  const pick = (id: AiProviderId) => {
    setProvider(id);
    setApiKey('');
    setModels([]);
    setModel(current?.provider === id ? current.model : (aiProvider(id)?.defaultModel ?? ''));
    setUrl(current?.provider === id && id === 'custom' ? current.baseUrl : '');
  };

  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) pick(current?.provider ?? 'claude');
  }

  useEffect(() => {
    let live = true;
    setHasSaved(false);
    if (visible && baseUrl)
      void getAiKey(provider, baseUrl)
        .catch(() => null)
        .then((k) => {
          if (live) setHasSaved(!!k);
        });
    return () => {
      live = false;
    };
  }, [visible, provider, baseUrl]);

  const run = async (what: 'check' | 'save', fn: () => Promise<void>) => {
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const credentials = async () => {
    if (!baseUrl) throw new Error('Alamat API harus diawali https://');
    const key = apiKey.trim() || (await getAiKey(provider, baseUrl));
    if (!key) throw new Error('Isi API key dulu.');
    if (/\s/.test(key)) throw new Error('API key tidak boleh berisi spasi.');
    return { provider, baseUrl, apiKey: key };
  };

  const check = () =>
    run('check', async () => {
      const ids = await listModels(await credentials());
      setModels(ids);
      haptic.success();
      toast({
        message: ids.length
          ? 'API key cocok. Pilih modelnya.'
          : 'API key cocok, tapi daftar model kosong. Ketik nama modelnya.',
        tone: 'success',
      });
    });

  /** The exact id the provider knows, so a wrong name fails here and not in the chat. */
  const checkedModel = async (cred: Omit<AiConfig, 'model'>): Promise<string> => {
    const typed = model.trim();
    let ids = models;
    if (!ids.length) {
      try {
        ids = await listModels(cred);
      } catch (e) {
        // Some compatible services have no model list.
        if (provider !== 'custom') throw e;
      }
      setModels(ids);
    }
    const id = resolveModelId(ids, typed);
    if (id) return id;
    if (provider === 'custom' && !/\s/.test(typed)) return typed;
    throw new Error(`Model "${typed}" tidak ada di daftar. Pilih salah satu di bawah kolom Model.`);
  };

  const save = () =>
    run('save', async () => {
      const cred = await credentials();
      const id = await checkedModel(cred);
      setModel(id);
      await saveAiConfig({ ...cred, model: id });
      haptic.success();
      toast({ message: `Asisten AI siap dipakai dengan ${id}.`, tone: 'success' });
      onClose();
    });

  const keyReady = !!apiKey.trim() || hasSaved;
  // Everything when nothing matches, so there is always something to pick.
  const found = models.includes(model.trim()) ? models : matchModels(models, model);
  const matches = found.length ? found : models;
  const shown = matches.slice(0, MAX_SHOWN);
  const more = matches.length - shown.length;

  return (
    <Sheet visible={visible} onClose={onClose} title="Asisten AI">
      <Text variant="body" className="text-ink-2">
        Pakai AI pilihanmu dengan API key sendiri. Biayanya ditagih langsung oleh penyedianya dan
        biasanya terpisah dari langganan aplikasi chat-nya.
      </Text>

      <FieldLabel>Penyedia</FieldLabel>
      <View className="flex-row flex-wrap gap-2">
        {AI_PROVIDERS.map((p) => (
          <Chip
            key={p.id}
            label={p.label}
            selected={p.id === provider}
            onPress={() => {
              if (p.id !== provider) pick(p.id);
            }}
          />
        ))}
      </View>

      {provider === 'custom' ? (
        <>
          <FieldLabel>Alamat API</FieldLabel>
          <TextField
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setModels([]);
            }}
            placeholder="https://contoh.com/v1"
            accessibilityLabel="Alamat API"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Text variant="caption" className="mt-2 text-ink-3">
            Untuk layanan yang kompatibel dengan OpenAI, misalnya OpenRouter, Groq, atau DeepSeek.
            Modelnya harus mendukung tool calling.
          </Text>
        </>
      ) : null}

      <FieldLabel>API key</FieldLabel>
      <TextField
        value={apiKey}
        onChangeText={setApiKey}
        placeholder={hasSaved ? 'Tersimpan · isi untuk mengganti' : 'Tempel API key'}
        accessibilityLabel="API key"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      <Text variant="caption" className="mt-2 text-ink-3">
        Buat di {preset?.keyPage}. Disimpan terenkripsi di HP dan tidak ikut dicadangkan.
      </Text>
      <Button
        label="Cek key & ambil daftar model"
        icon="sync"
        variant="secondary"
        size="sm"
        loading={busy === 'check'}
        disabled={!keyReady || !baseUrl || busy === 'save'}
        onPress={() => void check()}
        className="mt-3"
      />

      <FieldLabel>Model</FieldLabel>
      <TextField
        value={model}
        onChangeText={setModel}
        placeholder={models.length ? 'Cari atau pilih di bawah' : 'Nama model'}
        accessibilityLabel="Nama model"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {models.length ? (
        <Card className="mt-2">
          {shown.map((m) => (
            <Pressable
              key={m}
              onPress={() => {
                haptic.select();
                setModel(m);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: m === model }}
              className="min-h-touch flex-row items-center gap-3 px-4 py-2"
            >
              <Text variant="body" className="flex-1" numberOfLines={1}>
                {m}
              </Text>
              {m === model ? <Icon name="check" size={18} /> : null}
            </Pressable>
          ))}
          {more > 0 ? (
            <Text variant="caption" className="px-4 py-3 text-ink-3">
              {more} model lain. Ketik sebagian namanya untuk mencari.
            </Text>
          ) : null}
        </Card>
      ) : null}

      <View className="mt-5 rounded-2xl bg-subtle p-4">
        <Text variant="body" className="font-semibold">
          Yang dikirim saat kamu bertanya
        </Text>
        <Text variant="caption" className="mt-1 text-ink-2">
          Pertanyaanmu dan data yang diperlukan untuk menjawabnya: saldo, total kategori, anggaran,
          tagihan, utang, tujuan, investasi, serta transaksi (tanggal, nominal, merchant).{'\n\n'}
          Tidak pernah dikirim: foto struk, isi notifikasi dan email, catatan transaksi, nama orang
          di piutang. Deretan angka panjang seperti nomor rekening disamarkan.{'\n\n'}
          Penyimpanan data di sisi AI mengikuti kebijakan penyedia yang kamu pilih; paket gratis
          bisa memakai data untuk melatih model.
        </Text>
      </View>

      <Button
        label="Simpan & aktifkan"
        icon="check"
        loading={busy === 'save'}
        disabled={!keyReady || !baseUrl || !model.trim() || busy === 'check'}
        onPress={() => void save()}
        className="mt-6"
      />
      {current ? (
        <Button
          label="Matikan & hapus semua key"
          variant="danger"
          disabled={busy !== null}
          onPress={() =>
            void run('save', async () => {
              await clearAiConfig();
              toast({ message: 'Asisten AI dimatikan. API key dihapus dari HP.', tone: 'neutral' });
              onClose();
            })
          }
          className="mt-2"
        />
      ) : null}
    </Sheet>
  );
}
