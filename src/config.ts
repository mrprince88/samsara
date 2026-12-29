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
  features?: Partial<typeof everything>;
}

const local: LocalConfig = require('./config.local.json');

export const firebase = local.firebase;
export const openAiKey = local.openAiKey;
export const features = { ...everything, ...local.features };

export const APP_VERSION = '1.1.0';
/** Keep in step with versionCode in android/app/build.gradle. */
export const APP_VERSION_CODE = 7;
