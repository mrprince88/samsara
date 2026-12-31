import type { ImageRequireSource } from 'react-native';
import type { Subject } from '../../theme/subjects';

/** Written by scripts/subjects.py. */
export const signs: Record<Subject, ImageRequireSource> = {
  Philosophy: require('./philosophy_sign.xml'),
  Science: require('./science_sign.xml'),
  Technology: require('./technology_sign.xml'),
  History: require('./history_sign.xml'),
  Culture: require('./culture_sign.xml'),
  Psychology: require('./psychology_sign.xml'),
  Society: require('./society_sign.xml'),
  Politics: require('./politics_sign.xml'),
};
export const arts: Record<Subject, ImageRequireSource> = {
  Philosophy: require('./philosophy_art.xml'),
  Science: require('./science_art.xml'),
  Technology: require('./technology_art.xml'),
  History: require('./history_art.xml'),
  Culture: require('./culture_art.xml'),
  Psychology: require('./psychology_art.xml'),
  Society: require('./society_art.xml'),
  Politics: require('./politics_art.xml'),
};
