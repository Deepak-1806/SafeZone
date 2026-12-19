import type { RegionCode, RegionHelplines } from './types';

export const HERO_CITYSCAPE_URL = '/src/assets/images/safezone_hero_cityscape_1797663718317.jpg';

export const DEFAULT_SOS_MESSAGE =
  'I need help right now. This is my current location from SafeZone. Please call or check on me immediately.';

export const CHECK_IN_TEMPLATES = [
  'I just arrived safely at my destination.',
  'Heading home now. Please keep an eye on my shared link.',
  'Please call me when you have a moment.',
  'Delay in my trip — sharing my live location so you know where I am.',
] as const;

export const RELATIONSHIP_OPTIONS = [
  'Family',
  'Partner',
  'Friend',
  'Roommate',
  'Colleague',
  'Neighbor',
  'Other',
] as const;

export const HELPLINES_BY_REGION: Record<RegionCode, RegionHelplines> = {
  US: {
    code: 'US',
    name: 'United States',
    primaryEmergency: '911',
    numbers: [
      { label: 'Emergency Dispatch', number: '911', description: 'Police, fire, and medical emergencies' },
      { label: 'Domestic Violence Hotline', number: '1-800-799-7233', description: '24/7 confidential support' },
      { label: 'RAINN Sexual Assault', number: '1-800-656-4673', description: 'National Sexual Assault Hotline' },
      { label: 'Suicide & Crisis Lifeline', number: '988', description: 'Call or text 24/7' },
    ],
  },
  IN: {
    code: 'IN',
    name: 'India',
    primaryEmergency: '112',
    numbers: [
      { label: 'National Emergency', number: '112', description: 'Unified police, fire, and medical line' },
      { label: 'Police', number: '100', description: 'Direct police emergency response' },
      { label: 'Women Helpline (All India)', number: '181', description: '24/7 women in distress helpline' },
      { label: 'Women Police Helpline', number: '1091', description: 'Dedicated police assistance for women' },
    ],
  },
  UK: {
    code: 'UK',
    name: 'United Kingdom',
    primaryEmergency: '999',
    numbers: [
      { label: 'Emergency Services', number: '999', description: 'Police, ambulance, and fire' },
      { label: 'Police Non-Emergency', number: '101', description: 'Report non-urgent safety concerns' },
      { label: 'Domestic Abuse Helpline', number: '0808 2000 247', description: 'Refuge 24/7 free helpline' },
      { label: 'Rape Crisis England & Wales', number: '0808 500 2222', description: '24/7 confidential support' },
    ],
  },
  EU: {
    code: 'EU',
    name: 'European Union',
    primaryEmergency: '112',
    numbers: [
      { label: 'European Emergency', number: '112', description: 'Free 24/7 emergency line across EU' },
      { label: 'Missing Children Hotline', number: '116 000', description: 'EU-wide rapid assistance line' },
      { label: 'Emotional Support', number: '116 123', description: 'Free helpline in participating countries' },
    ],
  },
  CA: {
    code: 'CA',
    name: 'Canada',
    primaryEmergency: '911',
    numbers: [
      { label: 'Emergency Services', number: '911', description: 'Police, fire, and ambulance' },
      { label: 'Suicide Crisis Helpline', number: '988', description: 'Call or text 24/7' },
      { label: 'Kids Help Phone', number: '1-800-668-6868', description: '24/7 confidential support' },
    ],
  },
  AU: {
    code: 'AU',
    name: 'Australia',
    primaryEmergency: '000',
    numbers: [
      { label: 'Emergency Services', number: '000', description: 'Police, fire, and ambulance' },
      { label: '1800RESPECT', number: '1800 737 732', description: '24/7 domestic & sexual violence line' },
      { label: 'Police Assistance Line', number: '131 444', description: 'Non-urgent police assistance' },
    ],
  },
};

export const RADIUS_OPTIONS = [
  { label: '2 km', meters: 2000 },
  { label: '5 km', meters: 5000 },
  { label: '10 km', meters: 10000 },
  { label: '25 km', meters: 25000 },
] as const;

export const INDIA_COUNTRY_CODE = '+91';
export const INDIA_EMERGENCY_NUMBER = '112';
