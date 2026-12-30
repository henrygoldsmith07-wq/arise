// Where the 3D exercise demos come from.
//
// The clips, rigs, skins and catalog are not committed to this repo (the full
// TalktoFit data set is ~300 MB). By default the player streams only the files
// an opened exercise needs from the pinned TalktoFit release on jsDelivr.
// Run `npm run exercise3d:fetch` to download a local subset into
// public/exercise3d/data/ instead; the build then points at that copy, and
// VITE_ARISE_3D_DATA overrides either default (self-hosted mirror, tests).

export const TALKTOFIT_REPO = 'cihataykas/talktofit-3d-exercises';
export const TALKTOFIT_VERSION = 'v2.2.4';
export const TALKTOFIT_COMMIT = '61230a8e997d0199d31db7978fc77ba22f13c1dd';
export const TALKTOFIT_LICENCE = 'MIT';

export const REMOTE_DATA_BASE = `https://cdn.jsdelivr.net/gh/${TALKTOFIT_REPO}@${TALKTOFIT_VERSION}/data`;
export const LOCAL_DATA_BASE = './exercise3d/data';

export const DATA_BASE = typeof __ARISE_3D_DATA__ !== 'undefined' ? __ARISE_3D_DATA__ : LOCAL_DATA_BASE;
