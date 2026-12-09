# Music

ShipShow bundles **no music files**. The background track of each video is generated in code at render time (`packages/renderer/src/node/music.ts`): a pad, bass, arpeggio and drums whose style depends on the mood (energetic, calm, techy). There are no samples or recordings from anyone else.

So there is nothing third-party to license: the generated audio is part of ShipShow (MIT) and can be used on any social platform without a claim. It is deterministic (the same mood and length always give the same track).

The user can turn music off with `style.music: false`.
