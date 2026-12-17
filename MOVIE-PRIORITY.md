# Movie request priority (3.5.2 custom)

In Settings → Services edit each Radarr. Each category (standard or 4K) keeps its own Default Server. Set Request Priority on defaults only. To switch roles, clear one to Unspecified, change the other, then assign the cleared role. Clear an existing ranked default before replacing it. This preference does not select a profile, test availability of a service, or schedule a retry.

Admin Radarr POST/PUT: `requestPriority` is `primary`, `secondary` or `unspecified`. Missing on creation means unspecified. PUT omission preserves a saved role; send `unspecified` to clear. Roles must be unique and on distinct default categories. A single server, secondary alone, absent roles or an invalid set produce no effective preference. With multiple instances primary alone is effective; secondary remains null, not inferred. No database changes.

Primary orders eligible movie actions; it does not select a profile or establish resolution availability. Secondary explicitly records the intended alternative resolution. With only two resolution categories, an eligible unspecified opposite category is ordered the same way as an explicitly secondary category, but the API reports `secondary: null` when no secondary is configured. Secondary does not retry, switch services, offer an unconfigured resolution, or override permissions, quotas, approval, advanced request choices or independent availability.

## Client handoff

`GET /api/v1/service/movie-request-priority` uses normal Seerr authentication (session cookie or server-side X-API-Key; never distribute an administrator key to clients). Unauthenticated: 401 at the OpenAPI boundary; 403 if rejected by the router. Read only. No hostnames, IDs or keys. Example 200 bodies:

```json
{"movieRequestPriority":{"primary":"4k","secondary":"standard"}}
{"movieRequestPriority":{"primary":"standard","secondary":"4k"}}
{"movieRequestPriority":{"primary":"4k","secondary":null}}
{"movieRequestPriority":null}
```

On 404, fetch error, missing field, null or unknown values keep stock behavior. On authentication failure require sign-in. The UI also reads the existing authenticated `/api/v1/service/radarr` list to limit actions to configured default resolution categories; no service addresses or credentials are needed. Order eligible movie actions primary first, then the eligible alternate. Confirm one named resolution, POST `/api/v1/request` once with mediaType movie, mediaId and explicit boolean is4k. Do not retry on a different service. Keep existing advanced options, approval, quotas, blocklists and separate request details. A stale explicit server is rejected in priority mode rather than silently substituted. Availability on either resolution wins over processing or pending for poster presentation; do not combine by numeric status. Never infer season availability from a movie preference.

`GET /api/v1/media?filter=allavailable&sort=mediaAdded&include4k=true` opts into the combined dated listing only while enabled. The same row may satisfy both branches and is counted once. As in the supplied reference, partial TV and full TV are included; TV requests and seasons are unchanged. Without this parameter the query stays stock.

## Collections

Collection selection and batch submission retain stock v3.5.2 behavior, including immediate error reporting on a partial failure. Some requests may still succeed after an error; review their status before retrying. Priority changes the order of the explicit resolution actions, not the resolution of submitted requests.
