import type { ServiceCommonServer } from '@server/interfaces/api/serviceInterfaces';
import type { MoviePriority } from '@server/lib/moviePriority';
import useSWR from 'swr';

export const priorityKey = '/api/v1/service/movie-request-priority';
export const recentKey =
  '/api/v1/media?filter=allavailable&take=20&sort=mediaAdded&include4k=true';
type Resolution = '4k' | 'standard';
export type ClientMoviePriority = MoviePriority & {
  availableResolutions: Resolution[];
};

export function parseMoviePriority(
  response: unknown,
  servers: ServiceCommonServer[] | undefined
): ClientMoviePriority | null {
  if (
    !Array.isArray(servers) ||
    servers.some(
      (server) =>
        !server ||
        typeof server !== 'object' ||
        typeof server.isDefault !== 'boolean' ||
        typeof server.is4k !== 'boolean'
    ) ||
    !response ||
    typeof response !== 'object'
  )
    return null;
  const value = (response as { movieRequestPriority?: unknown })
    .movieRequestPriority;
  if (!value || typeof value !== 'object') return null;
  const { primary, secondary } = value as Partial<MoviePriority>;
  if (
    (primary !== '4k' && primary !== 'standard') ||
    (secondary !== null && secondary !== '4k' && secondary !== 'standard') ||
    secondary === primary
  )
    return null;
  const availableResolutions: Resolution[] = servers
    .filter((server) => server.isDefault)
    .map((server) => (server.is4k ? '4k' : 'standard'));
  if (
    !availableResolutions.includes(primary) ||
    (secondary && !availableResolutions.includes(secondary))
  )
    return null;
  return { primary, secondary, availableResolutions };
}
export default function useMovieRequestPriority() {
  const { data, error } = useSWR<{
    movieRequestPriority: MoviePriority | null;
  }>(priorityKey);
  const { data: servers, error: serverError } = useSWR<ServiceCommonServer[]>(
    '/api/v1/service/radarr'
  );
  return error || serverError ? null : parseMoviePriority(data, servers);
}
