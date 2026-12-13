-- Mandatory PostgreSQL Partial Unique Indexes & Check Constraints
-- Applied via Prisma SQL migration so invariants are enforced at the storage engine level.

-- 1. At most one active assignment per ambulance
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_assignment_per_ambulance
  ON ambulance_assignments (ambulance_id)
  WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE');

-- 2. At most one active assignment per emergency
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_assignment_per_emergency
  ON ambulance_assignments (emergency_id)
  WHERE status IN ('RESERVED', 'ACCEPTED', 'ACTIVE');

-- 3. At most one active crew assignment per crew user
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_crew_per_user
  ON crew_assignments (user_id)
  WHERE ended_at IS NULL;

-- 4. At most one active hospital reservation per emergency
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_hospital_reservation_per_emergency
  ON hospital_reservations (emergency_id)
  WHERE status IN ('PENDING_ACKNOWLEDGMENT', 'CONFIRMED');

-- 5. Nonnegative and bounded hospital capacity invariants
ALTER TABLE hospital_capacities
  DROP CONSTRAINT IF EXISTS chk_hospital_capacity_nonnegative,
  ADD CONSTRAINT chk_hospital_capacity_nonnegative CHECK (
    total_capacity >= 0 AND
    occupied_capacity >= 0 AND
    reserved_capacity >= 0 AND
    unavailable_capacity >= 0 AND
    occupied_capacity + reserved_capacity + unavailable_capacity <= total_capacity
  );

-- 6. Valid geographic coordinate bounds on emergencies and hospitals
ALTER TABLE emergencies
  DROP CONSTRAINT IF EXISTS chk_emergency_coordinates,
  ADD CONSTRAINT chk_emergency_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND
    longitude BETWEEN -180 AND 180
  );

ALTER TABLE hospitals
  DROP CONSTRAINT IF EXISTS chk_hospital_coordinates,
  ADD CONSTRAINT chk_hospital_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND
    longitude BETWEEN -180 AND 180
  );

