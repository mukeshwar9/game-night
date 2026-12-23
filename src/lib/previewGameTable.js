// The registry fields a chat preview needs. games.js holds JSX and Vite-only
// imports, so the preview function reads them from previewGames.json instead,
// which `npm run art:og` writes through this and linkPreview.test.js checks.
export function previewGameOf(game) {
  return {
    label: game.label,
    desc: game.desc,
    ...(game.nPlayer && { nPlayer: true, maxPlayers: game.maxPlayers }),
    ...(game.midJoin && { midJoin: true }),
  }
}
