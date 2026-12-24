import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Loader2, ScanSearch, Upload } from 'lucide-react';
import { DamageCanvas } from './DamageCanvas';
import {
  calculateRepairEstimate,
  evaluateFraudRisk,
  formatCurrency,
  formatFraudTierLabel,
  formatPercent,
  LABOR_RATES,
  validateClaimDraft,
} from '../utils/domainLogic';
import type { ClaimDraftInput, ClaimRecord, DamageDetection, LaborTier } from '../utils/types';

interface NewClaimViewProps {
  portalRole?: 'customer' | 'admin';
  defaultEmail?: string;
  onAnalyzePhoto: (imageDataUrl: string) => Promise<{
    summary: string;
    detections: DamageDetection[];
  }>;
  onSaveClaim: (draft: ClaimDraftInput) => Promise<ClaimRecord | null>;
  onCancel: () => void;
}

const SAMPLE_UPLOAD_PRESETS = [
  {
    label: 'Silver Sedan — Front Collision',
    url: '/src/assets/images/claim_front_bumper_severe_1798115551806.jpg',
    make: 'Honda',
    model: 'Civic',
    year: 2022,
    value: 1180000,
  },
  {
    label: 'Navy SUV — Rear Quarter Dent',
    url: '/src/assets/images/claim_rear_fender_moderate_1798115553148.jpg',
    make: 'Honda',
    model: 'CR-V',
    year: 2022,
    value: 1850000,
  },
  {
    label: 'White Hatchback — Door Scrape',
    url: '/src/assets/images/claim_side_door_scrape_1798115553941.jpg',
    make: 'Honda',
    model: 'Fit',
    year: 2020,
    value: 780000,
  },
];

export function NewClaimView({
  portalRole = 'admin',
  defaultEmail = '',
  onAnalyzePhoto,
  onSaveClaim,
  onCancel,
}: NewClaimViewProps) {
  const [policyNumber, setPolicyNumber] = useState('MTR-2026-');
  const [policyHolder, setPolicyHolder] = useState('');
  const [claimantEmail, setClaimantEmail] = useState(defaultEmail);
  const [claimantPhone, setClaimantPhone] = useState('');
  const [vehicleYear, setVehicleYear] = useState('2023');
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleValue, setVehicleValue] = useState('1200000');
  const [deductible, setDeductible] = useState('2500');
  const [incidentDate, setIncidentDate] = useState('2026-12-23');
  const [incidentHour, setIncidentHour] = useState('14');
  const [locationCity, setLocationCity] = useState('');
  const [distanceFromHomeKm, setDistanceFromHomeKm] = useState('18');
  const [priorClaims12m, setPriorClaims12m] = useState('0');
  const [policyAgeDays, setPolicyAgeDays] = useState('420');
  const [photoMetadataMismatch, setPhotoMetadataMismatch] = useState(false);
  const [laborTier, setLaborTier] = useState<LaborTier>('standard');

  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageDataForApi, setImageDataForApi] = useState<string>('');
  const [detections, setDetections] = useState<DamageDetection[]>([]);
  const [summary, setSummary] = useState<string>('');
  const [selectedDetIdx, setSelectedDetIdx] = useState<number | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveEstimate = useMemo(
    () => calculateRepairEstimate(detections, laborTier, Number(deductible) || 0),
    [detections, laborTier, deductible],
  );

  const liveFraud = useMemo(
    () =>
      evaluateFraudRisk({
        estimatedTotal: liveEstimate.subtotal,
        vehicleValue: Number(vehicleValue) || 24000,
        incidentHour: Number(incidentHour) || 12,
        distanceFromHomeKm: Number(distanceFromHomeKm) || 0,
        priorClaims12m: Number(priorClaims12m) || 0,
        policyAgeDays: Number(policyAgeDays) || 365,
        photoMetadataMismatch,
        overallSeverity: liveEstimate.overallSeverity,
      }),
    [
      liveEstimate,
      vehicleValue,
      incidentHour,
      distanceFromHomeKm,
      priorClaims12m,
      policyAgeDays,
      photoMetadataMismatch,
    ],
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Photo must be smaller than 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setImageDataForApi(reader.result);
        setDetections([]);
        setSummary('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectPreset = async (preset: (typeof SAMPLE_UPLOAD_PRESETS)[number]) => {
    setErrorMsg(null);
    setVehicleMake(preset.make);
    setVehicleModel(preset.model);
    setVehicleYear(String(preset.year));
    setVehicleValue(String(preset.value));
    setImageUrl(preset.url);
    setDetections([]);
    setSummary('');

    try {
      const resp = await fetch(preset.url);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImageDataForApi(reader.result);
        }
      };
      reader.readAsDataURL(blob);
    } catch {
      setErrorMsg('Unable to load sample image bytes for analysis.');
    }
  };

  const handleRunAnalysis = async () => {
    setErrorMsg(null);
    if (!imageDataForApi) {
      setErrorMsg('Upload a vehicle damage photo or pick a sample image first.');
      return;
    }
    setAnalyzing(true);
    try {
      const result = await onAnalyzePhoto(imageDataForApi);
      setSummary(result.summary);
      setDetections(result.detections);
      if (result.detections.length === 0) {
        setErrorMsg(
          result.summary || 'No visible exterior damage detected in the uploaded image.',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const draft: ClaimDraftInput = {
      policyNumber,
      policyHolder,
      claimantEmail,
      claimantPhone,
      vehicleYear: Number(vehicleYear),
      vehicleMake,
      vehicleModel,
      vehicleValue: Number(vehicleValue),
      deductible: Number(deductible),
      incidentDate,
      incidentHour: Number(incidentHour),
      locationCity,
      distanceFromHomeKm: Number(distanceFromHomeKm),
      priorClaims12m: Number(priorClaims12m),
      policyAgeDays: Number(policyAgeDays),
      photoMetadataMismatch,
      imageUrl,
      summary,
      laborTier,
      detections,
    };

    const errors = validateClaimDraft(draft);
    if (errors.length > 0) {
      setErrorMsg(errors[0]);
      return;
    }

    setSaving(true);
    try {
      await onSaveClaim(draft);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save claim.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#0F172A]">
            {portalRole === 'admin' ? 'New Motor Claim Intake' : 'Submit a Motor Claim'}
          </h1>
          <p className="mt-1 text-[14px] text-[#475569]">
            {portalRole === 'admin'
              ? 'Upload a claim photo, run automated damage detection, and score fraud risk before saving to the review queue.'
              : 'Upload a photo of your damaged vehicle, detect affected parts, and submit your claim for insurance company review.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-[13px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-white self-start sm:self-auto"
        >
          Cancel
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="text-[13px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-4 py-3"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Photo upload + Analysis Preview */}
        <section className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
              1. Vehicle Damage Photo
            </h2>
            <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] cursor-pointer min-h-[38px]">
              <Upload className="h-4 w-4" />
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[#64748B]">Quick test samples:</span>
            {SAMPLE_UPLOAD_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className="px-2.5 py-1 text-[12px] font-medium text-[#334155] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {imageUrl ? (
            <DamageCanvas
              imageUrl={imageUrl}
              vehicleAlt="Uploaded vehicle damage inspection preview"
              detections={detections}
              selectedIndex={selectedDetIdx}
              onSelectDetection={setSelectedDetIdx}
            />
          ) : (
            <div className="aspect-[4/3] rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] flex flex-col items-center justify-center text-center p-6 gap-2">
              <Upload className="h-8 w-8 text-[#94A3B8]" />
              <p className="text-[14px] font-medium text-[#334155]">
                No vehicle photo selected yet
              </p>
              <p className="text-[12px] text-[#64748B]">
                Upload a JPEG, PNG, or WebP photo (max 5 MB) or choose a sample above.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2E6EC]">
            <p className="text-[12px] text-[#64748B]">
              {detections.length > 0
                ? `${detections.length} damage zone(s) detected · Est. net payout ${formatCurrency(liveEstimate.netPayout)}`
                : 'Run analysis to locate damaged panels and generate severity grades.'}
            </p>
            <button
              type="button"
              disabled={!imageDataForApi || analyzing}
              onClick={handleRunAnalysis}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors min-h-[40px] shrink-0"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <ScanSearch className="h-4 w-4" />
                  <span>Analyze Damage</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Right: Policy & Fraud Metadata Form */}
        <section className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-5">
          <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
            2. Claim & Risk Metadata
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13px]">
            <div>
              <label htmlFor="in-policy" className="block font-medium text-[#334155] mb-1">
                Policy Number
              </label>
              <input
                id="in-policy"
                required
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                className="w-full h-10 px-3 font-mono bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-holder" className="block font-medium text-[#334155] mb-1">
                Policy Holder
              </label>
              <input
                id="in-holder"
                required
                placeholder="Full name"
                value={policyHolder}
                onChange={(e) => setPolicyHolder(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-email" className="block font-medium text-[#334155] mb-1">
                Claimant Email
              </label>
              <input
                id="in-email"
                type="email"
                placeholder="name@example.in"
                value={claimantEmail}
                onChange={(e) => setClaimantEmail(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-phone" className="block font-medium text-[#334155] mb-1">
                Claimant Phone
              </label>
              <input
                id="in-phone"
                type="tel"
                placeholder="+91 98XXXXXXXX"
                value={claimantPhone}
                onChange={(e) => setClaimantPhone(e.target.value)}
                className="w-full h-10 px-3 font-mono bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-make" className="block font-medium text-[#334155] mb-1">
                Vehicle Make
              </label>
              <input
                id="in-make"
                required
                placeholder="e.g. Honda"
                value={vehicleMake}
                onChange={(e) => setVehicleMake(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-model" className="block font-medium text-[#334155] mb-1">
                Vehicle Model
              </label>
              <input
                id="in-model"
                required
                placeholder="e.g. Civic"
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-year" className="block font-medium text-[#334155] mb-1">
                Model Year
              </label>
              <input
                id="in-year"
                type="number"
                min={1990}
                max={2028}
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-value" className="block font-medium text-[#334155] mb-1">
                Vehicle Value (₹)
              </label>
              <input
                id="in-value"
                type="number"
                min={50000}
                value={vehicleValue}
                onChange={(e) => setVehicleValue(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-deductible" className="block font-medium text-[#334155] mb-1">
                Deductible (₹)
              </label>
              <input
                id="in-deductible"
                type="number"
                min={0}
                value={deductible}
                onChange={(e) => setDeductible(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-tier" className="block font-medium text-[#334155] mb-1">
                Labor Rate Tier
              </label>
              <select
                id="in-tier"
                value={laborTier}
                onChange={(e) => setLaborTier(e.target.value as LaborTier)}
                className="w-full h-10 px-2.5 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                {(Object.keys(LABOR_RATES) as LaborTier[]).map((t) => (
                  <option key={t} value={t}>
                    {LABOR_RATES[t].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="in-date" className="block font-medium text-[#334155] mb-1">
                Incident Date
              </label>
              <input
                id="in-date"
                type="date"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full h-10 px-3 font-mono bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-hour" className="block font-medium text-[#334155] mb-1">
                Incident Hour (0–23)
              </label>
              <input
                id="in-hour"
                type="number"
                min={0}
                max={23}
                value={incidentHour}
                onChange={(e) => setIncidentHour(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="in-city" className="block font-medium text-[#334155] mb-1">
                Incident Location (City, State)
              </label>
              <input
                id="in-city"
                required
                placeholder="e.g. Pune, MH"
                value={locationCity}
                onChange={(e) => setLocationCity(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-distance" className="block font-medium text-[#334155] mb-1">
                Distance from Home (km)
              </label>
              <input
                id="in-distance"
                type="number"
                min={0}
                value={distanceFromHomeKm}
                onChange={(e) => setDistanceFromHomeKm(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="in-prior" className="block font-medium text-[#334155] mb-1">
                Prior Claims (12m)
              </label>
              <input
                id="in-prior"
                type="number"
                min={0}
                max={20}
                value={priorClaims12m}
                onChange={(e) => setPriorClaims12m(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="in-age" className="block font-medium text-[#334155] mb-1">
                Policy Age at Incident (Days)
              </label>
              <input
                id="in-age"
                type="number"
                min={1}
                value={policyAgeDays}
                onChange={(e) => setPolicyAgeDays(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <label className="sm:col-span-2 flex items-center gap-2.5 text-[13px] text-[#334155] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={photoMetadataMismatch}
                onChange={(e) => setPhotoMetadataMismatch(e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8] rounded"
              />
              <span>Photo EXIF timestamp or GPS conflicts with claim report</span>
            </label>
          </div>

          <div className="pt-4 border-t border-[#E2E6EC] space-y-2 text-[13px]">
            {portalRole === 'admin' && (
              <div className="flex justify-between">
                <span className="text-[#475569]">Live Fraud Screening Preview</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    liveFraud.tier === 'high'
                      ? 'text-[#B91C1C]'
                      : liveFraud.tier === 'elevated'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {formatPercent(liveFraud.probability, 1)} · {formatFraudTierLabel(liveFraud.tier)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#475569]">Estimated Net Payout</span>
              <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
                {formatCurrency(liveEstimate.netPayout)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || detections.length === 0}
            className="w-full py-2.5 text-[14px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors min-h-[44px]"
          >
            {saving
              ? 'Submitting Claim...'
              : portalRole === 'admin'
                ? 'Save Claim to Queue'
                : 'Submit Claim for Review'}
          </button>
        </section>
      </div>
    </form>
  );
}
