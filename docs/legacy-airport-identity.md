# Legacy airport identity verification

The historical CSV is pinned by SHA-256. The local crosswalk generator compares it with official OurAirports revision `4834fe2a5dc1479597361b42f1855ba458c4c80c`. It verified 9,055 codes and left two unresolved.

| Legacy code | Historical record | Reason left unresolved |
| --- | --- | --- |
| WFR | Source ID `601314`, AT98, duplicate Wolf's Fang Runway record | This source ID is absent from the pinned official snapshot. |
| WSI | Source ID `607457`, YSWS, Nancy Bird Walton / Western Sydney International Airport | This source ID is absent from the pinned official snapshot. |

Keep `legacy:WFR` and `legacy:WSI` in stored trips rather than substituting a current code match. The pinned legacy explorer can still display its own historical records. The generated crosswalk stays under the ignored local catalog directory pending provenance and redistribution review.
