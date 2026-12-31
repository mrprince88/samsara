/**
 * Everything that points at a service lives here.
 *
 * Accounts and sync stay off until you put your own Firebase project in `config.local.json`.
 */
export interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  /** Set these to use the local Firebase emulator. */
  authBaseUrl?: string;
  tokenBaseUrl?: string;
  firestoreBaseUrl?: string;
}

const everything = { summaries: false, sharing: true, onlineReader: true, coverColours: true };

interface LocalConfig {
  firebase: FirebaseConfig | null;
  openAiKey: string | null;
  /** Where the articles come from, if not from Samsara's own list. */
  articlesApi?: string;
  features?: Partial<typeof everything>;
}

const local: LocalConfig = require('./config.local.json');

export const firebase = local.firebase;
export const openAiKey = local.openAiKey;
/** Lists articles: what each is called, what it's about and where it is. The text stays on its publisher's website. */
export const articlesApi = local.articlesApi ?? 'https://daily-articles-api.yoyogreatprince.workers.dev';
export const features = { ...everything, ...local.features };

export const APP_VERSION = '1.4.0';
/** Keep in step with versionCode in android/app/build.gradle. */
export const APP_VERSION_CODE = 19;
