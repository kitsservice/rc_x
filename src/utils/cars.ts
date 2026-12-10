import type { RacingCar } from '../types';

export const DEFAULT_RACING_TRACKS = [
  {
    name: 'Drift',
    description: 'Low-grip asphalt circuit for tandem drifting',
    defaultMins: 10,
    defaultRate: 200,
    color: '#00D4FF'
  },
  {
    name: 'Crawler',
    description: 'Precision rock and obstacle course',
    defaultMins: 15,
    defaultRate: 250,
    color: '#10B981'
  },
  {
    name: 'Construction',
    description: 'Heavy RC excavator and construction zone',
    defaultMins: 15,
    defaultRate: 250,
    color: '#F59E0B'
  },
  {
    name: 'Big Builders',
    description: 'Big builders mega construction arena',
    defaultMins: 20,
    defaultRate: 350,
    color: '#FF5500'
  },
  {
    name: 'Combo',
    description: 'All-access multi-track RC experience',
    defaultMins: 30,
    defaultRate: 500,
    color: '#8B5CF6'
  }
] as const;

export const CAR_IMAGE_PRESETS = [
  { label: 'Orange Buggy', url: './assets/rc-car-orange.jpg' },
  { label: 'Blue Buggy', url: './assets/rc-car-blue.jpg' },
  { label: 'Red Buggy', url: './assets/rc-car-red.jpg' },
  { label: 'Green Buggy', url: './assets/rc-car-green.jpg' },
  { label: 'Yellow Buggy', url: './assets/rc-car-yellow.jpg' },
  { label: 'Neon Drift', url: './assets/rc-car-pink.jpg' }
] as const;

export function normalizeAssetUrl(url: string): string {
  return url.startsWith('/assets/') ? `.${url}` : url;
}

export function getCarImage(car?: Pick<RacingCar, 'id' | 'car_code' | 'image_url'> | null, index = 0): string {
  if (car?.image_url) return normalizeAssetUrl(car.image_url);
  const code = car?.car_code?.toUpperCase() || '';
  if (code.includes('01')) return './assets/rc-car-orange.jpg';
  if (code.includes('02')) return './assets/rc-car-blue.jpg';
  if (code.includes('03')) return './assets/rc-car-red.jpg';
  if (code.includes('04')) return './assets/rc-car-yellow.jpg';
  if (code.includes('05')) return './assets/rc-car-green.jpg';
  if (code.includes('06')) return './assets/rc-car-pink.jpg';

  const fallbackIdx = ((car?.id ? car.id - 1 : index) % CAR_IMAGE_PRESETS.length + CAR_IMAGE_PRESETS.length) % CAR_IMAGE_PRESETS.length;
  return CAR_IMAGE_PRESETS[fallbackIdx].url;
}
