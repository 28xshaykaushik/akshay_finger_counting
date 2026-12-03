import type { SamplePreset } from '../types/vision';

export const SAMPLE_POSES: SamplePreset[] = [
  {
    id: 'pose-two',
    label: '2 Fingers',
    expectedCount: 2,
    description: 'Victory / Peace sign · Index & Middle extended',
    imageSrc: '/src/assets/images/sample_hand_two_1796103132678.jpg',
  },
  {
    id: 'pose-four',
    label: '4 Fingers',
    expectedCount: 4,
    description: 'Four-digit spread · Thumb flexed across palm',
    imageSrc: '/src/assets/images/sample_hand_four_1796103132904.jpg',
  },
  {
    id: 'pose-five',
    label: '5 Fingers',
    expectedCount: 5,
    description: 'Full open palm · All five digits extended',
    imageSrc: '/src/assets/images/sample_hand_five_1796103133827.jpg',
  },
];
