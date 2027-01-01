import { PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { getDetail } from '../data/library';
import { AUDIO_EXTENSIONS, extensionOf } from '../data/mappers';
import { FLOWING } from '../data/scans';
import { keepWords } from '../data/scanText';
import type { BookFile, Side } from '../data/types';
import { Downloads } from '../native';
import { arrived } from './arrivals';
import { setPrefs, usePrefs } from './prefs';

export type DownloadStatus = 'QUEUED' | 'DOWNLOADING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'REMOVED';

export interface Download {
  id: string;
  request: {
    id: string;
    url: string;
    title: string;
    itemId: string;
    itemTitle: string;
    creator: string | null;
    fileName: string;
    cover: string;
  };
  addedAt: number;
  status: DownloadStatus;
  done: number;
  total: number;
  uri: string;
}

export const downloadSide = ({ request }: Download): Side =>
  AUDIO_EXTENSIONS.includes(extensionOf(request.fileName)) ? 'listen' : 'read';

interface State {
  byId: Record<string, Download>;
  folder: string;
}

export const useDownloads = create<State>(() => ({
  byId: Object.fromEntries((JSON.parse(Downloads.list()) as Download[]).map(d => [d.id, d])),
  folder: Downloads.folderName(),
}));

Downloads.onChange(json => {
  const entry = JSON.parse(json) as Download;
  const before = useDownloads.getState().byId[entry.id]?.status;
  if (entry.status === 'COMPLETED' && before && before !== 'COMPLETED') {
    arrived(downloadSide(entry));
    if (extensionOf(entry.request.fileName) === 'pdf') {
      requestIdleCallback(() => keepWords(entry.uri, getDetail(entry.request.itemId, entry.id)).catch(() => {}));
    }
  }
  useDownloads.setState(({ byId }) => {
    const next = { ...byId };
    if (entry.status === 'REMOVED') delete next[entry.id];
    else next[entry.id] = entry;
    return { byId: next };
  });
});

export const useDownload = (fileId: string | null | undefined) =>
  useDownloads(s => (fileId ? s.byId[fileId] : undefined));

/** Newest first. Only the ids, so a progress tick redraws one row and not the list. */
export const useDownloadIds = (side: Side, isWanted: (request: Download['request']) => boolean) =>
  useDownloads(
    useShallow(s =>
      Object.values(s.byId)
        .filter(d => downloadSide(d) === side && isWanted(d.request))
        .sort((a, b) => b.addedAt - a.addedAt)
        .map(d => d.id),
    ),
  );

export const localUri = (fileId: string) => {
  const entry = useDownloads.getState().byId[fileId];
  return entry?.status === 'COMPLETED' ? entry.uri : null;
};

/** Asked with the first download, when there's something to notify about. The download runs either way. */
function askToNotify() {
  if (Number(Platform.Version) < 33 || usePrefs.getState().askedNotifications) return;
  setPrefs({ askedNotifications: true });
  PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => {});
}

/** The redirecting address, which outlives the one naming a particular server. */
const LASTING = 'https://archive.org/download/';
const downloadUrl = (file: BookFile) =>
  file.url.startsWith(LASTING)
    ? file.url
    : `${LASTING}${file.itemId}/${file.name.split('/').map(encodeURIComponent).join('/')}`;

export function startDownload(file: BookFile) {
  askToNotify();
  Downloads.enqueue(
    JSON.stringify({
      id: file.fileId,
      url: downloadUrl(file),
      title: file.title,
      itemId: file.itemId,
      itemTitle: file.itemTitle,
      creator: file.creator,
      // Two recordings of a Hindi writer can have the same name, and tell them apart by where they come from.
      fileName: file.episode ? file.name.replace(/\//g, ' - ') : file.name.split('/').pop(),
      cover: file.coverArt,
    }),
  );
}

export async function chooseFolder() {
  await Downloads.pickFolder();
  useDownloads.setState({ folder: Downloads.folderName() });
}

export const isFlowing = (download: Download) => FLOWING.includes(extensionOf(download.request.fileName));
