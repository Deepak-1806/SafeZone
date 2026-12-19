export type RegionCode = 'US' | 'IN' | 'UK' | 'EU' | 'AU' | 'CA';

export type NavTab = 'overview' | 'map' | 'contacts' | 'alerts';

export type AlertStatus = 'active' | 'resolved' | 'cancelled';

export type TriggerType = 'sos' | 'checkin';

export type PlaceCategory = 'police' | 'hospital' | 'fire_station';

export interface LatLngPoint {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  regionCode: RegionCode;
  defaultSosMessage: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmergencyContact {
  id: string;
  ownerId: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SosAlertRecord {
  id: string;
  ownerId: string;
  status: AlertStatus;
  triggerType: TriggerType;
  lat: number;
  lng: number;
  accuracyMeters: number;
  note: string;
  resolutionNote: string;
  notifiedCount: number;
  shareId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveShareRecord {
  shareId: string;
  ownerId: string;
  senderLabel: string;
  isActive: boolean;
  isSos: boolean;
  lat: number;
  lng: number;
  accuracyMeters: number;
  message: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NearbyPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  distanceMeters: number;
  googleMapsUri: string;
  businessStatus: string;
  category: PlaceCategory;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  isOpenNow?: boolean | null;
  weekdayDescriptions?: string[];
  detailsLoaded?: boolean;
  placeInstance?: {
    nationalPhoneNumber?: string | null;
    internationalPhoneNumber?: string | null;
    websiteURI?: string | null;
    openingHours?: { weekdayDescriptions?: string[] } | null;
    fetchFields: (options: { fields: string[] }) => Promise<unknown>;
  };
}

export interface HelplineEntry {
  label: string;
  number: string;
  description: string;
}

export interface RegionHelplines {
  code: RegionCode;
  name: string;
  primaryEmergency: string;
  numbers: HelplineEntry[];
}
