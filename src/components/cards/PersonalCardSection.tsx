import { useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Eye,
  EyeOff,
  FileImage,
  KeyRound,
  Lock,
  Shield,
  Unlock,
  UserRound,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type { PersonalCardInfo, PersonalDocumentPhoto } from '../../types';
import { projectPersonalInfoForPublic } from '../../utils/personalCardLogic';

interface PersonalCardSectionProps {
  slug: string;
  personalInfo?: PersonalCardInfo;
  accentColor: string;
  surfaceColor: string;
  isHindi?: boolean;
  isPreview?: boolean;
  isStudioPreview?: boolean;
  onTrack?: (event: string) => void;
}

export function PersonalCardSection({
  slug,
  personalInfo,
  accentColor,
  surfaceColor,
  isHindi = false,
  isPreview = false,
  isStudioPreview = false,
}: PersonalCardSectionProps) {
  const simulateMode = isPreview || isStudioPreview;
  const [unlockedPersonal, setUnlockedPersonal] = useState<PersonalCardInfo | null>(null);
  const [previewUnlocked, setPreviewUnlocked] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState('');
  const [docPreview, setDocPreview] = useState<PersonalDocumentPhoto | null>(null);

  useEffect(() => {
    if (!docPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDocPreview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docPreview]);

  // Reset unlocked view when slug changes
  useEffect(() => {
    setUnlockedPersonal(null);
    setPinOpen(false);
    setPinInput('');
    setPinError('');
  }, [slug]);

  if (!personalInfo) return null;

  const effectiveProjection = simulateMode
    ? projectPersonalInfoForPublic(personalInfo, { unlocked: previewUnlocked })
    : undefined;
  const pInfo = simulateMode
    ? effectiveProjection?.cardPersonal || personalInfo
    : unlockedPersonal || personalInfo;

  const vis = pInfo.visibility || {};
  const documents = pInfo.documents || [];
  const hasLockedFields = Boolean(pInfo.hasLockedFields);
  const hasPin = Boolean(pInfo.hasEmergencyPin || personalInfo.hasEmergencyPin);
  const isUnlocked = simulateMode ? previewUnlocked : Boolean(unlockedPersonal);

  const officialRows: Array<{ key: string; label: string; value?: string; sub?: string }> = [
    { key: 'aadhaarNumber', label: isHindi ? 'आधार नंबर' : 'Aadhaar Number', value: pInfo.aadhaarNumber },
    {
      key: 'drivingLicenseNumber',
      label: isHindi ? 'ड्राइविंग लाइसेंस (DL)' : 'Driving License (DL)',
      value: pInfo.drivingLicenseNumber,
      sub: [
        pInfo.drivingLicenseClass ? `Class: ${pInfo.drivingLicenseClass}` : '',
        pInfo.drivingLicenseExpiry ? `Valid till: ${pInfo.drivingLicenseExpiry}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    },
    { key: 'panNumber', label: isHindi ? 'पैन नंबर' : 'PAN Number', value: pInfo.panNumber },
    { key: 'voterIdNumber', label: isHindi ? 'वोटर आईडी' : 'Voter ID (EPIC)', value: pInfo.voterIdNumber },
    {
      key: 'passportNumber',
      label: isHindi ? 'पासपोर्ट नंबर' : 'Passport Number',
      value: pInfo.passportNumber,
      sub: pInfo.passportExpiry ? `Expiry: ${pInfo.passportExpiry}` : '',
    },
  ].filter((r) => Boolean(r.value));

  const vehicleRows: Array<{ key: string; label: string; value?: string }> = [
    { key: 'vehicleRcNumber', label: isHindi ? 'वाहन नंबर (RC)' : 'Vehicle RC / Plate', value: pInfo.vehicleRcNumber },
    { key: 'vehicleMakeModel', label: isHindi ? 'वाहन मॉडल' : 'Make & Model', value: pInfo.vehicleMakeModel },
    {
      key: 'vehicleInsuranceNumber',
      label: isHindi ? 'वाहन बीमा पॉलिसी' : 'Insurance Policy',
      value: pInfo.vehicleInsuranceNumber,
    },
    {
      key: 'vehicleInsuranceExpiry',
      label: isHindi ? 'बीमा वैधता' : 'Insurance Valid Till',
      value: pInfo.vehicleInsuranceExpiry,
    },
    { key: 'pucExpiry', label: isHindi ? 'PUC वैधता' : 'PUC Expiry', value: pInfo.pucExpiry },
  ].filter((r) => Boolean(r.value));

  const personalRows: Array<{ key: string; label: string; value?: string }> = [
    { key: 'dateOfBirth', label: isHindi ? 'जन्म तिथि' : 'Date of Birth', value: pInfo.dateOfBirth },
    { key: 'gender', label: isHindi ? 'लिंग' : 'Gender', value: pInfo.gender },
    { key: 'nationality', label: isHindi ? 'राष्ट्रीयता' : 'Nationality', value: pInfo.nationality },
    { key: 'fatherOrSpouseName', label: isHindi ? 'पिता / जीवनसाथी' : 'Father / Spouse Name', value: pInfo.fatherOrSpouseName },
    {
      key: 'homeAddress',
      label: isHindi ? 'घर का पता' : 'Home Address',
      value: (isHindi && pInfo.homeAddressHi) || pInfo.homeAddress,
    },
  ].filter((r) => Boolean(r.value));

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    const digits = pinInput.replace(/\D/g, '');
    if (!/^\d{4,6}$/.test(digits)) {
      setPinError(isHindi ? '4 से 6 अंकों का PIN दर्ज करें।' : 'Enter a valid 4 to 6 digit PIN.');
      return;
    }
    setPinBusy(true);
    try {
      const res = await api.unlockPersonalCard(slug, digits);
      setUnlockedPersonal(res.personalInfo);
      setPinOpen(false);
      setPinInput('');
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : isHindi
            ? 'गलत PIN। कृपया पुनः प्रयास करें।'
            : 'Invalid PIN. Please try again.',
      );
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Studio Preview Mode Toggle */}
      {simulateMode && (
        <div
          className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-current/15 px-3 py-2 text-[11px]"
          style={{ backgroundColor: surfaceColor }}
        >
          <span className="flex items-center gap-1.5 font-semibold opacity-80">
            {previewUnlocked ? (
              <Unlock className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-amber-500" />
            )}
            {previewUnlocked ? 'Preview: PIN Unlocked View' : 'Preview: Public Visitor View'}
          </span>
          <button
            type="button"
            onClick={() => setPreviewUnlocked((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-current/20 px-2 py-1 text-[10px] font-bold hover:opacity-80"
          >
            <Eye className="h-3 w-3" />
            {previewUnlocked ? 'Show Public View' : 'Simulate PIN Unlock'}
          </button>
        </div>
      )}

      {/* Official IDs (Police / Traffic Stop Verification) */}
      {officialRows.length > 0 && (
        <section
          className="rounded-2xl border border-current/12 p-3.5"
          style={{ backgroundColor: surfaceColor }}
          aria-label={isHindi ? 'सरकारी पहचान पत्र' : 'Official Verification IDs'}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4" style={{ color: accentColor }} />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                {isHindi ? 'पहचान व पुलिस वेरिफिकेशन' : 'Official Verification IDs'}
              </h3>
            </div>
            {isUnlocked && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                <CheckCircle2 className="h-3 w-3" />
                UNLOCKED
              </span>
            )}
          </div>
          <div className="mt-2.5 divide-y divide-current/10 text-xs">
            {officialRows.map((row) => (
              <div key={row.key} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <span className="shrink-0 opacity-65">{row.label}</span>
                <div className="min-w-0 text-right">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <span className="whitespace-nowrap font-mono-data font-bold tracking-wide">{row.value}</span>
                    {vis[row.key] === 'masked' && (
                      <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-400">
                        MASKED
                      </span>
                    )}
                  </div>
                  {row.sub && <p className="mt-0.5 text-[10px] opacity-60">{row.sub}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Vehicle Details */}
      {vehicleRows.length > 0 && (
        <section
          className="rounded-2xl border border-current/12 p-3.5"
          style={{ backgroundColor: surfaceColor }}
          aria-label={isHindi ? 'वाहन विवरण' : 'Vehicle Details'}
        >
          <div className="flex items-center gap-2">
            <Car className="h-4 w-4" style={{ color: accentColor }} />
            <h3 className="text-xs font-bold uppercase tracking-wider">
              {isHindi ? 'वाहन विवरण (RC / बीमा)' : 'Vehicle Verification'}
            </h3>
          </div>
          <div className="mt-2.5 divide-y divide-current/10 text-xs">
            {vehicleRows.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
                <span className="shrink-0 opacity-65">{row.label}</span>
                <span className="flex items-center gap-1.5 text-right font-mono-data font-semibold">
                  {row.value}
                  {vis[row.key] === 'masked' && (
                    <span className="rounded bg-amber-500/20 px-1 py-0.5 font-sans text-[9px] font-bold text-amber-400">
                      MASKED
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Personal Details & Home Address */}
      {personalRows.length > 0 && (
        <section
          className="rounded-2xl border border-current/12 p-3.5"
          style={{ backgroundColor: surfaceColor }}
          aria-label={isHindi ? 'व्यक्तिगत विवरण' : 'Personal Information'}
        >
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4" style={{ color: accentColor }} />
            <h3 className="text-xs font-bold uppercase tracking-wider">
              {isHindi ? 'व्यक्तिगत जानकारी' : 'Personal Information'}
            </h3>
          </div>
          <div className="mt-2.5 divide-y divide-current/10 text-xs">
            {personalRows.map((row) => (
              <div key={row.key} className="flex items-start justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
                <span className="shrink-0 opacity-65">{row.label}</span>
                <span className="break-words text-right font-medium">{row.value}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Document Photos */}
      {documents.length > 0 && (
        <section className="space-y-2" aria-label={isHindi ? 'दस्तावेज़ कॉपी' : 'Document Copies'}>
          <div className="flex items-center gap-2">
            <FileImage className="h-4 w-4" style={{ color: accentColor }} />
            <h3 className="text-xs font-bold uppercase tracking-wider opacity-85">
              {isHindi ? 'दस्तावेज़ कॉपी' : 'Verified Document Copies'}
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {documents.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => setDocPreview(doc)}
                className="group overflow-hidden rounded-2xl border border-current/12 text-left transition-colors hover:border-current/30"
                style={{ backgroundColor: surfaceColor }}
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-black/20">
                  <img
                    src={doc.imageUrl}
                    alt={doc.label}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <p className="truncate px-2.5 py-2 text-[11px] font-semibold">{doc.label}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* PIN Unlock / Lock Control (Real Server-Side Verification) */}
      {!simulateMode && hasPin && hasLockedFields && !unlockedPersonal && slug && (
        <div
          className="no-print rounded-2xl border border-blue-500/35 p-3.5"
          style={{ backgroundColor: surfaceColor }}
        >
          {!pinOpen ? (
            <button
              type="button"
              onClick={() => setPinOpen(true)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-bold text-blue-400"
            >
              <span className="flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  {isHindi
                    ? 'छुपे ID खोलें (वेरिफिकेशन PIN)'
                    : 'Unlock Hidden IDs (Verification PIN)'}
                </span>
              </span>
              <KeyRound className="h-4 w-4 shrink-0" />
            </button>
          ) : (
            <form onSubmit={handleUnlockSubmit} className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-blue-400">
                  <KeyRound className="h-3.5 w-3.5" />
                  {isHindi ? '4–6 अंकों का वेरिफिकेशन PIN दर्ज करें' : 'Enter 4–6 Digit Verification PIN'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPinOpen(false);
                    setPinError('');
                  }}
                  className="text-[11px] opacity-60 hover:opacity-100"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
              </div>
              {pinError && <p className="text-[11px] font-medium text-red-400">{pinError}</p>}
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  aria-label="Verification PIN"
                  className="h-9 min-w-0 flex-1 rounded-xl border border-current/20 bg-transparent px-3 font-mono-data text-sm tracking-widest outline-none focus:border-blue-400"
                />
                <button
                  type="submit"
                  disabled={pinBusy}
                  className="h-9 shrink-0 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {pinBusy ? 'Checking…' : isHindi ? 'खोलें' : 'Unlock'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!simulateMode && unlockedPersonal && (
        <button
          type="button"
          onClick={() => setUnlockedPersonal(null)}
          className="no-print inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-500 hover:bg-emerald-500/20"
        >
          <Lock className="h-3.5 w-3.5" />
          {isHindi ? 'ID फिर से लॉक करें' : 'Lock Sensitive IDs Again'}
        </button>
      )}

      {/* Document Lightbox */}
      {docPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={docPreview.label}
          onClick={() => setDocPreview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setDocPreview(null)}
            aria-label="Close document preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <div onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] max-w-3xl flex-col items-center gap-3">
            <img src={docPreview.imageUrl} alt={docPreview.label} className="max-h-[75vh] w-auto rounded-2xl object-contain" />
            <p className="text-xs font-semibold text-white/90">{docPreview.label}</p>
          </div>
        </div>
      )}
    </div>
  );
}
