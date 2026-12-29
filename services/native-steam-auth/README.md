# Native Steam account service

Native Steam P2P private testing has a separate [App 6013530 transport](../native-steam/README.md), selected with `--steam-p2p`. It does not require this service or Firebase login. This service and the existing `--steam` account/catalog path remain undeployed. Store item 1577027 is not an App ID; publisher secrets are never needed in the P2P distribution.

This service is not deployed. It verifies a real Steam Web API ticket and app ownership before asking Firebase Admin to sign a custom account credential. It never accepts a client-provided Steam ID or uses the legacy email/password derivation. The legacy game remains unchanged.

Deployment requirements and the current game contract are owned by [the card-game specification](../../docs/specs/core/word_memory_card_game.md#native-shared-card-game). Use Node 24.12 or later, or build the supplied Dockerfile in this directory. Install with `npm ci --omit=optional --ignore-scripts`. Firestore and Cloud Storage are not used by this service.

Configure the following only on the service host:

- `STEAM_APP_ID`: the actual Native game/demo App ID, with the same ID used by its Steam launch. No test App ID is assumed.
- `STEAM_PUBLISHER_KEY`: the publisher Web API key authorized for that App ID, stored in the host's secret manager.
- `GOOGLE_CLOUD_PROJECT=ai-pet-game` and Application Default Credentials with Firebase custom-token signing authority. Use a managed service identity where available. Do not copy a service-account key into the game or repository.
- Optional `PORT`, default `8080`.

Expose `POST /steam/exchange` behind managed HTTPS. Limit request bodies to 9 KB, add a shared ingress rate limit, restrict service IAM as appropriate, and disable request/response body and query-string credential logging in proxies and monitoring. Steam publisher requests contain credentials in their query strings. The service itself does not log them. It accepts at most 50 simultaneous exchanges and rejects browser Origin requests. HTTP is only the private ingress-to-process hop.

Set public client configuration `WORD_STEAM_APP_ID` and `WORD_STEAM_AUTH_URL=https://<your-host>/steam/exchange` on the Native launch, and configure its Steam launch arguments with `--steam`. A Steam launch flag, Steam's `SteamAppId`, or either public Steam configuration value selects Steam mode, including incomplete configurations; missing settings fail closed. `npm run start:word:native -- --steam` is the development entry after configuring a real Steam app. Never set publisher credentials on the client. Each launch obtains a fresh SDK ticket; Firebase refreshes are kept only in main memory in Steam mode. Email trial credentials are ignored.

Account UIDs use the separate `steam-v1-` namespace. This does not migrate or link any legacy account or world save. Verify with two real accounts that the target Firebase project, deployed database rules and room membership work together. No real Steam client, publisher configuration, signing identity, deployed service, real-account exchange or cross-device acceptance has been verified in this workspace. Mock protocol tests are not those checks.

Official references: [Steam identity](https://partner.steamgames.com/doc/features/auth), [app ownership](https://partner.steamgames.com/doc/webapi/ISteamUser#CheckAppOwnership), [Firebase custom sign-in](https://firebase.google.com/docs/auth/admin/create-custom-tokens).
