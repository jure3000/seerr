import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type { MediaRequest } from '@server/entity/MediaRequest';
import axios from 'axios';
import type { RequestOverrides } from './AdvancedRequester';

export const sendMovieRequest = (
  mediaId: number,
  is4k: boolean,
  overrides: RequestOverrides | null
) =>
  axios.post<MediaRequest>('/api/v1/request', {
    mediaId,
    mediaType: 'movie',
    is4k,
    ignoreQuota: overrides?.ignoreQuota,
    serverId: overrides?.server,
    profileId: overrides?.profile,
    rootFolder: overrides?.folder,
    userId: overrides?.user?.id,
    tags: overrides?.tags,
  });

// Undefined means that a fresh status could not be obtained; consumers must
// revalidate without replacing either resolution with a guessed value.
export const handlePriorityMovieRequest = async ({
  is4k,
  submit,
  refresh,
  complete,
  feedback,
}: {
  is4k: boolean;
  submit: () => Promise<{ status?: number } | undefined>;
  refresh: (is4k: boolean) => Promise<MediaStatus | undefined>;
  complete: (status: MediaStatus | undefined) => void;
  feedback: (kind: 'success' | 'error') => void;
}) => {
  let status: number | undefined;
  try {
    status = (await submit())?.status;
  } catch {
    // An HTTP failure can still coincide with server-side changes (e.g. 409).
  }

  if (status === MediaRequestStatus.PENDING) {
    complete(MediaStatus.PENDING);
    feedback('success');
    return;
  }
  if (status === MediaRequestStatus.APPROVED) {
    complete(MediaStatus.PROCESSING);
    feedback('success');
    return;
  }

  let refreshed: MediaStatus | undefined;
  try {
    refreshed = await refresh(is4k);
  } catch {
    // Keep the existing state if the authoritative read fails.
  }
  complete(refreshed);
  feedback(
    status === MediaRequestStatus.COMPLETED && refreshed !== undefined
      ? 'success'
      : 'error'
  );
};
