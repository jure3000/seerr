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
