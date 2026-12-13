'use client';

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HeartPulse,
  Info,
  MapPin,
  ShieldAlert,
  Truck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { EmergencyCategory } from '@smart-ambulance/types';
import { BadgeTone, presentEmergencyCategory } from '@/lib/presentation';
import { TranslationDictionary, useTranslation } from '@/lib/i18n';
import { WsStatus } from '@/lib/socket';

const TONE_CLASSES: Record<BadgeTone, string> = {
  primary: 'bg-brand-primarySoft text-brand-primary border-brand-primary/30',
  emergency: 'bg-brand-emergencySoft text-brand-emergency border-brand-emergency/30',
  success: 'bg-brand-successSoft text-brand-success border-brand-success/30',
  warning: 'bg-brand-warningSoft text-brand-warning border-brand-warning/30',
  healthcare: 'bg-brand-healthcareSoft text-brand-healthcare border-brand-healthcare/30',
  neutral: 'bg-surface-app text-ink-secondary border-surface-border',
};

function ToneIcon({ tone }: { tone: BadgeTone }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (tone) {
    case 'success':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'emergency':
      return <XCircle className={cls} aria-hidden="true" />;
    case 'warning':
      return <Clock className={cls} aria-hidden="true" />;
    case 'healthcare':
      return <HeartPulse className={cls} aria-hidden="true" />;
    case 'primary':
      return <Truck className={cls} aria-hidden="true" />;
    default:
      return <Info className={cls} aria-hidden="true" />;
  }
}

export function StatusBadge({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      <ToneIcon tone={tone} />
      <span>{label}</span>
    </span>
  );
}

export function EmergencyTypeChip({
  category,
  dict,
}: {
  category: EmergencyCategory;
  dict?: TranslationDictionary;
}) {
  const p = presentEmergencyCategory(category, dict);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs font-bold ${TONE_CLASSES[p.tone]}`}
    >
      <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{p.label}</span>
    </span>
  );
}

export function AlertBanner({
  tone,
  title,
  description,
}: {
  tone: BadgeTone;
  title: string;
  description?: string;
}) {
  return (
    <div
      role={tone === 'emergency' || tone === 'warning' ? 'alert' : 'status'}
      className={`rounded-[12px] border p-4 ${TONE_CLASSES[tone]}`}
    >
      <div className="flex items-start gap-3">
        {tone === 'emergency' ? (
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        ) : tone === 'warning' ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <div>
          <div className="text-sm font-bold">{title}</div>
          {description && <p className="mt-0.5 text-xs opacity-90">{description}</p>}
        </div>
      </div>
    </div>
  );
}

export function ConnectionIndicator({ status }: { status: WsStatus }) {
  const { dict } = useTranslation();
  const isUp = status === 'CONNECTED';
  const tone: BadgeTone = isUp ? 'success' : status === 'CONNECTING' ? 'warning' : 'emergency';
  const statusLabel =
    status === 'CONNECTED'
      ? dict.wsConnected
      : status === 'CONNECTING'
        ? dict.wsConnecting
        : dict.wsDisconnected;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[tone]}`}
      aria-live="polite"
    >
      {isUp ? (
        <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>
        {dict.wsLabel}: {statusLabel}
      </span>
    </span>
  );
}

export function LocationStatus({
  source,
  latitude,
  longitude,
  accuracyMeters,
  labelReady,
  labelMissing,
}: {
  source: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters?: number | null;
  labelReady: string;
  labelMissing: string;
}) {
  const ready = latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude);
  const tone: BadgeTone = ready ? 'success' : 'warning';
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs ${TONE_CLASSES[tone]}`}>
      <div className="flex items-center gap-2 font-semibold">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {ready
            ? `${labelReady} (${source}): ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
            : labelMissing}
        </span>
      </div>
      {ready && accuracyMeters !== undefined && accuracyMeters !== null && (
        <span className="font-medium">±{Math.round(accuracyMeters)}m</span>
      )}
    </div>
  );
}

export function DataFreshnessBadge({
  lastUpdatedAt,
  isStale,
  labelPrefix,
}: {
  lastUpdatedAt: string | null;
  isStale?: boolean;
  labelPrefix?: string;
}) {
  const { dict, formatTime } = useTranslation();
  const ageSec = lastUpdatedAt
    ? Math.max(0, Math.floor((Date.now() - new Date(lastUpdatedAt).getTime()) / 1000))
    : null;
  const stale = isStale ?? (ageSec === null || ageSec > 1800);
  const tone: BadgeTone = stale ? 'warning' : 'success';
  const resolvedPrefix = labelPrefix ?? dict.updatedLabel;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASSES[tone]}`}
    >
      <Clock className="h-3 w-3" aria-hidden="true" />
      <span>
        {stale ? dict.staleLabel : resolvedPrefix}:{' '}
        {lastUpdatedAt ? formatTime(lastUpdatedAt) : dict.neverLabel}
      </span>
    </span>
  );
}
