import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /** Every download as a JSON array, oldest first. */
  list(): string;
  /** Queues a file, or resumes, retries or reports the download that already exists for it. */
  enqueue(requestJson: string): void;
  pause(id: string): void;
  resume(id: string): void;
  remove(id: string): void;

  /** A readable name for the chosen folder; empty while files go to the app's own storage. */
  folderName(): string;
  /** Resolves to the folder name, or an empty string if the picker was closed. */
  pickFolder(): Promise<string>;

  /** One download as JSON, whenever it changes. A removed one arrives with status "REMOVED". */
  readonly onChange: CodegenTypes.EventEmitter<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SamsaraDownloads');
