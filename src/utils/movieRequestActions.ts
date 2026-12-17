import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import type { PermissionCheckOptions } from '@server/lib/permissions';
import { Permission } from '@server/lib/permissions';
import type { MediaType } from '@server/models/Search';

export const getPosterStatus = (
  mediaType: MediaType,
  priorityActive: boolean,
  status?: MediaStatus,
  status4k?: MediaStatus
) => {
  if (!priorityActive || status === MediaStatus.BLOCKLISTED) {
    return status;
  }
  // TV shares only the full availability indicator; seasons remain independent.
  if (mediaType !== 'movie') {
    return mediaType === 'tv' && status4k === MediaStatus.AVAILABLE
      ? MediaStatus.AVAILABLE
      : status;
  }
  return (
    [
      MediaStatus.AVAILABLE,
      MediaStatus.PROCESSING,
      MediaStatus.PENDING,
      MediaStatus.PARTIALLY_AVAILABLE,
      MediaStatus.DELETED,
    ].find((candidate) => candidate === status || candidate === status4k) ??
    status ??
    status4k
  );
};

type Resolution = '4k' | 'standard';
interface MovieState {
  status?: MediaStatus;
  status4k?: MediaStatus;
  requests?: { is4k: boolean; status: MediaRequestStatus }[];
}

// Order presentation only. The first eligible action opens the quick modal;
// submission never retries with the other resolution.
export const getMovieRequestActions = (
  primary: Resolution,
  hasPermission: (
    permissions: Permission[],
    options: PermissionCheckOptions
  ) => boolean,
  movie4kEnabled: boolean,
  media?: MovieState,
  availableResolutions?: Resolution[],
  context: 'detail' | 'poster' = 'detail'
): Resolution[] => {
  const order: Resolution[] =
    primary === '4k' ? ['4k', 'standard'] : ['standard', '4k'];
  // Reference poster keeps the standard blocklist guard; detail actions do not.
  if (context === 'poster' && media?.status === MediaStatus.BLOCKLISTED)
    return [];
  return order.filter((resolution) => {
    const is4k = resolution === '4k';
    const status = is4k ? media?.status4k : media?.status;
    return (
      (!availableResolutions || availableResolutions.includes(resolution)) &&
      (!is4k || movie4kEnabled) &&
      (status === undefined ||
        status === MediaStatus.UNKNOWN ||
        (status === MediaStatus.DELETED &&
          (context === 'poster' ||
            !media?.requests?.some(
              (request) =>
                request.is4k === is4k &&
                request.status === MediaRequestStatus.PENDING
            )))) &&
      hasPermission(
        is4k
          ? [Permission.REQUEST_4K, Permission.REQUEST_4K_MOVIE]
          : [Permission.REQUEST, Permission.REQUEST_MOVIE],
        { type: 'or' }
      )
    );
  });
};

export const getCollectionRequestActions = (
  primary: Resolution,
  hasPermission: Parameters<typeof getMovieRequestActions>[1],
  movie4kEnabled: boolean,
  parts: (MovieState | undefined)[] | undefined,
  availableResolutions?: Resolution[]
): Resolution[] => {
  if (!parts) return [];
  const order: Resolution[] =
    primary === '4k' ? ['4k', 'standard'] : ['standard', '4k'];
  // Match the stock collection modal's selectable parts, not movie eligibility.
  return order.filter((resolution) => {
    const is4k = resolution === '4k';
    return (
      (!availableResolutions || availableResolutions.includes(resolution)) &&
      (!is4k || movie4kEnabled) &&
      hasPermission(
        is4k
          ? [Permission.REQUEST_4K, Permission.REQUEST_4K_MOVIE]
          : [Permission.REQUEST, Permission.REQUEST_MOVIE],
        { type: 'or' }
      ) &&
      parts.some((part) => {
        const status = is4k ? part?.status4k : part?.status;
        return (
          part?.status !== MediaStatus.BLOCKLISTED &&
          status !== MediaStatus.AVAILABLE &&
          status !== MediaStatus.PROCESSING &&
          !part?.requests?.some(
            (request) =>
              request.is4k === is4k &&
              request.status !== MediaRequestStatus.DECLINED &&
              request.status !== MediaRequestStatus.COMPLETED
          )
        );
      })
    );
  });
};
