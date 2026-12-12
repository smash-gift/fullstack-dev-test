import type { OccasionKind } from '../../../domain/index.js';

// Warm and neutral about relationship and gender of both sender and recipient: the fallback knows
// neither. Anniversary and wedding read the same for someone inside the couple or a guest, and
// holiday does not assume New Year. Must never repeat user-provided text ("other" is generic).
export const EN_TEMPLATES: Record<OccasionKind, readonly string[]> = {
  birthday: [
    'Happy birthday! Wishing you a day full of joy and a year full of good things.',
    'Many happy returns! I hope this day is as wonderful as you are.',
    'Happy birthday! Here is to another great year ahead.',
  ],
  anniversary: [
    'Happy anniversary! Wishing you many more happy years to come.',
    'Congratulations on this anniversary. Here is to the good times behind and all that is still to come.',
    'Happy anniversary! May this day bring plenty of joy and good memories.',
  ],
  wedding: [
    'Congratulations on the wedding! Wishing happiness and good health today and always.',
    'What a special day! Wishing a lifetime of love, joy and good surprises.',
    'Warmest wishes on this important day. May the new chapter be wonderful!',
  ],
  graduation: [
    'Congratulations on your graduation! All your hard work has paid off.',
    'Well done, graduate! Wishing you every success in what comes next.',
    'Congratulations on this big achievement. The future looks bright!',
  ],
  'new-baby': [
    'Congratulations on your new arrival! Wishing your family lots of love and joy.',
    'What a joy the new arrival is! Warmest wishes to the whole family.',
    'What wonderful news! Congratulations and best wishes to your growing family.',
  ],
  'thank-you': [
    'Thank you so much! Your kindness truly means a lot to me.',
    'I am so grateful for everything you did. Thank you from the bottom of my heart.',
    'Thank you! I really appreciate you.',
  ],
  congratulations: [
    'Congratulations! You have earned every bit of this success.',
    'Well done! I am so happy for you and wish you all the best.',
    'Congratulations on this wonderful news. You deserve it!',
  ],
  'get-well': [
    'Wishing you a quick and full recovery. Take good care of yourself.',
    'Get well soon! Thinking of you and sending warm wishes.',
    'I hope you are feeling better every day. Rest up and take care.',
  ],
  holiday: [
    'Happy holidays! Wishing you a season full of warmth and joy.',
    'Warm wishes to you this holiday season. May it be peaceful and bright.',
    'Happy holidays! Wishing you lovely moments with the people you care about.',
  ],
  other: [
    'Thinking of you and sending my warmest wishes.',
    'Wishing you joy, health and happiness today and always.',
    'With all my best wishes. I hope this brings a smile to your face.',
  ],
};
