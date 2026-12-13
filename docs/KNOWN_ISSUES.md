# Known Issues, Constraints & Remaining Caveats

**Last Updated**: 2026-12-13

## Documented Limitations & Environment Notes
1. **Missing Source PDFs**:
   - None of the 5 reference PDFs listed in Section 2 of the prompt existed in `c:\Users\HP\Downloads\COMPUTER\MIT\BTech\SD_Project`. All requirements were implemented from the Master Prompt specification.
2. **PostgreSQL Host Port Mapping (`5433`)**:
   - The host Windows machine had a native PostgreSQL service bound to port `5432`, so `docker-compose.yml` maps `sa_postgres` to host port `5433` (`DATABASE_URL` in `.env` / `.env.example` uses `localhost:5433`), while inside the Docker scaling network containers connect over `postgres:5432`.
3. **k6 p95 Latency Under Single-Laptop Multi-Container Burst**:
   - Under 50 concurrent VUs, `0.00%` errors were achieved across all runs, and single-instance optimization improved `p95` from `1.42 s` to `872.72 ms` (`p50 = 365.09 ms`), which remains above the `p(95) < 500 ms` prototype target when running all databases/containers on one laptop. See [BASELINE_AND_OPTIMIZATION.md](./benchmarks/BASELINE_AND_OPTIMIZATION.md).
4. **Mobile Device / Emulator UI Execution**:
   - `apps/mobile` passed `tsc --noEmit`, while live React Native UI interactions were not run on an Android/iOS emulator (none configured in this session).
5. **Mock External Integrations**:
   - OSRM routing, Twilio SMS, Expo Push, and phone fallback operate via safe mock adapters by default (`ROUTING_PROVIDER=mock`, `NOTIFICATION_PROVIDER=mock`).
