import {
  calculateRepairEstimate,
  derivePartCosts,
  evaluateFraudRisk,
} from '../utils/domainLogic.ts';
import type { ClaimStatus, DamageDetection, LaborTier } from '../utils/types.ts';

export interface SeedClaimSpec {
  claimNumber: string;
  policyNumber: string;
  policyHolder: string;
  claimantEmail: string;
  claimantPhone: string;
  vehicleYear: number;
  vehicleMake: string;
  vehicleModel: string;
  vehicleValue: number;
  deductible: number;
  incidentDate: string;
  incidentHour: number;
  locationCity: string;
  distanceFromHomeKm: number;
  priorClaims12m: number;
  policyAgeDays: number;
  photoMetadataMismatch: boolean;
  imageUrl: string;
  summary: string;
  laborTier: LaborTier;
  status: ClaimStatus;
  decisionNotes: string | null;
  decidedBy: string | null;
  detections: Array<{
    partKey: string;
    partLabel: string;
    damageType: string;
    severity: 'minor' | 'moderate' | 'severe';
    confidence: number;
    boxX: number;
    boxY: number;
    boxW: number;
    boxH: number;
    description: string;
  }>;
}

const RAW_SEED_SPECS: SeedClaimSpec[] = [
  {
    claimNumber: 'ICV-2026-8412',
    policyNumber: 'MTR-904821-CA',
    policyHolder: 'Rohan Deshmukh',
    claimantEmail: 'rohan.deshmukh@example.in',
    claimantPhone: '+91 98201 44120',
    vehicleYear: 2021,
    vehicleMake: 'Honda',
    vehicleModel: 'Civic Touring',
    vehicleValue: 1180000,
    deductible: 2000,
    incidentDate: '2026-12-21',
    incidentHour: 2,
    locationCity: 'Nashik, MH',
    distanceFromHomeKm: 168,
    priorClaims12m: 3,
    policyAgeDays: 22,
    photoMetadataMismatch: true,
    imageUrl: '/src/assets/images/claim_front_bumper_severe_1798115551806.jpg',
    summary:
      'Severe front-left impact involving fractured bumper fascia, crumpled fender over the wheel arch, shattered headlight housing, and slight hood buckle.',
    laborTier: 'certified',
    status: 'pending_review',
    decisionNotes: null,
    decidedBy: null,
    detections: [
      {
        partKey: 'front_bumper',
        partLabel: 'Front Bumper',
        damageType: 'Crush & Fracture',
        severity: 'severe',
        confidence: 0.96,
        boxX: 22,
        boxY: 52,
        boxW: 31,
        boxH: 27,
        description: 'Left corner torn open exposing reinforcement bracket and fog bezel.',
      },
      {
        partKey: 'front_left_fender',
        partLabel: 'Front Left Fender',
        damageType: 'Structural Crumple',
        severity: 'severe',
        confidence: 0.93,
        boxX: 46,
        boxY: 36,
        boxW: 20,
        boxH: 22,
        description: 'Deep metallic fold along wheel arch lip extending toward door seam.',
      },
      {
        partKey: 'headlight_assembly',
        partLabel: 'Headlight Assembly',
        damageType: 'Lens Shatter',
        severity: 'severe',
        confidence: 0.91,
        boxX: 27,
        boxY: 41,
        boxW: 27,
        boxH: 13,
        description: 'Broken polycarbonate lens and misaligned mounting tabs.',
      },
      {
        partKey: 'hood_panel',
        partLabel: 'Hood Panel',
        damageType: 'Gap Misalignment',
        severity: 'moderate',
        confidence: 0.84,
        boxX: 11,
        boxY: 31,
        boxW: 52,
        boxH: 16,
        description: 'Raised left seam indicating hinge deflection and repaint blend.',
      },
    ],
  },
  {
    claimNumber: 'ICV-2026-8409',
    policyNumber: 'MTR-773190-KA',
    policyHolder: 'Meera Kulkarni',
    claimantEmail: 'meera.kulkarni@example.in',
    claimantPhone: '+91 98450 72318',
    vehicleYear: 2022,
    vehicleMake: 'Honda',
    vehicleModel: 'CR-V EX-L',
    vehicleValue: 1850000,
    deductible: 3000,
    incidentDate: '2026-12-20',
    incidentHour: 16,
    locationCity: 'Bengaluru, KA',
    distanceFromHomeKm: 14,
    priorClaims12m: 0,
    policyAgeDays: 685,
    photoMetadataMismatch: false,
    imageUrl: '/src/assets/images/claim_rear_fender_moderate_1798115553148.jpg',
    summary:
      'Moderate sideswipe on the rear driver quarter panel with white paint transfer, corner bumper cracking, and light trim displacement around the fuel door.',
    laborTier: 'standard',
    status: 'pending_review',
    decisionNotes: null,
    decidedBy: null,
    detections: [
      {
        partKey: 'rear_quarter_panel',
        partLabel: 'Rear Quarter Panel',
        damageType: 'Dent & Paint Transfer',
        severity: 'moderate',
        confidence: 0.94,
        boxX: 43,
        boxY: 41,
        boxW: 22,
        boxH: 23,
        description: 'Concave crease below C-pillar with heavy surface paint scuffing.',
      },
      {
        partKey: 'rear_bumper',
        partLabel: 'Rear Bumper',
        damageType: 'Corner Crack & Scuff',
        severity: 'moderate',
        confidence: 0.89,
        boxX: 52,
        boxY: 62,
        boxW: 24,
        boxH: 15,
        description: 'Split lower cladding above reflector housing requiring cover replacement.',
      },
      {
        partKey: 'wheel_arch_trim',
        partLabel: 'Wheel Arch Trim',
        damageType: 'Abrasion',
        severity: 'minor',
        confidence: 0.82,
        boxX: 40,
        boxY: 39,
        boxW: 12,
        boxH: 11,
        description: 'Shallow paint transfer near fuel door seam and molding edge.',
      },
    ],
  },
  {
    claimNumber: 'ICV-2026-8404',
    policyNumber: 'MTR-618244-TN',
    policyHolder: 'Vikram Nair',
    claimantEmail: 'vikram.nair@example.in',
    claimantPhone: '+91 98401 66209',
    vehicleYear: 2020,
    vehicleMake: 'Honda',
    vehicleModel: 'Fit LX',
    vehicleValue: 780000,
    deductible: 2000,
    incidentDate: '2026-12-19',
    incidentHour: 11,
    locationCity: 'Chennai, TN',
    distanceFromHomeKm: 9,
    priorClaims12m: 0,
    policyAgeDays: 1020,
    photoMetadataMismatch: false,
    imageUrl: '/src/assets/images/claim_side_door_scrape_1798115553941.jpg',
    summary:
      'Low-speed horizontal scrape across both passenger doors with clearcoat scoring, black rubber transfer, and minor lower sill abrasion.',
    laborTier: 'standard',
    status: 'pending_review',
    decisionNotes: null,
    decidedBy: null,
    detections: [
      {
        partKey: 'front_right_door',
        partLabel: 'Front Right Door',
        damageType: 'Linear Scrape & Crease',
        severity: 'moderate',
        confidence: 0.92,
        boxX: 43,
        boxY: 48,
        boxW: 38,
        boxH: 13,
        description: 'Continuous horizontal gouge with black rubber transfer through clearcoat.',
      },
      {
        partKey: 'rear_right_door',
        partLabel: 'Rear Right Door',
        damageType: 'Surface Scuff',
        severity: 'minor',
        confidence: 0.87,
        boxX: 27,
        boxY: 48,
        boxW: 17,
        boxH: 11,
        description: 'Tapered paint scrape leading from door seam toward rear wheel arch.',
      },
      {
        partKey: 'lower_door_trim',
        partLabel: 'Lower Door Trim',
        damageType: 'Edge Scuff',
        severity: 'minor',
        confidence: 0.79,
        boxX: 44,
        boxY: 62,
        boxW: 24,
        boxH: 8,
        description: 'Light curb/bollard scuffing along lower body contour.',
      },
    ],
  },
  {
    claimNumber: 'ICV-2026-8398',
    policyNumber: 'MTR-551092-DL',
    policyHolder: 'Ananya Sharma',
    claimantEmail: 'ananya.sharma@example.in',
    claimantPhone: '+91 98112 50943',
    vehicleYear: 2023,
    vehicleMake: 'Honda',
    vehicleModel: 'Accord Sport',
    vehicleValue: 1680000,
    deductible: 2500,
    incidentDate: '2026-12-18',
    incidentHour: 23,
    locationCity: 'Gurugram, HR',
    distanceFromHomeKm: 74,
    priorClaims12m: 2,
    policyAgeDays: 82,
    photoMetadataMismatch: false,
    imageUrl: '/src/assets/images/claim_windshield_crack_1798115554552.jpg',
    summary:
      'Prominent passenger-side spiderweb fracture on laminated windshield glass paired with two localized paint chips along the leading hood edge.',
    laborTier: 'certified',
    status: 'pending_review',
    decisionNotes: null,
    decidedBy: null,
    detections: [
      {
        partKey: 'front_windshield',
        partLabel: 'Front Windshield',
        damageType: 'Spiderweb Impact Crack',
        severity: 'severe',
        confidence: 0.97,
        boxX: 31,
        boxY: 32,
        boxW: 22,
        boxH: 21,
        description: 'Radial fracture exceeding 18cm diameter; full glass replacement and ADAS calibration required.',
      },
      {
        partKey: 'hood_panel',
        partLabel: 'Hood Panel',
        damageType: 'Paint Chips',
        severity: 'minor',
        confidence: 0.85,
        boxX: 55,
        boxY: 69,
        boxW: 16,
        boxH: 8,
        description: 'Twin stone-impact chips exposed to primer on front nose.',
      },
    ],
  },
  {
    claimNumber: 'ICV-2026-8391',
    policyNumber: 'MTR-442908-MH',
    policyHolder: 'Siddharth Rao',
    claimantEmail: 'siddharth.rao@example.in',
    claimantPhone: '+91 98230 81564',
    vehicleYear: 2022,
    vehicleMake: 'Toyota',
    vehicleModel: 'RAV4 XLE',
    vehicleValue: 2150000,
    deductible: 5000,
    incidentDate: '2026-12-16',
    incidentHour: 3,
    locationCity: 'Pune, MH',
    distanceFromHomeKm: 192,
    priorClaims12m: 2,
    policyAgeDays: 55,
    photoMetadataMismatch: true,
    imageUrl: '/src/assets/images/claim_rear_hatch_collision_1798115554959.jpg',
    summary:
      'Rear-end impact compressing the liftgate center crease, shattering the left taillight assembly, and fracturing the lower textured bumper cover.',
    laborTier: 'oem',
    status: 'pending_review',
    decisionNotes: null,
    decidedBy: null,
    detections: [
      {
        partKey: 'rear_liftgate',
        partLabel: 'Rear Liftgate',
        damageType: 'Compression Dent',
        severity: 'severe',
        confidence: 0.95,
        boxX: 38,
        boxY: 45,
        boxW: 33,
        boxH: 24,
        description: 'Deep horizontal buckle across latch zone restricting liftgate seal.',
      },
      {
        partKey: 'left_taillight',
        partLabel: 'Left Taillight',
        damageType: 'Housing Fracture',
        severity: 'severe',
        confidence: 0.92,
        boxX: 27,
        boxY: 38,
        boxW: 14,
        boxH: 11,
        description: 'Shattered outer red lens exposing internal reflector and LED board.',
      },
      {
        partKey: 'rear_bumper',
        partLabel: 'Rear Bumper',
        damageType: 'Split & Displacement',
        severity: 'severe',
        confidence: 0.93,
        boxX: 32,
        boxY: 66,
        boxW: 48,
        boxH: 20,
        description: 'Cracked center diffuser and scuffed lower valence pulled off retainers.',
      },
    ],
  },
];

export function buildSeedClaims() {
  return RAW_SEED_SPECS.map((spec) => {
    const detections: DamageDetection[] = spec.detections.map((d) => {
      const derived = derivePartCosts(d.partKey, d.severity);
      return {
        ...d,
        partsCost: derived.partsCost,
        laborHours: derived.laborHours,
        paintRequired: derived.paintRequired,
      };
    });

    const estimate = calculateRepairEstimate(detections, spec.laborTier, spec.deductible);
    const fraud = evaluateFraudRisk({
      estimatedTotal: estimate.subtotal,
      vehicleValue: spec.vehicleValue,
      incidentHour: spec.incidentHour,
      distanceFromHomeKm: spec.distanceFromHomeKm,
      priorClaims12m: spec.priorClaims12m,
      policyAgeDays: spec.policyAgeDays,
      photoMetadataMismatch: spec.photoMetadataMismatch,
      overallSeverity: estimate.overallSeverity,
    });

    return {
      claimNumber: spec.claimNumber,
      policyNumber: spec.policyNumber,
      policyHolder: spec.policyHolder,
      claimantEmail: spec.claimantEmail,
      claimantPhone: spec.claimantPhone,
      vehicleYear: spec.vehicleYear,
      vehicleMake: spec.vehicleMake,
      vehicleModel: spec.vehicleModel,
      vehicleValue: spec.vehicleValue,
      deductible: spec.deductible,
      incidentDate: spec.incidentDate,
      incidentHour: spec.incidentHour,
      locationCity: spec.locationCity,
      distanceFromHomeKm: spec.distanceFromHomeKm,
      priorClaims12m: spec.priorClaims12m,
      policyAgeDays: spec.policyAgeDays,
      photoMetadataMismatch: spec.photoMetadataMismatch,
      imageUrl: spec.imageUrl,
      summary: spec.summary,
      overallSeverity: estimate.overallSeverity,
      laborTier: spec.laborTier,
      estimatedPartsCost: estimate.partsTotal,
      estimatedLaborCost: estimate.laborTotal,
      estimatedPaintCost: estimate.paintTotal,
      estimatedTotal: estimate.subtotal,
      netPayout: estimate.netPayout,
      fraudProbability: fraud.probability,
      fraudTier: fraud.tier,
      shapContributions: fraud.contributions,
      status: spec.status,
      decisionAmount:
        spec.status === 'approved' ? estimate.netPayout : null,
      decisionNotes: spec.decisionNotes,
      decidedBy: spec.decidedBy,
      decidedAt: spec.decidedBy ? new Date('2026-12-22T09:15:00Z') : null,
      isSeed: true,
      detections,
    };
  });
}
