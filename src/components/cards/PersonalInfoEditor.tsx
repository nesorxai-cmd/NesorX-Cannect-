import { type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Car,
  Eye,
  EyeOff,
  FileImage,
  KeyRound,
  Lock,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type {
  PersonalCardInfo,
  PersonalDocumentPhoto,
  PersonalFieldVisibility,
} from '../../types';
import {
  DEFAULT_PERSONAL_VISIBILITY,
  maskPersonalField,
  type PersonalStringField,
} from '../../utils/personalCardLogic';

interface PersonalInfoEditorProps {
  personalInfo?: PersonalCardInfo;
  onChange: (next: PersonalCardInfo) => void;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const MAX_DOC_UPLOAD_BYTES = 25 * 1024 * 1024;
const DOC_LABEL_PRESETS = [
  'Driving License Front',
  'Driving License Back',
  'Vehicle RC Copy',
  'Vehicle Insurance',
  'PUC Certificate',
  'Aadhaar Card (Masked)',
  'Passport Front Page',
];

const VIS_STYLES: Record<PersonalFieldVisibility, string> = {
  public: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  masked: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  pin_locked: 'border-blue-500/35 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  hidden: 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300',
};

function VisibilityPicker({
  value,
  onChange,
  disabled,
  label,
}: {
  value: PersonalFieldVisibility;
  onChange: (v: PersonalFieldVisibility) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <select
      aria-label={`Privacy for ${label}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as PersonalFieldVisibility)}
      className={`h-7 shrink-0 rounded-lg border px-2 text-[11px] font-semibold outline-none transition-colors disabled:opacity-60 ${VIS_STYLES[value]}`}
    >
      <option value="public" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
        Show Public
      </option>
      <option value="masked" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
        Mask (Partial)
      </option>
      <option value="pin_locked" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
        PIN Lock
      </option>
      <option value="hidden" className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">
        Hide Completely
      </option>
    </select>
  );
}

export function PersonalInfoEditor({
  personalInfo,
  onChange,
  notify,
}: PersonalInfoEditorProps) {
  const info: PersonalCardInfo = personalInfo || {
    hideAllSensitive: false,
    visibility: { ...DEFAULT_PERSONAL_VISIBILITY },
    documents: [],
  };

  const getVis = (field: string): PersonalFieldVisibility =>
    info.visibility?.[field] || DEFAULT_PERSONAL_VISIBILITY[field] || 'public';

  const setField = (field: PersonalStringField, value: string) => {
    onChange({
      ...info,
      [field]: value,
    });
  };

  const setVis = (field: string, vis: PersonalFieldVisibility) => {
    onChange({
      ...info,
      visibility: {
        ...(info.visibility || {}),
        [field]: vis,
      },
    });
  };

  const documents = info.documents || [];
  const hasPinConfigured = Boolean(info.hasEmergencyPin || (info.newEmergencyPin && /^\d{4,6}$/.test(info.newEmergencyPin)));

  const optimizeDocImage = async (file: File): Promise<string> => {
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read document image.'));
      reader.readAsDataURL(file);
    });
    const MAX_TARGET_DATA_URL = 780_000;
    if (
      raw.length <= MAX_TARGET_DATA_URL &&
      /^data:image\/(jpeg|jpg|png|webp|avif);base64,/i.test(raw)
    ) {
      return raw;
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const widths = [1400, 1100, 900, 720, 560];
        const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];
        for (let i = 0; i < widths.length; i += 1) {
          const maxW = widths[i];
          const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(raw);
            return;
          }
          ctx.fillStyle = '#090B12';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', qualities[i]);
          if (compressed.length <= MAX_TARGET_DATA_URL) {
            resolve(compressed);
            return;
          }
        }
        resolve(raw);
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    });
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (documents.length >= 8) {
      notify('Maximum 8 document photos allowed per card.', 'info');
      return;
    }
    const validMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type);
    const validExt = /\.(jpe?g|png|webp|avif)$/i.test(file.name);
    if (!validMime && !validExt) {
      notify('Please upload JPG, PNG, WEBP, or AVIF images.', 'error');
      return;
    }
    if (file.size > MAX_DOC_UPLOAD_BYTES) {
      notify('Document image must be under 25 MB.', 'error');
      return;
    }
    try {
      const dataUrl = await optimizeDocImage(file);
      const nextDoc: PersonalDocumentPhoto = {
        id: `doc_${Date.now()}`,
        label: DOC_LABEL_PRESETS[documents.length % DOC_LABEL_PRESETS.length] || 'ID Proof',
        imageUrl: dataUrl,
        visibility: hasPinConfigured ? 'pin_locked' : 'hidden',
      };
      onChange({ ...info, documents: [...documents, nextDoc] });
      notify(
        hasPinConfigured
          ? 'Document added with PIN Lock enabled by default.'
          : 'Document added as Hidden by default. Set a PIN or change visibility to share.',
        'success',
      );
    } catch {
      notify('Could not read the document file.', 'error');
    }
  };

  const handleUpdateDoc = (idx: number, patch: Partial<PersonalDocumentPhoto>) => {
    onChange({
      ...info,
      documents: documents.map((d, i) => (i === idx ? { ...d, ...patch } : d)),
    });
  };

  const handleRemoveDoc = (idx: number) => {
    onChange({
      ...info,
      documents: documents.filter((_, i) => i !== idx),
    });
  };

  const renderField = (
    field: PersonalStringField,
    label: string,
    placeholder: string,
    options?: { type?: string; hint?: string; maskPreview?: boolean; fullWidth?: boolean },
  ) => {
    const val = (info[field] as string) || '';
    const vis = getVis(field);
    return (
      <div className={options?.fullWidth ? 'sm:col-span-2' : ''}>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`pi-${field}`} className="truncate text-xs font-medium">
            {label}
          </label>
          <VisibilityPicker
            value={vis}
            onChange={(v) => setVis(field, v)}
            label={label}
          />
        </div>
        <input
          id={`pi-${field}`}
          type={options?.type || 'text'}
          value={val}
          placeholder={placeholder}
          onChange={(e) => setField(field, e.target.value)}
          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
        />
        {options?.maskPreview && val.trim() && vis === 'masked' && (
          <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
            Public sees: <span className="font-mono-data font-semibold">{maskPersonalField(field, val)}</span>
          </p>
        )}
        {vis === 'hidden' && val.trim() && (
          <p className="mt-1 text-[11px] text-red-500">
            Completely hidden from public visitors &amp; never exposed.
          </p>
        )}
        {vis === 'pin_locked' && val.trim() && (
          <p className="mt-1 text-[11px] text-blue-600 dark:text-blue-400">
            Locked behind your Verification PIN.
          </p>
        )}
        {options?.hint && !val.trim() && (
          <p className="mt-1 text-[11px] text-zinc-500">{options.hint}</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Privacy Command Bar */}
      <div className="rounded-2xl border border-black/10 bg-zinc-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" />
              <h3 className="text-sm font-bold">Privacy &amp; Hide Controls</h3>
            </div>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              Choose for every field: <strong>Show Public</strong>, <strong>Mask</strong> (e.g. XXXX XXXX 1234),{' '}
              <strong>PIN Lock</strong> (unlock for police or official verification using your PIN), or <strong>Hide Completely</strong>.
              Hidden details are never sent to public visitors.
            </p>
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-semibold dark:border-white/15 dark:bg-[#111524]">
            <input
              type="checkbox"
              checked={Boolean(info.hideAllSensitive)}
              onChange={(e) => onChange({ ...info, hideAllSensitive: e.target.checked })}
              className="h-4 w-4 accent-[#4F46E5]"
            />
            <span className="flex items-center gap-1.5">
              {info.hideAllSensitive ? (
                <EyeOff className="h-3.5 w-3.5 text-red-500" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-emerald-500" />
              )}
              Hide All Sensitive IDs
            </span>
          </label>
        </div>

        {/* Verification PIN */}
        <div className="mt-4 grid grid-cols-1 items-end gap-3 border-t border-black/10 pt-4 sm:grid-cols-[1fr_auto] dark:border-white/10">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="pi-pin" className="flex items-center gap-1.5 text-xs font-semibold">
                <KeyRound className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                Verification PIN (4–6 digits)
              </label>
              {info.hasEmergencyPin && !info.clearEmergencyPin && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  PIN ACTIVE
                </span>
              )}
              {info.clearEmergencyPin && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  WILL REMOVE ON SAVE
                </span>
              )}
            </div>
            <input
              id="pi-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={info.newEmergencyPin || ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                onChange({
                  ...info,
                  newEmergencyPin: digits,
                  clearEmergencyPin: false,
                });
              }}
              placeholder={info.hasEmergencyPin ? 'New 4–6 digit PIN to change' : 'e.g. 2468 (optional)'}
              className="mt-1.5 h-10 w-full max-w-xs rounded-xl border border-black/15 bg-white px-3 font-mono-data text-sm tracking-widest outline-none placeholder:font-sans placeholder:tracking-normal focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Share this PIN verbally with police, traffic officers, or officials to reveal PIN-locked IDs and document copies. Save the card to apply changes.
            </p>
          </div>
          {info.hasEmergencyPin && !info.clearEmergencyPin && (
            <button
              type="button"
              onClick={() => onChange({ ...info, clearEmergencyPin: true, newEmergencyPin: '' })}
              className="h-10 rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-500 hover:bg-red-500/10"
            >
              Remove PIN
            </button>
          )}
        </div>

        {info.hideAllSensitive && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Master Privacy is <strong>ON</strong>: all sensitive IDs (Aadhaar, DL, PAN, Voter, Passport, RC, Insurance, DOB, Home Address) are automatically{' '}
              {hasPinConfigured ? 'PIN-locked.' : 'completely hidden from public view.'}
            </span>
          </div>
        )}
      </div>

      {/* 1. Official IDs (Police / Traffic Stop Verification) */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-black/10 pb-2 dark:border-white/10">
          <Shield className="h-4.5 w-4.5 text-[#4F46E5] dark:text-[#818CF8]" />
          <h4 className="text-sm font-bold">Official IDs &amp; Vehicle Verification</h4>
          <span className="text-[11px] text-zinc-500">(Police / Traffic Stop / Official Verification)</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {renderField('aadhaarNumber', 'Aadhaar Number', '1234 5678 9012', { maskPreview: true })}
          {renderField('drivingLicenseNumber', 'Driving License (DL) No.', 'DL-1420110012345', { maskPreview: true })}
          {renderField('drivingLicenseClass', 'DL Vehicle Class', 'MCWG, LMV')}
          {renderField('drivingLicenseExpiry', 'DL Valid Until', '2035-08-15', { type: 'date' })}
          {renderField('panNumber', 'PAN Card Number', 'ABCDE1234F', { maskPreview: true })}
          {renderField('voterIdNumber', 'Voter ID (EPIC) No.', 'ABC1234567', { maskPreview: true })}
          {renderField('passportNumber', 'Passport Number', 'Z1234567', { maskPreview: true })}
          {renderField('passportExpiry', 'Passport Expiry', '2032-12-01', { type: 'date' })}
        </div>

        <div className="mt-2 flex items-center gap-2 pt-2 text-xs font-bold text-zinc-600 dark:text-zinc-300">
          <Car className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
          Vehicle Details (RC / Insurance / PUC)
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {renderField('vehicleRcNumber', 'Vehicle RC / Plate No.', 'DL 01 AB 1234', { maskPreview: true })}
          {renderField('vehicleMakeModel', 'Vehicle Make & Model', 'e.g. Hyundai Creta SX (White)')}
          {renderField('vehicleInsuranceNumber', 'Vehicle Insurance Policy No.', 'OG-24-99887766', { maskPreview: true })}
          {renderField('vehicleInsuranceExpiry', 'Insurance Expiry Date', '2027-03-31', { type: 'date' })}
          {renderField('pucExpiry', 'PUC Certificate Expiry', '2027-01-15', { type: 'date' })}
        </div>
      </section>

      {/* 3. Personal Details & Home Address */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-black/10 pb-2 dark:border-white/10">
          <UserRound className="h-4.5 w-4.5 text-[#4F46E5] dark:text-[#818CF8]" />
          <h4 className="text-sm font-bold">Personal Info &amp; Home Address</h4>
          <span className="text-[11px] text-zinc-500">(Hidden by default)</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {renderField('dateOfBirth', 'Date of Birth', '1994-05-12', { type: 'date', maskPreview: true })}
          {renderField('gender', 'Gender', 'Male / Female / Other')}
          {renderField('nationality', 'Nationality', 'Indian')}
          {renderField('fatherOrSpouseName', 'Father / Spouse Name', 'Full name')}
          {renderField('homeAddress', 'Home Address (English)', 'House No, Street, City, State, PIN', { fullWidth: true })}
          {renderField('homeAddressHi', 'Home Address (Hindi)', 'मकान नं., गली, शहर, राज्य, पिन', { fullWidth: true })}
        </div>
      </section>

      {/* 4. Document Copies (DL / RC / Insurance / ID Proof) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2 dark:border-white/10">
          <div className="flex items-center gap-2">
            <FileImage className="h-4.5 w-4.5 text-[#4F46E5] dark:text-[#818CF8]" />
            <h4 className="text-sm font-bold">Document Copies (Optional)</h4>
          </div>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#e54500]">
            <Upload className="h-3.5 w-3.5" />
            Upload Document
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={handleDocUpload}
              className="hidden"
            />
          </label>
        </div>

        <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <Lock className="h-3.5 w-3.5 shrink-0 text-blue-500" />
          Uploaded copies (DL, RC, Insurance, ID) stay private on the server and are never uploaded to public cloud previews. Default privacy is{' '}
          <strong>{hasPinConfigured ? 'PIN Lock' : 'Hidden'}</strong>.
        </p>

        {documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-black/15 px-4 py-6 text-center text-xs text-zinc-500 dark:border-white/15">
            No document photos uploaded yet. You can attach clear copies of your Driving License, RC, Insurance, or Aadhaar Card (up to 8 photos, max 25 MB each).
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {documents.map((doc, idx) => (
              <div
                key={doc.id}
                className="flex items-start gap-3 rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.02]"
              >
                <img
                  src={doc.imageUrl}
                  alt={doc.label}
                  className="h-16 w-20 shrink-0 rounded-lg border border-black/10 object-cover dark:border-white/10"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    value={doc.label}
                    onChange={(e) => handleUpdateDoc(idx, { label: e.target.value })}
                    placeholder="Document label"
                    className="h-8 w-full rounded-lg border border-black/15 bg-transparent px-2 text-xs font-medium outline-none focus:border-[#4F46E5] dark:border-white/15"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <VisibilityPicker
                      value={doc.visibility}
                      onChange={(v) => handleUpdateDoc(idx, { visibility: v })}
                      label={doc.label}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveDoc(idx)}
                      aria-label={`Remove ${doc.label}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/25 text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
