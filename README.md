# Wali Jamal Abdullah — Legacy & Booking

Legacy streaming + booking app for Pittsburgh actor Wali Jamal Abdullah, the only
actor in the world to perform all 10 August Wilson Century Cycle plays plus the
one-man show *How I Learned What I Learned*. A Legendary Legacy build.

- **Watch/Stream**: verified videos embedded/linked from their original
  platforms (YouTube, Vimeo, Instagram, Crowdcast) — nothing ripped or rehosted.
- **Booking tab**: inquiry form for the one-man show, *Satchmo at the Waldorf*,
  workshops, residencies, and appearances. Rates on request.
- **Admin**: username `Dolo45` + `ADMIN_PIN` env var to view inquiries.
  Inquiries are in-memory until a database is attached.

Run: `npm start` · Test: `npm test` · Deploy: Render free tier via `render.yaml`.

Env: `ADMIN_PIN` starter + `ADMIN_PIN_VERSION=1` (starter opens only the forced
change-PIN flow on first sign-in, even if a stale PIN hash is already saved in
Mongo; the exchanged PIN is scrypt-hashed in Mongo `settings` stamped with the
version, after which the starter no longer works — bump `ADMIN_PIN_VERSION` to
reset), `MONGODB_URI`, `MONGO_DB_NAME=wali_jamal_abdullah`. Hero locked in
by Wesley as final (August Wilson performance photo, courtesy AWAACC);
rates/deposit/payment pending Wesley.

Merged: booking app merged into this one legacy streaming app (services/rates in admin, booking agent chat, deposit intent, PAYMENT_LINK env). One app only.
