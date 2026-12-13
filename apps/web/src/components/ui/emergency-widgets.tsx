'use client';

import { EmergencyView } from '@smart-ambulance/contracts';
import { EmergencyStatus } from '@smart-ambulance/types';
import { Check, MapPin, ShieldAlert, Truck } from 'lucide-react';
import { ReactNode } from 'react';
import { TranslationDictionary, useTranslation } from '@/lib/i18n';
import {
  presentAmbulanceStatus,
  presentEmergencyStatus,
  presentReservationStatus,
} from '@/lib/presentation';
import { EmergencyTypeChip, StatusBadge } from './status-indicators';

export function CountdownRing({
  secondsRemaining,
  totalSeconds,
  label,
  hint,
  urgent = true,
}: {
  secondsRemaining: number;
  totalSeconds: number;
  label: string;
  hint?: string;
  urgent?: boolean;
}) {
  const safeTotal = Math.max(1, totalSeconds);
  const clamped = Math.max(0, Math.min(safeTotal, secondsRemaining));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped / safeTotal);
  const strokeColor = urgent ? '#B3261E' : '#1F5FBF';

  return (
    <div
      className="flex flex-col items-center gap-2 text-center"
      role="timer"
      aria-live="assertive"
      aria-atomic="true"
    >
      <div className="relative flex h-24 w-24 items-center justify-center">
        <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="var(--border-subtle)"
            strokeWidth="8"
            fill="none"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke={strokeColor}
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <span className="absolute text-3xl font-extrabold text-ink-primary">{clamped}</span>
      </div>
      <div className="text-base font-bold text-ink-primary">{label}</div>
      {hint && <p className="text-sm text-ink-secondary">{hint}</p>}
    </div>
  );
}

const ORDERED_STEPS = [
  'Registered & Queued',
  'Ambulance Reserved',
  'Ambulance On the Way',
  'With Patient',
  'Hospital Selecting',
  'Heading to Hospital',
  'At Hospital Handover',
  'Completed',
];

export function StatusStepper({
  status,
  dict,
}: {
  status: EmergencyStatus;
  dict?: TranslationDictionary;
}) {
  const pres = presentEmergencyStatus(status, dict);
  const steps = dict
    ? [
        dict.statusWaiting,
        dict.statusDriverWaiting,
        dict.statusOnTheWay,
        dict.statusWithPatient,
        dict.statusSelectingHospital,
        dict.statusHeadingHospital,
        dict.statusAtHospital,
        dict.statusCompleted,
      ]
    : ORDERED_STEPS;

  if (status === EmergencyStatus.CANCELLED) {
    return (
      <div className="rounded-[10px] border border-brand-emergency bg-brand-emergencySoft px-3 py-2 text-xs font-semibold text-brand-emergency">
        {pres.label}
      </div>
    );
  }

  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Emergency trip progress">
      {steps.map((stepLabel, idx) => {
        const done = idx < pres.stepIndex;
        const current = idx === pres.stepIndex;
        return (
          <li
            key={stepLabel}
            aria-current={current ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-[8px] border px-2.5 py-2 text-xs ${
              current
                ? 'border-brand-primary bg-brand-primarySoft font-bold text-brand-primary'
                : done
                  ? 'border-brand-success/40 bg-brand-successSoft text-brand-success'
                  : 'border-surface-border bg-surface-app text-ink-muted'
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                current
                  ? 'bg-[#1F5FBF] text-white'
                  : done
                    ? 'bg-[#1B7F3B] text-white'
                    : 'border border-surface-border bg-surface-card text-ink-muted'
              }`}
            >
              {done ? <Check className="h-3 w-3" aria-hidden="true" /> : idx + 1}
            </span>
            <span className="leading-tight">{stepLabel}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function EmergencyCard({
  emergency,
  dict,
  children,
}: {
  emergency: EmergencyView;
  dict?: TranslationDictionary;
  children?: ReactNode;
}) {
  const { dict: storeDict } = useTranslation();
  const activeDict = dict ?? storeDict;
  const statusPres = presentEmergencyStatus(emergency.status, activeDict);
  const assignmentLabel = emergency.activeAssignment
    ? presentAmbulanceStatus(
        emergency.activeAssignment.status as unknown as Parameters<typeof presentAmbulanceStatus>[0],
        activeDict,
      ).label || emergency.activeAssignment.status
    : null;
  const hospitalStatusLabel = emergency.activeHospitalReservation
    ? presentReservationStatus(emergency.activeHospitalReservation.status, activeDict).label
    : null;

  return (
    <article className="rounded-[12px] border border-surface-border bg-surface-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <EmergencyTypeChip category={emergency.emergencyType} dict={activeDict} />
          <span className="font-mono text-xs font-semibold text-ink-muted">
            #{emergency.id.slice(0, 8)} · v{emergency.version}
          </span>
        </div>
        <StatusBadge label={statusPres.label} tone={statusPres.tone} />
      </div>

      <div className="mt-3 space-y-1.5 text-sm text-ink-secondary">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <span>
            {emergency.addressOrLandmark ||
              `${emergency.latitude.toFixed(4)}, ${emergency.longitude.toFixed(4)}`}
          </span>
        </div>
        {emergency.activeAssignment && (
          <div className="flex items-center gap-1.5 font-medium text-ink-primary">
            <Truck className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
            <span>
              {activeDict.ambulanceWord} {emergency.activeAssignment.ambulanceCallSign} (
              {assignmentLabel ?? emergency.activeAssignment.status})
            </span>
          </div>
        )}
        {emergency.activeHospitalReservation && (
          <div className="text-xs font-medium text-brand-healthcare">
            {activeDict.hospitalWord}: {emergency.activeHospitalReservation.hospitalName} (
            {hospitalStatusLabel ?? emergency.activeHospitalReservation.status})
          </div>
        )}
        {emergency.escalationRequired && (
          <div className="flex items-start gap-1.5 rounded-[8px] border border-brand-warning/40 bg-brand-warningSoft px-2.5 py-1.5 text-xs font-medium text-brand-warning">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{emergency.escalationReason ?? activeDict.dispatcherAttentionDefault}</span>
          </div>
        )}
      </div>

      {children && <div className="mt-3 border-t border-surface-border pt-3">{children}</div>}
    </article>
  );
}
