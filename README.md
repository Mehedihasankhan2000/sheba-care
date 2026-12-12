# Sheba-Care — Geoapify Doctor Discovery + Doctor Scheduling

TypeScript · React · Express · Node · MongoDB/Mongoose · Tailwind · Socket.IO. Server typechecks; slot-logic unit tests pass.

## Run
```
cd server
Copy-Item .env.example .env
# Edit .env and set MONGODB_URI, JWT_SECRET, and GEOAPIFY_API_KEY.
npm i && npm run dev

cd ../client
npm i && npm run dev
```
Deploy: client → Vercel (`VITE_API_URL` = Render URL); server → Render (set `CLIENT_ORIGIN` to Vercel URL).

## Merge notes
`middleware/auth.ts`, `models/practice.ts` (Doctor) and `Appointment` in `models/scheduling.ts` are minimal stand-ins.
Replace with your existing User/Doctor/auth/Appointment code; fields used: Doctor.verificationStatus === 'approved',
Doctor.userId, Appointment.{practice,slotStart,status}. Booking feature should write Appointment; this feature only reads it.

## Feature 1 — Location-aware discovery
| Endpoint | Who | Purpose |
|---|---|---|
| POST /api/geo/geocode | doctor | Real Geoapify call → candidates + signed 15-min confirmation tokens |
| POST/PUT /api/practices | doctor | Save only with a token bound to that doctor + address text; address edits require re-confirmation |
| PATCH /api/practices/:id/status | doctor | activate/deactivate (activation needs confirmed coordinates) |
| GET /api/geo/search?text= | public | Patient search origin |
| GET /api/discovery/doctors?specialty&area&lat&lng&radiusKm | public | `$geoNear` + verified-doctor join; only active practices; public fields only |

Geocode failures (unreachable, auth, rate limit, no reliable match) return 502/503/422 with a message; coordinates are never defaulted.
Coordinates cannot be client-supplied (token-signed), so they always originate from Geoapify.

## Feature 2 — Scheduling & availability
| Endpoint | Purpose |
|---|---|
| GET/PUT /api/practices/:id/schedule | weekly rules (day, hours, slot length, capacity), effective dates; optimistic `expectedVersion` |
| POST /api/practices/:id/schedule/(publish\|unpublish) | draft ↔ published |
| POST/DELETE /api/practices/:id/exceptions | closures (date range) or custom hours (single date) |
| GET /api/practices/:id/schedule/history | append-only change log |
| GET /api/practices/:id/availability | doctor preview (incl. drafts) |
| GET /api/public/practices/:id/availability | patient view: practice details + derived slots (published only) |

- Rejected: bad HH:mm, end ≤ start, window not a multiple of slot length, overlapping hours (same day / exceptions), exceptions in the past, closed exceptions with windows, stale versions.
- Slots are **derived on read** (nothing stored), booked count comes from confirmed appointments.
- **Existing appointments**: a change that would remove a slot or cut capacity below confirmed bookings returns `409 EXISTING_APPOINTMENTS_AFFECTED` with the list. Resubmitting with `acknowledgeExistingAppointments: true` applies it, but appointments are never cancelled, deleted or reassigned, and the log records their ids.
- **Realtime**: server emits `schedule:changed` / `practice:changed` (metadata only) to `practice:<id>` rooms; sockets must present a valid JWT and `practice:subscribe` is authorized server-side (owner, or practice public). Clients refetch via REST.
- Works with no booking feature: availability shows full capacity until Appointment records exist.

## Demo checklist
1. Verified doctor → geocode address, confirm candidate, save → appears in `/discovery/doctors` with `lat/lng`.
2. Break the API key → UI shows geocoding error, nothing saved.
3. Set doctor to `pending` → practice disappears from search.
4. Create/publish schedule; add closure → patient availability screen updates live.
5. Insert a confirmed Appointment manually, then shrink hours → 409 warning, then apply; appointment untouched, history shows it.
