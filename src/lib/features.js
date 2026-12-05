// Launch switches. Code stays in the tree; flipping a flag brings the feature back.

// The public leaderboard (/leaderboard and its entry points) is hidden for the
// launch: credits are trust-based for games the server cannot verify.
export const LEADERBOARD_ENABLED = false

// Native-shell features that need store or console setup first (docs/MOBILE.md).
// Each is off until its credentials exist; the web never reads them.
// Native Google sign-in: needs the iOS/Android OAuth clients and real
// GoogleService-Info.plist / google-services.json.
export const NATIVE_GOOGLE_SIGNIN = import.meta.env?.VITE_NATIVE_GOOGLE_SIGNIN === '1'
// Sign in with Apple (iOS): needs the Apple Developer capability and the
// Firebase Apple provider.
export const NATIVE_APPLE_SIGNIN = import.meta.env?.VITE_NATIVE_APPLE_SIGNIN === '1'
// Native push (FCM on Android, APNs through FCM on iOS): needs the APNs auth
// key uploaded to Firebase and the real native Firebase config files.
export const NATIVE_PUSH = import.meta.env?.VITE_NATIVE_PUSH === '1'

// Party voice chat (Cloudflare Realtime SFU through the voiceSfu function).
// Off until the Cloudflare app exists and the function is switched on
// (VOICE_ENABLED=1 and the secrets in functions/.env.example); the client shows
// no voice controls without VITE_VOICE_ENABLED=1.
export const VOICE_ENABLED = import.meta.env?.VITE_VOICE_ENABLED === '1'

// ROW ROW: Chop Chop's river scene (docs/ROW-ROW.md). On by default; a build
// with VITE_ROW_ROW=0 brings back the crates scene (ChopScene.jsx), kept as the
// back-out for one release, and the crates e2e spec runs that way.
export const ROW_ROW = import.meta.env?.VITE_ROW_ROW !== '0'

// Christmas: the COSY JUMPER theme, its snow, avatar holiday parts and festive
// sound, all offered 1 Dec to 6 Jan (lib/season.js). On by default; a build with
// VITE_XMAS=0 hides all of it, so the work can merge early and stay dark.
export const XMAS = import.meta.env?.VITE_XMAS !== '0'
